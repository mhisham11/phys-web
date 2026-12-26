/* ============================================================
   Formula Lab — first-run welcome + quick tour
   A one-time username prompt (also the intro to Live matches),
   then a short anchored tour. Skippable, never blocks the site.
   Depends on app.js globals ($, $$, esc, store, state, toast).
   ============================================================ */
'use strict';

const TOUR = { open: false, step: 0, tip: null, target: null, backup: null };

const TOUR_STEPS = [
  {
    target: '.search-wrap',
    title: 'Find any formula',
    text: 'Search by name, symbol or unit — “density”, “m/s²”, “Δθ”. The slash key jumps here from anywhere.'
  },
  {
    target: '.tree-topic',
    title: 'Topics fold like a folder',
    text: 'Open one topic at a time, or hit Expand all to see every card. The sidebar narrows things down by topic, level, starred or needs work.'
  },
  {
    target: '.tree-topic .card',
    title: 'Every card is a mini lesson',
    text: 'The formula, its rearrangements, the units, a worked example and the mistake people usually make — plus a clickable pyramid.'
  },
  {
    target: '.nav a[data-nav="live"]',
    title: 'Play someone, right now',
    text: 'Live shows who else is on the site. Challenge them to five questions — most correct wins a point on the leaderboard.'
  },
  {
    target: '#chatToggle',
    title: 'Stuck? Ask the tutor',
    text: 'The assistant opens in a side panel and already knows which formula card you are looking at.'
  }
];

const NAME_SUGGESTIONS = ['Newton', 'Curie', 'Fermi', 'Tesla', 'Ohm', 'Volta', 'Faraday', 'Bohr', 'Ampere', 'Joule'];

/* ------------------------------------------------------------ welcome */

function welcomeSuggest() {
  const base = NAME_SUGGESTIONS[Math.floor(Math.random() * NAME_SUGGESTIONS.length)];
  return `${base} ${Math.floor(10 + Math.random() * 89)}`;
}

function showWelcome() {
  const el = document.getElementById('welcome');
  if (!el) return;
  el.hidden = false;
  document.body.classList.add('modal-open');
  const input = document.getElementById('welcomeName');
  if (input) {
    if (!input.placeholder || input.placeholder === 'e.g. Newton 42') input.placeholder = 'e.g. ' + welcomeSuggest();
    setTimeout(() => input.focus(), 140);
  }
}

function closeWelcome(startTourAfter) {
  const el = document.getElementById('welcome');
  if (el) el.hidden = true;
  document.body.classList.remove('modal-open');
  store.set('onboarded', true);
  if (startTourAfter && !store.get('tour', false)) setTimeout(startTour, 420);
}

function submitWelcome() {
  const input = document.getElementById('welcomeName');
  if (!input) return;
  const name = String(input.value || '').trim().slice(0, 18);
  if (!name) { input.focus(); return; }
  store.set('name', name);
  if (typeof LIVE !== 'undefined') { LIVE.name = name; LIVE.nameDraft = name; }
  if (typeof liveRename === 'function') liveRename(name);
  closeWelcome(true);
}

function maybeShowWelcome() {
  if (store.get('onboarded', false) || store.get('name', '')) return;
  showWelcome();
}

/* --------------------------------------------------------------- tour */

function tourTip() {
  if (TOUR.tip) return TOUR.tip;
  const tip = document.createElement('div');
  tip.className = 'tour-tip';
  tip.setAttribute('role', 'dialog');
  tip.setAttribute('aria-label', 'Site tour');
  tip.hidden = true;
  document.body.appendChild(tip);
  TOUR.tip = tip;
  window.addEventListener('resize', placeTour);
  window.addEventListener('scroll', placeTour, true);
  return tip;
}

function startTour() {
  if (state.view !== 'formulas') {
    location.hash = '#/formulas';
    setTimeout(startTour, 380);
    return;
  }
  // open the first topic so there is a real card to point at
  if (!state.expanded.t1) {
    TOUR.backup = Object.assign({}, state.expanded);
    state.expanded.t1 = true;
    renderCards();
  }
  TOUR.open = true;
  TOUR.step = 0;
  tourTip();
  showTourStep();
}

function showTourStep() {
  const steps = TOUR_STEPS;
  if (!TOUR.open) return;
  if (TOUR.step >= steps.length) { endTour(); return; }
  const s = steps[TOUR.step];

  if (TOUR.target) TOUR.target.classList.remove('tour-ring');
  TOUR.target = document.querySelector(s.target) || null;
  if (TOUR.target) {
    TOUR.target.classList.add('tour-ring');
    TOUR.target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
  }

  const tip = tourTip();
  tip.innerHTML = `
    <p class="kicker">Tour · ${TOUR.step + 1} / ${steps.length}</p>
    <h3>${esc(s.title)}</h3>
    <p>${esc(s.text)}</p>
    <div class="tour-foot">
      <button class="link-btn" type="button" data-tour-skip>Skip tour</button>
      <div class="tour-actions">
        ${TOUR.step > 0 ? '<button class="btn small" type="button" data-tour-prev>Back</button>' : ''}
        <button class="btn primary small" type="button" data-tour-next>${TOUR.step === steps.length - 1 ? 'Done' : 'Next'}</button>
      </div>
    </div>`;
  tip.hidden = false;
  tip.style.left = '0px';
  tip.style.top = '0px';
  placeTour();
  setTimeout(placeTour, 340); // after smooth scrolling settles
}

function placeTour() {
  if (!TOUR.open || !TOUR.tip || TOUR.tip.hidden) return;
  const pad = 12;
  const w = TOUR.tip.offsetWidth || 320;
  const h = TOUR.tip.offsetHeight || 160;
  let left = (window.innerWidth - w) / 2;
  let top = window.innerHeight - h - 20;

  if (TOUR.target) {
    const r = TOUR.target.getBoundingClientRect();
    if (r.width || r.height) {
      const below = r.bottom + 14;
      const above = r.top - h - 14;
      if (below + h < window.innerHeight - pad) top = below;
      else if (above > pad) top = above;
      left = r.left + r.width / 2 - w / 2;
    }
  }
  left = Math.max(pad, Math.min(left, window.innerWidth - w - pad));
  top = Math.max(pad, Math.min(top, window.innerHeight - h - pad));
  TOUR.tip.style.left = left + 'px';
  TOUR.tip.style.top = top + 'px';
}

function endTour() {
  TOUR.open = false;
  if (TOUR.target) TOUR.target.classList.remove('tour-ring');
  TOUR.target = null;
  if (TOUR.tip) TOUR.tip.hidden = true;
  if (TOUR.backup) {
    state.expanded = TOUR.backup;
    TOUR.backup = null;
    renderCards();
  }
  store.set('tour', true);
}

/* --------------------------------------------------------------- wiring */

function initOnboard() {
  const form = document.getElementById('welcomeForm');
  if (form) {
    form.addEventListener('submit', (ev) => { ev.preventDefault(); submitWelcome(); });
  }
  const skip = document.getElementById('welcomeSkip');
  if (skip) skip.addEventListener('click', () => closeWelcome(false));
  const overlay = document.getElementById('welcome');
  if (overlay) {
    overlay.addEventListener('click', (ev) => { if (ev.target === overlay) closeWelcome(false); });
  }

  document.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-tour-next]')) {
      TOUR.step += 1;
      showTourStep();
    } else if (ev.target.closest('[data-tour-prev]')) {
      TOUR.step = Math.max(0, TOUR.step - 1);
      showTourStep();
    } else if (ev.target.closest('[data-tour-skip]')) {
      endTour();
    } else if (ev.target.closest('#tourStart')) {
      if (TOUR.open) endTour(); else startTour();
    }
  });

  // Escape closes the tour / welcome before the global handlers run
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if (TOUR.open) { ev.stopPropagation(); ev.preventDefault(); endTour(); return; }
    const welcome = document.getElementById('welcome');
    if (welcome && !welcome.hidden) { ev.stopPropagation(); ev.preventDefault(); closeWelcome(false); }
  }, true);

  maybeShowWelcome();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initOnboard);
else initOnboard();
