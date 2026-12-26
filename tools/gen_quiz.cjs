#!/usr/bin/env node
/* ============================================================
   Build server/quizdata.json from site/js/data.js
   ------------------------------------------------------------
   The multiplayer server needs its own question bank with the
   answers kept server-side. This script derives ~300 MCQs from
   the same dataset the site uses, so the two never drift apart.

   Run:  node tools/gen_quiz.cjs
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');

const dataPath = path.join(__dirname, '..', 'site', 'js', 'data.js');
const outPath = path.join(__dirname, '..', 'server', 'quizdata.json');

const src = fs.readFileSync(dataPath, 'utf8') + '\nreturn { FORMULAS, TOPICS };';
const { FORMULAS } = new Function(src)();

const F = (n, d) => `<span class="frac"><span class="num">${n}</span><span class="den">${d}</span></span>`;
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
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const questions = [];
let n = 0;

function add(kind, prompt, correctHtml, wrongPool, explain) {
  const seen = new Set([strip(correctHtml).toLowerCase()]);
  const wrongs = [];
  for (const w of shuffle(wrongPool)) {
    const k = strip(w).toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k); wrongs.push(w);
    if (wrongs.length === 3) break;
  }
  if (wrongs.length < 2) return; // too few distinct distractors
  const opts = shuffle([{ html: correctHtml, ok: true }, ...wrongs.map((w) => ({ html: w, ok: false }))]);
  const answer = opts.findIndex((o) => o.ok);
  questions.push({ id: 'q' + (++n), kind, prompt, options: opts.map((o) => o.html), answer, explain });
}

/* ---------- 1. name → formula ---------- */
for (const e of FORMULAS) {
  const sameTopic = FORMULAS.filter((x) => x.id !== e.id && x.topic === e.topic).map((x) => x.formula);
  const others = FORMULAS.filter((x) => x.id !== e.id).map((x) => x.formula);
  const pool = [...shuffle(sameTopic).slice(0, 6), ...shuffle(others).slice(0, 8)];
  add('Formula', `Which equation gives <b>${esc(e.name)}</b>?`, e.formula, pool, `${e.name}: ${e.desc}`);
}

/* ---------- 2. rearranging ---------- */
for (const e of FORMULAS) {
  if (!e.tri) continue;
  const t = e.tri.top, l = e.tri.left, r = e.tri.right;
  const forms = {
    top:   { html: `${t[0]} = ${l[0]} × ${r[0]}`, word: `${t[1]} = ${l[1]} × ${r[1]}`, subject: t[0], name: t[1] },
    left:  { html: `${l[0]} = ${F(t[0], r[0])}`,   word: `${l[1]} = ${t[1]} ÷ ${r[1]}`, subject: l[0], name: l[1] },
    right: { html: `${r[0]} = ${F(t[0], l[0])}`,   word: `${r[1]} = ${t[1]} ÷ ${l[1]}`, subject: r[0], name: r[1] }
  };
  const parts = ['top', 'left', 'right'];
  for (const part of parts) {
    const f = forms[part];
    let wrongs;
    if (part === 'top') {
      wrongs = [`${t[0]} = ${F(l[0], r[0])}`, `${t[0]} = ${F(r[0], l[0])}`, `${t[0]} = ${l[0]} + ${r[0]}`];
    } else if (part === 'left') {
      wrongs = [`${l[0]} = ${t[0]} × ${r[0]}`, `${l[0]} = ${F(r[0], t[0])}`, `${l[0]} = ${t[0]} + ${r[0]}`];
    } else {
      wrongs = [`${r[0]} = ${t[0]} × ${l[0]}`, `${r[0]} = ${F(l[0], t[0])}`, `${r[0]} = ${t[0]} + ${l[0]}`];
    }
    // keep the orig part (the card's own form) out: asking to "rearrange" into the same form is trivial
    if ((e.tri.orig || 'left') === part) continue;
    add('Rearranging',
      `Rearrange <span class="inline-f">${e.formula}</span> to make <b>${f.subject}</b> the subject.`,
      f.html, wrongs,
      `Make ${f.name} the subject: ${f.word}`);
  }
}

/* ---------- 3. units ---------- */
const allUnits = [];
for (const e of FORMULAS) for (const s of e.symbols) if (s.u && s.u !== '—' && strip(s.u).length <= 14) allUnits.push(s.u);
for (const e of FORMULAS) {
  let perEntry = 0;
  for (const s of e.symbols) {
    if (!s.u || s.u === '—' || strip(s.u).length > 14) continue;
    if (perEntry >= 2) break;
    perEntry++;
    const shortMeaning = s.m.replace(/\(\s*(magnitude|no unit|or [^)]*)\s*\)/gi, '').replace(/\s+/g, ' ').trim();
    add('Units', `What is the unit of <b>${s.s}</b> (${esc(shortMeaning)})?`,
      `<span class="opt-text">${esc(s.u)}</span>`,
      allUnits.filter((u) => strip(u) !== strip(s.u)).map((u) => `<span class="opt-text">${esc(u)}</span>`),
      `${e.name}: ${s.s} is the ${s.m}, measured in ${s.u}.`);
  }
}

/* ---------- 4. symbols ---------- */
const allMeanings = [];
for (const e of FORMULAS) for (const s of e.symbols) allMeanings.push(s.m);
for (const e of FORMULAS) {
  let perEntry = 0;
  for (const s of e.symbols) {
    if (perEntry >= 2) break;
    perEntry++;
    add('Symbols', `In <span class="inline-f">${e.formula}</span>, what does <b>${s.s}</b> stand for?`,
      `<span class="opt-text">${esc(s.m)}</span>`,
      allMeanings.filter((m) => m.trim().toLowerCase() !== s.m.trim().toLowerCase()).map((m) => `<span class="opt-text">${esc(m)}</span>`),
      `${e.name}: ${s.s} = ${s.m}${s.u && s.u !== '—' ? `, measured in ${s.u}` : ''}.`);
  }
}

/* ---------- 5. plain-text docs for the AI tutor's grounding ---------- */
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
