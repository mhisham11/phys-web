/* ============================================================
   Formula Lab — application logic
   Vanilla JS, no build step, no dependencies.
   ============================================================ */
'use strict';

/* ---------------- helpers ---------------- */
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const strip = (html) => { const d = document.createElement('div'); d.innerHTML = html; return (d.textContent || '').replace(/\s+/g, ' ').trim(); };
const compact = (s) => s.toLowerCase().replace(/[\s/·×÷=+−\-−().]/g, '');
const round2 = (x) => Math.round(x * 100) / 100;
const round1 = (x) => Math.round(x * 10) / 10;
const rnd = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`; };
const fmt = (n) => Number(n).toLocaleString('en-GB');

/* ---------------- persistence ---------------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('pf.v1.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('pf.v1.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
};

/* ---------------- static indexes ---------------- */
const E = FORMULAS.map((e) => {
  const t = TOPICS.find((x) => x.id === e.topic) || TOPICS[0];
  e._topic = t;
  const bits = [e.name, e.section, e.desc, e.use, e.tip || '', e.keys || '', strip(e.formula), LEVELS[e.level].label, t.name, t.short];
  (e.symbols || []).forEach((s) => bits.push(strip(s.s), s.m, s.u));
  if (e.tri) [e.tri.top, e.tri.left, e.tri.right].forEach((x) => bits.push(strip(x[0]), x[1]));
  (e.extraForms || []).forEach((h) => bits.push(strip(h)));
  e._text = bits.join(' ').toLowerCase();
  e._compact = compact(bits.join(' '));
  return e;
});
const BY_ID = new Map(E.map((e) => [e.id, e]));
const TOTAL = E.length;
const TRI_ENTRIES = E.filter((e) => e.tri);
const LEVEL_ORDER = ['core', 'extended', 'derived', 'legacy', 'extra'];

/* ---------------- state ---------------- */
const state = {
  view: 'formulas',
  topic: 'all',
  level: 'all',
  list: 'all',
  q: '',
  blur: false,
  expanded: store.get('expanded', {}),
  star: store.get('star', {}),
  prog: store.get('prog', {})
};

/* ---------------- formula forms (rearrangements) ---------------- */
function formsOf(e) {
  if (e.tri) {
    const t = e.tri.top, l = e.tri.left, r = e.tri.right;
    const orig = e.tri.orig || 'left';
    const list = [
      { part: 'left',  html: `${l[0]} = ${F(t[0], r[0])}`, word: `${l[1]} = ${t[1]} ÷ ${r[1]}`, original: orig === 'left' },
      { part: 'top',   html: `${t[0]} = ${l[0]} × ${r[0]}`, word: `${t[1]} = ${l[1]} × ${r[1]}`, original: orig === 'top' },
      { part: 'right', html: `${r[0]} = ${F(t[0], l[0])}`,  word: `${r[1]} = ${t[1]} ÷ ${l[1]}`, original: orig === 'right' }
    ];
    /* the form the card shows goes first */
    return list.sort((x, y) => (y.original ? 1 : 0) - (x.original ? 1 : 0));
  }
  return (e.extraForms || []).map((h) => ({ html: h, word: strip(h), original: false }));
}

/* ---------------- toast ---------------- */
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ---------------- mastery ---------------- */
function knownCount() { return E.filter((e) => state.prog[e.id] && state.prog[e.id].s === 'known').length; }
function learningCount() { return E.filter((e) => state.prog[e.id] && state.prog[e.id].s === 'learning').length; }

function updateMastery() {
  const k = knownCount();
  const txt = $('#masteryText');
  if (txt) txt.innerHTML = `<b>${k}</b> / ${TOTAL} known`;
  const bar = $('#topProgress');
  if (bar) bar.style.width = `${(k / TOTAL * 100).toFixed(2)}%`;
  const statKnown = $('#statKnown');
  if (statKnown) statKnown.textContent = k;
}

function grade(e, grade) {
  const p = state.prog[e.id] || { s: '', n: 0, right: 0 };
  p.s = grade;
  p.n = (p.n || 0) + 1;
  p.right = (p.right || 0) + (grade === 'known' ? 1 : 0);
  state.prog[e.id] = p;
  store.set('prog', state.prog);
  updateMastery();
}

/* ============================================================
   ROUTER
   ============================================================ */
const VIEWS = ['formulas', 'pyramids', 'study', 'quiz', 'live', 'tools', 'about'];
const VIEW_TITLES = {
  formulas: 'Formula Lab — IGCSE Physics 0625 formulas',
  pyramids: 'Formula pyramids — Formula Lab',
  study: 'Study mode — Formula Lab',
  quiz: 'Quiz — Formula Lab',
  live: 'Live — Formula Lab',
  tools: 'Toolkit — Formula Lab',
  about: 'About — Formula Lab'
};

function handleRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const parts = raw.split('/').filter(Boolean);
  let view = parts[0] || 'formulas';
  let focusId = null;
  if (view === 'f') { focusId = parts[1]; view = 'formulas'; }
  if (!VIEWS.includes(view)) view = 'formulas';
  showView(view);
  if (focusId && BY_ID.has(focusId)) focusCard(focusId);
}

function showView(view) {
  state.view = view;
  VIEWS.forEach((v) => {
    const sec = document.getElementById('view-' + v);
    if (sec) sec.hidden = v !== view;
  });
  $$('.nav a').forEach((a) => {
    const on = a.dataset.nav === view;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.title = VIEW_TITLES[view] || VIEW_TITLES.formulas;
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  if (view === 'formulas') {
    if (!viewsRendered.formulas) renderFormulasView();
    else {
      renderSidebar();
      if (state._sig !== sig()) renderCards();
    }
  }
  if (view === 'pyramids') renderPyramids();
  if (view === 'study') renderStudy();
  if (view === 'quiz') renderQuiz();
  if (view === 'live' && typeof renderLive === 'function') renderLive();
  if (view === 'tools') renderTools();
  if (view === 'about') renderAbout();
}

function focusCard(id) {
  state.topic = 'all'; state.level = 'all'; state.list = 'all'; state.q = '';
  const target = BY_ID.get(id);
  if (target) { state.expanded[target.topic] = true; store.set('expanded', state.expanded); }
  const input = $('#search');
  if (input) input.value = '';
  renderSidebar(); renderCards();
  requestAnimationFrame(() => {
    const card = document.getElementById('f-' + id);
    if (!card) return;
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.remove('flash');
    void card.offsetWidth;
    card.classList.add('flash');
  });
}

/* ============================================================
   FORMULAS VIEW
   ============================================================ */
const viewsRendered = { formulas: false };

function renderFormulasView() {
  viewsRendered.formulas = true;
  renderHero();
  renderToolbar();
  renderSidebar();
  renderCards();
}

function renderHero() {
  const nTri = TRI_ENTRIES.length;
  const nTopics = TOPICS.filter((t) => t.id !== 'tm').length;
  const nCore = E.filter((e) => e.level === 'core').length;
  const nExt = E.filter((e) => e.level === 'extended').length;
  $('#hero').innerHTML = `
    <div class="hero-copy">
      <p class="eyebrow">Cambridge IGCSE <span>·</span> Physics 0625 <span>·</span> Syllabus 2023–2028</p>
      <h1><em>Every</em> formula for IGCSE Physics 0625.</h1>
      <p class="lede">${TOTAL} equations, checked against the official syllabus and paired with their rearrangements,
        units, a worked example and an exam tip. <span class="hide-sm">Core and Extended content is labelled throughout.</span></p>
      <div class="hero-actions">
        <a class="btn primary" href="#/study">Start studying</a>
        <button class="btn" id="randomBtn">Random formula</button>
        <a class="btn" href="#/live">Play live <span class="btn-badge" id="heroOnline"></span></a>
      </div>
    </div>
    <dl class="spec" aria-label="Collection at a glance">
      <div><dt>Formulas</dt><dd>${TOTAL}</dd></div>
      <div><dt>Pyramids</dt><dd>${nTri}</dd></div>
      <div><dt>Topics</dt><dd>${String(nTopics).padStart(2, '0')}</dd></div>
      <div><dt>Core / Extended</dt><dd>${nCore} / ${nExt}</dd></div>
      <div><dt>Known</dt><dd id="statKnown">0</dd></div>
    </dl>`;
  updateMastery();
  if (typeof updatePresenceUI === 'function') updatePresenceUI();
}

function renderToolbar() {
  $('#toolbar').innerHTML = `
    <div class="search-wrap">
      ${icon('search')}
      <input id="search" type="search" placeholder="Search formulas, symbols, units…" aria-label="Search formulas" autocomplete="off" spellcheck="false">
      <button class="clear-search" id="clearSearch" hidden aria-label="Clear search">×</button>
      <kbd class="search-kbd">/</kbd>
    </div>
    <div class="toolbar-right">
      <button class="btn small" id="expandAll" hidden>Expand all</button>
      <button class="btn small" id="blurToggle" aria-pressed="false" title="Hide every formula until you hover or tap it">Blur answers</button>
      <button class="btn small mobile-filters" id="filtersToggle">Filters</button>
      <span id="count" class="count"></span>
    </div>`;
}

function renderSidebar() {
  const side = $('#sidebar');
  if (!side) return;
  const topicCount = (id) => E.filter((e) => e.topic === id).length;
  const lvlCount = (lv) => E.filter((e) => e.level === lv).length;
  const stars = E.filter((e) => state.star[e.id]).length;
  const weak = E.filter((e) => state.prog[e.id] && state.prog[e.id].s === 'learning').length;

  side.innerHTML = `
    <div class="side-block">
      <h2 class="side-title">Index</h2>
      <button class="side-item ${state.topic === 'all' && state.list === 'all' ? 'active' : ''}" data-topic="all">
        <span class="side-num">—</span><span class="side-name">All formulas</span><span class="cnt">${TOTAL}</span>
      </button>
      ${TOPICS.map((t) => `
        <button class="side-item ${state.topic === t.id ? 'active' : ''}" data-topic="${t.id}" style="--c:${t.color}">
          <span class="side-num">${t.num ? String(t.num).padStart(2, '0') : '··'}</span><span class="side-name">${esc(t.name)}</span><span class="cnt">${topicCount(t.id)}</span>
        </button>`).join('')}
    </div>

    <div class="side-block">
      <h2 class="side-title">Level</h2>
      <button class="side-item sm ${state.level === 'all' ? 'active' : ''}" data-level="all">
        <span class="side-sq"></span><span class="side-name">All levels</span><span class="cnt">${TOTAL}</span>
      </button>
      ${LEVEL_ORDER.filter((l) => lvlCount(l)).map((l) => `
        <button class="side-item sm ${state.level === l ? 'active' : ''}" data-level="${l}" title="${LEVELS[l].hint}">
          <span class="side-sq lvl-${l}"></span><span class="side-name">${LEVELS[l].label}</span><span class="cnt">${lvlCount(l)}</span>
        </button>`).join('')}
    </div>

    <div class="side-block">
      <h2 class="side-title">My list</h2>
      <button class="side-item sm ${state.list === 'star' ? 'active' : ''}" data-list="star">
        <span class="side-sq star"></span><span class="side-name">Starred</span><span class="cnt">${stars}</span>
      </button>
      <button class="side-item sm ${state.list === 'weak' ? 'active' : ''}" data-list="weak">
        <span class="side-sq weak"></span><span class="side-name">Needs work</span><span class="cnt">${weak}</span>
      </button>
    </div>

    <div class="side-block side-actions">
      <button class="link-btn" id="printBtn">Print / save PDF</button>
      <button class="link-btn" id="resetBtn">Reset progress</button>
    </div>`;
}

/* ---------- filtering ---------- */
function visibleEntries() {
  const q = state.q.trim().toLowerCase();
  const qc = compact(q);
  return E.filter((e) => {
    if (state.topic !== 'all' && e.topic !== state.topic) return false;
    if (state.level !== 'all' && e.level !== state.level) return false;
    if (state.list === 'star' && !state.star[e.id]) return false;
    if (state.list === 'weak' && !(state.prog[e.id] && state.prog[e.id].s === 'learning')) return false;
    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean);
      const okTokens = tokens.every((t) => e._text.includes(t));
      const okCompact = qc.length > 1 && e._compact.includes(qc);
      if (!okTokens && !okCompact) return false;
    }
    return true;
  });
}

/* ---------- icons (inline SVG) ---------- */
function icon(name, size = 16) {
  const s = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;
  const paths = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
    star: '<path d="m12 3.2 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.7l6.1-.9Z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/>',
    triangle: '<path d="M12 4 21 20H3Z"/><path d="M6.7 14.5h10.6M12 14.5V20"/>',
    cards: '<rect x="3.5" y="6.5" width="13" height="14" rx="2.5"/><path d="M8 3.5h9.5A3 3 0 0 1 20.5 6.5V16"/>',
    shuffle: '<path d="M3.5 7h3.2c1.4 0 2.6.6 3.5 1.8l4.6 6.4c.9 1.2 2.1 1.8 3.5 1.8h2.2"/><path d="m18.5 14 2.5 3-2.5 3"/><path d="M3.5 17h3.2c1.4 0 2.6-.6 3.5-1.8l1-1.4"/><path d="M13.8 8.2l1-1.4c.9-1.2 2.1-1.8 3.5-1.8h2.2"/><path d="m18.5 2 2.5 3-2.5 3"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    print: '<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 17h10v4H7z"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 5v4h4"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5Z"/>',
    bolt: '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12Z"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
    ask: '<path d="M4.5 5h15v11.5H10L4.5 20V5Z"/><path d="M8.5 9.5h7M8.5 12.5h4.5"/>'
  };
  return `<svg ${s}>${paths[name] || ''}</svg>`;
}

/* ---------- pyramid ---------- */
function triSymSize(html) {
  const n = strip(html).length;
  return n <= 2 ? 30 : n <= 4 ? 24 : n <= 7 ? 18 : n <= 11 ? 14 : 11.5;
}
function triNmSize(txt) {
  const n = String(txt).length;
  return n <= 10 ? 10.5 : n <= 16 ? 9.5 : 8.5;
}

function pyrHTML(e) {
  const t = e.tri.top, l = e.tri.left, r = e.tri.right;
  const tS = triSymSize(t[0]), tN = triNmSize(t[1]);
  const lS = triSymSize(l[0]), lN = triNmSize(l[1]);
  const rS = triSymSize(r[0]), rN = triNmSize(r[1]);
  return `
    <div class="pyr">
      <svg class="tri" viewBox="0 0 300 246" role="group" aria-label="Formula pyramid for ${esc(e.name)} — choose what to solve for">
        <g class="tri-part" data-part="top" tabindex="0" role="button" aria-label="Solve for ${esc(strip(t[0]))}">
          <polygon points="150,8 77,122 223,122"/>
          <text class="tri-sym" x="150" y="80" style="font-size:${tS}px">${t[0]}</text>
          <text class="tri-nm" x="150" y="102" style="font-size:${tN}px">${esc(t[1])}</text>
        </g>
        <g class="tri-part" data-part="left" tabindex="0" role="button" aria-label="Solve for ${esc(strip(l[0]))}">
          <polygon points="77,122 150,122 150,238 8,238"/>
          <text class="tri-sym" x="88" y="180" style="font-size:${lS}px">${l[0]}</text>
          <text class="tri-nm" x="88" y="202" style="font-size:${lN}px">${esc(l[1])}</text>
        </g>
        <g class="tri-part" data-part="right" tabindex="0" role="button" aria-label="Solve for ${esc(strip(r[0]))}">
          <polygon points="223,122 150,122 150,238 292,238"/>
          <text class="tri-sym" x="212" y="180" style="font-size:${rS}px">${r[0]}</text>
          <text class="tri-nm" x="212" y="202" style="font-size:${rN}px">${esc(r[1])}</text>
        </g>
      </svg>
      <div class="tri-readout" aria-live="polite">
        <p class="tri-label"></p>
        <div class="formula tri-formula"></div>
        <p class="tri-words"></p>
      </div>
    </div>`;
}

function selectPart(container, e, part) {
  const forms = formsOf(e);
  const form = forms.find((f) => f.part === part) || forms[0];
  $$('.tri-part', container).forEach((g) => g.classList.toggle('active', g.dataset.part === form.part));
  $$('.form-chip[data-part]', container).forEach((c) => c.classList.toggle('active', c.dataset.part === form.part));
  const label = $('.tri-label', container);
  const formula = $('.tri-formula', container);
  const words = $('.tri-words', container);
  if (formula) { formula.innerHTML = form.html; formula.classList.remove('peek'); }
  if (words) words.textContent = form.word;
  if (label) {
    if (form.original) label.innerHTML = `<span class="dot-mini"></span> Standard form`;
    else {
      const subj = strip(form.word.split('=')[0]);
      label.innerHTML = `<span class="dot-mini"></span> Make <b>${esc(subj)}</b> the subject`;
    }
  }
}

/* ---------- cards ---------- */
function cardHTML(e) {
  const t = e._topic;
  const lvl = LEVELS[e.level];
  const forms = formsOf(e);
  const triForms = forms.filter((f) => f.part);
  const starred = !!state.star[e.id];
  const status = state.prog[e.id] ? state.prog[e.id].s : '';
  return `
  <article class="card ${triForms.length ? 'has-pyr' : ''}" id="f-${e.id}" data-id="${e.id}"
           style="--accent:${t.color};--accent-soft:${hexA(t.color, 0.13)}">
    <header class="card-head">
      <div class="chips">
        <span class="chip topic"><span class="dot" style="--c:${t.color}"></span>${esc(e.section)}</span>
        <span class="badge lvl-${e.level}" title="${lvl.hint}">${lvl.label}</span>
        ${status === 'known' ? '<span class="badge known" title="Marked as known">✓ known</span>' : ''}
        ${status === 'learning' ? '<span class="badge weak" title="Marked as still learning">◔ learning</span>' : ''}
      </div>
      <div class="card-tools">
        <button class="icon-btn star ${starred ? 'on' : ''}" data-act="star" aria-pressed="${starred}"
                aria-label="${starred ? 'Remove star from' : 'Star'} ${esc(e.name)}" title="Star for later">
          ${icon('star', 15)}
        </button>
        <button class="icon-btn" data-act="link" aria-label="Copy link to ${esc(e.name)}" title="Copy link">${icon('link', 15)}</button>
        <button class="icon-btn" data-act="ask" aria-label="Ask the assistant about ${esc(e.name)}" title="Ask the assistant">${icon('ask', 15)}</button>
      </div>
    </header>

    <h3 class="card-title">${esc(e.name)}</h3>
    <p class="card-use">${esc(e.use)}</p>

    <div class="formula-box">
      <div class="formula">${e.formula}</div>
      ${triForms.length ? `<button class="pyr-btn" data-act="pyr" aria-expanded="false">Pyramid <span class="chev">+</span></button>` : ''}
    </div>

    ${triForms.length ? `<div class="pyr-panel" hidden></div>` : ''}

    ${forms.length ? `
      <div class="forms" aria-label="Rearranged forms">
        <span class="forms-label">${triForms.length ? 'Rearranged' : 'Also written'}</span>
        ${triForms.length
          ? triForms.map((f) => `<button class="form-chip" data-part="${f.part}">${f.html}</button>`).join('')
          : forms.map((f) => `<span class="form-chip static">${f.html}</span>`).join('')}
      </div>` : ''}

    <p class="card-desc">${esc(e.desc)}</p>

    <ul class="symbols">
      ${(e.symbols || []).map((s) => `
        <li><b>${s.s}</b><span>${esc(s.m)}</span><em>${s.u && s.u !== '—' ? esc(s.u) : ''}</em></li>`).join('')}
    </ul>

    ${e.example ? `
      <details class="example">
        <summary>Worked example <span class="plus">+</span></summary>
        <div class="ex-body">
          <p class="ex-q">${e.example.q}</p>
          <p class="ex-a">${e.example.a}</p>
        </div>
      </details>` : ''}

    ${e.tip ? `<p class="tip"><span>Exam tip</span>${e.tip}</p>` : ''}
  </article>`;
}

function groupHeadHTML(t, count) {
  return `<div class="group-head" style="--accent:${t.color}">
      <span class="gh-num">${t.num ? String(t.num).padStart(2, '0') : '··'}</span>
      <h2 class="gh-name">${esc(t.name)}</h2>
      <span class="gh-rule"></span>
      <span class="gh-count">${count} formula${count === 1 ? '' : 's'}</span>
    </div>`;
}

function sig() { return JSON.stringify([state.prog, state.star]); }

function treeMode() {
  return state.topic === 'all' && state.level === 'all' && state.list === 'all' && !state.q;
}

function allTopicsOpen() {
  return TOPICS.every((t) => !E.some((e) => e.topic === t.id) || state.expanded[t.id]);
}

function syncExpandBtn() {
  const btn = $('#expandAll');
  if (!btn) return;
  btn.hidden = !treeMode();
  const allOpen = allTopicsOpen();
  btn.textContent = allOpen ? 'Collapse all' : 'Expand all';
  btn.setAttribute('aria-pressed', String(allOpen));
}

function toggleTree(id, head) {
  const open = !state.expanded[id];
  if (open) state.expanded[id] = true; else delete state.expanded[id];
  store.set('expanded', state.expanded);
  const topicEl = head && head.closest('.tree-topic');
  if (topicEl) {
    topicEl.classList.toggle('open', open);
    head.setAttribute('aria-expanded', String(open));
    const body = topicEl.querySelector('.tree-body');
    if (body) body.hidden = !open;
    syncExpandBtn();
    return;
  }
  renderCards();
}

function toggleAllTopics() {
  const allOpen = allTopicsOpen();
  state.expanded = {};
  if (!allOpen) TOPICS.forEach((t) => { if (E.some((e) => e.topic === t.id)) state.expanded[t.id] = true; });
  store.set('expanded', state.expanded);
  renderCards();
}

function renderCards() {
  state._sig = sig();
  const list = visibleEntries();
  const wrap = $('#cards');
  const count = $('#count');
  const tree = treeMode();

  wrap.classList.toggle('blur-all', !!state.blur);
  wrap.classList.toggle('tree-mode', tree);
  syncExpandBtn();

  if (count) {
    count.textContent = (list.length === TOTAL ? `${TOTAL} formulas` : `${list.length} of ${TOTAL} formulas`) + (state.blur ? ' · blur on' : '');
  }
  if (!list.length) {
    wrap.innerHTML = `
      <div class="empty">
        <div class="empty-mark">∅</div>
        <h3>No formulas match those filters</h3>
        <p>Try a shorter search like <code>energy</code> or <code>v =</code>, or clear the filters.</p>
        <div class="suggest-row">
          ${['energy', 'pressure', 'm/s²', 'triangle', 'ohm'].map((s) => `<button class="pill" data-suggest="${s}">${s}</button>`).join('')}
        </div>
        <button class="btn" id="clearFilters">Clear all filters</button>
      </div>`;
    return;
  }

  if (tree) {
    wrap.innerHTML = TOPICS.map((t) => {
      const entries = list.filter((e) => e.topic === t.id);
      if (!entries.length) return '';
      const open = !!state.expanded[t.id];
      return `<section class="tree-topic ${open ? 'open' : ''}" style="--accent:${t.color}">
        <button class="tree-head" type="button" data-tree="${t.id}" aria-expanded="${open}" aria-controls="tree-${t.id}">
          <span class="gh-num">${t.num ? String(t.num).padStart(2, '0') : '··'}</span>
          <h2 class="gh-name">${esc(t.name)}</h2>
          <span class="gh-rule"></span>
          <span class="gh-count">${entries.length} formula${entries.length === 1 ? '' : 's'}</span>
          <span class="tree-chev" aria-hidden="true">+</span>
        </button>
        <div class="tree-body" id="tree-${t.id}" ${open ? '' : 'hidden'}>
          <div class="tree-cards">${entries.map(cardHTML).join('')}</div>
        </div>
      </section>`;
    }).join('');
    return;
  }

  let html = '';
  let lastTopic = null;
  let buf = [];
  const flush = () => {
    if (!buf.length) return;
    if (lastTopic) html += groupHeadHTML(lastTopic, buf.length);
    html += buf.join('');
    buf = [];
  };
  list.forEach((e) => {
    if (lastTopic && lastTopic.id !== e.topic) flush();
    lastTopic = e._topic;
    buf.push(cardHTML(e));
  });
  flush();
  wrap.innerHTML = html;
}

/* ---------- card interactions ---------- */
function openPyr(card, e) {
  const panel = $('.pyr-panel', card);
  const btn = $('.pyr-btn', card);
  if (!panel) return;
  if (!panel.dataset.ready) { panel.innerHTML = pyrHTML(e); panel.dataset.ready = '1'; }
  panel.hidden = false;
  card.classList.add('pyr-open');
  if (btn) { btn.setAttribute('aria-expanded', 'true'); btn.classList.add('open'); }
  if (!panel.dataset.part) selectPart(panel, e, e.tri.orig || 'left');
  panel.dataset.part = '1';
}

function closePyr(card) {
  const panel = $('.pyr-panel', card);
  const btn = $('.pyr-btn', card);
  if (panel) panel.hidden = true;
  card.classList.remove('pyr-open');
  if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('open'); }
}

function bindFormulaView() {
  const cardsEl = $('#cards');

  cardsEl.addEventListener('click', (ev) => {
    const treeHead = ev.target.closest('[data-tree]');
    if (treeHead) { toggleTree(treeHead.dataset.tree, treeHead); return; }
    const card = ev.target.closest('.card');
    if (!card) {
      if (ev.target.closest('#clearFilters')) { clearFilters(); }
      return;
    }
    const e = BY_ID.get(card.dataset.id);
    if (!e) return;
    const btn = ev.target.closest('[data-act]');
    if (btn) {
      const act = btn.dataset.act;
      if (act === 'star') {
        state.star[e.id] = !state.star[e.id];
        if (!state.star[e.id]) delete state.star[e.id];
        store.set('star', state.star);
        btn.classList.toggle('on', !!state.star[e.id]);
        btn.setAttribute('aria-pressed', !!state.star[e.id]);
        renderSidebar();
        if (state.list === 'star') renderCards();
        toast(state.star[e.id] ? 'Starred' : 'Star removed');
      } else if (act === 'link') {
        copyLink(e);
      } else if (act === 'ask') {
        if (typeof openChat === 'function') openChat({ formulaId: e.id });
        else toast('The assistant is still loading…');
      } else if (act === 'pyr') {
        const panel = $('.pyr-panel', card);
        if (panel && !panel.hidden) closePyr(card);
        else { openPyr(card, e); const r = $('.tri-readout', card); if (r) r.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
      }
      return;
    }
    const fml = ev.target.closest('.formula-box > .formula, .tri-formula, .form-chip');
    if (fml) fml.classList.toggle('peek');
    const part = ev.target.closest('.tri-part');
    if (part) {
      const panel = $('.pyr-panel', card);
      selectPart(panel, e, part.dataset.part);
      return;
    }
    const chip = ev.target.closest('.form-chip[data-part]');
    if (chip) {
      openPyr(card, e);
      const panel = $('.pyr-panel', card);
      selectPart(panel, e, chip.dataset.part);
      const r = $('.tri-readout', card);
      if (r) r.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });

  cardsEl.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const part = ev.target.closest('.tri-part');
    if (!part) return;
    ev.preventDefault();
    const card = part.closest('.card');
    const e = BY_ID.get(card.dataset.id);
    selectPart($('.pyr-panel', card), e, part.dataset.part);
  });

  /* sidebar */
  $('#sidebar').addEventListener('click', (ev) => {
    const item = ev.target.closest('[data-topic]');
    if (item) {
      state.topic = item.dataset.topic;
      state.list = 'all';
      renderSidebar(); renderCards(); closeMobileFilters();
      return;
    }
    const lvl = ev.target.closest('[data-level]');
    if (lvl) { state.level = state.level === lvl.dataset.level && state.level !== 'all' ? 'all' : lvl.dataset.level; renderSidebar(); renderCards(); return; }
    const lst = ev.target.closest('[data-list]');
    if (lst) {
      state.list = state.list === lst.dataset.list ? 'all' : lst.dataset.list;
      renderSidebar(); renderCards(); closeMobileFilters();
      return;
    }
    if (ev.target.closest('#printBtn')) { window.print(); return; }
    if (ev.target.closest('#resetBtn')) {
      if (confirm('Reset all study progress and stars? This cannot be undone.')) {
        state.prog = {}; state.star = {};
        store.set('prog', {}); store.set('star', {});
        updateMastery(); renderSidebar(); renderCards(); toast('Progress reset');
      }
    }
  });

  /* toolbar */
  $('#toolbar').addEventListener('input', (ev) => {
    if (ev.target.id === 'search') {
      state.q = ev.target.value;
      const clear = $('#clearSearch');
      if (clear) clear.hidden = !state.q;
      renderCards();
    }
  });
  $('#toolbar').addEventListener('click', (ev) => {
    if (ev.target.closest('#clearSearch')) {
      state.q = '';
      const input = $('#search');
      if (input) { input.value = ''; input.focus(); }
      const clear = $('#clearSearch');
      if (clear) clear.hidden = true;
      renderCards();
    }
    if (ev.target.closest('#filtersToggle')) {
      const v = $('#view-formulas');
      v.classList.toggle('show-sidebar');
    }
    if (ev.target.closest('#expandAll')) { toggleAllTopics(); }
    if (ev.target.closest('#blurToggle')) {
      state.blur = !state.blur;
      const btn = $('#blurToggle');
      btn.textContent = state.blur ? 'Show answers' : 'Blur answers';
      btn.setAttribute('aria-pressed', String(state.blur));
      btn.classList.toggle('on', state.blur);
      renderCards();
      if (state.blur) toast('Formulas hidden — hover or tap one to peek');
    }
  });

  /* hero buttons */
  $('#hero').addEventListener('click', (ev) => {
    if (ev.target.closest('#randomBtn')) randomFormula();
  });

  /* popular search suggestions (empty state) */
  cardsEl.addEventListener('click', (ev) => {
    const s = ev.target.closest('[data-suggest]');
    if (s) {
      state.q = s.dataset.suggest;
      const input = $('#search');
      if (input) input.value = state.q;
      renderCards();
    }
  });
}

function closeMobileFilters() {
  const v = $('#view-formulas');
  if (v) v.classList.remove('show-sidebar');
}

function clearFilters() {
  state.topic = 'all'; state.level = 'all'; state.list = 'all'; state.q = '';
  const input = $('#search');
  if (input) input.value = '';
  const clear = $('#clearSearch');
  if (clear) clear.hidden = true;
  renderSidebar(); renderCards();
}

function randomFormula() {
  const e = pick(E);
  if (state.view !== 'formulas') { location.hash = '#/f/' + e.id; return; }
  focusCard(e.id);
}

function copyLink(e) {
  const url = location.origin + location.pathname + '#/f/' + e.id;
  const done = () => toast('Link copied to clipboard');
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(url).then(done, () => fallbackCopy(url, done));
  } else fallbackCopy(url, done);
}
function fallbackCopy(text, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done();
  } catch (err) { toast('Copy failed'); }
}

/* ============================================================
   PYRAMIDS VIEW
   ============================================================ */
function renderPyramids() {
  const root = $('#view-pyramids');
  root.innerHTML = `
    <div class="page-head">
      <p class="eyebrow"><span class="pulse"></span> Formula pyramids</p>
      <h1>One triangle, <span class="grad">three formulas.</span></h1>
      <p class="lede">Put the quantity you want on its own, and the two it depends on side by side on the bottom.
        Click any part of a pyramid — the rearranged equation appears instantly.</p>
      <p class="rule-chip">Top = bottom-left × bottom-right &nbsp;·&nbsp; bottom part = top ÷ the other bottom part</p>
    </div>
    <div class="pyramid-grid" id="pyramidGrid">
      ${TRI_ENTRIES.map((e) => `
        <article class="pyramid-card" data-id="${e.id}" style="--accent:${e._topic.color};--accent-soft:${hexA(e._topic.color, 0.13)}">
          <header class="pc-head">
            <div>
              <h3>${esc(e.name)}</h3>
              <p class="pc-sub">${esc(e.section)}</p>
            </div>
            <span class="badge lvl-${e.level}">${LEVELS[e.level].label}</span>
          </header>
          <div class="pc-pyr"></div>
          <div class="pc-forms">
            ${formsOf(e).map((f) => `<button class="form-chip" data-part="${f.part}">${f.html}</button>`).join('')}
          </div>
          <p class="pc-note">${esc(e.use)}</p>
        </article>`).join('')}
    </div>`;

  $$('.pyramid-card', root).forEach((card) => {
    const e = BY_ID.get(card.dataset.id);
    const holder = $('.pc-pyr', card);
    holder.innerHTML = pyrHTML(e);
    selectPart(holder, e, e.tri.orig || 'left');
  });

  root.onclick = (ev) => {
    const card = ev.target.closest('.pyramid-card');
    if (!card) return;
    const e = BY_ID.get(card.dataset.id);
    const part = ev.target.closest('.tri-part');
    const chip = ev.target.closest('.form-chip[data-part]');
    if (part) selectPart(card, e, part.dataset.part);
    else if (chip) selectPart(card, e, chip.dataset.part);
  };
  root.onkeydown = (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const part = ev.target.closest('.tri-part');
    if (!part) return;
    ev.preventDefault();
    const card = part.closest('.pyramid-card');
    selectPart(card, BY_ID.get(card.dataset.id), part.dataset.part);
  };
}

/* ============================================================
   STUDY MODE
   ============================================================ */
const study = {
  screen: 'setup',   // setup | card | done
  scope: 'all',
  dir: 'name2formula', // name2formula | formula2name | mixed
  order: 'shuffle',
  queue: [],
  idx: 0,
  flipped: false,
  known: 0,
  learning: 0,
  missed: []
};

function deckEntries(scope) {
  if (scope === 'all') return E.slice();
  if (scope === 'star') return E.filter((e) => state.star[e.id]);
  if (scope === 'weak') return E.filter((e) => state.prog[e.id] && state.prog[e.id].s === 'learning');
  if (scope === 'hard') return E.filter((e) => state.prog[e.id] && state.prog[e.id].s === 'learning');
  return E.filter((e) => e.topic === scope);
}

function renderStudy() {
  const root = $('#view-study');
  if (study.screen === 'setup') renderStudySetup(root);
  else if (study.screen === 'card') renderStudyCard(root);
  else renderStudyDone(root);
}

function renderStudySetup(root) {
  const scopes = [
    { id: 'all', label: 'All formulas', n: E.length },
    ...TOPICS.map((t) => ({ id: t.id, label: t.name, n: E.filter((e) => e.topic === t.id).length })),
    { id: 'star', label: '★ Starred', n: E.filter((e) => state.star[e.id]).length },
    { id: 'weak', label: '◔ Needs work', n: learningCount() }
  ];
  if (!scopes.find((s) => s.id === study.scope)) study.scope = 'all';

  root.innerHTML = `
    <div class="page-head">
      <p class="eyebrow"><span class="pulse"></span> Study mode</p>
      <h1>Flashcards that <span class="grad">make you recall.</span></h1>
      <p class="lede">Show a name and rebuild the equation — or show the equation and name it. Grade yourself honestly:
        what you mark as “still learning” comes back in the Needs&nbsp;work deck.</p>
    </div>

    <div class="study-layout">
      <div class="panel setup">
        <div class="field">
          <label>Deck</label>
          <div class="chip-select" id="studyScope">
            ${scopes.map((s) => `<button class="pill ${study.scope === s.id ? 'active' : ''}" data-scope="${s.id}">${esc(s.label)} <span class="cnt">${s.n}</span></button>`).join('')}
          </div>
        </div>
        <div class="field">
          <label>Direction</label>
          <div class="chip-select" id="studyDir">
            <button class="pill ${study.dir === 'name2formula' ? 'active' : ''}" data-dir="name2formula">Name → formula</button>
            <button class="pill ${study.dir === 'formula2name' ? 'active' : ''}" data-dir="formula2name">Formula → name</button>
            <button class="pill ${study.dir === 'mixed' ? 'active' : ''}" data-dir="mixed">Mixed</button>
          </div>
        </div>
        <div class="field">
          <label>Order</label>
          <div class="chip-select" id="studyOrder">
            <button class="pill ${study.order === 'shuffle' ? 'active' : ''}" data-order="shuffle">Shuffled</button>
            <button class="pill ${study.order === 'syllabus' ? 'active' : ''}" data-order="syllabus">Syllabus order</button>
          </div>
        </div>
        <div class="setup-foot">
          <p class="setup-count" id="setupCount"></p>
          <button class="btn primary big" id="studyStart">Start session →</button>
        </div>
      </div>

      <aside class="panel stats-panel">
        <h3>Your progress</h3>
        <div class="progress-row"><span>Known</span><b>${knownCount()}</b></div>
        <div class="bar"><i style="width:${(knownCount() / TOTAL * 100).toFixed(0)}%"></i></div>
        <div class="progress-row"><span>Still learning</span><b>${learningCount()}</b></div>
        <div class="progress-row muted"><span>Not seen yet</span><b>${TOTAL - knownCount() - learningCount()}</b></div>
        <p class="hint">Progress is stored in this browser only. Every card is also graded automatically in Quiz mode.</p>
        <button class="btn ghost small" id="studyReset">Reset progress</button>
      </aside>
    </div>`;

  const updateCount = () => {
    const n = deckEntries(study.scope).length;
    $('#setupCount').innerHTML = n ? `<b>${n}</b> card${n === 1 ? '' : 's'} in this deck` : 'No cards in this deck yet — try another deck.';
    $('#studyStart').disabled = !n;
    $('#studyStart').style.opacity = n ? '' : '.45';
  };
  updateCount();
  root._updateCount = updateCount;
}

function startStudy() {
  let deck = deckEntries(study.scope);
  if (!deck.length) { toast('That deck is empty'); return; }
  if (study.order === 'shuffle') deck = shuffle(deck);
  study.queue = deck;
  study.idx = 0; study.known = 0; study.learning = 0; study.missed = [];
  study.flipped = false; study._dir = null;
  study.screen = 'card';
  renderStudy();
}

function currentDir(e) {
  if (study.dir === 'mixed') return Math.random() < 0.5 ? 'name2formula' : 'formula2name';
  return study.dir;
}

function renderStudyCard(root) {
  const total = study.queue.length;
  if (study.idx >= total) { study.screen = 'done'; renderStudyDone(root); return; }
  const e = study.queue[study.idx];
  const dir = study._dir || (study._dir = currentDir(e));
  const done = study.idx;
  const pct = (done / total) * 100;
  const forms = formsOf(e);

  let front, back;
  if (dir === 'name2formula') {
    front = `
      <p class="flash-kicker">Recall the formula</p>
      <h2 class="flash-title">${esc(e.name)}</h2>
      <p class="flash-use">${esc(e.use)}</p>
      <div class="flash-hint" hidden>
        <span>Symbols:</span> ${(e.symbols || []).map((s) => `<b>${s.s}</b> ${esc(s.m)}`).join(' · ')}
      </div>
      <div class="flash-btns">
        <button class="btn ghost small" id="hintBtn">Show symbol hints</button>
        <button class="btn primary" id="flipBtn">Show answer <kbd>Space</kbd></button>
      </div>`;
    back = `
      <p class="flash-kicker">Answer · ${esc(e.section)}</p>
      <div class="formula flash-formula">${e.formula}</div>
      ${forms.filter((f) => !f.original).length ? `<div class="forms center">${forms.map((f) => `<span class="form-chip static">${f.html}</span>`).join('')}</div>` : ''}
      <p class="flash-desc">${esc(e.desc)}</p>`;
  } else {
    front = `
      <p class="flash-kicker">Name that formula</p>
      <div class="formula flash-formula">${e.formula}</div>
      <p class="flash-use">What is this formula called, and what is it used for?</p>
      <div class="flash-btns">
        <button class="btn primary" id="flipBtn">Show answer <kbd>Space</kbd></button>
      </div>`;
    back = `
      <p class="flash-kicker">Answer · ${esc(e.section)} · ${LEVELS[e.level].label}</p>
      <h2 class="flash-title">${esc(e.name)}</h2>
      <p class="flash-desc">${esc(e.desc)}</p>
      <p class="flash-use dim">${esc(e.use)}</p>`;
  }

  root.innerHTML = `
    <div class="study-top">
      <button class="btn ghost small" id="studyExit">Exit</button>
      <div class="study-progress">
        <div class="bar"><i style="width:${pct}%"></i></div>
        <span>${done + 1} / ${total}</span>
      </div>
      <div class="study-tally">
        <span class="tally ok">✓ ${study.known}</span>
        <span class="tally no">◔ ${study.learning}</span>
      </div>
    </div>

    <div class="flash ${study.flipped ? 'is-flipped' : ''}" style="--accent:${e._topic.color};--accent-soft:${hexA(e._topic.color, 0.13)}">
      <span class="flash-tag" style="--c:${e._topic.color}">${esc(e.section)}</span>
      <div class="flash-body">${study.flipped ? back : front}</div>
      ${study.flipped ? `
        <div class="grade-row">
          <button class="btn danger" data-grade="learning">Still learning <kbd>1</kbd></button>
          <button class="btn success" data-grade="known">Got it <kbd>2</kbd></button>
        </div>` : ''}
    </div>
    <p class="kbd-hint"><kbd>Space</kbd> flip &nbsp; <kbd>1</kbd> still learning &nbsp; <kbd>2</kbd> got it &nbsp; <kbd>Esc</kbd> exit</p>`;
}

function studyFlip() {
  if (study.screen !== 'card' || study.flipped) return;
  study.flipped = true;
  renderStudy();
}

function studyGrade(grade) {
  if (study.screen !== 'card' || !study.flipped) return;
  const e = study.queue[study.idx];
  grade_(e, grade);
  if (grade === 'known') study.known++; else { study.learning++; study.missed.push(e); }
  study.idx++;
  study.flipped = false;
  study._dir = null;
  renderStudy();
}
function grade_(e, g) { grade(e, g); }

function renderStudyDone(root) {
  const total = study.known + study.learning;
  const pct = total ? Math.round((study.known / total) * 100) : 0;
  root.innerHTML = `
    <div class="done-wrap">
      <p class="eyebrow"><span class="pulse"></span> Session complete</p>
      <h1 class="done-score">${study.known}<span> / ${total}</span></h1>
      <p class="lede">${pct >= 80 ? 'Excellent recall. Do the missed ones once more and they are yours.' : pct >= 50 ? 'Good start — repeat the session to lock them in.' : 'No worries: repetition is the point. Run the missed cards again.'}</p>
      <div class="done-actions">
        ${study.missed.length ? `<button class="btn primary" id="studyMissed">Study the ${study.missed.length} missed card${study.missed.length === 1 ? '' : 's'}</button>` : ''}
        <button class="btn" id="studyAgain">New session</button>
        <a class="btn ghost" href="#/formulas">Back to formulas</a>
      </div>
      ${study.missed.length ? `
        <div class="panel missed">
          <h3>Worth another look</h3>
          ${study.missed.map((e) => `
            <a class="missed-row" href="#/f/${e.id}">
              <span class="missed-name">${esc(e.name)}</span>
              <span class="formula sm">${e.formula}</span>
            </a>`).join('')}
        </div>` : ''}
    </div>`;
}

function bindStudy() {
  const root = $('#view-study');
  root.addEventListener('click', (ev) => {
    const t = ev.target;
    const scope = t.closest('[data-scope]');
    if (scope) { study.scope = scope.dataset.scope; renderStudy(); return; }
    const dir = t.closest('[data-dir]');
    if (dir) { study.dir = dir.dataset.dir; renderStudy(); return; }
    const order = t.closest('[data-order]');
    if (order) { study.order = order.dataset.order; renderStudy(); return; }
    if (t.closest('#studyStart')) { startStudy(); return; }
    if (t.closest('#studyReset')) {
      if (confirm('Reset all study progress?')) {
        state.prog = {}; store.set('prog', {}); updateMastery();
        renderStudy(); toast('Progress reset');
      }
      return;
    }
    if (t.closest('#studyExit')) { study.screen = 'setup'; renderStudy(); return; }
    if (t.closest('#flipBtn')) { studyFlip(); return; }
    if (t.closest('.flash-body') && !study.flipped && !t.closest('button')) { studyFlip(); return; }
    if (t.closest('#hintBtn')) {
      const h = $('.flash-hint', root);
      if (h) h.hidden = !h.hidden;
      t.closest('#hintBtn').textContent = h && !h.hidden ? 'Hide symbol hints' : 'Show symbol hints';
      return;
    }
    const g = t.closest('[data-grade]');
    if (g) { studyGrade(g.dataset.grade); return; }
    if (t.closest('#studyAgain')) { startStudy(); return; }
    if (t.closest('#studyMissed')) {
      study.queue = shuffle(study.missed.slice());
      study.idx = 0; study.known = 0; study.learning = 0; study.missed = [];
      study.flipped = false; study._dir = null; study.screen = 'card';
      renderStudy(); return;
    }
  });
}

/* ============================================================
   QUIZ MODE
   ============================================================ */
const quiz = {
  screen: 'setup', // setup | question | done
  count: 10,
  types: { formula: true, arrange: true, unit: true, symbol: true, calc: false },
  qs: [],
  idx: 0,
  score: 0,
  answered: false,
  wrong: [],
  selected: null,
  numberValue: ''
};

const CALC_GENS = [
  () => {
    const v = rnd(2, 18), t = rnd(4, 30), s = v * t;
    return { prompt: `A runner covers <b>${s} m</b> in <b>${t} s</b>. Calculate the runner’s speed.`, answer: v, unit: 'm/s',
      working: `v = s ÷ t = ${s} ÷ ${t} = <b>${v} m/s</b>`, hint: 'Speed = distance ÷ time' };
  },
  () => {
    const m = rnd(4, 60) / 2, W = round1(m * 9.8);
    return { prompt: `What is the weight of a <b>${m} kg</b> object on Earth? (g = 9.8 N/kg)`, answer: W, unit: 'N', tol: 0.6,
      working: `W = m g = ${m} × 9.8 = <b>${W} N</b>`, hint: 'Weight = mass × gravitational field strength' };
  },
  () => {
    const mats = [['aluminium', 2.7], ['iron', 7.9], ['copper', 8.9], ['glass', 2.5], ['water', 1.0]];
    const [mat, rho] = pick(mats); const V = rnd(2, 20) * 10; const m = round1(rho * V);
    return { prompt: `A piece of ${mat} has a volume of <b>${V} cm³</b>. The density of ${mat} is <b>${rho} g/cm³</b>. Calculate its mass in grams.`,
      answer: m, unit: 'g', tol: 0.3, working: `m = ρ V = ${rho} × ${V} = <b>${m} g</b>`, hint: 'Mass = density × volume' };
  },
  () => {
    const m = rnd(2, 40) * 5, a = rnd(1, 20) / 2, F = m * a;
    return { prompt: `A resultant force gives a <b>${m} kg</b> trolley an acceleration of <b>${a} m/s²</b>. Calculate the resultant force.`,
      answer: F, unit: 'N', working: `F = m a = ${m} × ${a} = <b>${F} N</b>`, hint: 'Resultant force = mass × acceleration' };
  },
  () => {
    const F = rnd(5, 120), d = rnd(1, 12), W = F * d;
    return { prompt: `A force of <b>${F} N</b> pushes a crate <b>${d} m</b> along the floor. Calculate the work done.`,
      answer: W, unit: 'J', working: `W = F d = ${F} × ${d} = <b>${W} J</b>`, hint: 'Work = force × distance' };
  },
  () => {
    const t = rnd(2, 40), P = rnd(10, 600), energy = P * t;
    return { prompt: `A motor transfers <b>${energy} J</b> of energy in <b>${t} s</b>. Calculate its power.`,
      answer: P, unit: 'W', working: `P = E ÷ t = ${energy} ÷ ${t} = <b>${P} W</b>`, hint: 'Power = energy ÷ time' };
  },
  () => {
    const m = pick([0.1, 0.2, 0.25, 0.5, 1, 2, 5]), v = rnd(2, 18), Ek = round1(0.5 * m * v * v);
    return { prompt: `Calculate the kinetic energy of a <b>${m} kg</b> object moving at <b>${v} m/s</b>.`,
      answer: Ek, unit: 'J', working: `Eₖ = ½ m v² = ½ × ${m} × ${v}² = <b>${Ek} J</b>`, hint: 'Eₖ = ½ m v²' };
  },
  () => {
    const m = pick([0.5, 1, 1.5, 2, 2.5, 3, 4, 5]), dT = pick([10, 20, 25, 30, 40, 50, 60, 70]), energy = m * 4200 * dT;
    return { prompt: `Calculate the energy needed to raise the temperature of <b>${m} kg</b> of water by <b>${dT} °C</b>. (c = 4200 J/(kg °C))`,
      answer: energy, unit: 'J', tol: energy * 0.01, working: `ΔE = m c Δθ = ${m} × 4200 × ${dT} = <b>${fmt(energy)} J</b>`, hint: 'ΔE = m c Δθ' };
  },
  () => {
    const I = rnd(1, 20) / 10, R = rnd(2, 48), V = round2(I * R);
    return { prompt: `A current of <b>${I} A</b> flows through a <b>${R} Ω</b> resistor. Calculate the potential difference across it.`,
      answer: V, unit: 'V', working: `V = I R = ${I} × ${R} = <b>${V} V</b>`, hint: 'V = I R' };
  },
  () => {
    const V = pick([3, 5, 6, 9, 12, 24, 230]), I = rnd(1, 40) / 10, P = round2(V * I);
    return { prompt: `A device connected to a <b>${V} V</b> supply carries a current of <b>${I} A</b>. Calculate its power.`,
      answer: P, unit: 'W', working: `P = I V = ${I} × ${V} = <b>${P} W</b>`, hint: 'Power = current × voltage' };
  },
  () => {
    const V = pick([6, 12, 24]), I = pick([0.5, 1, 1.5, 2, 2.5, 3]), t = rnd(1, 24) * 5, energy = V * I * t;
    return { prompt: `A <b>${V} V</b> heater carries a current of <b>${I} A</b> for <b>${t} s</b>. Calculate the electrical energy transferred.`,
      answer: energy, unit: 'J', working: `E = I V t = ${I} × ${V} × ${t} = <b>${fmt(energy)} J</b>`, hint: 'E = I V t' };
  },
  () => {
    const f = pick([20, 50, 100, 200, 250, 400, 500, 1000]), lam = pick([0.1, 0.15, 0.2, 0.25, 0.4, 0.5, 1.5, 3]), v = round2(f * lam);
    return { prompt: `A wave has a frequency of <b>${f} Hz</b> and a wavelength of <b>${lam} m</b>. Calculate its speed.`,
      answer: v, unit: 'm/s', working: `v = f λ = ${f} × ${lam} = <b>${v} m/s</b>`, hint: 'Wave speed = frequency × wavelength' };
  },
  () => {
    const F = rnd(4, 60), dcm = rnd(5, 60), M = round2(F * dcm / 100);
    return { prompt: `A force of <b>${F} N</b> acts <b>${dcm} cm</b> from a pivot, perpendicular to the lever. Calculate the moment of the force.`,
      answer: M, unit: 'N m', working: `d = ${dcm} cm = ${dcm / 100} m → moment = F d = ${F} × ${dcm / 100} = <b>${M} N m</b>`, hint: 'Moment = force × perpendicular distance from the pivot' };
  },
  () => {
    const F = rnd(10, 600), A = pick([0.01, 0.02, 0.025, 0.04, 0.05, 0.1, 0.2, 0.5]), p = round1(F / A);
    return { prompt: `A force of <b>${F} N</b> acts on an area of <b>${A} m²</b>. Calculate the pressure.`,
      answer: p, unit: 'Pa', tol: Math.max(1, p * 0.01), working: `p = F ÷ A = ${F} ÷ ${A} = <b>${fmt(p)} Pa</b>`, hint: 'Pressure = force ÷ area' };
  },
  () => {
    const h = pick([0.5, 1, 1.5, 2, 2.5, 3, 4, 5]), p = round1(1000 * 9.8 * h);
    return { prompt: `Calculate the pressure due to water (density 1000 kg/m³) at a depth of <b>${h} m</b>. (g = 9.8 N/kg)`,
      answer: p, unit: 'Pa', tol: Math.max(1, p * 0.01), working: `Δp = ρ g Δh = 1000 × 9.8 × ${h} = <b>${fmt(p)} Pa</b>`, hint: 'Δp = ρ g Δh' };
  },
  () => {
    const Np = pick([200, 400, 600, 800, 1000, 1200]), Ns = pick([10, 20, 25, 40, 50, 60, 100, 200].filter((x) => x < Np / 2));
    const Vp = pick([120, 230, 240]), Vs = round2(Vp * Ns / Np);
    return { prompt: `A transformer has <b>${Np}</b> turns on the primary and <b>${Ns}</b> turns on the secondary. The input is <b>${Vp} V</b>. Calculate the output voltage.`,
      answer: Vs, unit: 'V', working: `Vₛ = Vₚ × Nₛ ÷ Nₚ = ${Vp} × ${Ns} ÷ ${Np} = <b>${Vs} V</b>`, hint: 'Vₚ / Vₛ = Nₚ / Nₛ' };
  },
  () => {
    const pct = pick([15, 20, 25, 30, 40, 45, 60, 75, 80]), total = pick([100, 200, 300, 400]), useful = total * pct / 100;
    return { prompt: `A motor is supplied with <b>${total} J</b> of energy and transfers <b>${useful} J</b> usefully. Calculate its efficiency.`,
      answer: pct, unit: '%', working: `efficiency = (${useful} ÷ ${total}) × 100 = <b>${pct}%</b>`, hint: 'efficiency = useful output ÷ total input × 100%' };
  },
  () => {
    const u = rnd(2, 20), dv = rnd(2, 25), t = rnd(2, 15), v = u + dv, a = round2(dv / t);
    return { prompt: `A car accelerates from <b>${u} m/s</b> to <b>${v} m/s</b> in <b>${t} s</b>. Calculate its acceleration.`,
      answer: a, unit: 'm/s²', tol: 0.05, working: `a = (v − u) ÷ t = (${v} − ${u}) ÷ ${t} = <b>${a} m/s²</b>`, hint: 'a = change in velocity ÷ time' };
  },
  () => {
    const m = rnd(2, 80), h = pick([0.5, 1, 1.5, 2, 2.5, 4, 5]), Ep = round1(m * 9.8 * h);
    return { prompt: `A <b>${m} kg</b> object is lifted <b>${h} m</b> vertically. Calculate the gain in gravitational potential energy. (g = 9.8 N/kg)`,
      answer: Ep, unit: 'J', tol: Math.max(1, Ep * 0.01), working: `ΔEₚ = m g Δh = ${m} × 9.8 × ${h} = <b>${fmt(Ep)} J</b>`, hint: 'ΔEₚ = m g Δh' };
  }
];

function qFormula() {
  const e = pick(E);
  const sameTopic = shuffle(E.filter((x) => x.id !== e.id && x.topic === e.topic && strip(x.formula) !== strip(e.formula)));
  const others = shuffle(E.filter((x) => x.id !== e.id && strip(x.formula) !== strip(e.formula)));
  const opts = [];
  const seen = new Set([strip(e.formula)]);
  for (const c of [...sameTopic, ...others]) {
    if (opts.length >= 3) break;
    const k = strip(c.formula);
    if (seen.has(k)) continue;
    seen.add(k); opts.push({ html: c.formula, ok: false });
  }
  const options = shuffle([{ html: e.formula, ok: true }, ...opts]);
  return {
    kind: 'Formula', entryId: e.id,
    prompt: `Which equation gives <b>${esc(e.name)}</b>?`,
    options,
    explain: `${e.name}: ${e.desc}`
  };
}

function qArrange() {
  const e = pick(TRI_ENTRIES);
  const t = e.tri.top, l = e.tri.left, r = e.tri.right;
  const part = pick(['top', 'right', 'top', 'right', 'left']);
  let correct, wrongs, subject, subjectName;
  if (part === 'top') {
    correct = `${t[0]} = ${l[0]} × ${r[0]}`;
    wrongs = [`${t[0]} = ${l[0]} ÷ ${r[0]}`, `${t[0]} = ${r[0]} ÷ ${l[0]}`, `${t[0]} = ${l[0]} + ${r[0]}`];
    subject = t[0]; subjectName = t[1];
  } else if (part === 'right') {
    correct = `${r[0]} = ${F(t[0], l[0])}`;
    wrongs = [`${r[0]} = ${t[0]} × ${l[0]}`, `${r[0]} = ${l[0]} ÷ ${t[0]}`, `${r[0]} = ${t[0]} + ${l[0]}`];
    subject = r[0]; subjectName = r[1];
  } else {
    correct = `${l[0]} = ${F(t[0], r[0])}`;
    wrongs = [`${l[0]} = ${t[0]} × ${r[0]}`, `${l[0]} = ${r[0]} ÷ ${t[0]}`, `${l[0]} = ${t[0]} + ${r[0]}`];
    subject = l[0]; subjectName = l[1];
  }
  const options = shuffle([{ html: correct, ok: true }, ...wrongs.map((w) => ({ html: w, ok: false }))]);
  const word = formsOf(e).find((f) => f.part === part).word;
  return {
    kind: 'Rearranging', entryId: e.id,
    prompt: `Rearrange <span class="inline-f">${e.formula}</span> to make <b>${subject}</b> the subject.`,
    options,
    explain: `Make ${subjectName} the subject: ${word}`
  };
}

function qUnit() {
  const pool = [];
  E.forEach((e) => (e.symbols || []).forEach((s) => { if (s.u && s.u !== '—' && strip(s.u).length <= 14) pool.push({ e, s }); }));
  const { e, s } = pick(pool);
  const correctU = strip(s.u);
  const otherUnits = [];
  const seen = new Set([correctU]);
  shuffle(pool).forEach((p) => {
    const u = strip(p.s.u);
    if (!seen.has(u) && otherUnits.length < 12) { seen.add(u); otherUnits.push(p.s.u); }
  });
  const options = shuffle([{ html: `<span class="opt-text">${esc(s.u)}</span>`, ok: true },
    ...shuffle(otherUnits).slice(0, 3).map((u) => ({ html: `<span class="opt-text">${esc(u)}</span>`, ok: false }))]);
  return {
    kind: 'Units', entryId: e.id,
    prompt: `What is the unit of <b>${s.s}</b> (${esc(s.m)})?`,
    options,
    explain: `${e.name}: ${s.s} is the ${s.m}, measured in ${s.u}.`
  };
}

function qSymbol() {
  const withSyms = E.filter((e) => (e.symbols || []).length >= 2);
  const e = pick(withSyms);
  const s = pick(e.symbols);
  const correct = s.m;
  const others = [];
  const seen = new Set([correct.trim().toLowerCase()]);
  shuffle(E).forEach((x) => {
    (x.symbols || []).forEach((sy) => {
      const m = sy.m.trim().toLowerCase();
      if (!seen.has(m) && others.length < 14) { seen.add(m); others.push(sy.m); }
    });
  });
  const options = shuffle([{ html: `<span class="opt-text">${esc(correct)}</span>`, ok: true },
    ...shuffle(others).slice(0, 3).map((m) => ({ html: `<span class="opt-text">${esc(m)}</span>`, ok: false }))]);
  return {
    kind: 'Symbols', entryId: e.id,
    prompt: `In <span class="inline-f">${e.formula}</span>, what does <b>${s.s}</b> stand for?`,
    options,
    explain: `${e.name}: ${s.s} = ${correct}${s.u && s.u !== '—' ? `, measured in ${s.u}` : ''}.`
  };
}

function qCalc() {
  const g = pick(CALC_GENS)();
  return { kind: 'Calculation', numeric: true, prompt: g.prompt, answer: g.answer, unit: g.unit, tol: g.tol, working: g.working, hint: g.hint };
}

function buildQuiz() {
  const enabled = Object.keys(quiz.types).filter((k) => quiz.types[k]);
  if (!enabled.length) return false;
  const gens = { formula: qFormula, arrange: qArrange, unit: qUnit, symbol: qSymbol, calc: qCalc };
  const qs = [];
  const seenPrompts = new Set();
  let guard = 0;
  while (qs.length < quiz.count && guard++ < quiz.count * 40) {
    const type = pick(enabled);
    const q = gens[type]();
    if (!q) continue;
    const key = strip(q.prompt) + (q.options ? q.options.filter((o) => o.ok).map((o) => strip(o.html)).join() : q.answer);
    if (seenPrompts.has(key)) continue;
    seenPrompts.add(key);
    qs.push(q);
  }
  quiz.qs = qs;
  quiz.idx = 0; quiz.score = 0; quiz.wrong = []; quiz.answered = false; quiz.selected = null; quiz.numberValue = '';
  quiz.screen = 'question';
  return true;
}

function renderQuiz() {
  const root = $('#view-quiz');
  if (quiz.screen === 'setup') renderQuizSetup(root);
  else if (quiz.screen === 'question') renderQuizQuestion(root);
  else renderQuizDone(root);
}

function renderQuizSetup(root) {
  const types = [
    ['formula', 'Name → formula', '“Which equation gives density?”'],
    ['arrange', 'Rearranging', 'Make a different symbol the subject'],
    ['unit', 'Units', 'What is the unit of a quantity?'],
    ['symbol', 'Symbols', 'What does a symbol stand for?'],
    ['calc', 'Calculations', 'Numerical questions with working']
  ];
  root.innerHTML = `
    <div class="page-head">
      <p class="eyebrow"><span class="pulse"></span> Quiz mode</p>
      <h1>Test yourself, <span class="grad">get instant feedback.</span></h1>
      <p class="lede">Multiple-choice and numerical questions generated from the whole 0625 formula set.
        Wrong answers come back at the end with an explanation.</p>
    </div>
    <div class="panel setup quiz-setup">
      <div class="field">
        <label>Questions per round</label>
        <div class="chip-select" id="quizCount">
          ${[5, 10, 20, 30].map((n) => `<button class="pill ${quiz.count === n ? 'active' : ''}" data-count="${n}">${n}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label>Question types</label>
        <div class="toggle-grid">
          ${types.map(([id, label, hint]) => `
            <button class="toggle ${quiz.types[id] ? 'on' : ''}" data-type="${id}" aria-pressed="${!!quiz.types[id]}">
              <span class="tick">${icon('check', 13)}</span>
              <span><b>${label}</b><small>${hint}</small></span>
            </button>`).join('')}
        </div>
      </div>
      <div class="setup-foot">
        <p class="setup-count">${quiz.count} questions · mixed across all topics</p>
        <button class="btn primary big" id="quizStart">Start quiz →</button>
      </div>
    </div>`;
}

function renderQuizQuestion(root) {
  const q = quiz.qs[quiz.idx];
  const total = quiz.qs.length;
  const pct = (quiz.idx / total) * 100;
  const optionsHTML = q.numeric ? `
      <div class="num-answer">
        <input id="numInput" type="text" inputmode="decimal" placeholder="Your answer" value="${esc(quiz.numberValue)}" autocomplete="off" ${quiz.answered ? 'disabled' : ''}>
        <span class="num-unit">${esc(q.unit)}</span>
        <button class="btn primary" id="numSubmit" ${quiz.answered ? 'disabled' : ''}>Check</button>
      </div>` : `
      <div class="options" role="group" aria-label="Answer options">
        ${q.options.map((o, i) => {
          let cls = '';
          if (quiz.answered) {
            if (o.ok) cls = 'correct';
            else if (quiz.selected === i) cls = 'wrong';
          }
          const key = 'ABCD'[i] || '';
          return `<button class="option ${cls}" data-opt="${i}" ${quiz.answered ? 'disabled' : ''}>
              <span class="opt-key mono">${key}</span>
              <span class="opt-html">${o.html}</span>
            </button>`;
        }).join('')}
      </div>`;

  root.innerHTML = `
    <div class="study-top">
      <button class="btn ghost small" id="quizExit">Exit</button>
      <div class="study-progress"><div class="bar"><i style="width:${pct}%"></i></div><span>${quiz.idx + 1} / ${total}</span></div>
      <div class="study-tally"><span class="tally ok">✓ ${quiz.score}</span></div>
    </div>
    <div class="panel quiz-card">
      <span class="quiz-kind">${q.kind}</span>
      <h2 class="quiz-prompt">${q.prompt}</h2>
      ${optionsHTML}
      <div class="quiz-feedback" role="status" aria-live="polite" hidden></div>
      <div class="quiz-foot">
        <span class="kbd-hint">${q.numeric ? 'Type the number and press Enter' : 'Click an answer'}</span>
        <button class="btn primary" id="quizNext" hidden>Next →</button>
      </div>
    </div>`;
}

function answerMC(i) {
  const q = quiz.qs[quiz.idx];
  if (quiz.answered) return;
  quiz.answered = true;
  quiz.selected = i;
  const ok = q.options[i].ok;
  if (ok) quiz.score++; else quiz.wrong.push({ q, chosen: q.options[i] });
  if (q.entryId) { const e = BY_ID.get(q.entryId); if (e) grade(e, ok ? 'known' : 'learning'); }
  renderQuiz();
  showFeedback(ok);
}

function submitNumeric() {
  const q = quiz.qs[quiz.idx];
  if (quiz.answered) return;
  const input = $('#numInput');
  if (!input) return;
  const raw = input.value.replace(/,/g, '').trim();
  if (raw === '' || isNaN(Number(raw))) { input.focus(); return; }
  quiz.numberValue = input.value;
  quiz.answered = true;
  const val = Number(raw);
  const tol = q.tol || Math.max(0.02, Math.abs(q.answer) * 0.01);
  const ok = Math.abs(val - q.answer) <= tol;
  if (ok) quiz.score++; else quiz.wrong.push({ q, chosen: val });
  quiz.selected = ok ? 'num-ok' : 'num-no';
  renderQuiz();
  showFeedback(ok);
}

function showFeedback(ok) {
  const fb = $('.quiz-feedback', $('#view-quiz'));
  const next = $('#quizNext');
  const q = quiz.qs[quiz.idx];
  if (!fb) return;
  fb.hidden = false;
  let extra = '';
  if (q.numeric) extra = `<p class="fb-work">${q.working}</p>`;
  else extra = `<div class="fb-correct"><span class="formula sm">${q.options.find((o) => o.ok).html}</span></div>`;
  fb.className = 'quiz-feedback ' + (ok ? 'good' : 'bad');
  fb.innerHTML = `
    <p class="fb-title">${ok ? '✓ Correct' : '✕ Not quite'}${q.numeric && !ok ? ` — the answer is <b>${fmt(q.answer)} ${esc(q.unit)}</b>` : ''}</p>
    ${extra}
    <p class="fb-explain">${q.numeric ? esc(q.hint || '') : q.explain}</p>`;
  if (next) { next.hidden = false; next.focus(); }
}

function quizNext() {
  quiz.idx++;
  quiz.answered = false; quiz.selected = null; quiz.numberValue = '';
  if (quiz.idx >= quiz.qs.length) { quiz.screen = 'done'; }
  renderQuiz();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderQuizDone(root) {
  const total = quiz.qs.length;
  const pct = total ? Math.round((quiz.score / total) * 100) : 0;
  root.innerHTML = `
    <div class="done-wrap">
      <p class="eyebrow"><span class="pulse"></span> Quiz complete</p>
      <h1 class="done-score">${quiz.score}<span> / ${total}</span></h1>
      <p class="lede">${pct === 100 ? 'Perfect round — every answer correct.' : pct >= 80 ? 'Strong round. Check the ones you missed below.' : pct >= 50 ? 'Decent. Review the misses, then go again.' : 'Use Study mode to build recall first, then come back.'} &nbsp;Score: <b>${pct}%</b></p>
      <div class="done-actions">
        <button class="btn primary" id="quizAgain">New quiz</button>
        <a class="btn" href="#/study">Study mode</a>
        <a class="btn ghost" href="#/formulas">Back to formulas</a>
      </div>
      ${quiz.wrong.length ? `
        <div class="panel missed">
          <h3>Review — ${quiz.wrong.length} missed</h3>
          ${quiz.wrong.map(({ q, chosen }) => `
            <div class="review-row">
              <p class="rv-q">${q.prompt}</p>
              <p class="rv-a"><span class="rv-tag bad">Your answer</span> ${q.numeric ? esc(String(chosen)) + ' ' + esc(q.unit) : `<span class="rv-html">${chosen.html}</span>`}</p>
              <p class="rv-a"><span class="rv-tag good">Correct</span> ${q.numeric ? `<b>${fmt(q.answer)} ${esc(q.unit)}</b> — ${q.working}` : `<span class="rv-html">${q.options.find((o) => o.ok).html}</span>`}</p>
              <p class="rv-x">${q.numeric ? esc(q.hint || '') : q.explain}</p>
            </div>`).join('')}
        </div>` : ''}
    </div>`;
}

function bindQuiz() {
  const root = $('#view-quiz');
  root.addEventListener('click', (ev) => {
    const t = ev.target;
    const cnt = t.closest('[data-count]');
    if (cnt) { quiz.count = Number(cnt.dataset.count); renderQuiz(); return; }
    const typ = t.closest('[data-type]');
    if (typ) { quiz.types[typ.dataset.type] = !quiz.types[typ.dataset.type]; renderQuiz(); return; }
    if (t.closest('#quizStart')) {
      const enabled = Object.keys(quiz.types).filter((k) => quiz.types[k]);
      if (!enabled.length) { toast('Pick at least one question type'); return; }
      if (buildQuiz()) { renderQuiz(); window.scrollTo({ top: 0 }); }
      else toast('Could not build a quiz — try again');
      return;
    }
    if (t.closest('#quizExit')) { quiz.screen = 'setup'; renderQuiz(); return; }
    const opt = t.closest('[data-opt]');
    if (opt) { answerMC(Number(opt.dataset.opt)); return; }
    if (t.closest('#numSubmit')) { submitNumeric(); return; }
    if (t.closest('#quizNext')) { quizNext(); return; }
    if (t.closest('#quizAgain')) { quiz.screen = 'setup'; renderQuiz(); return; }
  });
  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      const inp = ev.target.closest('#numInput');
      if (inp) { ev.preventDefault(); if (quiz.answered) quizNext(); else submitNumeric(); }
    }
  });
}

/* ============================================================
   TOOLKIT VIEW
   ============================================================ */
const conv = { id: CONVERSIONS[0].id, flipped: false, value: '' };

function renderTools() {
  const root = $('#view-tools');
  conv.flipped = false;
  root.innerHTML = `
    <div class="page-head">
      <p class="eyebrow"><span class="pulse"></span> Toolkit</p>
      <h1>The numbers and units <span class="grad">you need in the exam.</span></h1>
      <p class="lede">Constants the 0625 syllabus expects you to know, unit conversions that catch people out,
        and the prefix multipliers from the “Symbols and units” appendix.</p>
    </div>

    <section class="tool-section">
      <h2 class="tool-title"><span class="tt-num">01</span> Physics constants</h2>
      <div class="const-grid">
        ${CONSTANTS.map((c) => `
          <div class="const-card">
            <div class="const-sym">${c.sym}</div>
            <div class="const-body">
              <p class="const-name">${c.name}</p>
              <p class="const-val">${c.val}</p>
              <p class="const-note">${c.note}</p>
            </div>
          </div>`).join('')}
      </div>
    </section>

    <section class="tool-section">
      <h2 class="tool-title"><span class="tt-num">02</span> Unit converter</h2>
      <div class="panel converter">
        <div class="conv-row">
          <label for="convSel" class="sr-only">Conversion</label>
          <select id="convSel">
            ${CONVERSIONS.map((c) => `<option value="${c.id}">${esc(c.name)}: ${esc(c.from)} ⇄ ${esc(c.to)}</option>`).join('')}
          </select>
          <span class="conv-note" id="convNote"></span>
        </div>
        <div class="conv-calc">
          <div class="conv-side">
            <span class="conv-unit" id="convFromUnit"></span>
            <input id="convIn" type="text" inputmode="decimal" placeholder="Enter a value" autocomplete="off">
          </div>
          <button class="conv-swap" id="convSwap" title="Swap direction" aria-label="Swap direction">⇄</button>
          <div class="conv-side result">
            <span class="conv-unit" id="convToUnit"></span>
            <output id="convOut">—</output>
          </div>
        </div>
      </div>
    </section>

    <section class="tool-section">
      <h2 class="tool-title"><span class="tt-num">03</span> Prefix multipliers</h2>
      <div class="prefix-grid">
        ${PREFIXES.map((p) => `
          <div class="prefix-card ${['G', 'µ', 'n'].includes(p.p) ? 'ext' : ''}">
            <span class="prefix-sign">${p.p}</span>
            <span class="prefix-name">${p.name}</span>
            <span class="prefix-mult">${p.f}</span>
          </div>`).join('')}
      </div>
      <p class="hint">Core candidates need M, k, c and m; Extended candidates also need G, µ and n.</p>
    </section>

    <section class="tool-section">
      <h2 class="tool-title"><span class="tt-num">04</span> How the pyramids work</h2>
      <div class="panel explainer">
        <div class="explainer-text">
          <p>Any formula with three quantities can become a pyramid. The quantity on its own goes at the top;
            the two that are multiplied go along the bottom.</p>
          <ol>
            <li><b>To find the top:</b> multiply the two bottom quantities.</li>
            <li><b>To find a bottom quantity:</b> divide the top by the other bottom quantity.</li>
          </ol>
          <p class="hint">Example: <span class="inline-f">v = s / t</span> → top is <b>s</b>; to find <b>s</b>, multiply v × t; to find t, divide s ÷ v.
            Remember that only the triangle layout changes — the relationship never does.</p>
        </div>
        <div class="explainer-demo" id="explainerDemo"></div>
      </div>
    </section>

    <section class="tool-section">
      <div class="panel about-panel">
        <h3><span class="tt-num">05</span> About the content</h3>
        <p>Every entry is mapped to the <b>Cambridge IGCSE Physics (0625)</b> syllabus for examination in
          2023–2025 and 2026–2028 — the subject content for Topics 1–6 plus the
          <em>Symbols and units for physical quantities</em> appendix. The collection holds
          ${TOTAL} entries: ${E.filter((e) => e.level === 'core').length} Core,
          ${E.filter((e) => e.level === 'extended').length} Extended,
          ${E.filter((e) => e.level === 'derived').length} derived working rules,
          ${E.filter((e) => e.level === 'legacy').length} legacy and
          ${E.filter((e) => e.level === 'extra').length} beyond the syllabus.</p>
        <ul class="legend">
          <li><span class="badge lvl-core">Core</span> required for all candidates.</li>
          <li><span class="badge lvl-extended">Extended</span> Supplement content — needed by candidates aiming for grades A*–C.</li>
          <li><span class="badge lvl-derived">Derived</span> not printed in the syllabus: a rearrangement or working rule that follows directly from a syllabus definition.</li>
          <li><span class="badge lvl-legacy">Legacy</span> was in the 0625 syllabus up to 2022 and still appears in older past-paper questions.</li>
          <li><span class="badge lvl-extra">Beyond 0625</span> A Level / other boards — for reference only.</li>
        </ul>
        <p class="hint">Worked examples are checked numerically. If something looks wrong, trust your textbook and the official
          syllabus, and let your teacher know. % efficiency is written “÷ total input”, not “× 100% of total input”.</p>
      </div>
    </section>

    <section class="tool-section">
      <div class="panel tip-panel">
        <h3><span class="tt-num">06</span> Exam-room habits</h3>
        <ul>
          <li>Write the formula <em>first</em>, then substitute — method marks are given for the equation even if the arithmetic slips.</li>
          <li>Convert to SI units before calculating: cm → m, g → kg, minutes → s. 1 m/s = 3.6 km/h, 1 g/cm³ = 1000 kg/m³.</li>
          <li>Give units in every answer, and check they are sensible (a car does not travel at 3 m/s²).</li>
          <li>Rearrange before substituting — it makes the working easier to mark and to check.</li>
          <li>Use g = 9.8 N/kg unless the question says 10 N/kg.</li>
        </ul>
      </div>
    </section>`;

  /* demo pyramid in the explainer */
  const demo = BY_ID.get('speed');
  const demoHolder = $('#explainerDemo');
  if (demo && demoHolder) {
    demoHolder.innerHTML = pyrHTML(demo);
    selectPart(demoHolder, demo, 'left');
    demoHolder.addEventListener('click', (ev) => {
      const part = ev.target.closest('.tri-part');
      if (part) selectPart(demoHolder, demo, part.dataset.part);
    });
    demoHolder.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      const part = ev.target.closest('.tri-part');
      if (!part) return;
      ev.preventDefault(); selectPart(demoHolder, demo, part.dataset.part);
    });
  }

  updateConverter();
}

function updateConverter() {
  const sel = $('#convSel');
  if (!sel) return;
  const c = CONVERSIONS.find((x) => x.id === sel.value) || CONVERSIONS[0];
  const from = conv.flipped ? c.to : c.from;
  const to = conv.flipped ? c.from : c.to;
  $('#convFromUnit').textContent = from;
  $('#convToUnit').textContent = to;
  $('#convNote').textContent = c.note;
  computeConv(c, from, to);
}

function computeConv(c, from, to) {
  const input = $('#convIn');
  const out = $('#convOut');
  if (!input || !out) return;
  const raw = input.value.replace(/,/g, '').trim();
  if (raw === '' || isNaN(Number(raw))) { out.textContent = '—'; return; }
  const x = Number(raw);
  let y;
  if (c.offset) {
    // temperature: from °C to K or K to °C
    const dir = from === '°C' ? +1 : -1;
    y = x + dir * c.offset;
  } else {
    const dir = from === c.from ? 1 : -1;
    y = x * Math.pow(c.factor, dir);
  }
  const abs = Math.abs(y);
  let str;
  if (abs !== 0 && (abs < 1e-3 || abs >= 1e7)) str = y.toExponential(4).replace('e', ' × 10^').replace('+', '');
  else str = String(Number(y.toPrecision(8)));
  out.textContent = str;
}

function bindTools() {
  const root = $('#view-tools');
  root.addEventListener('click', (ev) => {
    if (ev.target.closest('#convSwap')) { conv.flipped = !conv.flipped; updateConverter(); }
  });
  root.addEventListener('input', (ev) => {
    if (ev.target.id === 'convIn') updateConverter();
  });
  root.addEventListener('change', (ev) => {
    if (ev.target.id === 'convSel') { conv.flipped = false; updateConverter(); }
  });
}


/* ============================================================
   ABOUT
   ============================================================ */
function renderAbout() {
  const root = $('#view-about');
  if (!root) return;
  root.innerHTML = `
    <div class="page-head">
      <p class="eyebrow">About</p>
      <h1>What this is, and <em>who made it</em>.</h1>
      <p class="lede">Formula Lab is a revision tool for Cambridge IGCSE Physics 0625 — every equation in the syllabus,
        each with its rearrangements, units, a worked example and an exam tip. No account, no analytics, no ads.</p>
    </div>

    <div class="about-grid">
      <div class="about-main">
        <section class="about-block">
          <h2>What's inside</h2>
          <p>${TOTAL} formulas across all six topics plus the maths and practical skills the syllabus expects. Every card
            carries a clickable pyramid, its rearrangements, a worked example and the mistake people usually make.
            On top of the cards: flashcards, a quiz with <span id="aboutQuestions">314</span> generated questions, live
            one-on-one duels with a leaderboard, and an AI study assistant that knows which formula you have open.</p>
        </section>

        <section class="about-block">
          <h2>How accurate it is</h2>
          <p>Each entry is mapped against the official 0625 syllabus for examination in 2023–2025 and 2026–2028, and
            labelled <span class="badge lvl-core">Core</span> <span class="badge lvl-extended">Extended</span>
            <span class="badge lvl-derived">Derived</span> <span class="badge lvl-legacy">Legacy</span>
            <span class="badge lvl-extra">Beyond 0625</span>. The quiz questions and the tutor's reference notes are
            generated from the same dataset as the cards, so they cannot drift apart.</p>
        </section>

        <section class="about-block">
          <h2>How it's built</h2>
          <p>Hand-written HTML, CSS and JavaScript — no framework, no CDN, no tracking — served by nginx, with a small Go
            service behind it for the live duels and the AI proxy. Two Docker containers, one JSON file of state, and
            self-hosted typefaces (Inter, JetBrains Mono, Source Serif 4).</p>
        </section>

        <section class="about-block">
          <h2>Privacy</h2>
          <p>Your progress, stars and player id stay in this browser. Chat history is stored per player on the server so
            the tutor remembers your thread, and the Clear button wipes it. There is no account, no analytics and no
            third-party script.</p>
        </section>

        <section class="about-block" id="disclaimer">
          <h2>Disclaimer</h2>
          <p>Formula Lab is an independent revision aid. It is not affiliated with, endorsed by or connected to Cambridge
            Assessment International Education; “Cambridge IGCSE” is a trademark of its owner and is used here only to
            say which syllabus the formulas are mapped to.</p>
          <p>Everything here is provided for general study information only, as-is and without warranty of any kind. It is
            written and checked with care, but no guarantee is given that the formulas, worked examples, quiz questions or
            links are complete, accurate or up to date — syllabuses do change. Always check against the official 0625
            syllabus for your exam series, your textbook and your teacher. The AI tutor can be wrong; do not rely on it as
            a sole source.</p>
          <p>Use of this site is at your own risk. To the fullest extent permitted by law, the author accepts no liability
            for any loss, damage, lost marks or other consequences arising from its use, from reliance on any content, or
            from the server being unavailable. Nothing here is legal, medical or professional advice.</p>
          <p>No accounts and no analytics. Progress stays in your browser; chat history stays on this server and can be
            cleared in one click. The source is available under the licence in the repository.</p>
        </section>

        <section class="about-block">
          <h2>Keyboard</h2>
          <ul class="about-keys">
            <li><kbd>/</kbd> or <kbd>⌘K</kbd><span>search the formulas</span></li>
            <li><kbd>R</kbd><span>jump to a random formula</span></li>
            <li><kbd>Space</kbd><span>flip a flashcard</span></li>
            <li><kbd>1</kbd> <kbd>2</kbd><span>grade a flashcard</span></li>
            <li><kbd>Esc</kbd><span>clear a search, leave a session, close the assistant</span></li>
          </ul>
        </section>
      </div>

      <aside class="about-side">
        <div class="panel about-credit">
          <p class="kicker">Made by</p>
          <p class="about-name">Hisham</p>
          <p class="about-built">Built with <b>DeepSeek latest</b>.</p>
          <hr class="about-rule">
          <p class="about-meta">Open source and self-hostable.<br>
            <a href="https://github.com/mhisham11/phys-web" target="_blank" rel="noreferrer noopener">Source on GitHub ↗</a></p>
        </div>
        <dl class="spec spec-tight">
          <div><dt>Formulas</dt><dd>${TOTAL}</dd></div>
          <div><dt>Pyramids</dt><dd>${TRI_ENTRIES.length}</dd></div>
          <div><dt>Quiz questions</dt><dd id="aboutQuestionCount">—</dd></div>
          <div><dt>Topics</dt><dd>${TOPICS.filter((t) => t.id !== 'tm').length}</dd></div>
        </dl>
        <button class="btn small" id="tourStart" type="button">Take the 30-second tour</button>
        <p class="about-fine">Formula Lab is an independent revision project. It is not affiliated with or endorsed by
          Cambridge Assessment International Education. Always check against your official syllabus and your teacher.</p>
      </aside>
    </div>`;

  fetch('/api/stats').then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (d && d.questions) {
      const count = document.getElementById('aboutQuestionCount');
      if (count) count.textContent = d.questions;
      const inline = document.getElementById('aboutQuestions');
      if (inline) inline.textContent = d.questions;
    }
  }).catch(() => {});
}

/* ============================================================
   GLOBAL KEYBOARD + INIT
   ============================================================ */
function isTyping(ev) {
  const t = ev.target;
  if (!t) return false;
  const tag = (t.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
}

document.addEventListener('keydown', (ev) => {
  const typing = isTyping(ev);

  if (((ev.key === 'k' || ev.key === 'K') && (ev.metaKey || ev.ctrlKey)) || (ev.key === '/' && !typing)) {
    ev.preventDefault();
    if (state.view !== 'formulas') location.hash = '#/formulas';
    const input = $('#search');
    if (input) { input.focus(); input.select(); }
    return;
  }
  if (ev.key === 'Escape') {
    if (state.view === 'formulas' && state.q) {
      state.q = '';
      const input = $('#search');
      if (input) { input.value = ''; input.blur(); }
      const clear = $('#clearSearch');
      if (clear) clear.hidden = true;
      renderCards();
    } else if (state.view === 'study' && study.screen === 'card') {
      study.screen = 'setup'; renderStudy();
    } else if (state.view === 'quiz' && quiz.screen === 'question') {
      quiz.screen = 'setup'; renderQuiz();
    }
    return;
  }
  if (!typing && (ev.key === 'r' || ev.key === 'R') && state.view === 'formulas' && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
    randomFormula();
    return;
  }

  /* study keys */
  if (state.view === 'study' && study.screen === 'card') {
    if (ev.key === ' ' || ev.key === 'Spacebar') {
      if (!typing) { ev.preventDefault(); if (!study.flipped) studyFlip(); }
      return;
    }
    if (study.flipped && (ev.key === '1' || ev.key === '2')) {
      ev.preventDefault();
      studyGrade(ev.key === '1' ? 'learning' : 'known');
    }
    return;
  }

  /* quiz keys */
  if (state.view === 'quiz' && quiz.screen === 'question' && !typing) {
    if (ev.key === 'Enter' && quiz.answered) { ev.preventDefault(); quizNext(); }
    if (!quiz.answered && !quiz.qs[quiz.idx].numeric && ['1', '2', '3', '4'].includes(ev.key)) {
      const i = Number(ev.key) - 1;
      if (quiz.qs[quiz.idx].options[i]) { ev.preventDefault(); answerMC(i); }
    }
  }
});

let _printTreeBackup = null;
window.addEventListener('beforeprint', () => {
  $$('details').forEach((d) => { d.dataset.wasOpen = d.open ? '1' : ''; d.open = true; });
  if (state.view === 'formulas' && treeMode()) {
    _printTreeBackup = Object.assign({}, state.expanded);
    TOPICS.forEach((t) => { state.expanded[t.id] = true; });
    renderCards();
  }
});
window.addEventListener('afterprint', () => {
  $$('details').forEach((d) => { if (d.dataset.wasOpen !== '1') d.open = false; });
  if (_printTreeBackup) { state.expanded = _printTreeBackup; _printTreeBackup = null; renderCards(); }
});

function init() {
  bindFormulaView();
  const brand = $('.brand');
  if (brand) brand.addEventListener('click', (ev) => {
    if (state.view === 'formulas') {
      ev.preventDefault();
      clearFilters();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
  bindStudy();
  bindQuiz();
  bindTools();
  if (!location.hash) history.replaceState(null, '', '#/formulas');
  handleRoute();
  updateMastery();
  window.addEventListener('hashchange', handleRoute);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
