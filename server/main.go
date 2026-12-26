package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"
)

func main() {
	addr := flag.String("addr", ":8080", "listen address")
	dataDir := flag.String("data", "./data", "directory for state.json")
	staticDir := flag.String("static", "", "optional directory of static files to serve (development only)")
	flag.Parse()

	store, err := OpenStore(filepath.Join(*dataDir, "state.json"))
	if err != nil {
		log.Fatalf("open store: %v", err)
	}
	bank, err := LoadQuiz()
	if err != nil {
		log.Fatalf("load quiz: %v", err)
	}
	h := NewHub(store, bank)
	ai := NewAI(store)

	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("/api/leaderboard", h.HandleLeaderboard)
	mux.HandleFunc("/api/stats", h.HandleStats)
	mux.HandleFunc("/api/ai/config", ai.HandleConfig)
	mux.HandleFunc("/api/ai/history", ai.HandleHistory)
	mux.HandleFunc("/api/ai/chat", ai.HandleChat)
	mux.HandleFunc("/api/ai/reset", ai.HandleReset)
	mux.HandleFunc("/ws", h.HandleWS)
	if *staticDir != "" {
		mux.Handle("/", http.FileServer(http.Dir(*staticDir)))
	}

	srv := &http.Server{
		Addr:              *addr,
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		aiState := "off"
		if ai.cfg.Enabled() {
			aiState = ai.cfg.Model
		}
		log.Printf("formula-lab server listening on %s · %d questions · ai %s · data %s", *addr, bank.Size(), aiState, filepath.Join(*dataDir, "state.json"))
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("listen: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}
