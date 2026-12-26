package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
)

// Player is the persistent record for one visitor (keyed by the random id
// the browser keeps in localStorage).
type Player struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Points    int       `json:"points"`
	Wins      int       `json:"wins"`
	Losses    int       `json:"losses"`
	Draws     int       `json:"draws"`
	Correct   int       `json:"correct"`
	Answered  int       `json:"answered"`
	Matches   int       `json:"matches"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// RecentMatch is one line of the public activity feed.
type RecentMatch struct {
	At          time.Time `json:"at"`
	WinnerID    string    `json:"winnerId,omitempty"`
	WinnerName  string    `json:"winnerName,omitempty"`
	LoserID     string    `json:"loserId,omitempty"`
	LoserName   string    `json:"loserName,omitempty"`
	WinnerScore int       `json:"winnerScore"`
	LoserScore  int       `json:"loserScore"`
	Draw        bool      `json:"draw"`
	Reason      string    `json:"reason"`
}

type State struct {
	Players map[string]*Player       `json:"players"`
	Recent  []RecentMatch            `json:"recent"`
	Chats   map[string][]ChatMessage `json:"chats,omitempty"`
}

// ChatMessage is one turn of a player's conversation with the AI tutor.
type ChatMessage struct {
	Role    string    `json:"role"` // "user" | "assistant"
	Content string    `json:"content"`
	At      time.Time `json:"at"`
}

// Store is a tiny mutex-guarded JSON store.
type Store struct {
	mu    sync.Mutex
	path  string
	state State
}

func OpenStore(path string) (*Store, error) {
	s := &Store{path: path, state: State{Players: map[string]*Player{}}}
	b, err := os.ReadFile(path)
	switch {
	case err == nil:
		if err := json.Unmarshal(b, &s.state); err != nil {
			return nil, err
		}
		if s.state.Players == nil {
			s.state.Players = map[string]*Player{}
		}
		if s.state.Chats == nil {
			s.state.Chats = map[string][]ChatMessage{}
		}
	case os.IsNotExist(err):
	default:
		return nil, err
	}
	return s, nil
}

func (s *Store) saveLocked() {
	if s.path == "" {
		return
	}
	if err := os.MkdirAll(filepath.Dir(s.path), 0o755); err != nil {
		return
	}
	b, err := json.MarshalIndent(s.state, "", "  ")
	if err != nil {
		return
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return
	}
	_ = os.Rename(tmp, s.path)
}

// Ensure returns the player for id, creating it if needed and applying a
// non-empty name. An existing player keeps their name when name == "".
func (s *Store) Ensure(id, name string) Player {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.state.Players[id]
	if !ok {
		p = &Player{ID: id}
		s.state.Players[id] = p
	}
	if name == "" {
		name = p.Name
	}
	if name == "" {
		name = defaultName(id)
	}
	changed := p.Name != name
	p.Name = name
	p.UpdatedAt = time.Now()
	if changed {
		s.saveLocked()
	}
	return *p
}

func (s *Store) Get(id string) (Player, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.state.Players[id]
	if !ok {
		return Player{}, false
	}
	return *p, true
}

func (s *Store) Rename(id, name string) Player {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.state.Players[id]
	if !ok {
		p = &Player{ID: id}
		s.state.Players[id] = p
	}
	if name == "" {
		name = defaultName(id)
	}
	p.Name = name
	p.UpdatedAt = time.Now()
	s.saveLocked()
	return *p
}

// MatchResult is what RecordMatch needs to update two players.
type MatchResult struct {
	A, B               string
	AScore, BScore     int
	ACorrect, BCorrect int
	AAnswered, BAnswer int
	Winner             string // player id, or "" for a draw
	Reason             string // completed | forfeit | abandoned
}

func (s *Store) RecordMatch(r MatchResult) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()

	a, ok := s.state.Players[r.A]
	if !ok {
		a = &Player{ID: r.A, Name: defaultName(r.A)}
		s.state.Players[r.A] = a
	}
	b, ok := s.state.Players[r.B]
	if !ok {
		b = &Player{ID: r.B, Name: defaultName(r.B)}
		s.state.Players[r.B] = b
	}

	a.Matches++
	b.Matches++
	a.Correct += r.ACorrect
	b.Correct += r.BCorrect
	a.Answered += r.AAnswered
	b.Answered += r.BAnswer
	a.UpdatedAt, b.UpdatedAt = now, now

	rec := RecentMatch{At: now, Reason: r.Reason}
	switch r.Winner {
	case r.A:
		a.Wins++
		a.Points++
		b.Losses++
		rec.WinnerID, rec.WinnerName = a.ID, a.Name
		rec.LoserID, rec.LoserName = b.ID, b.Name
		rec.WinnerScore, rec.LoserScore = r.AScore, r.BScore
	case r.B:
		b.Wins++
		b.Points++
		a.Losses++
		rec.WinnerID, rec.WinnerName = b.ID, b.Name
		rec.LoserID, rec.LoserName = a.ID, a.Name
		rec.WinnerScore, rec.LoserScore = r.BScore, r.AScore
	default:
		a.Draws++
		b.Draws++
		rec.Draw = true
		rec.WinnerName, rec.WinnerID = a.Name, a.ID
		rec.LoserName, rec.LoserID = b.Name, b.ID
		rec.WinnerScore, rec.LoserScore = r.AScore, r.BScore
	}

	s.state.Recent = append([]RecentMatch{rec}, s.state.Recent...)
	if len(s.state.Recent) > 24 {
		s.state.Recent = s.state.Recent[:24]
	}
	s.saveLocked()
}

func (s *Store) Recent() []RecentMatch {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]RecentMatch, len(s.state.Recent))
	copy(out, s.state.Recent)
	return out
}

// PlayerView is the public shape of a player (leaderboard rows, lobby cards).
type PlayerView struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Points   int    `json:"points"`
	Wins     int    `json:"wins"`
	Losses   int    `json:"losses"`
	Draws    int    `json:"draws"`
	Matches  int    `json:"matches"`
	Accuracy int    `json:"accuracy"` // percent
	Online   bool   `json:"online,omitempty"`
	Status   string `json:"status,omitempty"`
}

func viewOf(p Player) PlayerView {
	acc := 0
	if p.Answered > 0 {
		acc = int(float64(p.Correct)/float64(p.Answered)*100 + 0.5)
	}
	return PlayerView{
		ID: p.ID, Name: p.Name, Points: p.Points, Wins: p.Wins, Losses: p.Losses,
		Draws: p.Draws, Matches: p.Matches, Accuracy: acc,
	}
}

// Leaderboard returns players sorted by points, then wins, then accuracy.
func (s *Store) Leaderboard(limit int) []PlayerView {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]PlayerView, 0, len(s.state.Players))
	for _, p := range s.state.Players {
		if p.Matches == 0 && p.Points == 0 {
			continue // don't clutter the board with people who never played
		}
		out = append(out, viewOf(*p))
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Points != out[j].Points {
			return out[i].Points > out[j].Points
		}
		if out[i].Wins != out[j].Wins {
			return out[i].Wins > out[j].Wins
		}
		if out[i].Accuracy != out[j].Accuracy {
			return out[i].Accuracy > out[j].Accuracy
		}
		return out[i].Name < out[j].Name
	})
	if limit > 0 && len(out) > limit {
		out = out[:limit]
	}
	return out
}

func (s *Store) Count() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.state.Players)
}

/* ------------------------------------------------------- AI chat memory */

const (
	chatMaxTurns   = 24  // kept per player
	chatMaxPlayers = 200 // oldest conversations are dropped beyond this
	chatMaxAge     = 21 * 24 * time.Hour
)

func (s *Store) ChatHistory(pid string) []ChatMessage {
	s.mu.Lock()
	defer s.mu.Unlock()
	msgs := s.state.Chats[pid]
	if len(msgs) == 0 {
		return []ChatMessage{}
	}
	out := make([]ChatMessage, len(msgs))
	copy(out, msgs)
	return out
}

func (s *Store) AppendChat(pid string, msgs ...ChatMessage) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.state.Chats == nil {
		s.state.Chats = map[string][]ChatMessage{}
	}
	now := time.Now()
	for i := range msgs {
		msgs[i].At = now
	}
	all := append(s.state.Chats[pid], msgs...)
	if len(all) > chatMaxTurns {
		all = all[len(all)-chatMaxTurns:]
	}
	s.state.Chats[pid] = all
	s.pruneChatsLocked(now)
	s.saveLocked()
}

func (s *Store) ClearChat(pid string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.state.Chats, pid)
	s.saveLocked()
}

func (s *Store) pruneChatsLocked(now time.Time) {
	for pid, msgs := range s.state.Chats {
		if len(msgs) == 0 || now.Sub(msgs[len(msgs)-1].At) > chatMaxAge {
			delete(s.state.Chats, pid)
		}
	}
	if len(s.state.Chats) <= chatMaxPlayers {
		return
	}
	type kv struct {
		pid string
		at  time.Time
	}
	all := make([]kv, 0, len(s.state.Chats))
	for pid, msgs := range s.state.Chats {
		var at time.Time
		if len(msgs) > 0 {
			at = msgs[len(msgs)-1].At
		}
		all = append(all, kv{pid, at})
	}
	sort.Slice(all, func(i, j int) bool { return all[i].at.Before(all[j].at) })
	for i := 0; i < len(all)-chatMaxPlayers; i++ {
		delete(s.state.Chats, all[i].pid)
	}
}
