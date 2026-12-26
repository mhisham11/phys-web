# Formula Lab — Cambridge IGCSE Physics 0625

Every formula in the IGCSE Physics 0625 syllabus, in a fast dark-mode site: clickable formula
pyramids, rearrangements, worked examples, flashcards, a quiz, a **live 1-v-1 quiz duel with a
leaderboard**, and an **AI study assistant**.

No build step on the front end, no CDN, no trackers: plain HTML/CSS/JS served by `nginx:alpine`,
with a small Go service for the live game and the AI proxy.

> **Self-hosted only.** This repository is not a public deployment — nothing is running for you at a
> URL. Run it on your own machine or server with Docker Compose (below).
>
> **Made by Hisham, built with DeepSeek latest.** The whole project — code, content, design and tests — was
> written with DeepSeek's latest model.

---

## What's in it

| Area | What it does |
| --- | --- |
| **Formulas** | 57 entries across Topics 1–6 + maths/practical skills. Each card: typeset formula, what it's for, a short description, symbol table with units, rearrangements, a worked example and an exam tip. Filter by topic or level (Core / Extended / Derived / Legacy / Beyond 0625), star cards, search (`/` or `Ctrl/⌘ K`), `R` for a random formula, deep links `#/f/<id>`, and a **Blur answers** mode for on-page self-testing. |
| **Pyramids** | 19 interactive formula triangles — click a part to see the rearranged formula, in symbols and words. Keyboard accessible. |
| **Study** | Flashcards with self-grading: name → formula, formula → name, or mixed. Decks for all, a topic, starred, or "needs work". Progress stored in the browser. |
| **Quiz** | Generated multiple-choice and numerical questions written the way 0625 papers write them: name → formula, rearranging, **which rearrangement is not equivalent**, unit algebra, symbols — every wrong option is a near-miss of the right one (a flipped fraction, ÷ where the formula multiplies, a dropped square, the same letter meaning something else in another equation), plus 19 calculation generators with tolerance-checked answers and working. |
| **Live** | See who else is on the site right now, challenge them, and play a 5-question head-to-head match. Same questions for both players, 20 s per question, most correct wins **+1 point**; a tie goes to whoever answered faster. Live score, per-question results, final score, review list, **leaderboard** and recent-match feed. |
| **Ask (AI)** | A slide-in tutor drawer backed by any OpenAI-compatible chat model you configure (base URL + model id + key). It knows which formula card you opened — ask "why is density mass over volume?", get an exam question, or ask for a rearrangement. Optional: leave the key empty and the site works without it. |
| **Toolkit** | Constants, two-way unit converter, prefix multipliers, pyramid explainer, level legend, exam-room habits. |
| **Print** | A print stylesheet turns the current list into a compact two-column formula sheet. |

---

## Self-hosting

You need Docker with the Compose plugin. Nothing else — no Node, no Go (the server image builds with
Go inside Docker).

```bash
git clone https://github.com/mhisham11/phys-web.git physics-formulas
cd physics-formulas
mkdir -p data && sudo chown 10001:10001 data
docker compose up -d
```

Then open `http://localhost:8778` (or `http://<your-host>:8778` if it's on another machine) — port
8778 is the only one published.

To put it behind HTTPS/your own domain, point your reverse proxy at `http://<host>:8778`; the server
already reads `X-Forwarded-For` and the same-origin WebSocket works through a standard proxy.

```bash
# AI assistant (optional): point .env at your OpenAI-compatible provider, then recreate the server
nano .env                      # AI_BASE_URL, AI_MODEL, AI_API_KEY
docker compose up -d --force-recreate server
```

* `web` → `nginx:1.27-alpine`, published as `8778:80` (static site + reverse proxy for `/api` and `/ws`)
* `server` → the Go service (`./server`), internal port 8080, no host port
* State (players, chats) → `./data/state.json`; the container runs as uid 10001, so make sure that
  directory is writable: `mkdir -p data && sudo chown 10001:10001 data`

### The `.env` file

Located at the project root, next to `compose.yaml`:

```
# .env  (project root, next to compose.yaml — gitignored)
AI_BASE_URL=https://your-provider.example/v1   # root of the API, without /chat/completions
AI_MODEL=your-model-id                         # whatever model id that provider expects
AI_API_KEY=                                    # leave empty to disable the assistant
AI_MAX_TOKENS=800                              # reply ceiling, 1–8000 (default 800)
```

Any OpenAI-compatible chat-completions API works — OpenAI, OpenRouter, Groq, Together, a local
Ollama or llama.cpp server, and so on. `.env` is gitignored; `.env.example` in the repo is the
generic template. The key is only ever read by the Go server — the browser talks to `/api/ai/*`,
never to your provider directly.

Verify after restarting:

```bash
curl -s localhost:8778/api/ai/config
# {"enabled":true,"maxTokens":800,"model":"your-model-id"}
```

---

## AI assistant — how it works

```
browser ──POST /api/ai/chat──▶ Go server ──Bearer key──▶ your LLM provider (OpenAI-compatible)
   ▲                               │
   └──── reply + grounded prompt ◀─┘  history saved per player in data/state.json
```

* **Key stays server-side.** The browser only calls same-origin `/api/ai/*`.
* **Per-user context.** Every browser has a random player id (`localStorage`, the same id used by
  Live). The server keeps the last 24 turns per player (pruned after 21 days) and sends the last 14
  back with each request, so the tutor remembers your thread across reloads and devices' sessions.
* **Grounded with the formula you're looking at.** Opening the drawer from a card's ✎ button sends
  that formula's id; the server adds a card (name, syllabus reference, formula, rearrangements,
  units, worked example, exam tip) to the system prompt from `server/formuladocs.json`, generated
  from `site/js/data.js` so it can never drift.
* **System prompt.** `tutorPrompt` in `server/ai.go`: IGCSE 0625 tutor, short answers, plain-text
  maths (no LaTeX), no markdown headings, step-by-step method for exam questions, constants fixed
  (g = 9.8, c = 3.0 × 10⁸), no invented syllabus content.
* **Limits.** 30 messages per minute per player, one in-flight request at a time — generous, model
  calls are cheap. `AI_MAX_TOKENS` is clamped to 8000 as a guard against typos.
* **Endpoints**: `GET /api/ai/config`, `GET /api/ai/history?pid=`, `POST /api/ai/chat`
  `{pid, message, context?}`, `POST /api/ai/reset` `{pid}`.
* If `AI_API_KEY` is empty the drawer says so and the API returns a clear 503 — the rest of the
  site is unaffected.

---

## Live multiplayer — how it works

The Go server keeps a presence list and runs matches as a small state machine over one WebSocket.

```
hello ─▶ welcome (you, online list, leaderboard, recent)
        presence broadcast to everyone
challenge {to} ─▶ challenge (to target)  / challenge_sent (to sender)
challenge_response {accept} ─▶ match_start (both, 3 s countdown)
        question ─▶ answer ─▶ answer_ack + opp_progress ─▶ question_result ─▶ next question ×5
        match_end (win / loss / draw, +1 point) ─▶ leaderboard broadcast
```

* **Questions come from the server** (`server/quizdata.json`, 261 MCQs built by the same generator as the Quiz tab),
  so the answers are not in the page. Options are shuffled per match.
* **Presence** shows everyone with an open tab: idle or in a match. The topbar pill shows the count.
* **Scoring**: +1 per correct answer, wrong or timed out = 0. Winner takes the league point; a tie
  on score is broken by total response time; a genuine draw awards nothing.
* **Reconnect**: refresh mid-match and you resume where you left off; if you stay gone for 30 s the
  opponent wins by forfeit. You can also forfeit on purpose.
* **Persistence**: points, W–L–D, accuracy and the recent-match feed live in `data/state.json`
  (atomic write, survives restarts).
* **Endpoints**: `GET /api/leaderboard`, `GET /api/stats`, `GET /api/health`, `WS /ws`.

To play locally, open the site in two browsers (or one normal + one private window) — both show up
in the lobby and can challenge each other.

---

## Design

Editorial / technical rather than "SaaS dark": flat ink surfaces, hairline grid instead of floating
cards, one accent (vermilion `#ff5436`), mono metadata (JetBrains Mono), serif formulas and italic
display phrases (Source Serif 4), Inter for UI text — all self-hosted (OFL) with Greek subsets, no
external requests. A 2 px progress line under the header tracks how many formulas you know. The
design system lives in `site/css/styles.css` (tokens at the top).

---

## Project layout

```
compose.yaml                 web (nginx) + server (Go), port 8778, mounted .env
.env / .env.example          AI_BASE_URL, AI_MODEL, AI_API_KEY, AI_MAX_TOKENS
nginx/default.conf           static files, gzip, CSP, /api and /ws proxy, /healthz
site/
  index.html                 shell: topbar, views, chat drawer
  css/styles.css             the whole design system + responsive + print
  js/data.js                 ← the dataset: 57 formulas, topics, constants, conversions
  js/qgen.js                 ← question builder: near-miss options for the quiz and the duel
  js/app.js                  router, cards, pyramids, study, quiz, toolkit
  js/live.js                 presence, challenge, match UI, leaderboard
  js/chat.js                 AI tutor drawer
  fonts/                     Inter, JetBrains Mono, Source Serif 4 (woff2, latin + greek)
  assets/favicon.svg, site.webmanifest
server/
  main.go, hub.go (presence + matches), store.go (players + chats), quiz.go, ai.go
  quizdata.json              261 MCQs generated by tools/gen_quiz.cjs
  formuladocs.json           57 plain-text formula docs for the AI system prompt
  server_test.go ai_test.go  Go tests (store, quiz bank, WebSocket match, AI proxy)
  Dockerfile                 multi-stage golang:1.24-alpine → alpine:3.20
tools/
  gen_quiz.cjs               regenerates quizdata.json + formuladocs.json from data.js
  verify_quiz.cjs            2000-question check: one answer each, no giveaway options
  cdp.py                     85-check browser regression (playwright-free, raw CDP)
  cdp_live.py                two-browser multiplayer end-to-end test
  cdp_chat.py                AI drawer end-to-end test (uses mock_ai.py)
  mock_ai.py                 local OpenAI-compatible mock for the AI tests
data/                        state.json (players, leaderboard, chat history)
```

### Updating formulas

`site/js/data.js` is the single source of truth. After editing it:

```bash
node tools/gen_quiz.cjs                     # regenerate server questions + AI docs
docker compose build server && docker compose up -d
```

---

## Tests

```bash
cd server && go test ./...              # 8 Go tests: store, bank, WS match flow, forfeit, AI proxy
cd tools
node tools/verify_quiz.cjs              # question builder + server bank sanity
python3 cdp.py                          # 85 checks: cards, pyramids, study, quiz, layout, a11y
python3 cdp_live.py                     # 50 checks: two browsers, full match, points, leaderboard
python3 mock_ai.py 9099 &               # local mock upstream for the AI drawer
python3 cdp_chat.py                     # 20 checks: open, context, reply, history, clear
```

(For the AI browser test, point the server at the mock:
`AI_BASE_URL=http://<docker-gateway>:9099 AI_API_KEY=test-key` in `.env`, then recreate `server`.)

---

## Notes

* Progress, stars and the player id live in `localStorage` under `pf.v1.*`; conversation history is
  server-side and can be cleared from the drawer's **Clear** button.
* All content is checked against the Cambridge IGCSE Physics 0625 syllabus for 2023–2025 and
  2026–2028 (Core / Extended / Derived / Legacy labels).
* Keyboard: `/` or `⌘K` search · `Esc` clear / close / leave · `Space` flip flashcard · `1`/`2` grade ·
  `1–4` answer a quiz question · `R` random formula.

---

## Credits

Made by **Hisham**. Built with **DeepSeek latest** — implementation, the 0625 formula content, the
visual design and the test suites.
