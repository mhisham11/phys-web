package main

import (
	crand "crypto/rand"
	"encoding/hex"
	"encoding/json"
	"log"
	mrand "math/rand"
	"net"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/gorilla/websocket"
)

// Timings are vars so tests can shrink them.
var (
	matchQuestions = 5
	questionTime   = 20 * time.Second
	resultPause    = 2600 * time.Millisecond
	startDelay     = 3000 * time.Millisecond
	challengeTTL   = 25 * time.Second
	reconnectGrace = 30 * time.Second
)

const (
	maxNameLen     = 18
	leaderboardCap = 50

	maxConnsPerIP = 40   // sockets a single address may hold open
	maxTotalConns = 1000 // hard ceiling for the whole box
)

// wsAllowedOrigins is populated from WS_ALLOWED_ORIGINS (comma-separated
// hostnames). Empty means "don't check".
var wsAllowedOrigins = parseAllowedOrigins(os.Getenv("WS_ALLOWED_ORIGINS"))

func parseAllowedOrigins(raw string) map[string]bool {
	out := map[string]bool{}
	for _, part := range strings.Split(raw, ",") {
		part = strings.TrimSpace(strings.ToLower(part))
		if part == "" {
			continue
		}
		if u, err := url.Parse(part); err == nil && u.Hostname() != "" {
			out[strings.ToLower(u.Hostname())] = true
			continue
		}
		out[hostOnly(part)] = true
	}
	return out
}

// hostOnly strips a :port (and IPv6 brackets) from a Host header value.
func hostOnly(h string) string {
	h = strings.TrimSpace(h)
	if host, _, err := net.SplitHostPort(h); err == nil {
		return strings.ToLower(host)
	}
	return strings.ToLower(strings.Trim(h, "[]"))
}

// clientIP is the real visitor address (nginx sets X-Real-IP for us).
func clientIP(r *http.Request) string {
	if v := strings.TrimSpace(r.Header.Get("X-Real-IP")); v != "" {
		return v
	}
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}
	return r.RemoteAddr
}

var upgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 4096,
	// Browsers may only open the socket from the site's own origin; requests
	// without an Origin header (scripts, tests) are allowed and still need a
	// valid player id before anything happens.
	// Optional origin lock-down. By default any origin may open a socket: the
	// only thing a socket can do before a valid player id is say hello, and
	// player ids live in localStorage (origin-scoped), so a foreign page cannot
	// hijack a session. Set WS_ALLOWED_ORIGINS to enforce a list — needed only
	// when the site is served behind a proxy that rewrites Host.
	CheckOrigin: func(r *http.Request) bool {
		if len(wsAllowedOrigins) == 0 {
			return true
		}
		origin := r.Header.Get("Origin")
		if origin == "" {
			return true
		}
		u, err := url.Parse(origin)
		if err != nil {
			return false
		}
		if wsAllowedOrigins[strings.ToLower(u.Hostname())] {
			return true
		}
		log.Printf("ws: rejected origin %q (WS_ALLOWED_ORIGINS is set)", origin)
		return false
	},
}

/* ---------------------------------------------------------------- client */

type client struct {
	hub  *hub
	conn *websocket.Conn
	send chan []byte
	pid  string
	name string
	ip   string
}

func (c *client) push(v any) {
	b, err := json.Marshal(v)
	if err != nil {
		return
	}
	select {
	case c.send <- b:
	default: // slow client: drop rather than block the hub
	}
}

func (c *client) writePump() {
	ticker := time.NewTicker(25 * time.Second)
	defer func() {
		ticker.Stop()
		c.conn.Close()
	}()
	for {
		select {
		case msg, ok := <-c.send:
			if !ok {
				_ = c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}
		case <-ticker.C:
			if err := c.conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(5*time.Second)); err != nil {
				return
			}
		}
	}
}

func (c *client) readPump() {
	defer func() {
		c.hub.disconnect(c)
		c.conn.Close()
	}()
	c.conn.SetReadLimit(4096)
	_ = c.conn.SetReadDeadline(time.Now().Add(75 * time.Second))
	c.conn.SetPongHandler(func(string) error {
		return c.conn.SetReadDeadline(time.Now().Add(75 * time.Second))
	})
	for {
		_, data, err := c.conn.ReadMessage()
		if err != nil {
			return
		}
		_ = c.conn.SetReadDeadline(time.Now().Add(75 * time.Second))
		var msg inMsg
		if err := json.Unmarshal(data, &msg); err != nil {
			continue
		}
		c.hub.handle(c, &msg)
	}
}

type inMsg struct {
	T           string `json:"t"`
	PID         string `json:"pid"`
	Name        string `json:"name"`
	To          string `json:"to"`
	ChallengeID string `json:"challengeId"`
	Accept      bool   `json:"accept"`
	MatchID     string `json:"matchId"`
	Index       int    `json:"index"`
	Choice      int    `json:"choice"`
}

/* ------------------------------------------------------------------ hub */

type hub struct {
	mu         sync.Mutex
	store      *Store
	bank       *Bank
	rnd        *mrand.Rand
	conns      map[*client]struct{}            // every open socket
	byPid      map[string]map[*client]struct{} // pid → its sockets (one player may have several tabs)
	connsByIP  map[string]int                  // open sockets per address
	challTimes map[string][]time.Time          // recent challenge sends per player
	challenges map[string]*challenge
	byTarget   map[string]string // target pid → pending challenge id
	matches    map[string]*match
	matchOf    map[string]*match // pid → active match
}

type challenge struct {
	ID    string
	From  string
	To    string
	Timer *time.Timer
}

type match struct {
	ID        string
	Players   [2]string
	Names     [2]string
	Questions []Question
	Index     int
	Scores    [2]int
	Correct   [2]int
	Answered  [2]int
	Choices   [2][]int
	Times     [2][]int64
	answered  [2]bool
	resolved  bool
	done      bool
	qStart    time.Time
	qTimer    *time.Timer
	nextTimer *time.Timer
	grace     [2]*time.Timer
	connected [2]bool
}

func (m *match) idx(pid string) int {
	switch pid {
	case m.Players[0]:
		return 0
	case m.Players[1]:
		return 1
	}
	return -1
}

func (m *match) totalTime(i int) int64 {
	var t int64
	for _, ms := range m.Times[i] {
		if ms <= 0 {
			ms = questionTime.Milliseconds()
		}
		t += ms
	}
	return t
}

func NewHub(store *Store, bank *Bank) *hub {
	return &hub{
		store:      store,
		bank:       bank,
		rnd:        mrand.New(mrand.NewSource(time.Now().UnixNano())),
		conns:      map[*client]struct{}{},
		byPid:      map[string]map[*client]struct{}{},
		connsByIP:  map[string]int{},
		challTimes: map[string][]time.Time{},
		challenges: map[string]*challenge{},
		byTarget:   map[string]string{},
		matches:    map[string]*match{},
		matchOf:    map[string]*match{},
	}
}

/* -------------------------------------------------------------- helpers */

func newID() string {
	b := make([]byte, 8)
	if _, err := crand.Read(b); err != nil {
		return time.Now().Format("150405.000000")
	}
	return hex.EncodeToString(b)
}

func sanitizeID(s string) string {
	s = strings.TrimSpace(s)
	if len(s) < 6 || len(s) > 64 {
		return ""
	}
	for _, r := range s {
		if !(unicode.IsLetter(r) || unicode.IsDigit(r) || r == '-' || r == '_') {
			return ""
		}
	}
	return s
}

func sanitizeName(s string) string {
	s = strings.Map(func(r rune) rune {
		if r == '<' || r == '>' || r == '&' || r == '"' || r == '\'' || unicode.IsControl(r) {
			return -1
		}
		return r
	}, s)
	s = strings.Join(strings.Fields(s), " ")
	if rs := []rune(s); len(rs) > maxNameLen {
		s = string(rs[:maxNameLen])
	}
	return strings.TrimSpace(s)
}

func defaultName(id string) string {
	if len(id) >= 3 {
		return "Player " + strings.ToUpper(id[len(id)-3:])
	}
	return "Player"
}

func errorMsg(msg string) map[string]any {
	return map[string]any{"t": "error", "message": msg}
}

// --- connection bookkeeping (a player may be connected from several tabs) ---

func (h *hub) addConnLocked(c *client) {
	h.conns[c] = struct{}{}
	if h.byPid[c.pid] == nil {
		h.byPid[c.pid] = map[*client]struct{}{}
	}
	h.byPid[c.pid][c] = struct{}{}
}

func (h *hub) removeConnLocked(c *client) {
	delete(h.conns, c)
	if set, ok := h.byPid[c.pid]; ok {
		delete(set, c)
		if len(set) == 0 {
			delete(h.byPid, c.pid)
		}
	}
}

func (h *hub) isOnlineLocked(pid string) bool { return len(h.byPid[pid]) > 0 }

func (h *hub) connsLocked(pid string) []*client {
	set := h.byPid[pid]
	out := make([]*client, 0, len(set))
	for c := range set {
		out = append(out, c)
	}
	return out
}

func (h *hub) onlineCountLocked() int { return len(h.byPid) }

func (h *hub) pushConns(cs []*client, v any) {
	for _, c := range cs {
		c.push(v)
	}
}

func (h *hub) cardLocked(pid string, status string) map[string]any {
	p, _ := h.store.Get(pid)
	name := p.Name
	acc := 0
	if p.Answered > 0 {
		acc = int(float64(p.Correct)/float64(p.Answered)*100 + 0.5)
	}
	return map[string]any{
		"id": pid, "name": name, "points": p.Points, "wins": p.Wins,
		"losses": p.Losses, "draws": p.Draws, "accuracy": acc, "status": status,
	}
}

func (h *hub) statusLocked(pid string) string {
	if h.matchOf[pid] != nil {
		return "in_match"
	}
	return "idle"
}

func (h *hub) onlineLocked() []map[string]any {
	out := make([]map[string]any, 0, h.onlineCountLocked())
	for pid := range h.byPid {
		out = append(out, h.cardLocked(pid, h.statusLocked(pid)))
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i]["points"].(int) != out[j]["points"].(int) {
			return out[i]["points"].(int) > out[j]["points"].(int)
		}
		return out[i]["name"].(string) < out[j]["name"].(string)
	})
	return out
}

func (h *hub) allClientsLocked() []*client {
	out := make([]*client, 0, len(h.conns))
	for c := range h.conns {
		out = append(out, c)
	}
	return out
}

func (h *hub) broadcast(msg any) {
	h.mu.Lock()
	cs := h.allClientsLocked()
	h.mu.Unlock()
	for _, c := range cs {
		c.push(msg)
	}
}

func (h *hub) broadcastPresence() {
	h.mu.Lock()
	online := h.onlineLocked()
	h.mu.Unlock()
	msg := map[string]any{"t": "presence", "online": online}
	h.broadcast(msg)
}

func (h *hub) leaderboardPayloadLocked() map[string]any {
	return map[string]any{
		"t":       "leaderboard",
		"players": h.store.Leaderboard(leaderboardCap),
		"recent":  h.store.Recent(),
		"online":  h.onlineCountLocked(),
	}
}

func (h *hub) broadcastLeaderboard() {
	h.mu.Lock()
	msg := h.leaderboardPayloadLocked()
	h.mu.Unlock()
	h.broadcast(msg)
}

/* ------------------------------------------------------------- HTTP API */

func (h *hub) HandleLeaderboard(w http.ResponseWriter, r *http.Request) {
	h.mu.Lock()
	online := h.onlineCountLocked()
	h.mu.Unlock()
	writeJSON(w, map[string]any{
		"players": h.store.Leaderboard(leaderboardCap),
		"recent":  h.store.Recent(),
		"online":  online,
	})
}

func (h *hub) HandleStats(w http.ResponseWriter, r *http.Request) {
	h.mu.Lock()
	online := h.onlineCountLocked()
	live := len(h.matches)
	h.mu.Unlock()
	writeJSON(w, map[string]any{
		"players":   h.store.Count(),
		"online":    online,
		"matches":   live,
		"questions": h.bank.Size(),
	})
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(v)
}

func (h *hub) reserveSlot(ip string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.conns) >= maxTotalConns || h.connsByIP[ip] >= maxConnsPerIP {
		return false
	}
	h.connsByIP[ip]++
	return true
}

func (h *hub) releaseSlot(ip string) {
	h.mu.Lock()
	if h.connsByIP[ip] > 0 {
		h.connsByIP[ip]--
		if h.connsByIP[ip] == 0 {
			delete(h.connsByIP, ip)
		}
	}
	h.mu.Unlock()
}

func (h *hub) HandleWS(w http.ResponseWriter, r *http.Request) {
	ip := clientIP(r)
	if !h.reserveSlot(ip) {
		http.Error(w, "Too many connections from this address — try again in a moment.", http.StatusTooManyRequests)
		return
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		h.releaseSlot(ip)
		return
	}
	c := &client{hub: h, conn: conn, send: make(chan []byte, 64), ip: ip}
	go c.writePump()
	c.readPump()
	h.releaseSlot(ip)
}

/* ------------------------------------------------------------- dispatch */

func (h *hub) handle(c *client, msg *inMsg) {
	switch msg.T {
	case "hello":
		h.hello(c, msg.PID, msg.Name)
	case "rename":
		h.rename(c, msg.Name)
	case "challenge":
		h.cmdChallenge(c, msg.To)
	case "challenge_response":
		h.cmdChallengeResponse(c, msg.ChallengeID, msg.Accept)
	case "cancel_challenge":
		h.cmdCancelChallenge(c, msg.ChallengeID)
	case "answer":
		h.cmdAnswer(c, msg.MatchID, msg.Index, msg.Choice)
	case "leave_match":
		h.cmdLeave(c, msg.MatchID)
	case "ping":
		c.push(map[string]any{"t": "pong"})
	}
}

func (h *hub) hello(c *client, rawPID, rawName string) {
	pid := sanitizeID(rawPID)
	if pid == "" {
		c.push(errorMsg("Invalid player id."))
		return
	}
	name := sanitizeName(rawName)

	h.mu.Lock()
	c.pid = pid
	c.name = name
	h.addConnLocked(c)

	p := h.store.Ensure(pid, name)
	c.name = p.Name

	m := h.matchOf[pid]
	if m != nil && !m.done {
		if i := m.idx(pid); i >= 0 {
			if m.grace[i] != nil {
				m.grace[i].Stop()
				m.grace[i] = nil
			}
			m.connected[i] = true
		}
	}

	online := h.onlineLocked()
	lbMsg := h.leaderboardPayloadLocked()
	you := h.cardLocked(pid, h.statusLocked(pid))
	recent := h.store.Recent()
	h.mu.Unlock()

	c.push(map[string]any{
		"t":           "welcome",
		"you":         you,
		"online":      online,
		"leaderboard": lbMsg["players"],
		"recent":      recent,
		"config": map[string]any{
			"questions":      matchQuestions,
			"seconds":        int(questionTime / time.Second),
			"startDelayMs":   startDelay.Milliseconds(),
			"resultPauseMs":  resultPause.Milliseconds(),
			"reconnectGrace": int(reconnectGrace / time.Second),
		},
	})

	if m != nil && !m.done {
		h.sendResume(c, m)
	}

	h.broadcastPresence()
	h.broadcastLeaderboard()
}

func (h *hub) sendResume(c *client, m *match) {
	h.mu.Lock()
	i := m.idx(c.pid)
	if i < 0 || m.done {
		h.mu.Unlock()
		return
	}
	o := 1 - i
	state := map[string]any{
		"t":        "match_resume",
		"matchId":  m.ID,
		"index":    m.Index,
		"total":    len(m.Questions),
		"scores":   map[string]any{"you": m.Scores[i], "opp": m.Scores[o]},
		"opponent": map[string]any{"id": m.Players[o], "name": m.Names[o]},
		"waiting":  !m.connected[o],
	}
	if !m.resolved && m.Index < len(m.Questions) {
		q := m.Questions[m.Index]
		left := questionTime - time.Since(m.qStart)
		if left < 0 {
			left = 0
		}
		state["question"] = map[string]any{
			"index": m.Index, "total": len(m.Questions), "kind": q.Kind,
			"prompt": q.Prompt, "options": q.Options, "msLeft": left.Milliseconds(),
		}
		if m.answered[i] {
			state["alreadyAnswered"] = true
		}
	}
	h.mu.Unlock()
	c.push(state)
}

func (h *hub) rename(c *client, rawName string) {
	if c.pid == "" {
		return
	}
	name := sanitizeName(rawName)
	if name == "" {
		c.push(errorMsg("Pick a name with at least one letter."))
		return
	}
	p := h.store.Rename(c.pid, name)
	h.mu.Lock()
	c.name = p.Name
	h.mu.Unlock()
	h.broadcastPresence()
	h.broadcastLeaderboard()
}

/* ----------------------------------------------------------- challenges */

func (h *hub) cmdChallenge(c *client, to string) {
	if c.pid == "" {
		return
	}
	h.mu.Lock()
	if !h.isOnlineLocked(to) || to == c.pid {
		h.mu.Unlock()
		c.push(errorMsg("That player is no longer online."))
		return
	}
	if h.matchOf[c.pid] != nil || h.matchOf[to] != nil {
		h.mu.Unlock()
		c.push(errorMsg("One of you is already in a match."))
		return
	}
	if !h.allowChallengeLocked(c.pid) {
		h.mu.Unlock()
		c.push(errorMsg("Slow down — too many challenges in a row."))
		return
	}
	if oldID, ok := h.byTarget[to]; ok {
		h.cancelChallengeLocked(oldID, "replaced")
	}
	id := newID()
	ch := &challenge{ID: id, From: c.pid, To: to}
	h.challenges[id] = ch
	h.byTarget[to] = id
	ch.Timer = time.AfterFunc(challengeTTL, func() { h.expireChallenge(id) })

	fromCard := h.cardLocked(c.pid, "idle")
	toCard := h.cardLocked(to, "idle")
	targets := h.connsLocked(to)
	h.mu.Unlock()

	h.pushConns(targets, map[string]any{
		"t": "challenge", "challengeId": id, "from": fromCard,
		"total": matchQuestions, "seconds": int(challengeTTL / time.Second),
	})
	c.push(map[string]any{"t": "challenge_sent", "challengeId": id, "to": toCard})
}

// allowChallengeLocked rate-limits challenge sends: 5 per 15 seconds per player.
func (h *hub) allowChallengeLocked(pid string) bool {
	now := time.Now()
	ts := h.challTimes[pid]
	cut := 0
	for cut < len(ts) && now.Sub(ts[cut]) > 15*time.Second {
		cut++
	}
	ts = append(ts[cut:], now)
	h.challTimes[pid] = ts
	return len(ts) <= 5
}

func (h *hub) cancelChallengeLocked(id, reason string) {
	ch, ok := h.challenges[id]
	if !ok {
		return
	}
	delete(h.challenges, id)
	if h.byTarget[ch.To] == id {
		delete(h.byTarget, ch.To)
	}
	if ch.Timer != nil {
		ch.Timer.Stop()
	}
	h.pushConns(h.connsLocked(ch.From), map[string]any{"t": "challenge_closed", "challengeId": id, "reason": reason})
	h.pushConns(h.connsLocked(ch.To), map[string]any{"t": "challenge_closed", "challengeId": id, "reason": reason})
}

func (h *hub) cmdCancelChallenge(c *client, id string) {
	h.mu.Lock()
	ch, ok := h.challenges[id]
	if ok && ch.From == c.pid {
		h.cancelChallengeLocked(id, "cancelled")
	}
	h.mu.Unlock()
}

func (h *hub) expireChallenge(id string) {
	h.mu.Lock()
	h.cancelChallengeLocked(id, "expired")
	h.mu.Unlock()
}

func (h *hub) cmdChallengeResponse(c *client, id string, accept bool) {
	h.mu.Lock()
	ch, ok := h.challenges[id]
	if !ok || ch.To != c.pid {
		h.mu.Unlock()
		return
	}
	delete(h.challenges, id)
	if h.byTarget[ch.To] == id {
		delete(h.byTarget, ch.To)
	}
	if ch.Timer != nil {
		ch.Timer.Stop()
	}
	fromConns := h.connsLocked(ch.From)
	toConns := h.connsLocked(ch.To)

	if !accept {
		fromName := h.cardLocked(c.pid, "idle")["name"]
		h.mu.Unlock()
		h.pushConns(fromConns, map[string]any{"t": "challenge_declined", "by": map[string]any{"id": c.pid, "name": fromName}})
		return
	}
	if len(fromConns) == 0 || len(toConns) == 0 || h.matchOf[ch.From] != nil || h.matchOf[ch.To] != nil {
		h.mu.Unlock()
		c.push(errorMsg("Could not start the match — someone left or is already playing."))
		return
	}
	m := h.newMatchLocked(ch.From, ch.To)

	youA := h.cardLocked(m.Players[0], "in_match")
	youB := h.cardLocked(m.Players[1], "in_match")
	h.mu.Unlock()

	h.pushConns(fromConns, map[string]any{
		"t": "match_start", "matchId": m.ID, "total": len(m.Questions),
		"you": youA, "opponent": youB, "startsInMs": startDelay.Milliseconds(),
	})
	h.pushConns(toConns, map[string]any{
		"t": "match_start", "matchId": m.ID, "total": len(m.Questions),
		"you": youB, "opponent": youA, "startsInMs": startDelay.Milliseconds(),
	})
	h.broadcastPresence()

	id2 := m.ID
	time.AfterFunc(startDelay, func() { h.beginQuestion(id2, 0) })
}

func (h *hub) newMatchLocked(a, b string) *match {
	qs := h.bank.Pick(matchQuestions, h.rnd)
	m := &match{
		ID:        newID(),
		Players:   [2]string{a, b},
		Questions: qs,
		connected: [2]bool{true, true},
	}
	pa, _ := h.store.Get(a)
	pb, _ := h.store.Get(b)
	m.Names = [2]string{pa.Name, pb.Name}
	for i := 0; i < 2; i++ {
		m.Choices[i] = make([]int, len(qs))
		m.Times[i] = make([]int64, len(qs))
		for j := range qs {
			m.Choices[i][j] = -1
		}
	}
	h.matches[m.ID] = m
	h.matchOf[a] = m
	h.matchOf[b] = m
	return m
}

/* --------------------------------------------------------------- match */

func (h *hub) matchClientsLocked(m *match) [2][]*client {
	var out [2][]*client
	for i := 0; i < 2; i++ {
		out[i] = h.connsLocked(m.Players[i])
	}
	return out
}

func (h *hub) beginQuestion(matchID string, index int) {
	h.mu.Lock()
	m := h.matches[matchID]
	if m == nil || m.done || index >= len(m.Questions) {
		h.mu.Unlock()
		return
	}
	m.Index = index
	m.resolved = false
	m.answered = [2]bool{}
	m.qStart = time.Now()
	q := m.Questions[index]
	m.qTimer = time.AfterFunc(questionTime, func() { h.resolveQuestion(matchID, true) })
	cs := h.matchClientsLocked(m)
	payload := map[string]any{
		"matchId": m.ID, "index": index, "total": len(m.Questions),
		"kind": q.Kind, "prompt": q.Prompt, "options": q.Options,
		"msLeft": questionTime.Milliseconds(),
	}
	h.mu.Unlock()

	for i := 0; i < 2; i++ {
		msg := map[string]any{"t": "question", "opponentName": m.Names[1-i],
			"scores": map[string]any{"you": m.Scores[i], "opp": m.Scores[1-i]}}
		for k, v := range payload {
			msg[k] = v
		}
		h.pushConns(cs[i], msg)
	}
}

func (h *hub) cmdAnswer(c *client, matchID string, index, choice int) {
	h.mu.Lock()
	m := h.matches[matchID]
	if m == nil || m.done || m.resolved || index != m.Index {
		h.mu.Unlock()
		return
	}
	i := m.idx(c.pid)
	if i < 0 || m.answered[i] {
		h.mu.Unlock()
		return
	}
	q := m.Questions[m.Index]
	if choice < 0 || choice >= len(q.Options) {
		h.mu.Unlock()
		return
	}
	m.answered[i] = true
	m.Choices[i][m.Index] = choice
	ms := time.Since(m.qStart).Milliseconds()
	if ms < 0 {
		ms = 0
	}
	if ms > questionTime.Milliseconds() {
		ms = questionTime.Milliseconds()
	}
	m.Times[i][m.Index] = ms
	both := m.answered[0] && m.answered[1]
	cs := h.matchClientsLocked(m)
	h.mu.Unlock()

	h.pushConns(cs[i], map[string]any{"t": "answer_ack", "index": index, "choice": choice, "ms": ms})
	h.pushConns(cs[1-i], map[string]any{"t": "opp_progress", "index": index})
	if both {
		h.resolveQuestion(matchID, false)
	}
}

func (h *hub) resolveQuestion(matchID string, timedOut bool) {
	h.mu.Lock()
	m := h.matches[matchID]
	if m == nil || m.done || m.resolved {
		h.mu.Unlock()
		return
	}
	m.resolved = true
	if m.qTimer != nil {
		m.qTimer.Stop()
		m.qTimer = nil
	}
	idx := m.Index
	q := m.Questions[idx]
	for i := 0; i < 2; i++ {
		if m.Choices[i][idx] < 0 {
			m.Choices[i][idx] = -1
			m.Times[i][idx] = questionTime.Milliseconds()
		}
		m.Answered[i]++
		if m.Choices[i][idx] == q.Answer {
			m.Correct[i]++
			m.Scores[i]++
		}
	}
	last := idx == len(m.Questions)-1
	cs := h.matchClientsLocked(m)
	scores := [2]int{m.Scores[0], m.Scores[1]}
	choices := [2]int{m.Choices[0][idx], m.Choices[1][idx]}
	times := [2]int64{m.Times[0][idx], m.Times[1][idx]}
	oppNames := [2]string{m.Names[1], m.Names[0]}
	oppIDs := [2]string{m.Players[1], m.Players[0]}
	h.mu.Unlock()

	for i := 0; i < 2; i++ {
		h.pushConns(cs[i], map[string]any{
			"t": "question_result", "matchId": matchID, "index": idx, "correct": q.Answer,
			"you":      map[string]any{"choice": choices[i], "correct": choices[i] == q.Answer, "ms": times[i]},
			"opp":      map[string]any{"choice": choices[1-i], "correct": choices[1-i] == q.Answer, "ms": times[1-i], "name": oppNames[i], "id": oppIDs[i]},
			"scores":   map[string]any{"you": scores[i], "opp": scores[1-i]},
			"last":     last,
			"explain":  q.Explain,
			"nextInMs": resultPause.Milliseconds(),
		})
	}

	if last {
		time.AfterFunc(resultPause, func() { h.finishMatch(matchID, -1, "completed") })
	} else {
		time.AfterFunc(resultPause, func() { h.beginQuestion(matchID, idx+1) })
	}
}

func (h *hub) cmdLeave(c *client, matchID string) {
	h.mu.Lock()
	m := h.matches[matchID]
	if m == nil || m.done {
		h.mu.Unlock()
		return
	}
	i := m.idx(c.pid)
	h.mu.Unlock()
	if i >= 0 {
		h.finishMatch(matchID, 1-i, "forfeit")
	}
}

func (h *hub) forfeit(matchID string, who int) {
	h.mu.Lock()
	m := h.matches[matchID]
	if m == nil || m.done || m.connected[who] {
		h.mu.Unlock()
		return
	}
	otherConnected := m.connected[1-who]
	h.mu.Unlock()
	if otherConnected {
		h.finishMatch(matchID, 1-who, "forfeit")
	} else {
		h.finishMatch(matchID, -1, "abandoned")
	}
}

func (h *hub) finishMatch(matchID string, forcedWinner int, reason string) {
	h.mu.Lock()
	m := h.matches[matchID]
	if m == nil || m.done {
		h.mu.Unlock()
		return
	}
	m.done = true
	if m.qTimer != nil {
		m.qTimer.Stop()
	}
	if m.nextTimer != nil {
		m.nextTimer.Stop()
	}
	for i := 0; i < 2; i++ {
		if m.grace[i] != nil {
			m.grace[i].Stop()
		}
	}

	winner := forcedWinner
	if winner < 0 && reason == "completed" {
		switch {
		case m.Scores[0] > m.Scores[1]:
			winner = 0
		case m.Scores[1] > m.Scores[0]:
			winner = 1
		default:
			t0, t1 := m.totalTime(0), m.totalTime(1)
			if t0 < t1 {
				winner = 0
			} else if t1 < t0 {
				winner = 1
			}
		}
	}
	if reason == "abandoned" {
		winner = -1
	}

	res := MatchResult{
		A: m.Players[0], B: m.Players[1],
		AScore: m.Scores[0], BScore: m.Scores[1],
		ACorrect: m.Correct[0], BCorrect: m.Correct[1],
		AAnswered: m.Answered[0], BAnswer: m.Answered[1],
		Reason: reason,
	}
	switch winner {
	case 0:
		res.Winner = m.Players[0]
	case 1:
		res.Winner = m.Players[1]
	}
	h.store.RecordMatch(res)

	pa, _ := h.store.Get(m.Players[0])
	pb, _ := h.store.Get(m.Players[1])

	delete(h.matches, matchID)
	delete(h.matchOf, m.Players[0])
	delete(h.matchOf, m.Players[1])
	cs := h.matchClientsLocked(m)
	h.mu.Unlock()

	for i := 0; i < 2; i++ {
		result := "draw"
		if winner == i {
			result = "win"
		} else if winner == 1-i {
			result = "loss"
		}
		deltaYou, deltaOpp := 0, 0
		if result == "win" {
			deltaYou = 1
		} else if result == "loss" {
			deltaOpp = 1
		}
		youPts, oppPts := pa.Points, pb.Points
		if i == 1 {
			youPts, oppPts = pb.Points, pa.Points
		}
		h.pushConns(cs[i], map[string]any{
			"t": "match_end", "matchId": matchID, "result": result, "reason": reason,
			"scores": map[string]any{"you": m.Scores[i], "opp": m.Scores[1-i]},
			"you":    map[string]any{"name": m.Names[i], "points": youPts, "delta": deltaYou},
			"opp":    map[string]any{"name": m.Names[1-i], "points": oppPts, "delta": deltaOpp},
		})
	}

	h.broadcastPresence()
	h.broadcastLeaderboard()
}

/* ----------------------------------------------------------- disconnect */

func (h *hub) disconnect(c *client) {
	if c.pid == "" {
		return
	}
	h.mu.Lock()
	if _, ok := h.conns[c]; !ok {
		h.mu.Unlock()
		return
	}
	h.removeConnLocked(c)

	// another tab of the same player is still connected — stay online
	if h.isOnlineLocked(c.pid) {
		h.mu.Unlock()
		h.broadcastPresence()
		return
	}

	if m := h.matchOf[c.pid]; m != nil && !m.done {
		if i := m.idx(c.pid); i >= 0 {
			m.connected[i] = false
			id := m.ID
			if m.grace[i] != nil {
				m.grace[i].Stop()
			}
			m.grace[i] = time.AfterFunc(reconnectGrace, func() { h.forfeit(id, i) })
		}
	}
	if id, ok := h.byTarget[c.pid]; ok {
		h.cancelChallengeLocked(id, "offline")
	}
	for id, ch := range h.challenges {
		if ch.From == c.pid {
			h.cancelChallengeLocked(id, "offline")
		}
	}
	h.mu.Unlock()
	h.broadcastPresence()
}
