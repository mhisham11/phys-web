package main

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

/* ------------------------------------------------------------- config */

// maxAITokens is the hard ceiling for a single reply — a guard against
// runaway costs or a typo in .env, not a limit of any particular model.
const maxAITokens = 8000

type AIConfig struct {
	BaseURL   string
	Model     string
	APIKey    string
	MaxTokens int
}

// LoadAIConfig reads the environment. Any OpenAI-compatible
// /chat/completions endpoint works — supply AI_BASE_URL, AI_MODEL and
// AI_API_KEY; nothing is assumed about the provider.
func LoadAIConfig() AIConfig {
	cfg := AIConfig{
		BaseURL:   strings.TrimRight(strings.TrimSpace(os.Getenv("AI_BASE_URL")), "/"),
		Model:     strings.TrimSpace(os.Getenv("AI_MODEL")),
		APIKey:    strings.TrimSpace(os.Getenv("AI_API_KEY")),
		MaxTokens: 800,
	}
	if v := strings.TrimSpace(os.Getenv("AI_MAX_TOKENS")); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			if n > maxAITokens {
				n = maxAITokens
			}
			cfg.MaxTokens = n
		}
	}
	return cfg
}

func (c AIConfig) Enabled() bool { return c.APIKey != "" && c.BaseURL != "" && c.Model != "" }

/* -------------------------------------------------------- formula docs */

//go:embed formuladocs.json
var formulaDocsJSON []byte

type FormulaDoc struct {
	Name    string   `json:"name"`
	Section string   `json:"section"`
	Level   string   `json:"level"`
	Formula string   `json:"formula"`
	Desc    string   `json:"desc"`
	Use     string   `json:"use"`
	Symbols []string `json:"symbols"`
	Forms   []string `json:"forms"`
	Example string   `json:"example"`
	Tip     string   `json:"tip"`
}

func loadFormulaDocs() map[string]FormulaDoc {
	var docs map[string]FormulaDoc
	if err := json.Unmarshal(formulaDocsJSON, &docs); err != nil {
		log.Printf("ai: could not load formuladocs.json: %v", err)
		return map[string]FormulaDoc{}
	}
	return docs
}

/* --------------------------------------------------------- system text */

const tutorPrompt = `You are "Lab", the study assistant built into Formula Lab — a revision site for Cambridge IGCSE Physics 0625.

Who you are talking to: a 14–16 year old IGCSE student, usually revising on a phone, sometimes confused or in a hurry.

How you answer:
- Explain clearly and briefly, in the language of the 0625 syllabus.
- Give the shortest correct explanation first, then one concrete example or analogy only if it helps.
- For exam-style questions, show the method step by step and let the student finish the arithmetic unless they ask for the answer.
- Use the site's notation and units: v = s / t, ΔE = m c Δθ, and units in square brackets like [m/s]. Write maths in plain text with ×, ÷, Δ, and superscripts like m/s². Never use LaTeX.
- If the student has a formula card open (given below), refer to that formula and its rearrangements.
- If something is beyond 0625 (A Level), say so briefly, then answer at IGCSE level unless they insist.
- If the question is not about physics, school, or revision, steer back politely in one sentence.

Formatting rules:
- Under about 120 words unless the student asks for more depth.
- Plain sentences and short "-" lists only. No markdown headings, tables or code blocks.
- No emoji. No "Great question!" preamble. No closing filler.

Accuracy rules:
- Never invent definitions, constants or syllabus content. If unsure, say what the syllabus says and suggest checking with their teacher.
- Use g = 9.8 N/kg, c = 3.0 × 10⁸ m/s and the speed of sound in air ≈ 340 m/s.
- Be encouraging without being sugary.`

func (a *AI) systemFor(contextID string) string {
	doc, ok := a.docs[contextID]
	if !ok {
		return tutorPrompt
	}
	var b strings.Builder
	b.WriteString(tutorPrompt)
	b.WriteString("\n\nThe student currently has this formula card open on the site:\n")
	fmt.Fprintf(&b, "- Name: %s\n- Syllabus reference: %s (%s)\n- Formula: %s\n- Meaning: %s\n- Used for: %s\n",
		doc.Name, doc.Section, doc.Level, doc.Formula, doc.Desc, doc.Use)
	if len(doc.Symbols) > 0 {
		fmt.Fprintf(&b, "- Symbols: %s\n", strings.Join(doc.Symbols, "; "))
	}
	if len(doc.Forms) > 0 {
		fmt.Fprintf(&b, "- Rearranged forms: %s\n", strings.Join(doc.Forms, " | "))
	}
	if doc.Example != "" {
		fmt.Fprintf(&b, "- Worked example: %s\n", doc.Example)
	}
	if doc.Tip != "" {
		fmt.Fprintf(&b, "- Exam tip: %s\n", doc.Tip)
	}
	b.WriteString("Refer to it when it helps, but answer the question the student actually asked.")
	return b.String()
}

/* ---------------------------------------------------------------- tutor */

type AI struct {
	cfg    AIConfig
	store  *Store
	docs   map[string]FormulaDoc
	client *http.Client

	mu       sync.Mutex
	recent   map[string][]time.Time
	byIP     map[string][]time.Time
	global   []time.Time
	inflight map[string]bool
}

func NewAI(store *Store) *AI {
	return newAIWithConfig(LoadAIConfig(), store)
}

func newAIWithConfig(cfg AIConfig, store *Store) *AI {
	return &AI{
		cfg:      cfg,
		store:    store,
		docs:     loadFormulaDocs(),
		client:   &http.Client{Timeout: 60 * time.Second},
		recent:   map[string][]time.Time{},
		byIP:     map[string][]time.Time{},
		inflight: map[string]bool{},
	}
}

// rate limit: 30 messages per minute per player — generous, calls are cheap
const (
	aiWindow  = time.Minute
	aiMaxHits = 30
)

// allowIP caps one address at 20 chat messages per minute and the whole box at
// 240 per minute — generous for real use, useless for a runaway script.
func (a *AI) allowIP(ip string) bool {
	now := time.Now()
	a.mu.Lock()
	defer a.mu.Unlock()
	ts := a.byIP[ip]
	cut := 0
	for cut < len(ts) && now.Sub(ts[cut]) > aiWindow {
		cut++
	}
	ts = append(ts[cut:], now)
	a.byIP[ip] = ts
	return len(ts) <= 20
}

func (a *AI) allowGlobal() bool {
	now := time.Now()
	a.mu.Lock()
	defer a.mu.Unlock()
	cut := 0
	for cut < len(a.global) && now.Sub(a.global[cut]) > aiWindow {
		cut++
	}
	a.global = append(a.global[cut:], now)
	return len(a.global) <= 240
}

func (a *AI) allow(pid string) bool {
	now := time.Now()
	a.mu.Lock()
	defer a.mu.Unlock()
	hits := a.recent[pid]
	cut := 0
	for cut < len(hits) && now.Sub(hits[cut]) > aiWindow {
		cut++
	}
	hits = append(hits[cut:], now)
	a.recent[pid] = hits
	return len(hits) <= aiMaxHits
}

func (a *AI) lockRequest(pid string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.inflight[pid] {
		return false
	}
	a.inflight[pid] = true
	return true
}

func (a *AI) unlockRequest(pid string) {
	a.mu.Lock()
	delete(a.inflight, pid)
	a.mu.Unlock()
}

type chatTurn struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

/* ------------------------------------------------------------ handlers */

func (a *AI) HandleConfig(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, map[string]any{
		"enabled":   a.cfg.Enabled(),
		"model":     a.cfg.Model,
		"maxTokens": a.cfg.MaxTokens,
	})
}

func (a *AI) HandleHistory(w http.ResponseWriter, r *http.Request) {
	pid := sanitizeID(r.URL.Query().Get("pid"))
	if pid == "" {
		writeJSON(w, map[string]any{"messages": []ChatMessage{}})
		return
	}
	writeJSON(w, map[string]any{"messages": a.store.ChatHistory(pid)})
}

func (a *AI) HandleReset(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSONStatus(w, http.StatusMethodNotAllowed, map[string]any{"error": "method not allowed"})
		return
	}
	var req struct {
		PID string `json:"pid"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 2048)).Decode(&req)
	if pid := sanitizeID(req.PID); pid != "" {
		a.store.ClearChat(pid)
	}
	writeJSON(w, map[string]any{"ok": true})
}

func (a *AI) HandleChat(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSONStatus(w, http.StatusMethodNotAllowed, map[string]any{"error": "method not allowed"})
		return
	}
	if !a.cfg.Enabled() {
		writeJSONStatus(w, http.StatusServiceUnavailable, map[string]any{
			"error": "The assistant is not configured yet. Set AI_BASE_URL, AI_MODEL and AI_API_KEY in .env and restart the stack.",
		})
		return
	}
	var req struct {
		PID     string `json:"pid"`
		Message string `json:"message"`
		Context string `json:"context"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 16<<10)).Decode(&req); err != nil {
		writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "bad request"})
		return
	}
	pid := sanitizeID(req.PID)
	if pid == "" {
		writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "missing player id"})
		return
	}
	msg := strings.TrimSpace(req.Message)
	if msg == "" {
		writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "empty message"})
		return
	}
	if rs := []rune(msg); len(rs) > 800 {
		msg = string(rs[:800])
	}
	if !a.allow(pid) || !a.allowIP(clientIP(r)) || !a.allowGlobal() {
		writeJSONStatus(w, http.StatusTooManyRequests, map[string]any{"error": "Slow down a little — too many messages in a minute."})
		return
	}
	if !a.lockRequest(pid) {
		writeJSONStatus(w, http.StatusTooManyRequests, map[string]any{"error": "Still answering your last question…"})
		return
	}
	defer a.unlockRequest(pid)

	history := a.store.ChatHistory(pid)
	if len(history) > 14 {
		history = history[len(history)-14:]
	}

	turns := make([]chatTurn, 0, len(history)+2)
	turns = append(turns, chatTurn{Role: "system", Content: a.systemFor(req.Context)})
	for _, h := range history {
		turns = append(turns, chatTurn{Role: h.Role, Content: h.Content})
	}
	turns = append(turns, chatTurn{Role: "user", Content: msg})

	reply, err := a.complete(r.Context(), turns)
	if err != nil {
		log.Printf("ai: %v", err)
		writeJSONStatus(w, http.StatusBadGateway, map[string]any{
			"error": "The assistant could not answer just now. Try again in a moment.",
		})
		return
	}
	reply = strings.TrimSpace(reply)
	if reply == "" {
		writeJSONStatus(w, http.StatusBadGateway, map[string]any{"error": "The assistant returned an empty answer."})
		return
	}

	a.store.AppendChat(pid,
		ChatMessage{Role: "user", Content: msg},
		ChatMessage{Role: "assistant", Content: reply},
	)
	writeJSON(w, map[string]any{"reply": reply, "model": a.cfg.Model})
}

func (a *AI) complete(ctx context.Context, turns []chatTurn) (string, error) {
	body, err := json.Marshal(map[string]any{
		"model":       a.cfg.Model,
		"messages":    turns,
		"max_tokens":  a.cfg.MaxTokens,
		"temperature": 0.4,
	})
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(ctx, 55*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.cfg.BaseURL+"/chat/completions", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+a.cfg.APIKey)

	resp, err := a.client.Do(req)
	if err != nil {
		return "", fmt.Errorf("upstream unreachable: %w", err)
	}
	defer resp.Body.Close()
	payload, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("upstream status %d: %s", resp.StatusCode, truncate(string(payload), 240))
	}
	var out struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(payload, &out); err != nil {
		return "", fmt.Errorf("bad upstream json: %w", err)
	}
	if len(out.Choices) == 0 {
		return "", errors.New("upstream returned no choices")
	}
	return out.Choices[0].Message.Content, nil
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "…"
}

func writeJSONStatus(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
