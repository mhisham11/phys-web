package main

import (
	"encoding/json"
	mrand "math/rand"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

/* ------------------------------------------------------------ store tests */

func TestStoreRecordMatchAndReload(t *testing.T) {
	path := filepath.Join(t.TempDir(), "state.json")
	st, err := OpenStore(path)
	if err != nil {
		t.Fatal(err)
	}
	st.Ensure("player-aaaaaa", "Alice")
	st.Ensure("player-bbbbbb", "Bob")

	st.RecordMatch(MatchResult{
		A: "player-aaaaaa", B: "player-bbbbbb",
		AScore: 4, BScore: 1, ACorrect: 4, BCorrect: 1, AAnswered: 5, BAnswer: 5,
		Winner: "player-aaaaaa", Reason: "completed",
	})

	alice, _ := st.Get("player-aaaaaa")
	bob, _ := st.Get("player-bbbbbb")
	if alice.Points != 1 || alice.Wins != 1 || alice.Matches != 1 {
		t.Fatalf("alice wrong: %+v", alice)
	}
	if bob.Points != 0 || bob.Losses != 1 || bob.Matches != 1 {
		t.Fatalf("bob wrong: %+v", bob)
	}
	if alice.Correct != 4 || alice.Answered != 5 {
		t.Fatalf("alice accuracy wrong: %+v", alice)
	}

	lb := st.Leaderboard(10)
	if len(lb) != 2 || lb[0].Name != "Alice" || lb[0].Points != 1 || lb[0].Accuracy != 80 {
		t.Fatalf("leaderboard wrong: %+v", lb)
	}
	if len(st.Recent()) != 1 || st.Recent()[0].WinnerName != "Alice" || st.Recent()[0].WinnerScore != 4 {
		t.Fatalf("recent wrong: %+v", st.Recent())
	}

	// draw: no points for anybody
	st.RecordMatch(MatchResult{A: "player-aaaaaa", B: "player-bbbbbb", AScore: 2, BScore: 2, ACorrect: 2, BCorrect: 2, AAnswered: 5, BAnswer: 5, Reason: "completed"})
	alice, _ = st.Get("player-aaaaaa")
	bob, _ = st.Get("player-bbbbbb")
	if alice.Points != 1 || bob.Points != 0 || alice.Draws != 1 || bob.Draws != 1 {
		t.Fatalf("draw handling wrong: %+v %+v", alice, bob)
	}

	// reload from disk
	st2, err := OpenStore(path)
	if err != nil {
		t.Fatal(err)
	}
	alice2, ok := st2.Get("player-aaaaaa")
	if !ok || alice2.Points != 1 || alice2.Matches != 2 || alice2.Name != "Alice" {
		t.Fatalf("reload wrong: %+v", alice2)
	}
	if len(st2.Recent()) != 2 {
		t.Fatalf("recent not persisted: %d", len(st2.Recent()))
	}
}

func TestDefaultNamesAndSanitising(t *testing.T) {
	if got := sanitizeName("  <b>Ali</b>\n "); got != "bAli/b" {
		t.Fatalf("sanitizeName = %q", got)
	}
	if got := sanitizeName(strings.Repeat("x", 40)); len([]rune(got)) != maxNameLen {
		t.Fatalf("name not truncated: %d", len([]rune(got)))
	}
	if got := sanitizeID("abc"); got != "" {
		t.Fatalf("short id accepted: %q", got)
	}
	if got := sanitizeID("player-aaaaaa"); got != "player-aaaaaa" {
		t.Fatalf("valid id rejected: %q", got)
	}
	if got := defaultName("player-abc123"); got != "Player 123" {
		t.Fatalf("defaultName = %q", got)
	}
}

/* ------------------------------------------------------------- bank tests */

func TestBank(t *testing.T) {
	bank, err := LoadQuiz()
	if err != nil {
		t.Fatal(err)
	}
	if bank.Size() < 100 {
		t.Fatalf("bank too small: %d", bank.Size())
	}
	rnd := mrand.New(mrand.NewSource(7))
	qs := bank.Pick(5, rnd)
	if len(qs) != 5 {
		t.Fatalf("picked %d", len(qs))
	}
	seen := map[string]bool{}
	kinds := map[string]int{}
	for _, q := range qs {
		if seen[q.ID] {
			t.Fatalf("duplicate question %s", q.ID)
		}
		seen[q.ID] = true
		kinds[q.Kind]++
		if len(q.Options) != 4 {
			t.Fatalf("question %s has %d options", q.ID, len(q.Options))
		}
		if q.Answer < 0 || q.Answer >= len(q.Options) {
			t.Fatalf("question %s answer out of range", q.ID)
		}
		if strings.Contains(q.Prompt, "<b></b>") {
			t.Fatalf("empty prompt %s", q.ID)
		}
	}
}

/* ----------------------------------------------------------- websocket E2E */

type wsClient struct {
	t    *testing.T
	conn *websocket.Conn
	buf  []map[string]any
}

func dialWS(t *testing.T, url string) *wsClient {
	t.Helper()
	c, _, err := websocket.DefaultDialer.Dial(url, nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	t.Cleanup(func() { _ = c.Close() })
	return &wsClient{t: t, conn: c}
}

func (c *wsClient) send(v map[string]any) {
	c.t.Helper()
	if err := c.conn.WriteJSON(v); err != nil {
		c.t.Fatalf("write: %v", err)
	}
}

func (c *wsClient) raw(timeout time.Duration) map[string]any {
	c.t.Helper()
	_ = c.conn.SetReadDeadline(time.Now().Add(timeout))
	var m map[string]any
	if err := c.conn.ReadJSON(&m); err != nil {
		c.t.Fatalf("read: %v", err)
	}
	return m
}

func (c *wsClient) next(timeout time.Duration) map[string]any {
	c.t.Helper()
	if len(c.buf) > 0 {
		m := c.buf[0]
		c.buf = c.buf[1:]
		return m
	}
	return c.raw(timeout)
}

// waitFor returns the next message of type typ, buffering everything else.
func (c *wsClient) waitFor(typ string, timeout time.Duration) map[string]any {
	c.t.Helper()
	deadline := time.Now().Add(timeout)
	for i := 0; i < len(c.buf); i++ {
		if c.buf[i]["t"] == typ {
			m := c.buf[i]
			c.buf = append(c.buf[:i], c.buf[i+1:]...)
			return m
		}
	}
	for time.Now().Before(deadline) {
		m := c.raw(time.Until(deadline))
		if m["t"] == typ {
			return m
		}
		c.buf = append(c.buf, m)
	}
	types := make([]string, 0, len(c.buf))
	for _, m := range c.buf {
		types = append(types, m["t"].(string))
	}
	c.t.Fatalf("timed out waiting for %q (buffered: %v)", typ, types)
	return nil
}

func newTestServer(t *testing.T) (*hub, *httptest.Server) {
	t.Helper()
	st, err := OpenStore(filepath.Join(t.TempDir(), "state.json"))
	if err != nil {
		t.Fatal(err)
	}
	bank, err := LoadQuiz()
	if err != nil {
		t.Fatal(err)
	}
	h := NewHub(st, bank)
	mux := http.NewServeMux()
	mux.HandleFunc("/ws", h.HandleWS)
	mux.HandleFunc("/api/leaderboard", h.HandleLeaderboard)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return h, srv
}

func wsURL(srv *httptest.Server) string {
	return "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws"
}

func TestFullMatchOverWebSocket(t *testing.T) {
	oldStart, oldPause, oldQ, oldTTL, oldGrace := startDelay, resultPause, questionTime, challengeTTL, reconnectGrace
	startDelay, resultPause, questionTime, challengeTTL, reconnectGrace = 15*time.Millisecond, 15*time.Millisecond, 5*time.Second, 5*time.Second, time.Second
	t.Cleanup(func() {
		startDelay, resultPause, questionTime, challengeTTL, reconnectGrace = oldStart, oldPause, oldQ, oldTTL, oldGrace
	})

	h, srv := newTestServer(t)
	alice := dialWS(t, wsURL(srv))
	bob := dialWS(t, wsURL(srv))
	const aID, bID = "alice-000001", "bob-000002"

	alice.send(map[string]any{"t": "hello", "pid": aID, "name": "Alice"})
	w := alice.waitFor("welcome", 2*time.Second)
	if w["you"].(map[string]any)["name"] != "Alice" {
		t.Fatalf("welcome you: %v", w["you"])
	}
	bob.send(map[string]any{"t": "hello", "pid": bID, "name": "Bob"})
	bob.waitFor("welcome", 2*time.Second)

	// Alice should see Bob come online
	var pres map[string]any
	for i := 0; i < 6; i++ {
		pres = alice.waitFor("presence", 2*time.Second)
		if len(pres["online"].([]any)) == 2 {
			break
		}
	}
	if len(pres["online"].([]any)) != 2 {
		t.Fatalf("expected 2 online, got %v", pres["online"])
	}

	// challenge
	alice.send(map[string]any{"t": "challenge", "to": bID})
	ch := bob.waitFor("challenge", 2*time.Second)
	if ch["from"].(map[string]any)["name"] != "Alice" {
		t.Fatalf("challenge from: %v", ch["from"])
	}
	if int(ch["total"].(float64)) != matchQuestions {
		t.Fatalf("challenge total: %v", ch["total"])
	}
	alice.waitFor("challenge_sent", 2*time.Second)

	// accept
	bob.send(map[string]any{"t": "challenge_response", "challengeId": ch["challengeId"], "accept": true})
	msA := alice.waitFor("match_start", 2*time.Second)
	msB := bob.waitFor("match_start", 2*time.Second)
	if msA["matchId"] != msB["matchId"] || int(msA["total"].(float64)) != matchQuestions {
		t.Fatalf("match_start mismatch: %v %v", msA, msB)
	}
	if msA["opponent"].(map[string]any)["name"] != "Bob" {
		t.Fatalf("alice opponent: %v", msA["opponent"])
	}
	matchID := msA["matchId"].(string)

	// play 5 questions: Alice always right, Bob always wrong
	for i := 0; i < matchQuestions; i++ {
		qA := alice.waitFor("question", 3*time.Second)
		qB := bob.waitFor("question", 3*time.Second)
		if int(qA["index"].(float64)) != i || qB["index"] != qA["index"] {
			t.Fatalf("question index mismatch: %v %v", qA["index"], qB["index"])
		}
		if len(qA["options"].([]any)) != 4 {
			t.Fatalf("options: %v", qA["options"])
		}
		h.mu.Lock()
		m := h.matchOf[aID]
		correct := m.Questions[i].Answer
		h.mu.Unlock()

		alice.send(map[string]any{"t": "answer", "matchId": matchID, "index": i, "choice": correct})
		bob.send(map[string]any{"t": "answer", "matchId": matchID, "index": i, "choice": (correct + 1) % 4})

		alice.waitFor("answer_ack", 2*time.Second)
		resA := alice.waitFor("question_result", 2*time.Second)
		resB := bob.waitFor("question_result", 2*time.Second)
		if resA["you"].(map[string]any)["correct"] != true || resB["you"].(map[string]any)["correct"] != false {
			t.Fatalf("q%d result wrong: %v / %v", i, resA["you"], resB["you"])
		}
		if int(resA["scores"].(map[string]any)["you"].(float64)) != i+1 {
			t.Fatalf("q%d score wrong: %v", i, resA["scores"])
		}
		if int(resA["correct"].(float64)) == (correct+1)%4 {
			t.Fatalf("correct index leaked wrong")
		}
	}

	endA := alice.waitFor("match_end", 3*time.Second)
	endB := bob.waitFor("match_end", 3*time.Second)
	if endA["result"] != "win" || endB["result"] != "loss" || endA["reason"] != "completed" {
		t.Fatalf("end wrong: %v / %v", endA["result"], endB["result"])
	}
	if int(endA["scores"].(map[string]any)["you"].(float64)) != matchQuestions {
		t.Fatalf("final score: %v", endA["scores"])
	}
	if int(endA["you"].(map[string]any)["delta"].(float64)) != 1 || int(endA["you"].(map[string]any)["points"].(float64)) != 1 {
		t.Fatalf("points delta: %v", endA["you"])
	}
	if int(endB["opp"].(map[string]any)["delta"].(float64)) != 1 {
		t.Fatalf("bob should see opponent +1: %v", endB["opp"])
	}

	// leaderboard: Alice on top with 1 point, 100% accuracy
	// (older leaderboard broadcasts from before the match may still be queued)
	var lb map[string]any
	var players []any
	for i := 0; i < 8; i++ {
		lb = alice.waitFor("leaderboard", 2*time.Second)
		players, _ = lb["players"].([]any)
		if len(players) == 2 {
			break
		}
	}
	if len(players) != 2 {
		t.Fatalf("leaderboard size: %v", players)
	}
	top := players[0].(map[string]any)
	if top["name"] != "Alice" || int(top["points"].(float64)) != 1 || int(top["accuracy"].(float64)) != 100 {
		t.Fatalf("leaderboard top: %v", top)
	}
	recent := lb["recent"].([]any)
	if len(recent) != 1 || recent[0].(map[string]any)["winnerName"] != "Alice" {
		t.Fatalf("recent: %v", recent)
	}

	// match maps cleaned up, presence back to idle
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		h.mu.Lock()
		n := len(h.matches)
		h.mu.Unlock()
		if n == 0 {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	h.mu.Lock()
	if len(h.matches) != 0 || len(h.matchOf) != 0 {
		h.mu.Unlock()
		t.Fatal("match not cleaned up")
	}
	h.mu.Unlock()

	// REST leaderboard agrees
	resp, err := http.Get(srv.URL + "/api/leaderboard")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var payload struct {
		Players []PlayerView `json:"players"`
		Online  int          `json:"online"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		t.Fatal(err)
	}
	if len(payload.Players) != 2 || payload.Players[0].Name != "Alice" || payload.Online != 2 {
		t.Fatalf("REST leaderboard: %+v", payload)
	}
}

func TestDeclineAndForfeit(t *testing.T) {
	oldStart, oldPause, oldQ, oldTTL, oldGrace := startDelay, resultPause, questionTime, challengeTTL, reconnectGrace
	startDelay, resultPause, questionTime, challengeTTL, reconnectGrace = 10*time.Millisecond, 10*time.Millisecond, 5*time.Second, 5*time.Second, 60*time.Millisecond
	t.Cleanup(func() {
		startDelay, resultPause, questionTime, challengeTTL, reconnectGrace = oldStart, oldPause, oldQ, oldTTL, oldGrace
	})

	_, srv := newTestServer(t)
	a := dialWS(t, wsURL(srv))
	b := dialWS(t, wsURL(srv))
	const aID, bID = "alice-000001", "bob-000002"
	a.send(map[string]any{"t": "hello", "pid": aID, "name": "Alice"})
	b.send(map[string]any{"t": "hello", "pid": bID, "name": "Bob"})
	a.waitFor("welcome", 2*time.Second)
	b.waitFor("welcome", 2*time.Second)

	// decline
	a.send(map[string]any{"t": "challenge", "to": bID})
	ch := b.waitFor("challenge", 2*time.Second)
	b.send(map[string]any{"t": "challenge_response", "challengeId": ch["challengeId"], "accept": false})
	dec := a.waitFor("challenge_declined", 2*time.Second)
	if dec["by"].(map[string]any)["name"] != "Bob" {
		t.Fatalf("decline payload: %v", dec)
	}

	// challenge again, accept, then Bob drops out → Alice wins by forfeit
	a.send(map[string]any{"t": "challenge", "to": bID})
	ch = b.waitFor("challenge", 2*time.Second)
	b.send(map[string]any{"t": "challenge_response", "challengeId": ch["challengeId"], "accept": true})
	a.waitFor("match_start", 2*time.Second)
	b.waitFor("match_start", 2*time.Second)
	_ = b.conn.Close() // Bob vanishes after the grace period

	end := a.waitFor("match_end", 4*time.Second)
	if end["result"] != "win" || end["reason"] != "forfeit" {
		t.Fatalf("forfeit end: %v %v", end["result"], end["reason"])
	}
	if int(end["you"].(map[string]any)["delta"].(float64)) != 1 {
		t.Fatalf("no point for forfeit win: %v", end["you"])
	}
}

func TestSamePlayerTwoTabsStayConnected(t *testing.T) {
	oldTTL, oldGrace := challengeTTL, reconnectGrace
	challengeTTL, reconnectGrace = 5*time.Second, time.Second
	t.Cleanup(func() { challengeTTL, reconnectGrace = oldTTL, oldGrace })

	_, srv := newTestServer(t)
	tab1 := dialWS(t, wsURL(srv))
	tab2 := dialWS(t, wsURL(srv))
	const pid = "tabby-000001"

	tab1.send(map[string]any{"t": "hello", "pid": pid, "name": "Tabby"})
	tab1.waitFor("welcome", 2*time.Second)
	tab2.send(map[string]any{"t": "hello", "pid": pid, "name": "Tabby"})
	tab2.waitFor("welcome", 2*time.Second)

	// both sockets keep receiving presence broadcasts: the old one is not kicked
	tab1.send(map[string]any{"t": "ping"})
	tab1.waitFor("pong", 2*time.Second)
	tab2.send(map[string]any{"t": "ping"})
	tab2.waitFor("pong", 2*time.Second)

	// one player online, two sockets
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		pres := tab1.waitFor("presence", 2*time.Second)
		if len(pres["online"].([]any)) == 1 {
			break
		}
	}
	pres := tab1.waitFor("presence", 2*time.Second)
	_ = pres

	// close one tab: the player stays online through the other socket
	_ = tab1.conn.Close()
	time.Sleep(150 * time.Millisecond)
	tab2.send(map[string]any{"t": "ping"})
	tab2.waitFor("pong", 2*time.Second)

	// and still shows up in the lobby for someone else
	other := dialWS(t, wsURL(srv))
	other.send(map[string]any{"t": "hello", "pid": "other-000002", "name": "Other"})
	w := other.waitFor("welcome", 2*time.Second)
	if names := onlineNames(w["online"]); !names["Tabby"] {
		t.Fatalf("player dropped off presence after closing one tab: %v", names)
	}
}

func onlineNames(v any) map[string]bool {
	out := map[string]bool{}
	list, _ := v.([]any)
	for _, it := range list {
		if m, ok := it.(map[string]any); ok {
			if n, ok := m["name"].(string); ok {
				out[n] = true
			}
		}
	}
	return out
}

func TestWSOriginLockdown(t *testing.T) {
	old := wsAllowedOrigins
	wsAllowedOrigins = parseAllowedOrigins("https://allowed.example, other.example")
	t.Cleanup(func() { wsAllowedOrigins = old })

	_, srv := newTestServer(t)

	// foreign origin → refused while the lock is on
	bad := http.Header{"Origin": {"https://evil.example"}}
	if c, resp, err := websocket.DefaultDialer.Dial(wsURL(srv), bad); err == nil {
		_ = c.Close()
		t.Fatal("foreign origin accepted while WS_ALLOWED_ORIGINS is set")
	} else if resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403, got %v (%v)", resp, err)
	}

	// listed origin is fine even when a proxy rewrote Host to an internal address
	good := http.Header{"Origin": {"https://allowed.example"}, "Host": {"10.60.7.82:8778"}}
	if c, _, err := websocket.DefaultDialer.Dial(wsURL(srv), good); err != nil {
		t.Fatalf("allow-listed origin rejected: %v", err)
	} else {
		_ = c.Close()
	}

	// with the lock off (default) any origin may connect
	wsAllowedOrigins = map[string]bool{}
	if c, _, err := websocket.DefaultDialer.Dial(wsURL(srv), bad); err != nil {
		t.Fatalf("default policy should allow: %v", err)
	} else {
		_ = c.Close()
	}
}

func TestWSConnectionCapPerIP(t *testing.T) {
	_, srv := newTestServer(t)
	var conns []*websocket.Conn
	for i := 0; i < maxConnsPerIP; i++ {
		c, _, err := websocket.DefaultDialer.Dial(wsURL(srv), nil)
		if err != nil {
			t.Fatalf("connection %d failed early: %v", i+1, err)
		}
		conns = append(conns, c)
	}
	defer func() {
		for _, c := range conns {
			_ = c.Close()
		}
	}()
	if c, resp, err := websocket.DefaultDialer.Dial(wsURL(srv), nil); err == nil {
		_ = c.Close()
		t.Fatalf("connection %d was accepted past the cap", maxConnsPerIP+1)
	} else if resp == nil || resp.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("expected 429 past the cap, got %v (%v)", resp, err)
	}
}

func TestChallengeRateLimit(t *testing.T) {
	h, _ := newTestServer(t)
	for i := 0; i < 5; i++ {
		if !h.allowChallengeLocked("spammer-001") {
			t.Fatalf("challenge %d blocked too early", i+1)
		}
	}
	if h.allowChallengeLocked("spammer-001") {
		t.Fatal("6th challenge within 15s should be blocked")
	}
	if !h.allowChallengeLocked("someone-else") {
		t.Fatal("rate limit leaked to another player")
	}
}
