package main

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	mrand "math/rand"
)

// quizdata.json is generated from site/js/data.js by tools/gen_quiz.cjs.
//
//go:embed quizdata.json
var quizJSON []byte

type Question struct {
	ID      string   `json:"id"`
	Kind    string   `json:"kind"`
	Prompt  string   `json:"prompt"`
	Options []string `json:"options"`
	Answer  int      `json:"answer"`
	Explain string   `json:"explain"`
}

type Bank struct {
	questions []Question
}

func LoadQuiz() (*Bank, error) {
	var raw struct {
		Questions []Question `json:"questions"`
	}
	if err := json.Unmarshal(quizJSON, &raw); err != nil {
		return nil, fmt.Errorf("parse quizdata.json: %w", err)
	}
	for i, q := range raw.Questions {
		if len(q.Options) < 3 {
			return nil, fmt.Errorf("question %s has too few options", q.ID)
		}
		if q.Answer < 0 || q.Answer >= len(q.Options) {
			return nil, fmt.Errorf("question %s has bad answer index", q.ID)
		}
		if q.Prompt == "" {
			return nil, fmt.Errorf("question %d has no prompt", i)
		}
	}
	if len(raw.Questions) < 20 {
		return nil, errors.New("quiz bank is too small")
	}
	return &Bank{questions: raw.Questions}, nil
}

func (b *Bank) Size() int { return len(b.questions) }

// Pick returns n distinct questions with their options shuffled (and Answer
// re-indexed to match).
func (b *Bank) Pick(n int, rnd *mrand.Rand) []Question {
	if n > len(b.questions) {
		n = len(b.questions)
	}
	perm := rnd.Perm(len(b.questions))[:n]
	out := make([]Question, 0, n)
	for _, i := range perm {
		q := b.questions[i]
		opts := make([]string, len(q.Options))
		opPerm := rnd.Perm(len(q.Options))
		answer := 0
		for newIdx, oldIdx := range opPerm {
			opts[newIdx] = q.Options[oldIdx]
			if oldIdx == q.Answer {
				answer = newIdx
			}
		}
		q.Options = opts
		q.Answer = answer
		out = append(out, q)
	}
	return out
}
