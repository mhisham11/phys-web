#!/usr/bin/env node
/* ============================================================
   Build server/quizdata.json from site/js/data.js
   ------------------------------------------------------------
   The multiplayer server needs its own question bank with the
   answers kept server-side. This script asks the same question
   builder the Quiz tab uses (site/js/qgen.js), so the duel and
   the practice quiz ask the same style of question: hard options,
   near-misses, no giveaways.

   Run:  node tools/gen_quiz.cjs
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');

const dataPath = path.join(__dirname, '..', 'site', 'js', 'data.js');
const qgenPath = path.join(__dirname, '..', 'site', 'js', 'qgen.js');
const outPath = path.join(__dirname, '..', 'server', 'quizdata.json');

const src = fs.readFileSync(dataPath, 'utf8') + '\nreturn { FORMULAS, TOPICS };';
const { FORMULAS } = new Function(src)();

const F = (n, d) => `<span class="frac"><span class="num">${n}</span><span class="sr-only"> over </span><span class="den">${d}</span></span>`;
const strip = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function rng(seed) { // deterministic PRNG (mulberry32) so reruns are stable
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20260426);

const QGen = new Function(fs.readFileSync(qgenPath, 'utf8') + '\nreturn QGen;')();
const Q = QGen.create({ FORMULAS, F, strip, esc, random: rand });

const questions = [];
const seenPrompts = new Set();
let n = 0;

/* one question object → one bank entry, with the option order shuffled */
function add(q) {
  if (!q || !q.options) return;
  const ok = q.options.filter((o) => o.ok);
  if (ok.length !== 1) return;
  const key = q.prompt + '|' + strip(ok[0].html);
  if (seenPrompts.has(key)) return;
  const opts = [];
  for (const o of q.options) opts.push(o);
  /* shuffle in place with the seeded PRNG */
  for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
  seenPrompts.add(key);
  questions.push({
    id: 'q' + (++n), kind: q.kind, prompt: q.prompt,
    options: opts.map((o) => o.html),
    answer: opts.findIndex((o) => o.ok),
    explain: q.explain
  });
}

/* ---------- 1. name → equation (near-miss options) ---------- */
for (const e of FORMULAS) add(Q.qFormula(e));

/* ---------- 2. rearranging ---------- */
for (const e of FORMULAS) {
  if (!e.tri) continue;
  for (const part of ['left', 'top', 'right']) add(Q.qArrange(e, part));
}

/* ---------- 3. which rearrangement is the trap ---------- */
for (const e of FORMULAS) if (e.tri) add(Q.qWrong(e));

/* ---------- 4. units (unit algebra, not "unit of temperature") ---------- */
Q.unitRows.forEach(add);

/* ---------- 5. symbols (same letter, different equation) ---------- */
for (const e of FORMULAS) {
  for (const s of (e.symbols || [])) add(Q.qSymbol(e, s));
}

/* ---------- 6. plain-text docs for the AI tutor's grounding ---------- */
const { LEVELS } = new Function(fs.readFileSync(dataPath, 'utf8') + '\nreturn { LEVELS };')();
function plain(html) {
  let out = String(html).replace(
    /<span class="frac"><span class="num">([\s\S]*?)<\/span><span class="sr-only">[\s\S]*?<\/span><span class="den">([\s\S]*?)<\/span><\/span>/g,
    (m, n, d) => `${strip(n)} / ${strip(d)}`
  );
  out = out.replace(/<br\s*\/?>/g, ' ').replace(/&nbsp;/g, ' ');
  return strip(out).replace(/\s*\/\s*/g, ' / ');
}
const docs = {};
for (const e of FORMULAS) {
  const forms = [];
  if (e.tri) {
    const t = e.tri.top, l = e.tri.left, r = e.tri.right;
    forms.push(`${strip(l[0])} = ${strip(t[0])} / ${strip(r[0])}`);
    forms.push(`${strip(t[0])} = ${strip(l[0])} × ${strip(r[0])}`);
    forms.push(`${strip(r[0])} = ${strip(t[0])} / ${strip(l[0])}`);
  }
  for (const f of e.extraForms || []) forms.push(plain(f));
  docs[e.id] = {
    name: e.name,
    section: e.section,
    level: (LEVELS[e.level] || {}).label || e.level,
    formula: plain(e.formula),
    desc: e.desc,
    use: e.use,
    symbols: e.symbols.map((s) => `${strip(s.s)} = ${s.m}${s.u && s.u !== '—' ? ` (${s.u})` : ''}`),
    forms: [...new Set(forms)],
    example: e.example ? `${e.example.q} → ${plain(e.example.a)}` : '',
    tip: e.tip || ''
  };
}
fs.writeFileSync(path.join(__dirname, '..', 'server', 'formuladocs.json'), JSON.stringify(docs));
console.log(`wrote ${Object.keys(docs).length} formula docs → server/formuladocs.json`);

/* ---------- sanity ---------- */
const byKind = {};
questions.forEach((q) => { byKind[q.kind] = (byKind[q.kind] || 0) + 1; });
const bad = questions.filter((q) => q.options.length < 3 || q.answer < 0 || new Set(q.options.map(strip)).size !== q.options.length);
if (bad.length) { console.error('invalid questions:', bad.map((q) => q.id + ' ' + q.prompt)); process.exit(1); }

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({ questions }, null, 0));
console.log(`wrote ${questions.length} questions → ${outPath}`);
console.log('by kind:', JSON.stringify(byKind));
