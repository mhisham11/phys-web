/* ============================================================
   Formula Lab — quiz question builder (shared)
   ------------------------------------------------------------
   Every wrong option is a near-miss of the right answer: a
   fraction flipped, ÷ where the formula multiplies, a dropped
   square, a symbol read with the meaning it has in a different
   equation — the way the wrong options of a real 0625
   multiple-choice question are written.

   One generator, two consumers:
     • the Quiz tab (site/js/app.js) asks for random questions;
     • tools/gen_quiz.cjs builds the server bank for live duels.
   Both call QGen.create(...), so the two can never drift apart.

   QGen.create({ FORMULAS, F, strip, esc, random }) → { qFormula,
   qArrange, qWrong, qUnit, qSymbol, unitRows }
   ============================================================ */
'use strict';

const QGen = (() => {

  const FRAC_OPEN = '<span class="frac">';
  const FR = (n, d) => `${FRAC_OPEN}<span class="num">${n}</span><span class="sr-only"> over </span><span class="den">${d}</span></span>`;
  const HALF = FR('1', '2');

  /* ------------------------------------------------------------
     Hand-written traps for the equations the automatic mutator
     cannot reach: two-part formulas, √, ∝, words instead of
     symbols. Everything else is generated.
     ------------------------------------------------------------ */
  const MANUAL_TRAPS = {
    'vector-resultant': [
      'R = F<sub>1</sub> + F<sub>2</sub>',
      'R = √(F<sub>1</sub> + F<sub>2</sub>)',
      'R = √(F<sub>1</sub><sup>2</sup> − F<sub>2</sub><sup>2</sup>)'
    ],
    'pythagoras': [
      'c = a<sup>2</sup> + b<sup>2</sup>',
      'c<sup>2</sup> = a<sup>2</sup> − b<sup>2</sup>',
      'a<sup>2</sup> + b<sup>2</sup> = c'
    ],
    'efficiency': [
      'efficiency = total energy input ÷ useful energy output × 100%',
      `efficiency = (total energy input − useful energy output) ÷ total energy input × 100%`,
      'efficiency = useful energy output × total energy input × 100%'
    ],
    'suvat': [
      'v = u + a t<sup>2</sup>',
      `s = u t + ${HALF} a t`,
      'v<sup>2</sup> = u<sup>2</sup> + 2 a s<sup>2</sup>'
    ],
    'emf-pd': [
      'E = W × Q   and   V = W × Q',
      `E = <span class="frac"><span class="num">Q</span><span class="sr-only"> over </span><span class="den">W</span></span>   and   V = <span class="frac"><span class="num">Q</span><span class="sr-only"> over </span><span class="den">W</span></span>`
    ],
    'potential-divider': [
      'R<sub>1</sub> × R<sub>2</sub> = V<sub>1</sub> × V<sub>2</sub>',
      'R<sub>1</sub> ÷ R<sub>2</sub> = V<sub>2</sub> ÷ V<sub>1</sub>'
    ],
    'kwh-cost': [
      'energy (kWh) = power (kW) ÷ time (h)',
      'energy (kWh) = time (h) ÷ power (kW)',
      'energy (kWh) = power (kW) × time (h)<sup>2</sup>'
    ],
    'wire-resistance': [
      'R ∝ l × A',
      'R ∝ A ÷ l',
      'R ∝ l ÷ A<sup>2</sup>'
    ],
    'half-life': [
      'activity after n half-lives = A<sub>0</sub> × 2<sup>n</sup>',
      'activity after n half-lives = A<sub>0</sub> × (1 ÷ 2) × n'
    ],
    'snells-law': [
      `sin i = ${FR('n', 'sin r')}`,
      `sin i = ${FR('sin r', 'n')}`,
      'sin i = n<sup>2</sup> × sin r'
    ],
    'avg-speed': [
      `total distance = ${FR('average speed', 'total time')}`,
      `total distance = ${FR('total time', 'average speed')}`,
      'total distance = average speed × total time<sup>2</sup>',
      `total time = ${FR('average speed', 'total distance')}`,
      `total time = ${FR('total distance', 'average speed')}`,
      'total time = average speed × total distance'
    ],
    'circumference': [
      'C = 2 π r<sup>2</sup>',
      'C = π r',
      'C = π d<sup>2</sup>'
    ],
    'work': [
      `W = <span class="frac"><span class="num">F</span><span class="sr-only"> over </span><span class="den">d</span></span> = ΔE`,
      `W = F d<sup>2</sup> = ΔE`,
      `W = <span class="frac"><span class="num">d</span><span class="sr-only"> over </span><span class="den">F</span></span> = ΔE`
    ],
    'momentum-conservation': [
      'm<sub>1</sub>u<sub>1</sub> + m<sub>2</sub>u<sub>2</sub> = m<sub>1</sub>v<sub>1</sub> − m<sub>2</sub>v<sub>2</sub>',
      'm<sub>1</sub>u<sub>1</sub> − m<sub>2</sub>u<sub>2</sub> = m<sub>1</sub>v<sub>1</sub> + m<sub>2</sub>v<sub>2</sub>',
      'm<sub>1</sub>u<sub>1</sub> + m<sub>2</sub>v<sub>2</sub> = m<sub>1</sub>v<sub>1</sub> + m<sub>2</sub>u<sub>2</sub>'
    ],
    'motion-graphs': [
      'speed = area under a distance–time graph<br><span class="formula-sub">distance travelled = gradient of a speed–time graph</span>',
      'distance travelled = gradient of a distance–time graph<br><span class="formula-sub">speed = area under a speed–time graph</span>',
      'speed = gradient of a speed–time graph<br><span class="formula-sub">distance travelled = area under a distance–time graph</span>'
    ]
  };

  /* ------------------------------------------------------------
     Units — the unit-algebra traps of a 0625 paper. Nothing here
     is "what is the unit of temperature"; every option is a
     compound unit that is one exponent or one swap away.
     ------------------------------------------------------------ */
  const UNIT_ROWS = [
    { ask: 'Which unit is equivalent to the <b>newton (N)</b>?', ok: 'kg m / s²',
      bad: ['kg m / s', 'kg m² / s²', 'kg / (m s²)'],
      why: 'Force = mass × acceleration, so N = kg × m/s².' },
    { ask: 'Which unit is equivalent to the <b>joule (J)</b>?', ok: 'N m',
      bad: ['N / m', 'N m²', 'N / s'],
      why: 'Work = force × distance, so J = N m.' },
    { ask: 'Which unit is equivalent to the <b>watt (W)</b>?', ok: 'J / s',
      bad: ['J s', 'J / s²', 's / J'],
      why: 'Power = energy ÷ time, so W = J/s.' },
    { ask: 'Which unit is equivalent to the <b>pascal (Pa)</b>?', ok: 'N / m²',
      bad: ['N / m', 'N m²', 'N / m³'],
      why: 'Pressure = force ÷ area, so Pa = N/m².' },
    { ask: 'Which unit is equivalent to the <b>coulomb (C)</b>?', ok: 'A s',
      bad: ['A / s', 'A s²', 'A / s²'],
      why: 'Current = charge ÷ time, so Q = I t and C = A s.' },
    { ask: 'Which unit is equivalent to the <b>volt (V)</b>?', ok: 'J / C',
      bad: ['J C', 'C / J', 'J / C²'],
      why: 'p.d. = work done ÷ charge, so V = J/C.' },
    { ask: 'Which unit is equivalent to the <b>ohm (Ω)</b>?', ok: 'V / A',
      bad: ['V A', 'A / V', 'V / A²'],
      why: 'Resistance = p.d. ÷ current, so Ω = V/A.' },
    { ask: 'Which unit is equivalent to the <b>hertz (Hz)</b>?', ok: 's⁻¹',
      bad: ['s', 's⁻²', 's²'],
      why: 'Frequency = 1 ÷ period, so Hz = 1/s.' },
    { ask: 'Which unit is equivalent to the <b>kg m/s</b> of momentum?', ok: 'N s',
      bad: ['N / s', 'N s²', 'N m s'],
      why: 'Momentum p = m v; impulse = F t has the same unit, N s.' },
    { ask: 'Which unit is equivalent to <b>N/kg</b> (gravitational field strength)?', ok: 'm / s²',
      bad: ['m / s', 'N m / kg', 'kg / N'],
      why: 'Weight = mass × g, and g is also the acceleration of free fall, m/s².' },
    { ask: 'Which unit is used for <b>specific heat capacity</b>?', ok: 'J / (kg °C)',
      bad: ['J kg / °C', 'J / (kg °C²)', 'kg °C / J'],
      why: 'c = ΔE ÷ (m Δθ): joules per kilogram per degree.' },
    { ask: 'Which unit is used for <b>specific latent heat</b>?', ok: 'J / kg',
      bad: ['J kg', 'J / kg²', 'kg / J'],
      why: 'E = m L, so L = E ÷ m: energy per kilogram.' },
    { ask: 'Which <b>named unit</b> is the same as kg m²/s²?', ok: 'joule (J)',
      bad: ['newton (N)', 'pascal (Pa)', 'watt (W)'],
      why: 'kg m²/s² = kg × (m/s²) × m = N m = J.' },
    { ask: 'Which <b>named unit</b> is the same as kg/(m s²)?', ok: 'pascal (Pa)',
      bad: ['newton (N)', 'joule (J)', 'watt (W)'],
      why: 'kg/(m s²) = (kg m/s²) ÷ m² = N/m² = Pa.' },
    { ask: 'Which <b>named unit</b> is the same as A s?', ok: 'coulomb (C)',
      bad: ['ampere (A)', 'volt (V)', 'ohm (Ω)'],
      why: 'Q = I t, so charge is current × time.' },
    { ask: 'Which <b>named unit</b> is the same as J/C?', ok: 'volt (V)',
      bad: ['watt (W)', 'ohm (Ω)', 'coulomb (C)'],
      why: 'V = W ÷ Q: energy per unit charge.' },
    { ask: 'Which <b>named unit</b> is the same as V/A?', ok: 'ohm (Ω)',
      bad: ['volt (V)', 'coulomb (C)', 'watt (W)'],
      why: 'R = V ÷ I, so resistance is volts per amp.' },
    { ask: 'Which <b>named unit</b> is the same as J/s?', ok: 'watt (W)',
      bad: ['joule (J)', 'newton (N)', 'pascal (Pa)'],
      why: 'P = E ÷ t: one joule per second is one watt.' },
    { ask: 'The unit normally used for energy on an electricity bill, the <b>kW h</b>, is equal to:', ok: '3.6 × 10⁶ J',
      bad: ['3.6 × 10³ J', '3.6 × 10⁹ J', '360 J'],
      why: '1 kW h = 1000 W × 3600 s = 3.6 × 10⁶ J.' },
    { ask: 'A density of <b>1 g/cm³</b> is the same as:', ok: '1000 kg/m³',
      bad: ['10 kg/m³', '0.001 kg/m³', '100 kg/m³'],
      why: '1 g = 10⁻³ kg and 1 cm³ = 10⁻⁶ m³, so × 1000.' },
    { ask: 'A volume of <b>1 m³</b> is the same as:', ok: '10⁶ cm³',
      bad: ['10² cm³', '10³ cm³', '10⁴ cm³'],
      why: '1 m = 100 cm, so 1 m³ = 100³ cm³ = 10⁶ cm³.' },
    { ask: 'The specific heat capacity of water, <b>4200 J/(kg °C)</b>, in J/(g °C) is:', ok: '4.2 J/(g °C)',
      bad: ['0.42 J/(g °C)', '42 J/(g °C)', '420 J/(g °C)'],
      why: '4200 J warms 1 kg; 1 kg = 1000 g, so 4.2 J warms 1 g by 1 °C.' },
    { ask: 'A speed of <b>1 m/s</b> is the same as:', ok: '3.6 km/h',
      bad: ['0.28 km/h', '0.36 km/h', '36 km/h'],
      why: '× 3600 s → 3600 m/h → ÷ 1000 → 3.6 km/h.' },
    { ask: 'Which unit is equivalent to the <b>newton metre (N m)</b> used for a moment?', ok: 'J',
      bad: ['J / s', 'N / m', 'Pa'],
      why: 'Both work and moment are force × distance, so both use N m = J.' }
  ];

  function create(env) {
    const FORMULAS = env.FORMULAS || [];
    const esc = env.esc || ((s) => String(s));
    const strip = env.strip || ((h) => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    const frac = env.F || ((n, d) => `${FRAC_OPEN}<span class="num">${n}</span><span class="sr-only"> over </span><span class="den">${d}</span></span>`);
    const random = env.random || Math.random;

    const pick = (arr) => arr[Math.floor(random() * arr.length)];
    function shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
      return a;
    }

    const TRI = FORMULAS.filter((e) => e.tri);

    /* ---------------- text helpers ---------------- */
    const canon = (html) => strip(html).toLowerCase()
      .replace(/[×·*]/g, '·')
      .replace(/[−–—]/g, '-')
      .replace(/÷/g, '/')
      .replace(/\.$/, '')
      .replace(/\s+/g, '');

    const isAtom = (x) => /^[A-Za-zΔπθρλµΩ][\wΔπθρλµΩ]*(?:<sub>[^<]*<\/sub>)?(?:<sup>[^<]*<\/sup>)?$/i.test(x);
    const sq = (x) => (isAtom(x) ? `${x}<sup>2</sup>` : `(${x})<sup>2</sup>`);
    const wrapFactor = (x) => (/\s/.test(strip(x)) ? `(${x})` : x);

    /* ---------------- reading the fraction markup ---------------- */
    function fracSpans(html) {
      const out = [];
      let i = 0;
      while ((i = html.indexOf(FRAC_OPEN, i)) !== -1) {
        let j = i + FRAC_OPEN.length, depth = 1;
        while (depth > 0 && j < html.length) {
          const o = html.indexOf('<span', j), c = html.indexOf('</span>', j);
          if (c === -1) break;
          if (o !== -1 && o < c) { depth++; j = o + 5; } else { depth--; j = c + 7; }
        }
        out.push({ start: i, end: j });
        i = j;
      }
      return out;
    }

    function readFrac(html, sp) {
      const s = html.slice(sp.start, sp.end);
      const nTag = '<span class="num">', dTag = '<span class="den">';
      const n0 = s.indexOf(nTag) + nTag.length;
      const n1 = s.indexOf('</span>', n0);
      const d0 = s.indexOf(dTag) + dTag.length;
      const d1 = s.lastIndexOf('</span></span>');
      return { num: s.slice(n0, n1), den: s.slice(d0, d1), start: sp.start, end: sp.end };
    }

    const simpFrac = (n, d) => (strip(d) === '1' ? n : frac(n, d));

    function splitEq(eq) {
      const parts = String(eq).split(' = ');
      return parts.length === 2 ? { lhs: parts[0], rhs: parts[1] } : null;
    }

    function splitAtoms(rhs) {
      const t = rhs.replace(/&nbsp;/g, ' ')
        .replace(/\bsin ([a-z])\b/g, 'sin\u00A0$1')     // "sin i" is one factor
        .replace(/\s*×\s*/g, ' × ')
        .trim();
      const raw = (t.indexOf(' × ') !== -1 ? t.split(' × ') : t.split(/ +/)).map((x) => x.trim()).filter(Boolean);
      if (raw.length < 2) return null;
      const atoms = [];
      for (const a of raw) {
        const x = a.replace(/\u00A0/g, ' ');
        if (x.length > 14 || /[,;:()]/.test(x)) return null;
        if (!/^[A-Za-zΔπθρλµΩ]/.test(x)) return null;
        if (/^[a-z]+$/.test(x) && x.length > 1) return null;   // a word, not a symbol
        atoms.push(x);
      }
      return atoms;
    }

    function mapSpans(rhs, spans, fn) {
      let s = '', last = 0;
      spans.forEach((sp) => {
        const f = readFrac(rhs, sp);
        s += rhs.slice(last, f.start) + fn(f);
        last = f.end;
      });
      return s + rhs.slice(last);
    }

    /* ---------------- the mutator ----------------
       Every trap keeps the subject of the equation and breaks only
       the right-hand side: flip a fraction, multiply where the
       formula divides, divide where it multiplies, drop or add a
       square. Returns whole equations, same shape as the original. */
    function trapsOf(eq) {
      const out = [];
      const parts = String(eq).split(' = ');
      if (parts.length < 2) return out;
      const lhs = parts[0], rhs = parts.slice(1).join(' = ');
      const plain = strip(rhs);
      if (/[∝→←≈±<>+]/.test(plain)) return out;     // not an equation this mutator can read
      const spans = fracSpans(rhs);
      for (const s of spans) if (fracSpans(rhs.slice(s.start, s.end)).length > 1) return out;

      const seen = new Set([canon(eq)]);
      const add = (r) => {
        if (typeof r !== 'string') return;
        const t = r.replace(/\s+/g, ' ').replace(/^\s*×\s*/, '').replace(/\s*×\s*$/, '').trim();
        if (!t) return;
        const whole = lhs + ' = ' + t;
        const k = canon(whole);
        if (seen.has(k)) return;
        seen.add(k); out.push(whole);
      };

      if (spans.length >= 1) {
        /* the same operation on every fraction of the right-hand side */
        add(mapSpans(rhs, spans, (f) => simpFrac(f.den, f.num)));                       // flipped
        add(mapSpans(rhs, spans, (f) => (strip(f.num) === '1' && strip(f.den) === '2')
          ? '2' : `${wrapFactor(f.num)} × ${wrapFactor(f.den)}`));                      // × instead of ÷
        if (spans.some((s) => { const f = readFrac(rhs, s); return /^\d/.test(strip(f.den)) && strip(f.num) !== '1'; })) {
          add(mapSpans(rhs, spans, (f) => (/^\d+(\.\d+)?$/.test(strip(f.den)) ? f.num : frac(f.num, f.den))));
        }
        if (spans.length === 1) {
          const f = readFrac(rhs, spans[0]);
          const pre = rhs.slice(0, f.start), post = rhs.slice(f.end);
          if (strip(f.num) === '1' && strip(f.den) === '2' && !/\(\s*$/.test(pre) && !/\)\s*$/.test(post)) {
            add(pre + post);                                                            // dropped ½
          }
          const half = strip(f.num) === '1' && strip(f.den) === '2';
          if (!/<sup>/.test(rhs) && !half) {
            if (isAtom(f.num)) add(pre + frac(sq(f.num), f.den) + post);                // stray square on top
            if (isAtom(f.den)) add(pre + frac(f.num, sq(f.den)) + post);                // stray square below
          } else if (/<sup>/.test(rhs)) {
            add(pre + frac(f.num.replace(/<sup>2<\/sup>/g, ''), f.den) + post);         // dropped square
          }
        }
        return out;
      }

      if (/[=\-−]/.test(plain)) return out;
      const atoms = splitAtoms(rhs);
      if (!atoms) return out;
      if (atoms.some((a) => canon(a) === canon(lhs))) return out;
      for (let i = 0; i < atoms.length; i++) {
        const rest = atoms.filter((_, k) => k !== i).join(' × ');
        add(frac(rest, atoms[i]));                 // ÷ where the formula multiplies
        add(frac(atoms[i], rest));                 // the other way round
      }
      if (/<sup>2<\/sup>/.test(rhs)) {
        add(rhs.replace(/<sup>2<\/sup>/g, ''));    // dropped square
      } else {
        atoms.forEach((a, i) => {                  // a square that should not be there
          if (isAtom(a)) add(atoms.map((x, k) => (k === i ? sq(x) : x)).join(' × '));
        });
      }
      return out;
    }

    /* ---------------- what is already true for an entry ---------------- */
    function triForms(e) {
      if (!e.tri) return [];
      const t = e.tri.top, l = e.tri.left, r = e.tri.right;
      return [
        `${l[0]} = ${frac(t[0], r[0])}`,
        `${t[0]} = ${l[0]} × ${r[0]}`,
        `${r[0]} = ${frac(t[0], l[0])}`
      ];
    }

    function validForms(e) {
      return [e.formula, ...(e.extraForms || []), ...triForms(e)];
    }

    function trapList(e) {
      const out = [];
      const seen = new Set();
      const valid = new Set(validForms(e).map(canon));
      const add = (html) => {
        const k = canon(html);
        if (!k || valid.has(k) || seen.has(k)) return;
        seen.add(k); out.push(html);
      };
      trapsOf(e.formula).forEach(add);
      (e.extraForms || []).forEach((f) => trapsOf(f).forEach(add));
      (MANUAL_TRAPS[e.id] || []).forEach(add);
      return out;
    }

    /* how alike two entries' equations look — used to pick a
       look-alike equation from another topic as one wrong option */
    function symKeys(e) {
      const k = new Set();
      (e.symbols || []).forEach((s) => {
        strip(s.s).split(',').forEach((x) => { const t = x.replace(/\s+/g, ''); if (t) k.add(t); });
      });
      return k;
    }
    function simScore(a, b) {
      const ka = symKeys(a), kb = symKeys(b);
      let n = 0;
      ka.forEach((x) => { if (kb.has(x)) n += 1; });
      const sa = splitEq(a.formula), sb = splitEq(b.formula);
      if (sa && sb) {
        if (canon(sa.rhs) === canon(sb.rhs)) n += 3;
        const aa = splitAtoms(sa.rhs), ab = splitAtoms(sb.rhs);
        if (aa && ab && aa.length === ab.length) n += 2;
      }
      return n;
    }
    const isSingle = (x) => x.formula.split(' = ').length === 2 && !/&nbsp;|<br>/.test(x.formula);

    function lookAlikes(e) {
      return FORMULAS
        .filter((x) => x.id !== e.id && isSingle(x) && canon(x.formula) !== canon(e.formula))
        .map((x) => ({ x, s: simScore(e, x) }))
        .filter((o) => o.s >= 3)
        .sort((p, q) => q.s - p.s)
        .map((o) => o.x.formula);
    }

    const WATCH = ' The wrong options are near-misses: a flipped fraction, ÷ for ×, or a square in the wrong place.';

    /* ---------------- 1. name → equation ---------------- */
    function qFormula(target) {
      for (let attempt = 0; attempt < 20; attempt++) {
        const e = target || pick(FORMULAS);
        const traps = shuffle(trapList(e));
        const twins = shuffle(lookAlikes(e));
        if (!target && traps.length < 2) continue;
        const chosen = [];
        while (chosen.length < 2 && traps.length) chosen.push(traps.pop());
        if (twins.length) chosen.push(twins.shift());
        while (chosen.length < 3 && traps.length) chosen.push(traps.pop());
        while (chosen.length < 3 && twins.length) chosen.push(twins.shift());
        if (chosen.length < 3) {
          const valid = new Set(validForms(e).map(canon));
          const mine = symKeys(e);
          const filler = shuffle(FORMULAS.filter((x) => isSingle(x) && !valid.has(canon(x.formula))
            && ![...symKeys(x)].some((k) => mine.has(k))))
            .sort((p, q) => (q.topic === e.topic ? 1 : 0) - (p.topic === e.topic ? 1 : 0))
            .map((x) => x.formula);
          while (chosen.length < 3 && filler.length) chosen.push(filler.shift());
        }
        if (chosen.length < 3) return null;
        const options = shuffle([{ html: e.formula, ok: true }, ...chosen.map((h) => ({ html: h, ok: false }))]);
        return {
          kind: 'Formula', entryId: e.id,
          prompt: `Which equation gives <b>${esc(e.name)}</b>?`,
          options,
          explain: `${e.name}: ${e.desc}${WATCH}`
        };
      }
      return null;
    }

    /* ---------------- 2. rearranging ---------------- */
    function qArrange(target, partWanted) {
      for (let attempt = 0; attempt < 20; attempt++) {
        const e = target && target.tri ? target : pick(TRI);
        const t = e.tri.top, l = e.tri.left, r = e.tri.right;
        const orig = e.tri.orig || 'left';
        const forms = {
          top:   { html: `${t[0]} = ${l[0]} × ${r[0]}`, subject: t[0], name: t[1], word: `${t[1]} = ${l[1]} × ${r[1]}` },
          left:  { html: `${l[0]} = ${frac(t[0], r[0])}`, subject: l[0], name: l[1], word: `${l[1]} = ${t[1]} ÷ ${r[1]}` },
          right: { html: `${r[0]} = ${frac(t[0], l[0])}`, subject: r[0], name: r[1], word: `${r[1]} = ${t[1]} ÷ ${l[1]}` }
        };
        /* the form the card already shows is not a rearrangement */
        const parts = ['top', 'left', 'right'].filter((p) => p !== orig && (!partWanted || p === partWanted));
        if (!parts.length) return null;
        const part = partWanted || pick(parts);
        const f = forms[part];
        const wrongs = shuffle(trapsOf(f.html));
        if (wrongs.length < 3) {
          const subject = f.subject + ' = ';
          const extra = (MANUAL_TRAPS[e.id] || []).filter((h) => h.indexOf(subject) === 0 && !validForms(e).some((v) => canon(v) === canon(h)));
          shuffle(extra).forEach((h) => { if (wrongs.length < 3 && !wrongs.some((w) => canon(w) === canon(h))) wrongs.push(h); });
        }
        if (wrongs.length < 3) {
          if (target) return null;
          continue;
        }
        wrongs.length = 3;
        const options = shuffle([{ html: f.html, ok: true }, ...wrongs.map((w) => ({ html: w, ok: false }))]);
        return {
          kind: 'Rearranging', entryId: e.id,
          prompt: `Rearrange <span class="inline-f">${e.formula}</span> to make <b>${f.subject}</b> the subject.`,
          options,
          explain: `Make ${f.name} the subject: ${f.word}.${WATCH}`
        };
      }
      return null;
    }

    /* ---------------- 3. which one is not equivalent ---------------- */
    function qWrong(target) {
      const usable = TRI.filter((e) => splitEq(e.formula) && !/ and /.test(e.formula));
      for (let attempt = 0; attempt < 20; attempt++) {
        const e = target && target.tri ? target : pick(usable);
        if (usable.indexOf(e) === -1) return null;
        const forms = triForms(e);
        const valid = new Set(forms.map(canon).concat([canon(e.formula)]));
        const wrongs = shuffle(forms).flatMap((f) => trapsOf(f)).filter((w) => !valid.has(canon(w)));
        const bad = wrongs[0];
        if (!bad) {
          if (target) return null;
          continue;
        }
        /* the answer IS the trap, so it carries ok: true — every question
           in the app and in the duel bank has exactly one correct option */
        const options = shuffle([...forms.map((h) => ({ html: h, ok: false })), { html: bad, ok: true }]);
        return {
          kind: 'Not equivalent', entryId: e.id,
          prompt: `Three of these equations are equivalent to <span class="inline-f">${e.formula}</span>. Which one is <b>not</b>?`,
          options,
          explain: `The correct rearrangements are ${forms.map((f) => `<b>${strip(f)}</b>`).join(', ')} — <b>${strip(bad)}</b> is the trap.${WATCH}`
        };
      }
      return null;
    }

    /* ---------------- 4. units ---------------- */
    const opt = (t) => `<span class="opt-text">${esc(t)}</span>`;

    function qUnit(row) {
      const r = row || pick(UNIT_ROWS);
      const options = shuffle([
        { html: opt(r.ok), ok: true },
        ...r.bad.map((b) => ({ html: opt(b), ok: false }))
      ]);
      return { kind: 'Units', prompt: r.ask, options, explain: r.why };
    }
    const unitRows = UNIT_ROWS.map((r) => qUnit(r));

    /* ---------------- 5. symbols ---------------- */
    const STOP = new Set(['the', 'of', 'a', 'an', 'in', 'to', 'for', 'is', 'or', 'and', 'from', 'per',
      'on', 'at', 'by', 'that', 'this', 'which', 'its', 'their', 'no', 'not', 'one', 'two', 'each', 'with', 'as']);
    const sigWords = (m) => String(m).toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(/[^a-z°]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w));
    const textKey = (m) => String(m).toLowerCase().replace(/[^a-z0-9]/g, '');
    const SYN = [['speed', 'velocity'], ['distance', 'displacement'], ['energy', 'work'],
      ['temperature', 'heat'], ['extension', 'stretch'], ['charge', 'current']];
    const sigAll = (m) => {
      const w = sigWords(m);
      SYN.forEach((g) => { if (g.some((x) => w.indexOf(x) !== -1)) g.forEach((x) => { if (w.indexOf(x) === -1) w.push(x); }); });
      return w;
    };
    function clashes(a, b) {           // would two meanings both be defensible?
      const ka = textKey(a), kb = textKey(b);
      if (!ka || !kb || ka === kb) return true;
      if (ka.indexOf(kb) !== -1 || kb.indexOf(ka) !== -1) return true;
      const wa = sigAll(a), wb = sigAll(b);
      return wa.some((w) => wb.indexOf(w) !== -1);
    }

    const syms = [];
    const usableMeaning = (m) => {
      const t = String(m);
      return t.length > 1 && t.length <= 46 && !/[=×÷]/.test(t);
    };
    FORMULAS.forEach((e) => (e.symbols || []).forEach((s) => {
      const raw = strip(s.s);
      if (!raw || raw.length > 6 || /,/.test(raw)) return;
      if (!usableMeaning(s.m)) return;
      syms.push({ e, s, key: raw.replace(/\s+/g, '').toLowerCase() });
    }));

    const allMeanings = [];
    const seenMean = new Set();
    syms.forEach((x) => {
      const k = textKey(x.s.m);
      if (!k || seenMean.has(k)) return;
      seenMean.add(k); allMeanings.push(x.s.m);
    });

    function qSymbol(target, symWanted) {
      for (let attempt = 0; attempt < 20; attempt++) {
        let item;
        if (target) {
          const list = syms.filter((x) => x.e === target);
          if (!list.length) return null;
          item = symWanted ? list.find((x) => x.s === symWanted) : list[Math.floor(random() * list.length)];
          if (!item) return null;
        } else {
          /* prefer a symbol that means something else in another equation */
          const withTwins = syms.filter((x) => syms.some((y) => y.key === x.key && y.e !== x.e && !clashes(y.s.m, x.s.m)));
          item = pick(withTwins.length ? withTwins : syms);
        }
        const { e, s } = item;
        const wrongs = [];
        const used = new Set([textKey(s.m)]);
        const tryAdd = (m) => {
          if (wrongs.length >= 3) return;
          const k = textKey(m);
          if (!k || used.has(k)) return;
          if (clashes(m, s.m)) return;
          if (wrongs.some((w) => clashes(w, m))) return;
          used.add(k); wrongs.push(m);
        };
        /* 1. the same symbol with a different meaning elsewhere */
        shuffle(syms.filter((y) => y.key === item.key && y.e !== e)).forEach((y) => tryAdd(y.s.m));
        /* 2. a symbol of a formula in the same topic */
        shuffle(syms.filter((y) => y.e.topic === e.topic && y.e !== e)).forEach((y) => tryAdd(y.s.m));
        /* 3. anything else in the syllabus */
        shuffle(allMeanings).forEach((m) => tryAdd(m));
        if (wrongs.length < 3) {
          if (target) return null;
          continue;
        }
        const options = shuffle([
          { html: opt(s.m), ok: true },
          ...wrongs.map((m) => ({ html: opt(m), ok: false }))
        ]);
        return {
          kind: 'Symbols', entryId: e.id,
          prompt: `In <span class="inline-f">${e.formula}</span>, what does <b>${s.s}</b> stand for?`,
          options,
          explain: `${e.name}: ${s.s} is the ${s.m}${s.u && s.u !== '—' ? `, measured in ${s.u}` : ''}. The same letter means something different in other equations.`
        };
      }
      return null;
    }

    return { qFormula, qArrange, qWrong, qUnit, qSymbol, unitRows, trapsOf };
  }

  return { create };
})();
