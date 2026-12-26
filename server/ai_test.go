package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

type aiMock struct {
	mu       sync.Mutex
	requests []map[string]any
	reply    string
	status   int
}

func (m *aiMock) handler(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/chat/completions" {
		http.NotFound(w, r)
		return
	}
	if got := r.Header.Get("Authorization"); got != "Bearer test-key" {
		http.Error(w, "bad auth", http.StatusUnauthorized)
		return
	}
	var body map[string]any
	_ = json.NewDecoder(r.Body).Decode(&body)
	m.mu.Lock()
	m.requests = append(m.requests, body)
	status, reply := m.status, m.reply
	m.mu.Unlock()
	if status != 0 && status != 200 {
		http.Error(w, "upstream boom", status)
		return
	}
	if reply == "" {
		reply = "Because density is mass per unit volume."
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"choices": []map[string]any{
			{"message": map[string]any{"role": "assistant", "content": reply}},
		},
	})
}

func newTestAI(t *testing.T, mock *aiMock) (*AI, *Store) {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(mock.handler))
	t.Cleanup(srv.Close)
	store, err := OpenStore(filepath.Join(t.TempDir(), "state.json"))
	if err != nil {
		t.Fatal(err)
	}
	ai := newAIWithConfig(AIConfig{BaseURL: srv.URL, Model: "test-model", APIKey: "test-key", MaxTokens: 300}, store)
	return ai, store
}

func postChat(t *testing.T, ai *AI, payload map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	b, _ := json.Marshal(payload)
	req := httptest.NewRequest(http.MethodPost, "/api/ai/chat", bytes.NewReader(b))
	rec := httptest.NewRecorder()
	ai.HandleChat(rec, req)
	return rec
}

func TestAIChatGroundedAndPersistent(t *testing.T) {
	mock := &aiMock{}
	ai, store := newTestAI(t, mock)
	const pid = "student-000001"

	rec := postChat(t, ai, map[string]any{"pid": pid, "message": "Why is density mass over volume?", "context": "density"})
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body.String())
	}
	var out struct {
		Reply string `json:"reply"`
		Model string `json:"model"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(out.Reply, "density") {
		t.Fatalf("unexpected reply: %q", out.Reply)
	}
	if out.Model != "test-model" {
		t.Fatalf("model: %q", out.Model)
	}

	// the upstream request carries the system prompt + the density card context
	mock.mu.Lock()
	if len(mock.requests) != 1 {
		t.Fatalf("expected 1 upstream call, got %d", len(mock.requests))
	}
	first := mock.requests[0]
	mock.mu.Unlock()

	if first["model"] != "test-model" {
		t.Fatalf("model sent upstream: %v", first["model"])
	}
	if int(first["max_tokens"].(float64)) != 300 {
		t.Fatalf("max_tokens: %v", first["max_tokens"])
	}
	msgs := first["messages"].([]any)
	if len(msgs) != 2 {
		t.Fatalf("expected system+user, got %d messages", len(msgs))
	}
	sys := msgs[0].(map[string]any)["content"].(string)
	if !strings.Contains(sys, "IGCSE Physics 0625") || !strings.Contains(sys, "Name: Density") || !strings.Contains(sys, "ρ = m / V") {
		t.Fatalf("system prompt missing grounding:\n%s", sys)
	}
	if msgs[1].(map[string]any)["role"] != "user" {
		t.Fatalf("last message not the user turn")
	}

	// history was stored for this player
	hist := store.ChatHistory(pid)
	if len(hist) != 2 || hist[0].Role != "user" || hist[1].Role != "assistant" {
		t.Fatalf("history: %+v", hist)
	}

	// a second question carries the earlier turns
	rec2 := postChat(t, ai, map[string]any{"pid": pid, "message": "And what is the unit?"})
	if rec2.Code != http.StatusOK {
		t.Fatalf("second call status %d", rec2.Code)
	}
	mock.mu.Lock()
	second := mock.requests[1]
	mock.mu.Unlock()
	if got := len(second["messages"].([]any)); got != 4 {
		t.Fatalf("second call should send system + 2 history + user = 4, got %d", got)
	}

	// different player has an empty history
	if len(store.ChatHistory("student-000002")) != 0 {
		t.Fatal("history leaked between players")
	}

	// reset clears it
	reset := httptest.NewRequest(http.MethodPost, "/api/ai/reset", strings.NewReader(`{"pid":"student-000001"}`))
	rec3 := httptest.NewRecorder()
	ai.HandleReset(rec3, reset)
	if len(store.ChatHistory(pid)) != 0 {
		t.Fatal("reset did not clear history")
	}
}

func TestAIChatDisabledAndErrors(t *testing.T) {
	store, err := OpenStore(filepath.Join(t.TempDir(), "state.json"))
	if err != nil {
		t.Fatal(err)
	}

	// no API key → 503 with a helpful message, and no upstream call
	off := newAIWithConfig(AIConfig{BaseURL: "http://127.0.0.1:1", Model: "m", APIKey: ""}, store)
	rec := postChat(t, off, map[string]any{"pid": "student-000001", "message": "hi"})
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503, got %d", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), "AI_API_KEY") {
		t.Fatalf("expected configuration hint, got %s", rec.Body.String())
	}

	// upstream failure → 502, history untouched
	mock := &aiMock{status: 500}
	ai, _ := newTestAI(t, mock)
	rec = postChat(t, ai, map[string]any{"pid": "student-000001", "message": "hello"})
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("expected 502, got %d (%s)", rec.Code, rec.Body.String())
	}
	if len(store.ChatHistory("student-000001")) != 0 {
		t.Fatal("failed call should not be stored")
	}

	// bad input
	rec = postChat(t, ai, map[string]any{"pid": "x", "message": "hello"})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for bad pid, got %d", rec.Code)
	}
	rec = postChat(t, ai, map[string]any{"pid": "student-000001", "message": "   "})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for empty message, got %d", rec.Code)
	}
}

func TestAIRateLimit(t *testing.T) {
	mock := &aiMock{}
	ai, _ := newTestAI(t, mock)
	pid := "student-000001"
	last := 0
	for i := 0; i < aiMaxHits+1; i++ {
		last = postChat(t, ai, map[string]any{"pid": pid, "message": "again"}).Code
	}
	if last != http.StatusTooManyRequests {
		t.Fatalf("expected 429 after %d messages, got %d", aiMaxHits, last)
	}
}

func TestLoadAIConfigTokenCap(t *testing.T) {
	t.Setenv("AI_MAX_TOKENS", "6000")
	if got := LoadAIConfig().MaxTokens; got != 6000 {
		t.Fatalf("6000 should be accepted, got %d", got)
	}
	t.Setenv("AI_MAX_TOKENS", "999999")
	if got := LoadAIConfig().MaxTokens; got != maxAITokens {
		t.Fatalf("expected clamp to %d, got %d", maxAITokens, got)
	}
	t.Setenv("AI_MAX_TOKENS", "")
	if got := LoadAIConfig().MaxTokens; got != 800 {
		t.Fatalf("expected default 800, got %d", got)
	}
	t.Setenv("AI_MAX_TOKENS", "nonsense")
	if got := LoadAIConfig().MaxTokens; got != 800 {
		t.Fatalf("expected default on garbage, got %d", got)
	}
}

func TestAIRateLimitsPerIPAndGlobal(t *testing.T) {
	mock := &aiMock{}
	ai, _ := newTestAI(t, mock)

	for i := 0; i < 20; i++ {
		if !ai.allowIP("203.0.113.7") {
			t.Fatalf("IP blocked too early at %d", i+1)
		}
	}
	if ai.allowIP("203.0.113.7") {
		t.Fatal("21st message from one IP should be blocked")
	}
	if !ai.allowIP("198.51.100.9") {
		t.Fatal("a different IP must not be affected")
	}
	for i := 0; i < 240; i++ {
		if !ai.allowGlobal() {
			t.Fatalf("global cap hit too early at %d", i+1)
		}
	}
	if ai.allowGlobal() {
		t.Fatal("241st message in a minute should be blocked globally")
	}
}
