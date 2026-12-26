#!/usr/bin/env node
/* ============================================================
   Formula accuracy audit
   ------------------------------------------------------------
   1. every equation required by the IGCSE 0625 syllabus has a card
   2. worked-example arithmetic is recomputed independently
   3. structural sanity (ids, levels, symbols, triangles)

   Run:  node tools/verify_formulas.cjs
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'site', 'js', 'data.js'), 'utf8') + '\nreturn { FORMULAS };';
const { FORMULAS } = new Function(src)();
const byId = new Map(FORMULAS.map((e) => [e.id, e]));
const strip = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

let problems = 0;
const fail = (msg) => { problems++; console.log('  FAIL ' + msg); };

/* ---------- 1. syllabus manifest (0625, Core + Extended) ---------- */
const REQUIRED = [
  // 1 Motion, forces and energy
  'speed', 'avg-speed', 'acceleration', 'motion-graphs', 'vector-resultant',
  'weight', 'density', 'hookes-law', 'f-ma', 'moment', 'moments-principle',
  'momentum', 'impulse', 'momentum-conservation',
  'kinetic-energy', 'gpe', 'work', 'power', 'efficiency',
  'pressure', 'liquid-pressure',
  // 2 Thermal physics
  'kelvin', 'gas-law', 'shc',
  // 3 Waves
  'wave-speed', 'snells-law', 'critical-angle', 'refractive-index-speed', 'echo-sonar',
  // 4 Electricity and magnetism
  'charge-current', 'emf-pd', 'resistance', 'wire-resistance',
  'electrical-power', 'electrical-energy', 'kwh-cost',
  'series-resistance', 'parallel-resistance', 'potential-divider',
  'transformer-ratio', 'transformer-power', 'power-loss',
  // 5 Nuclear physics
  'half-life', 'decay-equations',
  // 6 Space physics
  'orbital-speed', 'hubble',
  // Maths / practical skills appendix
  'circumference', 'area-rectangle', 'area-triangle', 'area-circle',
  'volume-block', 'volume-cylinder', 'pythagoras', 'averaging'
];
console.log('1) syllabus manifest');
for (const id of REQUIRED) {
  if (!byId.has(id)) fail(`missing syllabus equation: ${id}`);
}
const optional = ['latent-heat', 'period-frequency', 'suvat'];
console.log(`   ${REQUIRED.length} required equations checked · ${optional.filter((i) => byId.has(i)).length} extra cards present`);

/* ---------- 2. recompute the worked examples ---------- */
console.log('2) worked-example arithmetic');
const near = (a, b, tol) => Math.abs(a - b) <= (tol === undefined ? Math.max(0.01, Math.abs(b) * 0.005) : tol);
const CHECKS = [
  ['speed', 240 / 20],
  ['avg-speed', 12000 / 900],
  ['acceleration', (26 - 8) / 6],
  ['weight', 5 * 9.8],
  ['density', 270 / 100],
  ['hookes-law', 6 / 0.04],
  ['f-ma', 3000 / 1200],
  ['moment', 20 * 0.30],
  ['moments-principle', (6 * 0.20) / 0.30],
  ['momentum', 0.15 * 8],
  ['impulse', (0.5 * 6) / 0.2],
  ['momentum-conservation', (2 * 3) / 3],
  ['kinetic-energy', 0.5 * 0.2 * 15 * 15],
  ['gpe', 60 * 9.8 * 4],
  ['work', 50 * 4],
  ['power', 900 / 15],
  ['efficiency', (20 / 100) * 100],
  ['pressure', 600 / 0.03],
  ['liquid-pressure', 1000 * 9.8 * 2.5],
  ['vector-resultant', Math.sqrt(3 * 3 + 4 * 4)],
  ['kelvin', 25 + 273],
  ['gas-law', (100 * 300) / 100],
  ['shc', 2 * 4200 * 50],
  ['latent-heat', 0.5 * 3.34e5],
  ['wave-speed', 50 * 0.4],
  ['period-frequency', 1 / 0.02],
  ['snells-law', Math.sin(40 * Math.PI / 180) / Math.sin(25 * Math.PI / 180)],
  ['critical-angle', Math.asin(1 / 1.5) * 180 / Math.PI],
  ['refractive-index-speed', 3e8 / 2e8],
  ['echo-sonar', (1500 * 0.8) / 2],
  ['charge-current', 2.5 * 40],
  ['emf-pd', 12 / 2],
  ['resistance', 6 / 0.3],
  ['electrical-power', 2 * 12],
  ['electrical-energy', 2000 * 300],
  ['kwh-cost', 3 * 0.5 * 15],
  ['series-resistance', 4.5 / (6 + 3)],
  ['parallel-resistance', 1 / (1 / 6 + 1 / 3)],
  ['potential-divider', 6 * 4 / (4 + 2)],
  ['transformer-ratio', 240 * (60 / 1200)],
  ['transformer-power', (0.5 * 240) / 12],
  ['power-loss', 50 * 50 * 2],
  ['half-life', 800 / 8],
  ['orbital-speed', (2 * Math.PI * 7.0e6) / 5.8e3],
  ['hubble', 2.2e7 / 1.0e25],
  ['circumference', 2 * Math.PI * 0.1],
  ['area-rectangle', 0.2 * 0.5],
  ['area-triangle', 0.5 * 0.4 * 0.3],
  ['area-circle', Math.PI * 1 * 1],
  ['volume-block', 2 * 3 * 5],
  ['volume-cylinder', Math.PI * 4 * 10],
  ['pythagoras', Math.sqrt(3 * 3 + 4 * 4)],
  ['averaging', 24 / 20],
  ['suvat', 0 + 2 * 5]
];

const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' };

function normaliseAnswer(text) {
  // "10⁵" / "10⁻¹⁸" → "10^5" / "10^-18", and "20 000" → "20000"
  let t = text.replace(/10\s*([⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)/g, (m, sup) => '10^' + [...sup].map((c) => SUP[c]).join(''));
  for (let i = 0; i < 4; i++) t = t.replace(/(\d)[\s\u00a0\u202f](?=\d{3}(?!\d))/g, '$1');
  return t;
}

function valuesIn(text) {
  const vals = [];
  let m;
  const sci = /(-?\d+(?:\.\d+)?)\s*[×x]\s*10\s*\^\s*(-?\d+)/g;
  while ((m = sci.exec(text))) vals.push(parseFloat(m[1]) * Math.pow(10, parseInt(m[2], 10)));
  const plain = /-?\d+(?:\.\d+)?/g;
  while ((m = plain.exec(text))) vals.push(parseFloat(m[0]));
  return vals;
}

let checked = 0;
for (const [id, expected] of CHECKS) {
  const e = byId.get(id);
  if (!e) { fail(`no entry for ${id}`); continue; }
  const answer = strip(e.example.a);
  const norm = normaliseAnswer(answer);
  const ok = valuesIn(norm).some((n) => {
    if (near(n, expected)) return true;
    // the printed value may simply be rounded (e.g. 3.1 for π)
    const decimals = (String(n).split('.')[1] || '').length;
    const f = Math.pow(10, decimals);
    return Math.abs(Math.round(expected * f) / f - n) < 1e-9;
  });
  if (!ok) fail(`${id}: expected ≈ ${expected} in "${answer.slice(0, 90)}"`);
  checked++;
}
console.log(`   ${checked} worked examples recomputed`);


/* ---------- 3. structural sanity ---------- */
console.log('3) structure');
const ids = new Set();
for (const e of FORMULAS) {
  if (ids.has(e.id)) fail(`duplicate id ${e.id}`);
  ids.add(e.id);
  for (const k of ['name', 'topic', 'section', 'level', 'formula', 'desc', 'use', 'tip', 'example']) {
    if (!e[k]) fail(`${e.id}: missing ${k}`);
  }
  if (!e.symbols || !e.symbols.length) fail(`${e.id}: no symbols`);
  if (e.symbols && e.symbols.some((s) => !s.s || !s.m)) fail(`${e.id}: malformed symbol`);
  if (e.tri) {
    const parts = [e.tri.top, e.tri.left, e.tri.right];
    if (parts.some((p) => !p || !p[0] || !p[1])) fail(`${e.id}: malformed triangle`);
    if (new Set(parts.map((p) => p[0])).size !== 3) fail(`${e.id}: duplicate triangle parts`);
  }
  if (!['core', 'extended', 'derived', 'legacy', 'extra'].includes(e.level)) fail(`${e.id}: bad level`);
}
console.log(`   ${FORMULAS.length} cards · ${FORMULAS.filter((e) => e.tri).length} pyramids`);

/* ---------- summary ---------- */
if (problems) {
  console.log(`\n${problems} problem(s) found`);
  process.exit(1);
}
console.log('\nAll checks passed: syllabus coverage, arithmetic, structure.');
