#!/usr/bin/env node
/* ============================================================
   Check the quiz question builder: every question must have
   one right answer, four distinct options and no giveaway
   distractors. Also checks the server bank.

   Run:  node tools/verify_quiz.cjs
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

const { FORMULAS } = new Function(fs.readFileSync(path.join(root, 'site/js/data.js'), 'utf8') + '\nreturn { FORMULAS };')();
const QGen = new Function(fs.readFileSync(path.join(root, 'site/js/qgen.js'), 'utf8') + '\nreturn QGen;')();
const F = (n, d) => `<span class="frac"><span class="num">${n}</span><span class="sr-only"> over </span><span class="den">${d}</span></span>`;
const strip = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let seed = 991;
const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const Q = QGen.create({ FORMULAS, F, strip, esc, random: rand });

let fails = 0, n = 0;
const seenPrompts = new Set();
function check(q, where) {
  if (!q) return;
  n++;
  const bad = [];
  const opts = q.options;
  if (opts.filter((o) => o.ok).length !== 1) bad.push('not exactly one answer');
  if (opts.length !== 4) bad.push('not four options');
  const texts = opts.map((o) => strip(o.html).toLowerCase());
  if (new Set(texts).size !== texts.length) bad.push('duplicate options');
  /* the old Rearranging questions gave themselves away with "t = s + v" options */
  if (q.kind === 'Rearranging' || q.kind === 'Not equivalent') {
    opts.forEach((o) => {
      if (o.ok) return;
      const t = strip(o.html);
      if (/[+−]/.test(t)) bad.push('giveaway option: ' + t);
    });
  }
  opts.forEach((o) => {
    if (/^(true|false|none of)/i.test(strip(o.html))) bad.push('filler option: ' + strip(o.html));
  });
  if (!q.explain || !q.prompt) bad.push('missing text');
  if (bad.length) { fails++; console.log('FAIL', where, q.kind, bad.join(', '), '\n   ', q.prompt.replace(/<[^>]+>/g, ''), '\n   ', texts.join(' | ')); }
  seenPrompts.add(q.prompt);
}

const kinds = [['formula', () => Q.qFormula()], ['arrange', () => Q.qArrange()], ['wrong', () => Q.qWrong()],
  ['unit', () => Q.qUnit()], ['symbol', () => Q.qSymbol()]];

for (const [name, gen] of kinds) {
  for (let i = 0; i < 400; i++) check(gen(), name);
  console.log(`${name}: 400 random questions ok`);
}

/* no question type may give itself away with a single-word prompt */
const unitPrompts = Q.unitRows.map((q) => strip(q.prompt).toLowerCase());
const trivial = unitPrompts.filter((p) => /^what is the unit of (temperature|time|mass|length)/.test(p));
if (trivial.length) { fails++; console.log('FAIL trivial unit question:', trivial); }

/* the server bank built by tools/gen_quiz.cjs */
const bank = JSON.parse(fs.readFileSync(path.join(root, 'server/quizdata.json'), 'utf8'));
const ids = new Set(), prompts = new Set();
for (const q of bank.questions) {
  if (ids.has(q.id)) { fails++; console.log('FAIL duplicate id', q.id); }
  ids.add(q.id);
  if (prompts.has(q.prompt + strip(q.options[q.answer]))) { fails++; console.log('FAIL duplicate question', q.prompt); }
  prompts.add(q.prompt + strip(q.options[q.answer]));
  if (q.answer < 0 || q.answer >= q.options.length) { fails++; console.log('FAIL bad answer index', q.id); }
  if (new Set(q.options.map(strip)).size !== q.options.length) { fails++; console.log('FAIL duplicate bank option', q.id); }
  if (q.options.length !== 4) { fails++; console.log('FAIL bank options != 4', q.id); }
}
const byKind = {};
bank.questions.forEach((q) => { byKind[q.kind] = (byKind[q.kind] || 0) + 1; });
console.log('bank:', bank.questions.length, JSON.stringify(byKind));

if (fails) { console.error(`\n${fails} problem(s)`); process.exit(1); }
console.log(`\nall good — ${n} generated questions checked, no giveaways`);
