/* ============================================================
   Formula Lab — Live multiplayer client
   Presence · challenges · 5-question MCQ matches · leaderboard
   Depends on globals from app.js ($, $$, esc, store, state, toast).
   ============================================================ */
'use strict';

const LIVE = {
  ws: null,
  status: 'connecting',      // connecting | online | offline
  retries: 0,
  pid: '',
  name: '',
  nameDraft: '',
  you: null,
  online: [],
  leaderboard: [],
  recent: [],
  config: { questions: 5, seconds: 20, startDelayMs: 3000, resultPauseMs: 2600 },
  challenge: null,           // incoming: { id, from, seconds, deadline, total }
  outgoing: null,            // sent:     { id, to, deadline }
  match: null,
  result: null,
  history: []
};

/* ---------------------------------------------------------------- utils */

function liveUuid() {
  try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  const b = new Uint8Array(16);
  if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

function livePid() {
  let pid = store.get('pid', '');
  if (!pid || typeof pid !== 'string' || pid.length < 8) {
    pid = liveUuid();
    store.set('pid', pid);
  }
  return pid;
}

function liveSend(obj) {
  if (LIVE.ws && LIVE.ws.readyState === 1) {
    try { LIVE.ws.send(JSON.stringify(obj)); } catch (e) { /* ignore */ }
  }
}

function liveGo() {
  if (state.view !== 'live') location.hash = '#/live';
}

function renderLiveIfVisible() {
  if (state.view === 'live' && typeof renderLive === 'function') renderLive();
}

/* ------------------------------------------------------------ connection */

function liveConnect() {
  if (LIVE.ws && (LIVE.ws.readyState === 0 || LIVE.ws.readyState === 1)) return;
  if (!/^https?:$/.test(location.protocol)) { LIVE.status = 'offline'; updatePresenceUI(); return; }
  const scheme = location.protocol === 'https:' ? 'wss://' : 'ws://';
  LIVE.status = 'connecting';
  updatePresenceUI();
  let ws;
  try {
    ws = new WebSocket(scheme + location.host + '/ws');
  } catch (e) {
    LIVE.status = 'offline'; updatePresenceUI(); liveScheduleReconnect(); return;
  }
  LIVE.ws = ws;
  ws.onopen = () => {
    LIVE.retries = 0;
    LIVE.status = 'online';
    liveSend({ t: 'hello', pid: LIVE.pid, name: LIVE.name || LIVE.nameDraft || '' });
  };
  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch (e) { return; }
    try { liveOnMessage(msg); } catch (e) { console.warn('live message', e); }
  };
  ws.onclose = () => {
    if (LIVE.ws === ws) LIVE.ws = null;
    LIVE.status = 'reconnecting';
    liveScheduleReconnect(); // sets the retry timer, bumps attempts and refreshes the pill
    updatePresenceUI();
    renderLiveIfVisible();
  };
  ws.onerror = () => { /* onclose handles it */ };
}

function liveScheduleReconnect() {
  if (LIVE.retryTimer) return;
  LIVE.retries += 1;
  const delay = Math.min(30000, 1500 * Math.pow(2, Math.min(LIVE.retries - 1, 4)));
  LIVE.retryTimer = setTimeout(() => { LIVE.retryTimer = null; liveConnect(); }, delay);
  updatePresenceUI();
}

/* -------------------------------------------------------------- messages */

function liveOnMessage(m) {
  switch (m.t) {
    case 'welcome':
      LIVE.status = 'online';
      LIVE.you = m.you;
      LIVE.name = m.you.name || LIVE.name;
      LIVE.nameDraft = LIVE.name;
      LIVE.online = m.online || [];
      LIVE.leaderboard = m.leaderboard || [];
      LIVE.recent = m.recent || [];
      if (m.config) LIVE.config = m.config;
      updatePresenceUI();
      renderLiveIfVisible();
      break;

    case 'presence':
      LIVE.online = m.online || [];
      updatePresenceUI();
      renderLiveIfVisible();
      break;

    case 'leaderboard':
      LIVE.leaderboard = m.players || [];
      LIVE.recent = m.recent || [];
      renderLiveIfVisible();
      break;

    case 'challenge':
      if (LIVE.match) break;
      LIVE.challenge = {
        id: m.challengeId, from: m.from, total: m.total || LIVE.config.questions,
        deadline: Date.now() + (m.seconds || 25) * 1000
      };
      LIVE.outgoing = null;
      LIVE.result = null;
      liveGo();
      renderLiveIfVisible();
      toast(`${m.from.name} challenged you`);
      break;

    case 'challenge_sent':
      LIVE.outgoing = { id: m.challengeId, to: m.to, deadline: Date.now() + 25000 };
      LIVE.challenge = null;
      renderLiveIfVisible();
      break;

    case 'challenge_declined':
      LIVE.outgoing = null;
      renderLiveIfVisible();
      toast(`${m.by.name} declined`);
      break;

    case 'challenge_closed':
      if (LIVE.outgoing && LIVE.outgoing.id === m.challengeId) LIVE.outgoing = null;
      if (LIVE.challenge && LIVE.challenge.id === m.challengeId) LIVE.challenge = null;
      renderLiveIfVisible();
      break;

    case 'match_start': {
      LIVE.challenge = null;
      LIVE.outgoing = null;
      LIVE.result = null;
      LIVE.history = [];
      LIVE.match = {
        id: m.matchId, opponent: m.opponent, total: m.total, index: 0, phase: 'starting',
        question: null, choice: null, oppAnswered: false, result: null,
        scores: { you: 0, opp: 0 }, deadline: Date.now() + (m.startsInMs || 3000),
        startTotal: m.startsInMs || 3000
      };
      if (LIVE.you && m.you) LIVE.you = Object.assign({}, LIVE.you, m.you);
      liveGo();
      renderLiveIfVisible();
      break;
    }

    case 'question': {
      const M = LIVE.match;
      if (!M) break;
      M.index = m.index;
      M.total = m.total;
      M.question = { index: m.index, kind: m.kind, prompt: m.prompt, options: m.options };
      M.phase = 'question';
      M.choice = null;
      M.oppAnswered = false;
      M.result = null;
      if (m.scores) M.scores = m.scores;
      M.deadline = Date.now() + (m.msLeft || (LIVE.config.seconds * 1000));
      renderLiveIfVisible();
      break;
    }

    case 'answer_ack': {
      const M = LIVE.match;
      if (!M) break;
      M.choice = m.choice;
      if (M.phase === 'question') M.phase = 'waiting';
      renderLiveIfVisible();
      break;
    }

    case 'opp_progress': {
      const M = LIVE.match;
      if (!M) break;
      M.oppAnswered = true;
      const el = document.querySelector('#matchStatus');
      if (el && M.phase === 'waiting') el.textContent = `${M.opponent.name} has answered — waiting for the result…`;
      break;
    }

    case 'question_result': {
      const M = LIVE.match;
      if (!M) break;
      M.result = m;
      M.phase = 'result';
      M.choice = m.you.choice;
      M.scores = m.scores;
      M.deadline = Date.now() + (m.nextInMs || 2600);
      LIVE.history.push({
        prompt: M.question ? M.question.prompt : '', kind: M.question ? M.question.kind : '',
        options: M.question ? M.question.options : [], correct: m.correct,
        you: m.you, opp: m.opp, explain: m.explain
      });
      renderLiveIfVisible();
      break;
    }

    case 'match_end': {
      const oppId = LIVE.match ? LIVE.match.opponent.id : null;
      const oppName = LIVE.match ? LIVE.match.opponent.name : (m.opp && m.opp.name) || 'Opponent';
      LIVE.result = Object.assign({}, m, { oppId, oppName, history: LIVE.history.slice() });
      LIVE.match = null;
      LIVE.challenge = null;
      LIVE.outgoing = null;
      if (LIVE.you && m.you) LIVE.you = Object.assign({}, LIVE.you, { points: m.you.points });
      renderLiveIfVisible();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    }

    case 'match_resume': {
      LIVE.result = null;
      const q = m.question || null;
      LIVE.match = {
        id: m.matchId, opponent: m.opponent, total: m.total, index: m.index,
        phase: q ? (m.alreadyAnswered ? 'waiting' : 'question') : 'result',
        question: q ? { index: q.index, kind: q.kind, prompt: q.prompt, options: q.options } : null,
        choice: null, oppAnswered: false, result: null,
        scores: m.scores || { you: 0, opp: 0 },
        deadline: Date.now() + (q && q.msLeft ? q.msLeft : 2500)
      };
      if (m.opponent) LIVE.match.opponent.name = m.opponent.name;
      liveGo();
      renderLiveIfVisible();
      break;
    }

    case 'error':
      toast(m.message || 'Something went wrong');
      break;
  }
}

/* ---------------------------------------------------------- presence UI */

function updatePresenceUI() {
  const n = LIVE.online.length;
  const text = $('#presenceText');
  const dot = $('#presenceDot');
  if (text) {
    let label = 'offline';
    if (LIVE.status === 'online') label = `${n} online`;
    else if (LIVE.status === 'connecting' || LIVE.retries === 0) label = 'connecting';
    else if (LIVE.retries < 3) label = 'reconnecting';
    else label = 'offline';
    text.textContent = label;
  }
  if (dot) dot.className = 'presence-dot ' + (LIVE.status === 'online' ? (n > 1 ? 'live' : 'solo') : 'off');
  const badge = $('#heroOnline');
  if (badge) badge.textContent = (LIVE.status === 'online' && n > 1) ? `${n - 1} online` : '';
  const pill = $('#presencePill');
  if (pill) pill.title = LIVE.status === 'online'
    ? `${n} ${n === 1 ? 'person' : 'people'} on the site right now`
    : 'Live server not reachable';
}

/* -------------------------------------------------------------- ticker */

function liveTick() {
  const now = Date.now();

  const M = LIVE.match;
  if (M) {
    const left = Math.max(0, M.deadline - now);
    const span = M.phase === 'starting' ? (M.startTotal || 3000)
      : M.phase === 'result' ? (LIVE.config.resultPauseMs || 2600)
        : (LIVE.config.seconds * 1000);
    const frac = Math.max(0, Math.min(1, left / span));
    const bar = document.querySelector('#liveTimerBar');
    if (bar) bar.style.transform = `scaleX(${frac.toFixed(3)})`;
    const clock = document.querySelector('#liveClock');
    if (clock) clock.textContent = (left / 1000).toFixed(1) + 's';
    const big = document.querySelector('#liveBigCount');
    if (big) big.textContent = String(Math.max(0, Math.ceil(left / 1000)));
  }

  const chips = document.querySelectorAll('[data-deadline]');
  chips.forEach((el) => {
    const left = Math.max(0, Math.ceil((Number(el.dataset.deadline) - now) / 1000));
    el.textContent = left + 's';
  });
}

/* --------------------------------------------------------------- render */

function renderLive() {
  const root = $('#view-live');
  if (!root) return;

  // keep the name field usable while re-rendering
  const active = document.activeElement;
  const typing = active && active.id === 'nameInput';
  const caret = typing ? active.selectionStart : null;

  let html;
  if (LIVE.result) html = liveResultHTML();
  else if (LIVE.match) html = liveMatchHTML();
  else html = liveLobbyHTML();
  root.innerHTML = html;

  if (typing) {
    const input = root.querySelector('#nameInput');
    if (input) {
      input.focus();
      try { input.setSelectionRange(caret, caret); } catch (e) { /* ignore */ }
    }
  }
  updatePresenceUI();
  liveTick();
}

/* ---------- lobby ---------- */

function liveLobbyHTML() {
  const offline = LIVE.status !== 'online';
  const me = LIVE.you;
  const others = LIVE.online.filter((p) => p.id !== LIVE.pid);

  const notice = offline
    ? `<div class="offline-note">
         <p class="kicker">Live is taking a nap</p>
         <h3>Uh oh — the match server is cooked right now.</h3>
         <p class="muted">Totally not your fault. Everything else on the page still works, and live duels will be
            back the second the server stops having its moment — this page keeps retrying on its own.</p>
         <button class="btn small" data-retry>Try again</button>
       </div>`
    : '';

  const incoming = LIVE.challenge ? `
    <div class="challenge-banner" style="--deadline:${LIVE.challenge.deadline}">
      <div class="cb-body">
        <p class="kicker">Incoming challenge</p>
        <p class="cb-title"><b>${esc(LIVE.challenge.from.name)}</b> wants to play — ${LIVE.challenge.total} questions, most correct wins a point.</p>
      </div>
      <div class="cb-actions">
        <button class="btn primary" data-accept>Accept</button>
        <button class="btn" data-decline>Decline</button>
      </div>
      <span class="cb-timer mono" data-deadline="${LIVE.challenge.deadline}"></span>
    </div>` : '';

  const outgoing = LIVE.outgoing ? `
    <div class="outgoing-note">
      <span class="kicker">Challenge sent</span>
      <p>Waiting for <b>${esc(LIVE.outgoing.to.name)}</b> to answer…</p>
      <span class="cb-timer mono" data-deadline="${LIVE.outgoing.deadline}"></span>
      <button class="link-btn" data-cancel-challenge>Cancel</button>
    </div>` : '';

  let rows = '';
  if (!offline) {
    if (!others.length) {
      rows = `<div class="empty-note">
          <p>Nobody else is here right now.</p>
          <p class="muted">Open this page in another browser or send a friend the link — they show up here as soon as they arrive.</p>
        </div>`;
    } else {
      rows = others.map((p) => {
        const busy = p.status === 'in_match';
        const waiting = LIVE.outgoing && LIVE.outgoing.to.id === p.id;
        const label = waiting ? 'Waiting…' : (busy ? 'In a match' : 'Challenge');
        const disabled = busy || waiting || !!LIVE.outgoing;
        const can = !disabled;
        return `<div class="player-row">
            <span class="pdot ${busy ? 'busy' : 'live'}"></span>
            <span class="pname">${esc(p.name)}</span>
            <span class="pmeta mono">${busy ? 'in a match' : `${p.points} pts · ${p.wins}–${p.losses}`}</span>
            <button class="btn small ${can ? 'primary' : ''}" data-challenge="${esc(p.id)}" ${can ? '' : 'disabled'}>${label}</button>
          </div>`;
      }).join('');
    }
  }

  const mine = LIVE.online.find((p) => p.id === LIVE.pid);
  const board = LIVE.leaderboard.length ? `
      <div class="board">
        <div class="board-row board-head">
          <span class="b-rank">#</span><span class="b-name">Player</span>
          <span class="b-pts">Pts</span><span class="b-wl">W–L</span><span class="b-acc">Acc</span>
        </div>
        ${LIVE.leaderboard.map((p, i) => `
          <div class="board-row ${p.id === LIVE.pid ? 'me' : ''} ${i < 3 ? 'podium' : ''}">
            <span class="b-rank">${String(i + 1).padStart(2, '0')}</span>
            <span class="b-name">${esc(p.name)}${p.id === LIVE.pid ? ' <em>you</em>' : ''}</span>
            <span class="b-pts">${p.points}</span>
            <span class="b-wl">${p.wins}–${p.losses}${p.draws ? '–' + p.draws : ''}</span>
            <span class="b-acc">${p.accuracy}%</span>
          </div>`).join('')}
      </div>` : `
      <div class="empty-note">
        <p>No matches played yet.</p>
        <p class="muted">Win a match and your name lands here first.</p>
      </div>`;

  const recent = LIVE.recent.length ? `
      <ol class="recent-list">
        ${LIVE.recent.slice(0, 8).map((r) => {
          const when = liveAgo(r.at);
          if (r.draw) return `<li><span class="recent-main">${esc(r.winnerName)} and ${esc(r.loserName)} drew ${r.winnerScore}–${r.loserScore}</span><span class="recent-when mono">${when}</span></li>`;
          return `<li><span class="recent-main"><b>${esc(r.winnerName)}</b> beat ${esc(r.loserName)} ${r.winnerScore}–${r.loserScore}${r.reason === 'forfeit' ? ' <em>(forfeit)</em>' : ''}</span><span class="recent-when mono">${when}</span></li>`;
        }).join('')}
      </ol>` : `<p class="muted small-note">Finished matches will be listed here.</p>`;

  return `
    <div class="page-head">
      <p class="eyebrow">Live</p>
      <h1>Play someone, <em>right now</em>.</h1>
      <p class="lede">Five multiple-choice questions, the same five for both players. Most correct takes the point;
        a tie goes to whoever answered faster. Challenge anyone you see online.</p>
    </div>

    ${incoming}
    ${outgoing}

    <div class="live-grid">
      <section class="panel live-online">
        <header class="panel-head"><h2>Online now</h2><span class="panel-count mono">${LIVE.online.length}</span></header>
        ${notice}
        ${rows}
      </section>

      <aside class="panel live-me">
        <header class="panel-head"><h2>You</h2></header>
        <form id="nameForm" class="name-form" autocomplete="off">
          <label for="nameInput" class="kicker">Display name</label>
          <div class="name-row">
            <input id="nameInput" maxlength="18" spellcheck="false" value="${esc(LIVE.nameDraft || LIVE.name || '')}" placeholder="Your name" aria-label="Display name">
            <button class="btn small" type="submit">Save</button>
          </div>
        </form>
        <dl class="spec spec-tight">
          <div><dt>Points</dt><dd>${me ? me.points : 0}</dd></div>
          <div><dt>Record</dt><dd>${me ? `${me.wins}–${me.losses}${me.draws ? '–' + me.draws : ''}` : '0–0'}</dd></div>
          <div><dt>Accuracy</dt><dd>${me ? me.accuracy : 0}%</dd></div>
          <div><dt>Status</dt><dd>${mine && mine.status === 'in_match' ? 'in a match' : (LIVE.status === 'online' ? 'ready' : 'offline')}</dd></div>
        </dl>
      </aside>

      <section class="panel live-board">
        <header class="panel-head"><h2>Leaderboard</h2><span class="panel-count mono">${LIVE.leaderboard.length ? LIVE.leaderboard.length + ' players' : 'empty'}</span></header>
        ${board}
      </section>

      <section class="panel live-recent">
        <header class="panel-head"><h2>Recent matches</h2></header>
        ${recent}
      </section>
    </div>`;
}

function liveAgo(iso) {
  const t = new Date(iso).getTime();
  if (!t) return '';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

/* ---------- match ---------- */

function liveMatchHTML() {
  const M = LIVE.match;
  const opp = esc(M.opponent.name);
  const head = `
    <header class="match-head">
      <div class="match-side">
        <span class="ms-name">You</span>
        <span class="ms-score mono" id="scoreYou">${M.scores.you}</span>
      </div>
      <div class="match-mid">
        <p class="match-q mono">Question ${M.index + 1} / ${M.total}</p>
        <div class="timer"><i id="liveTimerBar"></i></div>
        <p class="match-clock mono"><span id="liveClock">–</span></p>
      </div>
      <div class="match-side right">
        <span class="ms-score mono" id="scoreOpp">${M.scores.opp}</span>
        <span class="ms-name">${opp}</span>
      </div>
    </header>`;

  if (M.phase === 'starting') {
    return `
      <div class="match">
        ${head}
        <div class="panel match-card match-start">
          <p class="kicker">Get ready</p>
          <h2 class="match-vs">You <span>vs</span> ${opp}</h2>
          <p class="match-note">${M.total} questions · ${LIVE.config.seconds}s each · most correct wins a point</p>
          <p class="countdown" id="liveBigCount">3</p>
        </div>
      </div>`;
  }

  const q = M.question || { kind: '', prompt: '', options: [] };
  const res = M.result;
  const letters = 'ABCD';

  const optionsHTML = q.options.map((o, i) => {
    let cls = '';
    let marks = '';
    if (M.phase === 'result' && res) {
      const isCorrect = i === res.correct;
      const mine = i === res.you.choice;
      const theirs = i === res.opp.choice;
      if (isCorrect) cls = 'correct';
      else if (mine) cls = 'wrong';
      if (mine) marks += `<span class="opt-mark you">you</span>`;
      if (theirs) marks += `<span class="opt-mark opp">${opp}</span>`;
    } else if (M.phase === 'waiting' && i === M.choice) {
      cls = 'picked';
    }
    const disabled = (M.phase !== 'question') ? 'disabled' : '';
    return `<button class="option ${cls}" data-option="${i}" ${disabled}>
        <span class="opt-key mono">${letters[i]}</span>
        <span class="opt-html">${o}</span>
        <span class="opt-marks">${marks}</span>
      </button>`;
  }).join('');

  let body = '';
  if (M.phase === 'question' || M.phase === 'waiting') {
    const status = M.phase === 'waiting'
      ? (M.oppAnswered ? `${opp} has answered — waiting for the result…` : `Answer locked in. Waiting for ${opp}…`)
      : `Tap an answer — the clock is running.`;
    body = `
      <div class="panel match-card">
        <p class="qkind mono">${esc(q.kind)} · Question ${M.index + 1}</p>
        <h2 class="quiz-prompt">${q.prompt}</h2>
        <div class="options">${optionsHTML}</div>
        <div class="match-foot">
          <p class="match-status" id="matchStatus">${status}</p>
          <button class="link-btn" data-forfeit>Forfeit match</button>
        </div>
      </div>`;
  } else if (M.phase === 'result' && res) {
    body = `
      <div class="panel match-card">
        <p class="qkind mono">${esc(q.kind)} · Question ${M.index + 1}</p>
        <h2 class="quiz-prompt">${q.prompt}</h2>
        <div class="options">${optionsHTML}</div>
        <div class="verdict ${res.you.correct ? 'good' : 'bad'}">
          <p class="verdict-title">${res.you.correct ? 'Correct' : 'Not this one'} <span class="mono">${res.you.correct ? '+' + (res.you.correct ? 1 : 0) : '—'}</span></p>
          <p class="fb-explain">${res.explain || ''}</p>
        </div>
        <div class="match-foot">
          <p class="match-status" id="matchStatus">${res.last ? 'Final scores coming up…' : 'Next question loading…'}</p>
          <button class="link-btn" data-forfeit>Forfeit match</button>
        </div>
      </div>`;
  }

  return `<div class="match">${head}${body}</div>`;
}

/* ---------- result ---------- */

function liveResultHTML() {
  const R = LIVE.result;
  const oppName = esc(R.oppName || R.opp.name || 'Opponent');
  const title = R.result === 'win' ? 'You win.' : (R.result === 'loss' ? `${oppName} wins.` : 'A draw.');
  const note = R.reason === 'forfeit'
    ? (R.result === 'win' ? `${oppName} left before the end — the match and the point are yours.` : 'You left the match early.')
    : R.reason === 'abandoned'
      ? 'Both players disconnected, so no points were awarded.'
      : (R.result === 'win' ? 'Most correct answers — or, on a tie, the quicker player.' : R.result === 'loss' ? 'Run it back and take the point next time.' : 'Nothing between you. No points awarded.');

  const canRematch = R.oppId && LIVE.online.some((p) => p.id === R.oppId && p.status !== 'in_match');
  const hist = (R.history || []).map((h, i) => `
      <li class="${h.you.correct ? 'ok' : 'no'}">
        <span class="rv-n mono">${i + 1}</span>
        <span class="rv-p">${h.prompt}</span>
        <span class="rv-a mono">${h.you.correct ? '✓' : '✗'} ${(h.you.ms / 1000).toFixed(1)}s</span>
      </li>`).join('');

  return `
    <div class="result">
      <p class="eyebrow">Match complete · ${R.reason === 'completed' ? 'full time' : esc(R.reason)}</p>
      <h1 class="result-title ${R.result}">${title}</h1>
      <p class="result-score mono">${R.scores.you}<span>–</span>${R.scores.opp}</p>
      <p class="result-note">${note}</p>
      <div class="result-points mono">
        ${R.you.delta > 0 ? `<span class="pts-badge gain">+${R.you.delta} point</span>` : ''}
        <span class="pts-total">${esc(R.you.name)} · ${R.you.points} pts</span>
      </div>
      <div class="result-actions">
        ${canRematch ? `<button class="btn primary" data-rematch="${esc(R.oppId)}">Rematch ${oppName}</button>` : ''}
        <button class="btn" data-live-lobby>Back to lobby</button>
        <a class="btn ghost" href="#/study">Study the misses</a>
      </div>
      ${hist ? `<div class="panel result-review">
        <header class="panel-head"><h2>Questions in this match</h2><span class="panel-count mono">${R.history.filter((h) => h.you.correct).length} / ${R.history.length}</span></header>
        <ol class="review-list">${hist}</ol>
      </div>` : ''}
    </div>`;
}

/* ------------------------------------------------------------- controls */

function bindLive() {
  const root = document.querySelector('#view-live');
  if (!root) return;

  root.addEventListener('click', (ev) => {
    const t = ev.target;

    const ch = t.closest('[data-challenge]');
    if (ch) {
      if (LIVE.outgoing) return;
      liveSend({ t: 'challenge', to: ch.dataset.challenge });
      return;
    }
    if (t.closest('[data-cancel-challenge]')) {
      if (LIVE.outgoing) liveSend({ t: 'cancel_challenge', challengeId: LIVE.outgoing.id });
      return;
    }
    if (t.closest('[data-accept]')) {
      if (LIVE.challenge) liveSend({ t: 'challenge_response', challengeId: LIVE.challenge.id, accept: true });
      return;
    }
    if (t.closest('[data-decline]')) {
      if (LIVE.challenge) { liveSend({ t: 'challenge_response', challengeId: LIVE.challenge.id, accept: false }); LIVE.challenge = null; renderLive(); }
      return;
    }
    const opt = t.closest('[data-option]');
    if (opt) {
      const M = LIVE.match;
      if (!M || M.phase !== 'question' || !M.question) return;
      const i = Number(opt.dataset.option);
      if (i < 0 || i >= M.question.options.length) return;
      M.phase = 'waiting';
      M.choice = i;
      liveSend({ t: 'answer', matchId: M.id, index: M.index, choice: i });
      renderLive();
      return;
    }
    if (t.closest('[data-forfeit]')) {
      const M = LIVE.match;
      if (M && confirm('Forfeit this match? Your opponent gets the point.')) {
        liveSend({ t: 'leave_match', matchId: M.id });
      }
      return;
    }
    if (t.closest('[data-live-lobby]')) {
      LIVE.result = null;
      renderLive();
      return;
    }
    if (t.closest('[data-rematch]')) {
      const id = t.closest('[data-rematch]').dataset.rematch;
      LIVE.result = null;
      liveSend({ t: 'challenge', to: id });
      renderLive();
      return;
    }
    if (t.closest('[data-retry]')) {
      LIVE.retries = 0;
      liveConnect();
      return;
    }
    if (t.closest('#nameForm button')) {
      ev.preventDefault();
      const input = root.querySelector('#nameInput');
      if (input) liveRename(input.value);
    }
  });

  root.addEventListener('submit', (ev) => {
    if (ev.target && ev.target.id === 'nameForm') {
      ev.preventDefault();
      const input = root.querySelector('#nameInput');
      if (input) liveRename(input.value);
    }
  });

  root.addEventListener('input', (ev) => {
    if (ev.target && ev.target.id === 'nameInput') LIVE.nameDraft = ev.target.value;
  });

  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target && ev.target.id === 'nameInput') {
      ev.preventDefault();
      liveRename(ev.target.value);
    }
  });
}

function liveRename(raw) {
  const name = String(raw || '').trim().slice(0, 18);
  if (!name) { toast('Type a name first'); return; }
  LIVE.nameDraft = name;
  LIVE.name = name;
  if (LIVE.you) LIVE.you.name = name;
  store.set('name', name);
  if (LIVE.status !== 'online') { toast('Offline — name saved for when the server is back'); return; }
  liveSend({ t: 'rename', name });
  toast('Name updated');
}

/* ------------------------------------------------------------------ init */

(function initLive() {
  LIVE.pid = livePid();
  LIVE.name = store.get('name', '');
  LIVE.nameDraft = LIVE.name;
  bindLive();
  updatePresenceUI();
  liveConnect();
  setInterval(liveTick, 100);
  window.addEventListener('online', () => liveConnect());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && LIVE.status !== 'online') { LIVE.retries = 0; liveConnect(); }
  });
})();
