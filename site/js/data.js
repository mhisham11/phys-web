/* ============================================================
   IGCSE Physics 0625 — formula dataset
   Content checked against the Cambridge IGCSE Physics (0625)
   syllabus for 2023–2025 and 2026–2028 (subject content and
   "Symbols and units for physical quantities" appendix).

   level:
     core      – required for all candidates
     extended  – Supplement (Extended) content only
     derived   – not printed in the syllabus but a direct,
                 exam-useful rearrangement / working rule
     legacy    – was in the 0625 syllabus up to 2022, still
                 appears in older past-paper questions
     extra     – beyond 0625 (A Level / other boards)
   ============================================================ */

/* fraction helper: F(numerator, denominator) */
const F = (n, d) => `<span class="frac"><span class="num">${n}</span><span class="sr-only"> over </span><span class="den">${d}</span></span>`;
/* symbol helper: S(symbol, meaning, unit) */
const S = (s, m, u) => ({ s, m, u });

const TOPICS = [
  { id: 't1', num: 1, name: 'Motion, forces & energy', short: 'Motion & forces', color: '#d7a24a', section: '1.1 – 1.8' },
  { id: 't2', num: 2, name: 'Thermal physics',        short: 'Thermal',         color: '#d9695e', section: '2.1 – 2.3' },
  { id: 't3', num: 3, name: 'Waves',                  short: 'Waves',           color: '#86b18f', section: '3.1 – 3.4' },
  { id: 't4', num: 4, name: 'Electricity & magnetism',short: 'Electricity',     color: '#7f96cf', section: '4.1 – 4.5' },
  { id: 't5', num: 5, name: 'Nuclear physics',        short: 'Nuclear',         color: '#a98bc9', section: '5.1 – 5.2' },
  { id: 't6', num: 6, name: 'Space physics',          short: 'Space',           color: '#5aa9a7', section: '6.1 – 6.2' },
  { id: 'tm', num: 0, name: 'Maths & practical skills', short: 'Maths toolkit', color: '#9a948a', section: 'Appendix' }
];

const LEVELS = {
  core:     { label: 'Core',        hint: 'Required for all candidates' },
  extended: { label: 'Extended',    hint: 'Supplement / Extended content only' },
  derived:  { label: 'Derived',     hint: 'Not a required equation — a useful rearrangement or working rule' },
  legacy:   { label: 'Legacy',      hint: 'Was in the 0625 syllabus up to 2022; still used in older past papers' },
  extra:    { label: 'Beyond 0625', hint: 'Not in the 0625 syllabus — for reference / A Level' }
};

const CONSTANTS = [
  { sym: 'g',  name: 'Acceleration of free fall / gravitational field strength (Earth)', val: '9.8 N/kg', note: '≈ 10 N/kg is often used for estimates' },
  { sym: 'c',  name: 'Speed of electromagnetic waves in a vacuum', val: '3.0 × 10<sup>8</sup> m/s', note: 'Same for all EM waves: radio → gamma' },
  { sym: '—',  name: 'Speed of sound in air', val: '330 – 350 m/s', note: 'Faster in liquids, faster still in solids' },
  { sym: 'H<sub>0</sub>', name: 'Hubble constant (current estimate)', val: '2.2 × 10<sup>−18</sup> s<sup>−1</sup>', note: 'Age of the Universe ≈ 1/H<sub>0</sub> ≈ 1.4 × 10<sup>10</sup> years' },
  { sym: 'ρ',  name: 'Density of water', val: '1.0 g/cm<sup>3</sup> = 1000 kg/m<sup>3</sup>', note: 'Useful for floating / sinking checks' },
  { sym: 'c',  name: 'Specific heat capacity of water', val: '4200 J/(kg °C)', note: '= 4.2 J/(g °C)' },
  { sym: 'f',  name: 'Human hearing range', val: '20 Hz – 20 000 Hz', note: 'Ultrasound is any frequency above 20 kHz' },
  { sym: '—',  name: 'Melting / boiling point of water', val: '0 °C and 100 °C', note: 'At standard atmospheric pressure' }
];

const CONVERSIONS = [
  { id: 'speed',  name: 'Speed',            from: 'm/s',   to: 'km/h',  factor: 3.6,  note: '× 3.6 to go m/s → km/h, ÷ 3.6 to go back' },
  { id: 'temp',   name: 'Temperature',      from: '°C',    to: 'K',     offset: 273,  note: 'T(K) = θ(°C) + 273. A change of 1 °C = 1 K' },
  { id: 'dens',   name: 'Density',          from: 'g/cm³', to: 'kg/m³', factor: 1000, note: '× 1000 (1 g/cm³ = 1000 kg/m³)' },
  { id: 'vol',    name: 'Volume',           from: 'cm³',   to: 'm³',    factor: 1e-6, note: '÷ 1 000 000 (1 m³ = 10⁶ cm³)' },
  { id: 'energy', name: 'Energy',           from: 'kWh',   to: 'J',     factor: 3.6e6, note: '1 kWh = 3.6 × 10⁶ J' },
  { id: 'power',  name: 'Power',            from: 'kW',    to: 'W',     factor: 1000, note: '× 1000' },
  { id: 'length', name: 'Length',           from: 'km',    to: 'm',     factor: 1000, note: '× 1000' },
  { id: 'time',   name: 'Time',             from: 'min',   to: 's',     factor: 60,   note: '× 60 (× 3600 for hours → seconds)' }
];

const PREFIXES = [
  { p: 'G', name: 'giga',  f: '10⁹',  m: 1e9 },
  { p: 'M', name: 'mega',  f: '10⁶',  m: 1e6 },
  { p: 'k', name: 'kilo',  f: '10³',  m: 1e3 },
  { p: 'c', name: 'centi', f: '10⁻²', m: 1e-2 },
  { p: 'm', name: 'milli', f: '10⁻³', m: 1e-3 },
  { p: 'µ', name: 'micro', f: '10⁻⁶', m: 1e-6 },
  { p: 'n', name: 'nano',  f: '10⁻⁹', m: 1e-9 }
];

const FORMULAS = [

  /* ==================== 1  MOTION, FORCES AND ENERGY ==================== */

  {
    id: 'vector-resultant', name: 'Resultant of two perpendicular vectors', topic: 't1', section: '1.1 Physical quantities', level: 'extended',
    formula: `R = √(F<sub>1</sub><sup>2</sup> + F<sub>2</sub><sup>2</sup>)`,
    extraForms: [`tan θ = ${F('F<sub>2</sub>', 'F<sub>1</sub>')}`],
    desc: 'When two forces (or velocities) act at right angles, their resultant is found with Pythagoras’ theorem. The direction is found from a scale drawing or with trigonometry.',
    use: 'Use it for two perpendicular forces or velocities — e.g. a boat crossing a river or a plane in a crosswind.',
    symbols: [S('R', 'resultant (magnitude)', 'N or m/s'), S('F<sub>1</sub>, F<sub>2</sub>', 'the two perpendicular vectors', 'N or m/s'), S('θ', 'angle of the resultant to F₁', '°')],
    example: {
      q: 'A 3.0 N force acts north and a 4.0 N force acts east on the same point. Find the magnitude of the resultant.',
      a: 'R = √(3.0² + 4.0²) = √(9 + 16) = √25 = <b>5.0 N</b>'
    },
    tip: 'Vectors add tip-to-tail; you can also draw them to scale and measure. For vectors not at right angles, a scale drawing is the 0625 method.',
    keys: 'vector resultant pythagoras perpendicular right angle forces velocities direction'
  },

  {
    id: 'speed', name: 'Speed', topic: 't1', section: '1.2 Motion', level: 'core',
    formula: `v = ${F('s', 't')}`,
    tri: { top: ['s', 'distance'], left: ['v', 'speed'], right: ['t', 'time'] },
    desc: 'Speed is the distance travelled per unit time. It is a scalar — it has size but no direction.',
    use: 'Use it to find how fast something moves when you know the distance covered and the time taken.',
    symbols: [S('v', 'speed', 'm/s'), S('s', 'distance travelled', 'm'), S('t', 'time', 's')],
    example: {
      q: 'A cyclist travels 240 m in 20 s. Find her speed.',
      a: 'v = s ÷ t = 240 ÷ 20 = <b>12 m/s</b>'
    },
    tip: 'Keep units consistent: metres with seconds gives m/s. 1 m/s = 3.6 km/h. On a distance–time graph, speed is the gradient.',
    keys: 'velocity distance time motion kilometre per hour'
  },

  {
    id: 'avg-speed', name: 'Average speed', topic: 't1', section: '1.2 Motion', level: 'core',
    formula: `average speed = ${F('total distance travelled', 'total time taken')}`,
    tri: { top: ['total distance', 'distance'], left: ['average speed', 'average speed'], right: ['total time', 'time'] },
    desc: 'The total distance of a whole journey divided by the total time it took, including any stops.',
    use: 'Use it when the speed changes during a journey and you want one overall value for the trip.',
    symbols: [S('total distance', 'the whole length of the journey', 'm'), S('total time', 'the whole duration, including stops', 's'), S('average speed', 'the single speed that would give the same journey time', 'm/s')],
    example: {
      q: 'A bus travels 12 km in 15 minutes. Find its average speed in m/s.',
      a: '12 km = 12 000 m, 15 min = 900 s → average speed = 12 000 ÷ 900 ≈ <b>13.3 m/s</b>'
    },
    tip: 'Do not average the separate speeds unless the times are equal. Convert km → m and min → s first.',
    keys: 'mean speed total distance total time journey'
  },

  {
    id: 'acceleration', name: 'Acceleration', topic: 't1', section: '1.2 Motion', level: 'extended',
    formula: `a = ${F('Δv', 'Δt')} = ${F('v − u', 't')}`,
    tri: { top: ['Δv', 'change in velocity'], left: ['a', 'acceleration'], right: ['Δt', 'time taken'] },
    desc: 'Acceleration is the change in velocity per unit time. Slowing down is a negative acceleration (deceleration).',
    use: 'Use it to find how quickly velocity changes — speeding up, slowing down or changing direction.',
    symbols: [S('a', 'acceleration', 'm/s²'), S('v', 'final velocity', 'm/s'), S('u', 'initial velocity', 'm/s'), S('t', 'time taken (Δt)', 's')],
    example: {
      q: 'A car speeds up from 8 m/s to 26 m/s in 6.0 s. Find its acceleration.',
      a: 'a = (v − u) ÷ t = (26 − 8) ÷ 6.0 = <b>3.0 m/s²</b>'
    },
    tip: 'Acceleration is a vector: slowing down gives a negative value. On a speed–time graph, acceleration = gradient.',
    keys: 'deceleration delta v change in velocity rate'
  },

  {
    id: 'motion-graphs', name: 'Motion graphs: gradient & area', topic: 't1', section: '1.2 Motion', level: 'core', type: 'method',
    formula: `speed = gradient of a distance–time graph<br><span class="formula-sub">distance travelled = area under a speed–time graph</span>`,
    desc: 'Two graph rules replace a formula. The gradient of a straight line on a distance–time graph is the speed; the area under a speed–time graph is the distance travelled.',
    use: 'Use these to find speed, acceleration and distance from graphs without an equation.',
    symbols: [S('gradient', 'rise ÷ run of the line', '—'), S('area', 'for constant speed: rectangle = height × width; for constant acceleration: triangle = ½ × base × height', '—')],
    example: {
      q: 'A speed–time graph rises from 0 to 20 m/s in 4 s, then stays at 20 m/s for 6 s. Find the distance travelled.',
      a: 'Triangle: ½ × 4 × 20 = 40 m. Rectangle: 20 × 6 = 120 m. Total = <b>160 m</b>'
    },
    tip: 'Gradient of a speed–time graph = acceleration (Extended). Flat section on a distance–time graph = at rest; flat section on a speed–time graph = constant speed.',
    keys: 'graph gradient area distance time speed time graph acceleration'
  },

  {
    id: 'weight', name: 'Weight & gravitational field strength', topic: 't1', section: '1.3 Mass & weight', level: 'core',
    formula: `W = m g`,
    tri: { top: ['W', 'weight'], left: ['m', 'mass'], right: ['g', 'field strength'], orig: 'top' },
    desc: 'Weight is the force of gravity on a mass. Mass (kg) is the amount of matter and never changes; weight (N) depends on the gravitational field strength g.',
    use: 'Use it to convert between mass and weight, or to find the gravitational field strength of a planet.',
    symbols: [S('W', 'weight (a force)', 'N'), S('m', 'mass', 'kg'), S('g', 'gravitational field strength (= acceleration of free fall)', 'N/kg or m/s²')],
    example: {
      q: 'What is the weight of a 5.0 kg bag on Earth (g = 9.8 N/kg)?',
      a: 'W = m g = 5.0 × 9.8 = <b>49 N</b>'
    },
    tip: 'g = 9.8 N/kg on Earth (often rounded to 10 for estimates). g is also the acceleration of free fall, so 1 N/kg = 1 m/s².',
    keys: 'mass weight gravity g w mg newton field strength'
  },

  {
    id: 'density', name: 'Density', topic: 't1', section: '1.4 Density', level: 'core',
    formula: `ρ = ${F('m', 'V')}`,
    tri: { top: ['m', 'mass'], left: ['ρ', 'density'], right: ['V', 'volume'] },
    desc: 'Density is mass per unit volume — how much matter is packed into each cubic metre (or cubic centimetre).',
    use: 'Use it to identify materials, to find an unknown mass or volume, or to decide whether an object floats.',
    symbols: [S('ρ', 'density', 'kg/m³ or g/cm³'), S('m', 'mass', 'kg or g'), S('V', 'volume', 'm³ or cm³')],
    example: {
      q: 'A stone has mass 270 g and volume 100 cm³. Find its density.',
      a: 'ρ = m ÷ V = 270 ÷ 100 = <b>2.7 g/cm³</b> (= 2700 kg/m³)'
    },
    tip: '1 g/cm³ = 1000 kg/m³. An object floats if its density is less than the density of the liquid. For an irregular solid, find V by displacement in a measuring cylinder.',
    keys: 'rho mass volume float sink displacement'
  },

  {
    id: 'hookes-law', name: 'Hooke’s law & spring constant', topic: 't1', section: '1.5 Forces', level: 'extended',
    formula: `F = k x`,
    tri: { top: ['F', 'force (load)'], left: ['k', 'spring constant'], right: ['x', 'extension'], orig: 'top' },
    desc: 'The extension of a spring is directly proportional to the force stretching it, up to the limit of proportionality. k is the spring constant — a measure of stiffness.',
    use: 'Use it to relate a stretching force to the extension of a spring or wire.',
    symbols: [S('F', 'force / load', 'N'), S('k', 'spring constant', 'N/m or N/cm'), S('x', 'extension (= new length − original length)', 'm or cm')],
    example: {
      q: 'A spring extends 4.0 cm when a 6.0 N load hangs from it. Find its spring constant in N/m.',
      a: 'x = 4.0 cm = 0.040 m → k = F ÷ x = 6.0 ÷ 0.040 = <b>150 N/m</b>'
    },
    tip: 'x is the extension, not the total length. On a load–extension graph the gradient is k. Beyond the limit of proportionality the graph curves and Hooke’s law no longer applies.',
    keys: 'spring constant extension elastic limit proportionality force'
  },

  {
    id: 'f-ma', name: 'Resultant force: F = ma', topic: 't1', section: '1.5 Forces', level: 'extended',
    formula: `F = m a`,
    tri: { top: ['F', 'resultant force'], left: ['m', 'mass'], right: ['a', 'acceleration'], orig: 'top' },
    desc: 'The resultant (net) force on an object equals its mass times its acceleration. The acceleration is in the same direction as the resultant force.',
    use: 'Use it for any situation where forces cause a change in speed or direction.',
    symbols: [S('F', 'resultant (net) force', 'N'), S('m', 'mass', 'kg'), S('a', 'acceleration', 'm/s²')],
    example: {
      q: 'A 1200 kg car has a resultant force of 3000 N on it. Find its acceleration.',
      a: 'a = F ÷ m = 3000 ÷ 1200 = <b>2.5 m/s²</b>'
    },
    tip: 'Always use the resultant force — add forces in the same direction and subtract forces in opposite directions. Balanced forces (resultant = 0) give zero acceleration: at rest or constant velocity.',
    keys: 'newton second law resultant force mass acceleration net'
  },

  {
    id: 'moment', name: 'Moment of a force', topic: 't1', section: '1.5 Forces', level: 'core',
    formula: `moment = F × d`,
    tri: { top: ['moment', 'turning effect'], left: ['F', 'force'], right: ['d', 'distance from pivot'], orig: 'top' },
    desc: 'The moment of a force is its turning effect about a pivot: force × perpendicular distance from the pivot to the line of action of the force.',
    use: 'Use it for levers, spanners, see-saws, door handles and any situation where a force turns something.',
    symbols: [S('moment', 'moment of the force (also written M)', 'N m'), S('F', 'force applied', 'N'), S('d', 'perpendicular distance from the pivot', 'm')],
    example: {
      q: 'A 20 N force is applied 0.30 m from a pivot, perpendicular to the spanner. Find the moment.',
      a: 'moment = F × d = 20 × 0.30 = <b>6.0 N m</b>'
    },
    tip: 'The unit is N m — not J. The distance must be measured at 90° to the force; if not, use the perpendicular distance.',
    keys: 'turning effect pivot lever spanner newton metre perpendicular'
  },

  {
    id: 'moments-principle', name: 'Principle of moments', topic: 't1', section: '1.5 Forces', level: 'core',
    formula: `sum of clockwise moments = sum of anticlockwise moments`,
    extraForms: [`F<sub>1</sub> d<sub>1</sub> = F<sub>2</sub> d<sub>2</sub>`],
    desc: 'For a beam in equilibrium, the total clockwise moment about any point equals the total anticlockwise moment about the same point.',
    use: 'Use it to find an unknown force or distance when a beam, see-saw or balance is in equilibrium.',
    symbols: [S('F<sub>1</sub>, d<sub>1</sub>', 'force and its perpendicular distance on one side', 'N, m'), S('F<sub>2</sub>, d<sub>2</sub>', 'force and its perpendicular distance on the other side', 'N, m')],
    example: {
      q: 'A 6.0 N weight 0.20 m to the left of a pivot balances a weight 0.30 m to the right. Find the weight on the right.',
      a: 'F₂ = (F₁ d₁) ÷ d₂ = (6.0 × 0.20) ÷ 0.30 = <b>4.0 N</b>'
    },
    tip: 'An object is in equilibrium when the resultant force is zero and the resultant moment is zero. Measure every distance from the same pivot.',
    keys: 'balanced beam seesaw equilibrium clockwise anticlockwise'
  },

  {
    id: 'momentum', name: 'Momentum', topic: 't1', section: '1.6 Momentum', level: 'extended',
    formula: `p = m v`,
    tri: { top: ['p', 'momentum'], left: ['m', 'mass'], right: ['v', 'velocity'], orig: 'top' },
    desc: 'Momentum is “mass in motion”: mass × velocity. It is a vector pointing in the direction of the velocity.',
    use: 'Use it in collision and explosion problems, and whenever direction matters.',
    symbols: [S('p', 'momentum', 'kg m/s'), S('m', 'mass', 'kg'), S('v', 'velocity', 'm/s')],
    example: {
      q: 'A 0.15 kg ball moves at 8.0 m/s. Find its momentum.',
      a: 'p = m v = 0.15 × 8.0 = <b>1.2 kg m/s</b>'
    },
    tip: 'Momentum is a vector: choose one direction as positive and give velocities in the opposite direction a negative sign.',
    keys: 'mass velocity vector kg m/s collision'
  },

  {
    id: 'impulse', name: 'Impulse & rate of change of momentum', topic: 't1', section: '1.6 Momentum', level: 'extended',
    formula: `impulse = F Δt = Δ(m v)`,
    extraForms: [`F = ${F('Δp', 'Δt')}`, `F Δt = m v − m u`],
    desc: 'Impulse is force × the time the force acts, and it equals the change in momentum. Rearranged, the resultant force equals the change in momentum per unit time.',
    use: 'Use it for crumple zones, airbags, catching a ball, and any force acting for a short time.',
    symbols: [S('F', 'force', 'N'), S('Δt', 'time for which the force acts', 's'), S('Δp = Δ(mv)', 'change in momentum', 'kg m/s'), S('impulse', 'force × time', 'N s')],
    example: {
      q: 'A 0.50 kg ball moving at 6.0 m/s is stopped in 0.20 s. Find the average force.',
      a: 'Δp = 0.50 × 6.0 = 3.0 kg m/s → F = Δp ÷ Δt = 3.0 ÷ 0.20 = <b>15 N</b>'
    },
    tip: '1 N s = 1 kg m/s. A longer contact time gives a smaller force for the same change of momentum — that is how airbags and crumple zones work. The area under a force–time graph is the impulse.',
    keys: 'impulse force time change in momentum airbag crumple'
  },

  {
    id: 'momentum-conservation', name: 'Conservation of momentum', topic: 't1', section: '1.6 Momentum', level: 'extended',
    formula: `m<sub>1</sub>u<sub>1</sub> + m<sub>2</sub>u<sub>2</sub> = m<sub>1</sub>v<sub>1</sub> + m<sub>2</sub>v<sub>2</sub>`,
    desc: 'In a closed system (no external resultant force), the total momentum before a collision or explosion equals the total momentum after it.',
    use: 'Use it for collisions, explosions, guns recoiling and trolley experiments.',
    symbols: [S('u<sub>1</sub>, u<sub>2</sub>', 'velocities before', 'm/s'), S('v<sub>1</sub>, v<sub>2</sub>', 'velocities after', 'm/s'), S('m<sub>1</sub>, m<sub>2</sub>', 'the two masses', 'kg')],
    example: {
      q: 'A 2.0 kg trolley at 3.0 m/s hits a stationary 1.0 kg trolley and they move off together. Find their velocity.',
      a: '(2.0 × 3.0) + 0 = (2.0 + 1.0) × v → v = 6.0 ÷ 3.0 = <b>2.0 m/s</b>'
    },
    tip: 'Decide on a positive direction first. Velocities to the left, or “backwards”, are negative. For an explosion the total momentum afterwards is still zero.',
    keys: 'collision explosion recoil total momentum before after trolley'
  },

  {
    id: 'kinetic-energy', name: 'Kinetic energy', topic: 't1', section: '1.7 Energy, work & power', level: 'extended',
    formula: `E<sub>k</sub> = ${F('1', '2')} m v<sup>2</sup>`,
    extraForms: [`m = ${F('2E<sub>k</sub>', 'v<sup>2</sup>')}`, `v = √(2E<sub>k</sub> ÷ m)`],
    desc: 'The energy stored in a moving object depends on its mass and on the square of its speed.',
    use: 'Use it to find energy in collisions, braking distances, or to convert energy between gravitational and kinetic stores.',
    symbols: [S('E<sub>k</sub>', 'kinetic energy', 'J'), S('m', 'mass', 'kg'), S('v', 'speed (or velocity)', 'm/s')],
    example: {
      q: 'Find the kinetic energy of a 0.20 kg ball moving at 15 m/s.',
      a: 'Eₖ = ½ × 0.20 × 15² = ½ × 0.20 × 225 = <b>22.5 J</b>'
    },
    tip: 'Square the velocity, not the mass! Doubling the speed makes Eₖ four times larger. If an object falls freely, loss of GPE = gain in Eₖ (ignoring air resistance).',
    keys: 'ke energy moving speed half m v squared joules'
  },

  {
    id: 'gpe', name: 'Gravitational potential energy', topic: 't1', section: '1.7 Energy, work & power', level: 'extended',
    formula: `ΔE<sub>p</sub> = m g Δh`,
    extraForms: [`m = ${F('ΔE<sub>p</sub>', 'g Δh')}`, `Δh = ${F('ΔE<sub>p</sub>', 'm g')}`, `g = ${F('ΔE<sub>p</sub>', 'm Δh')}`],
    desc: 'The change in gravitational potential energy when an object moves up (or down) depends on its mass, the gravitational field strength and the vertical height change.',
    use: 'Use it for lifts, climbing, falling objects, skiers and roller coasters.',
    symbols: [S('ΔE<sub>p</sub>', 'change in gravitational potential energy', 'J'), S('m', 'mass', 'kg'), S('g', 'gravitational field strength', 'N/kg'), S('Δh', 'change in vertical height', 'm')],
    example: {
      q: 'A 60 kg student climbs a flight of stairs 4.0 m high. Find the gain in GPE (g = 9.8 N/kg).',
      a: 'ΔEₚ = m g Δh = 60 × 9.8 × 4.0 = <b>2352 J ≈ 2.4 kJ</b>'
    },
    tip: 'Δh is the vertical height gained, not the distance along a slope. Going down gives a negative ΔEₚ (energy released).',
    keys: 'gpe gravitational potential energy height mgh weight'
  },

  {
    id: 'work', name: 'Mechanical work done', topic: 't1', section: '1.7 Energy, work & power', level: 'core',
    formula: `W = F d = ΔE`,
    tri: { top: ['W', 'work done'], left: ['F', 'force'], right: ['d', 'distance moved'], orig: 'top' },
    desc: 'Work is done when a force moves an object through a distance. The work done equals the energy transferred.',
    use: 'Use it to find the energy transferred by a force — pushing, lifting or dragging something.',
    symbols: [S('W', 'work done (= energy transferred)', 'J'), S('F', 'force in the direction of motion', 'N'), S('d', 'distance moved in the direction of the force', 'm')],
    example: {
      q: 'A 50 N force pushes a box 4.0 m along the floor. Find the work done.',
      a: 'W = F d = 50 × 4.0 = <b>200 J</b>'
    },
    tip: 'The distance must be along the direction of the force. If the force is at 90° to the motion, no work is done (e.g. the weight of a suitcase carried horizontally).',
    keys: 'work energy transferred force distance joules'
  },

  {
    id: 'power', name: 'Power', topic: 't1', section: '1.7 Energy, work & power', level: 'core',
    formula: `P = ${F('W', 't')} = ${F('ΔE', 't')}`,
    tri: { top: ['ΔE', 'energy transferred'], left: ['P', 'power'], right: ['t', 'time'] },
    desc: 'Power is the rate of transferring energy — work done (or energy transferred) per unit time.',
    use: 'Use it to find how fast energy is transferred by a machine, heater, motor or person.',
    symbols: [S('P', 'power', 'W'), S('W or ΔE', 'work done / energy transferred', 'J'), S('t', 'time', 's')],
    example: {
      q: 'A motor does 900 J of work in 15 s. Find its power.',
      a: 'P = W ÷ t = 900 ÷ 15 = <b>60 W</b>'
    },
    tip: '1 kW = 1000 W and 1 MW = 10⁶ W. One watt is one joule per second.',
    keys: 'power watts joules per second rate of energy work done'
  },

  {
    id: 'efficiency', name: 'Efficiency', topic: 't1', section: '1.7 Energy, work & power', level: 'extended',
    formula: `efficiency = ${F('useful energy output', 'total energy input')} × 100%`,
    extraForms: [`efficiency = ${F('useful power output', 'total power input')} × 100%`],
    desc: 'Efficiency tells you what fraction of the energy (or power) supplied is transferred usefully. The rest is usually dissipated to the surroundings by heating.',
    use: 'Use it to compare devices and to describe Sankey diagrams.',
    symbols: [S('useful output', 'energy (or power) transferred usefully', 'J or W'), S('total input', 'total energy (or power) supplied', 'J or W'), S('efficiency', 'a percentage, never more than 100%', '%')],
    example: {
      q: 'A lamp is supplied with 100 J of energy and transfers 20 J as useful light. Find its efficiency.',
      a: 'efficiency = (20 ÷ 100) × 100 = <b>20%</b>'
    },
    tip: 'Efficiency can also be written as a decimal (0.20). Energy is not “used up” — the wasted part is transferred to the surroundings, often by heating.',
    keys: 'sankey useful energy input percentage wasted'
  },

  {
    id: 'pressure', name: 'Pressure', topic: 't1', section: '1.8 Pressure', level: 'core',
    formula: `p = ${F('F', 'A')}`,
    tri: { top: ['F', 'force'], left: ['p', 'pressure'], right: ['A', 'area'] },
    desc: 'Pressure is the force exerted per unit area. The same force gives a bigger pressure when it acts on a smaller area.',
    use: 'Use it for solids pressing on surfaces: feet, foundations, knives, drawing pins.',
    symbols: [S('p', 'pressure', 'Pa (N/m²)'), S('F', 'force (usually weight)', 'N'), S('A', 'area of contact', 'm²')],
    example: {
      q: 'A 600 N person stands on two feet with a total contact area of 0.030 m². Find the pressure on the floor.',
      a: 'p = F ÷ A = 600 ÷ 0.030 = <b>20 000 Pa (20 kPa)</b>'
    },
    tip: '1 Pa = 1 N/m². Sharp knives and drawing pins have a tiny area for a large pressure; wide tyres and foundations spread the force to reduce pressure.',
    keys: 'force area pascal n/m2 pressure solids'
  },

  {
    id: 'liquid-pressure', name: 'Pressure in a liquid', topic: 't1', section: '1.8 Pressure', level: 'extended',
    formula: `Δp = ρ g Δh`,
    extraForms: [`ρ = ${F('Δp', 'g Δh')}`, `Δh = ${F('Δp', 'ρ g')}`],
    desc: 'The pressure increase beneath the surface of a liquid is proportional to the density of the liquid, the gravitational field strength and the depth.',
    use: 'Use it for dams, submarines, divers and the pressure difference between two depths.',
    symbols: [S('Δp', 'change (increase) in pressure', 'Pa'), S('ρ', 'density of the liquid', 'kg/m³'), S('g', 'gravitational field strength', 'N/kg'), S('Δh', 'change in depth', 'm')],
    example: {
      q: 'Find the extra pressure at a depth of 2.5 m in water (ρ = 1000 kg/m³, g = 9.8 N/kg).',
      a: 'Δp = ρ g Δh = 1000 × 9.8 × 2.5 = <b>24 500 Pa</b>'
    },
    tip: 'This is the pressure due to the liquid itself — the atmosphere pushes on the surface too. Depth is the vertical depth, and the shape of the container does not matter.',
    keys: 'depth density liquid water dam diver rho g h'
  },

  /* ==================== 2  THERMAL PHYSICS ==================== */

  {
    id: 'kelvin', name: 'Kelvin and degrees Celsius', topic: 't2', section: '2.1 Kinetic particle model', level: 'core',
    formula: `T (in K) = θ (in °C) + 273`,
    extraForms: [`θ (°C) = T (K) − 273`],
    desc: 'Absolute temperature is measured in kelvin. Zero kelvin (0 K) is absolute zero, −273 °C, the lowest possible temperature.',
    use: 'Use it whenever a temperature must be in kelvin, and to understand absolute zero.',
    symbols: [S('T', 'temperature in kelvin', 'K'), S('θ', 'temperature in degrees Celsius', '°C')],
    example: {
      q: 'Convert 25 °C to kelvin.',
      a: 'T = 25 + 273 = <b>298 K</b>'
    },
    tip: 'A temperature change of 1 °C is the same as a change of 1 K, so Δθ in °C can be used directly in E = m c Δθ.',
    keys: 'absolute zero temperature conversion kelvin celsius 273'
  },

  {
    id: 'gas-law', name: 'Gas law: pV = constant', topic: 't2', section: '2.1 Kinetic particle model', level: 'extended',
    formula: `p<sub>1</sub> V<sub>1</sub> = p<sub>2</sub> V<sub>2</sub>`,
    extraForms: [`p<sub>2</sub> = ${F('p<sub>1</sub> V<sub>1</sub>', 'V<sub>2</sub>')}`, `V<sub>2</sub> = ${F('p<sub>1</sub> V<sub>1</sub>', 'p<sub>2</sub>')}`, `pV = constant`],
    desc: 'For a fixed mass of gas at constant temperature, pressure × volume is constant: if you compress the gas, its pressure rises.',
    use: 'Use it for a trapped gas, a syringe or an air bubble being compressed at constant temperature.',
    symbols: [S('p', 'pressure of the gas', 'Pa'), S('V', 'volume of the gas', 'm³')],
    example: {
      q: 'A gas occupies 300 cm³ at 100 kPa. It is compressed to 100 cm³ at constant temperature. Find the new pressure.',
      a: 'p₂ = (p₁V₁) ÷ V₂ = (100 × 300) ÷ 100 = <b>300 kPa</b>'
    },
    tip: 'Only valid for a fixed mass of gas at constant temperature. Any matching units work on both sides (kPa with cm³ is fine) as long as they match.',
    keys: 'boyle pressure volume gas constant temperature fixed mass'
  },

  {
    id: 'shc', name: 'Specific heat capacity', topic: 't2', section: '2.2 Thermal properties', level: 'extended',
    formula: `c = ${F('ΔE', 'm Δθ')}`,
    extraForms: [`ΔE = m c Δθ`, `m = ${F('ΔE', 'c Δθ')}`, `Δθ = ${F('ΔE', 'm c')}`],
    desc: 'Specific heat capacity is the energy needed to raise the temperature of 1 kg of a substance by 1 °C (or 1 K). Water has a very high value.',
    use: 'Use it to find the energy needed to heat (or the energy released when cooling) a material.',
    symbols: [S('ΔE', 'energy transferred', 'J'), S('m', 'mass', 'kg'), S('c', 'specific heat capacity', 'J/(kg °C)'), S('Δθ', 'temperature change', '°C or K')],
    example: {
      q: 'How much energy is needed to heat 2.0 kg of water from 20 °C to 70 °C? (c = 4200 J/(kg °C))',
      a: 'ΔE = m c Δθ = 2.0 × 4200 × 50 = <b>420 000 J = 420 kJ</b>'
    },
    tip: 'Δθ is the temperature rise, not the final temperature: Δθ = final − initial. Halving the mass or the temperature rise halves the energy. Δθ in °C = Δθ in K.',
    keys: 'thermal energy heating specific heat capacity joules mass temperature rise'
  },

  {
    id: 'latent-heat', name: 'Specific latent heat', topic: 't2', section: '2.2 Thermal properties', level: 'legacy',
    formula: `E = m L`,
    extraForms: [`L = ${F('E', 'm')}`, `m = ${F('E', 'L')}`],
    desc: 'The energy needed to change the state of a mass m without changing its temperature. For melting it is the latent heat of fusion; for boiling, the latent heat of vaporisation.',
    use: 'Use it for melting, freezing, boiling and condensing problems with older past-paper questions.',
    symbols: [S('E', 'energy transferred', 'J'), S('m', 'mass changing state', 'kg'), S('L', 'specific latent heat', 'J/kg')],
    example: {
      q: 'How much energy melts 0.50 kg of ice? (L = 3.34 × 10⁵ J/kg)',
      a: 'E = m L = 0.50 × 3.34 × 10⁵ = <b>1.67 × 10⁵ J = 167 kJ</b>'
    },
    tip: 'Not in the syllabus for exams from 2023 onwards, but it still appears in older 0625 papers. During a change of state the temperature stays constant: all the energy breaks bonds between particles.',
    keys: 'latent heat fusion vaporisation melting boiling state change ml'
  },

  /* ==================== 3  WAVES ==================== */

  {
    id: 'wave-speed', name: 'Wave speed', topic: 't3', section: '3.1 General properties of waves', level: 'core',
    formula: `v = f λ`,
    tri: { top: ['v', 'wave speed'], left: ['f', 'frequency'], right: ['λ', 'wavelength'], orig: 'top' },
    desc: 'The speed of a wave equals its frequency multiplied by its wavelength: one wave cycle passes a point per period.',
    use: 'Use it for any wave — sound, light, water waves, microwaves — to link speed, frequency and wavelength.',
    symbols: [S('v', 'wave speed', 'm/s'), S('f', 'frequency', 'Hz'), S('λ', 'wavelength', 'm')],
    example: {
      q: 'A water wave has frequency 50 Hz and wavelength 0.40 m. Find its speed.',
      a: 'v = f λ = 50 × 0.40 = <b>20 m/s</b>'
    },
    tip: 'Frequency is the number of waves per second (Hz). For all EM waves in a vacuum v = 3.0 × 10⁸ m/s, so a bigger frequency means a smaller wavelength.',
    keys: 'wave speed frequency wavelength hz lambda v f'
  },

  {
    id: 'period-frequency', name: 'Frequency and period', topic: 't3', section: '3.1 General properties of waves', level: 'derived',
    formula: `f = ${F('1', 'T')}`,
    extraForms: [`T = ${F('1', 'f')}`],
    desc: 'The period T is the time for one complete wave (or oscillation). Frequency is the number of complete waves per second, so frequency and period are reciprocals.',
    use: 'Use it to convert between a time period (e.g. from an oscilloscope or a ripple tank) and a frequency.',
    symbols: [S('f', 'frequency', 'Hz'), S('T', 'period (time for one complete wave)', 's')],
    example: {
      q: 'A wave has a period of 0.02 s. Find its frequency.',
      a: 'f = 1 ÷ T = 1 ÷ 0.02 = <b>50 Hz</b>'
    },
    tip: 'Not printed in the 0625 syllabus, but it follows directly from the definition of frequency and saves time in calculations.',
    keys: 'period time one wave frequency hertz reciprocal oscilloscope'
  },

  {
    id: 'snells-law', name: 'Refractive index (Snell’s law)', topic: 't3', section: '3.2 Light', level: 'extended',
    formula: `n = ${F('sin i', 'sin r')}`,
    tri: { top: ['sin i', 'sin(angle of incidence)'], left: ['n', 'refractive index'], right: ['sin r', 'sin(angle of refraction)'] },
    desc: 'The refractive index n of a boundary compares the sine of the angle of incidence with the sine of the angle of refraction. Both angles are measured from the normal.',
    use: 'Use it to find the refractive index of a material, or the direction of a refracted ray.',
    symbols: [S('n', 'refractive index (no unit)', '—'), S('i', 'angle of incidence (from the normal)', '°'), S('r', 'angle of refraction (from the normal)', '°')],
    example: {
      q: 'Light passes from air into glass with angle of incidence 40° and angle of refraction 25°. Find n.',
      a: 'n = sin 40° ÷ sin 25° = 0.643 ÷ 0.423 ≈ <b>1.52</b>'
    },
    tip: 'Always measure angles from the normal, never from the surface. Going into a denser medium (air → glass) light bends towards the normal, so r < i and n > 1.',
    keys: 'refraction snell angle incidence refraction normal glass sin n'
  },

  {
    id: 'critical-angle', name: 'Critical angle', topic: 't3', section: '3.2 Light', level: 'extended',
    formula: `n = ${F('1', 'sin c')}`,
    extraForms: [`sin c = ${F('1', 'n')}`, `c = sin<sup>−1</sup>(${F('1', 'n')})`],
    desc: 'The critical angle c is the angle of incidence inside the denser medium for which the refracted ray comes out along the boundary (angle of refraction = 90°). For angles greater than c, total internal reflection occurs.',
    use: 'Use it to find the critical angle of a material, and to explain optical fibres and total internal reflection.',
    symbols: [S('c', 'critical angle (measured from the normal)', '°'), S('n', 'refractive index (no unit)', '—')],
    example: {
      q: 'Find the critical angle for glass with refractive index 1.50.',
      a: 'sin c = 1 ÷ 1.50 = 0.667 → c = <b>41.8°</b>'
    },
    tip: 'Total internal reflection needs two conditions: light is travelling from a denser to a less dense medium (e.g. glass → air), and the angle of incidence is greater than the critical angle.',
    keys: 'total internal reflection tir optical fibre fibre optics critical angle'
  },

  {
    id: 'refractive-index-speed', name: 'Refractive index and wave speed', topic: 't3', section: '3.2 Light', level: 'extended',
    formula: `n = ${F('speed in medium 1', 'speed in medium 2')}`,
    extraForms: [`n = ${F('c', 'v')}`],
    desc: 'Refractive index is defined as the ratio of the speeds of a wave in two different regions. For light going from a vacuum (or air) into a medium, n = speed in vacuum ÷ speed in medium.',
    use: 'Use it to link the speed of light in a material to its refractive index.',
    symbols: [S('n', 'refractive index (no unit)', '—'), S('c', 'speed of light in a vacuum = 3.0 × 10⁸ m/s', 'm/s'), S('v', 'speed of light in the medium', 'm/s')],
    example: {
      q: 'Light travels at 2.0 × 10⁸ m/s in glass. Find the refractive index of the glass.',
      a: 'n = c ÷ v = (3.0 × 10⁸) ÷ (2.0 × 10⁸) = <b>1.5</b>'
    },
    tip: 'Light slows down in a denser medium — the frequency stays the same, so the wavelength gets shorter.',
    keys: 'speed of light refractive index medium ratio definition'
  },

  {
    id: 'echo-sonar', name: 'Echoes, sonar & ultrasound', topic: 't3', section: '3.4 Sound', level: 'extended',
    formula: `d = ${F('v t', '2')}`,
    extraForms: [`v = ${F('2d', 't')}`, `t = ${F('2d', 'v')}`],
    desc: 'An echo (or sonar pulse) travels to a surface and back, so the distance to the surface is half of the distance the wave travels: d = speed × time ÷ 2.',
    use: 'Use it to find the depth of the seabed (sonar), the distance to a wall (echo), or the size of a defect in ultrasound testing.',
    symbols: [S('d', 'distance to the reflecting surface', 'm'), S('v', 'speed of the sound wave', 'm/s'), S('t', 'round-trip time (there and back)', 's')],
    example: {
      q: 'A sonar pulse returns after 0.80 s. Sound travels at 1500 m/s in seawater. Find the depth.',
      a: 'd = (1500 × 0.80) ÷ 2 = <b>600 m</b>'
    },
    tip: 'Never forget to divide by 2 — the time is for the journey there AND back. Ultrasound is sound above 20 kHz.',
    keys: 'echo sonar ultrasound depth speed of sound reflection timing'
  },

  /* ==================== 4  ELECTRICITY AND MAGNETISM ==================== */

  {
    id: 'charge-current', name: 'Charge, current and time', topic: 't4', section: '4.2 Electrical quantities', level: 'extended',
    formula: `I = ${F('Q', 't')}`,
    tri: { top: ['Q', 'charge'], left: ['I', 'current'], right: ['t', 'time'] },
    desc: 'Current is the charge passing a point per unit time: one ampere is one coulomb per second.',
    use: 'Use it to link current, the charge that flows and the time it flows for.',
    symbols: [S('I', 'current', 'A'), S('Q', 'charge', 'C'), S('t', 'time', 's')],
    example: {
      q: 'A current of 2.5 A flows for 40 s. Find the charge that passes.',
      a: 'Q = I t = 2.5 × 40 = <b>100 C</b>'
    },
    tip: '1 A = 1 C/s. Conventional current flows from + to −; electrons actually drift from − to +.',
    keys: 'current charge coulomb ampere time q it flow'
  },

  {
    id: 'emf-pd', name: 'E.m.f. and potential difference', topic: 't4', section: '4.2 Electrical quantities', level: 'extended',
    formula: `E = ${F('W', 'Q')}   and   V = ${F('W', 'Q')}`,
    tri: { top: ['W', 'work done / energy'], left: ['V', 'e.m.f. or p.d.'], right: ['Q', 'charge'] },
    desc: 'Electromotive force (e.m.f.) is the electrical work done by a source in moving a unit charge around a complete circuit. Potential difference (p.d.) is the work done by a unit charge passing through a component. Both are measured in volts.',
    use: 'Use it to link the energy transferred in a circuit to the charge that flows, and to understand what a voltmeter measures.',
    symbols: [S('E or V', 'e.m.f. or potential difference', 'V'), S('W', 'work done / energy transferred', 'J'), S('Q', 'charge', 'C')],
    example: {
      q: 'A battery does 12 J of work moving 2.0 C of charge around a circuit. Find its e.m.f.',
      a: 'E = W ÷ Q = 12 ÷ 2.0 = <b>6.0 V</b>'
    },
    tip: '1 V = 1 J/C: voltage is energy per unit charge. E.m.f. is the energy given to the charge by the source; p.d. is the energy transferred from the charge to a component.',
    keys: 'emf electromotive force potential difference voltage work charge volt'
  },

  {
    id: 'resistance', name: 'Resistance', topic: 't4', section: '4.2 Electrical quantities', level: 'core',
    formula: `R = ${F('V', 'I')}`,
    tri: { top: ['V', 'potential difference'], left: ['I', 'current'], right: ['R', 'resistance'], orig: 'right' },
    desc: 'Resistance is the p.d. across a component divided by the current through it: it tells you how hard it is for current to flow.',
    use: 'Use it to calculate resistance from a voltmeter and ammeter reading, and to analyse circuits.',
    symbols: [S('R', 'resistance', 'Ω'), S('V', 'potential difference across the component', 'V'), S('I', 'current through the component', 'A')],
    example: {
      q: 'A p.d. of 6.0 V causes a current of 0.30 A through a resistor. Find its resistance.',
      a: 'R = V ÷ I = 6.0 ÷ 0.30 = <b>20 Ω</b>'
    },
    tip: 'For a fixed resistor at constant temperature, V ∝ I (Ohm’s law) — the I–V graph is a straight line through the origin. A filament lamp heats up, so its resistance increases; a diode conducts in one direction only.',
    keys: 'ohm law resistance voltage current ohms resistor i-v graph'
  },

  {
    id: 'wire-resistance', name: 'Resistance of a wire', topic: 't4', section: '4.2 Electrical quantities', level: 'extended',
    formula: `R ∝ l &nbsp;&nbsp;&nbsp; R ∝ ${F('1', 'A')}`,
    desc: 'For a metallic wire at constant temperature, resistance is directly proportional to its length and inversely proportional to its cross-sectional area.',
    use: 'Use it to predict how changing the length or thickness of a wire changes its resistance.',
    symbols: [S('R', 'resistance', 'Ω'), S('l', 'length of the wire', 'm'), S('A', 'cross-sectional area', 'm²')],
    example: {
      q: 'A wire is replaced by one that is twice as long and has half the cross-sectional area. How does its resistance change?',
      a: 'Twice the length → ×2; half the area → ×2. New resistance = <b>4 × the original</b>'
    },
    tip: 'Long, thin wires have the most resistance. Heating a metal wire also increases its resistance.',
    keys: 'wire resistance length area cross sectional proportional conductor'
  },

  {
    id: 'electrical-power', name: 'Electrical power', topic: 't4', section: '4.2 Electrical quantities', level: 'core',
    formula: `P = I V`,
    tri: { top: ['P', 'power'], left: ['I', 'current'], right: ['V', 'potential difference'], orig: 'top' },
    extraForms: [`P = I<sup>2</sup> R`, `P = ${F('V<sup>2</sup>', 'R')}`, `P = ${F('E', 't')}`],
    desc: 'The power of an electrical component is the current through it multiplied by the potential difference across it.',
    use: 'Use it to find the power of lamps, heaters and appliances, or the current they draw from the mains.',
    symbols: [S('P', 'power', 'W'), S('I', 'current', 'A'), S('V', 'potential difference', 'V')],
    example: {
      q: 'A 12 V lamp takes a current of 2.0 A. Find its power.',
      a: 'P = I V = 2.0 × 12 = <b>24 W</b>'
    },
    tip: 'P = I²R (and P = V²/R) come from combining P = IV with R = V/I — useful when you know the resistance instead of the voltage. P = I²R explains heat losses in cables.',
    keys: 'electrical power watts current voltage p iv i2r v2/r heater lamp'
  },

  {
    id: 'electrical-energy', name: 'Electrical energy', topic: 't4', section: '4.2 Electrical quantities', level: 'core',
    formula: `E = I V t`,
    extraForms: [`I = ${F('E', 'V t')}`, `V = ${F('E', 'I t')}`, `t = ${F('E', 'I V')}`, `E = P t`],
    desc: 'The energy transferred by an electrical component is the current × voltage × time: energy in joules when time is in seconds.',
    use: 'Use it to find the energy used by an appliance, and the cost of electricity.',
    symbols: [S('E', 'energy transferred', 'J'), S('I', 'current', 'A'), S('V', 'potential difference', 'V'), S('t', 'time', 's')],
    example: {
      q: 'A 2000 W heater runs for 5.0 minutes. Find the energy transferred.',
      a: 't = 300 s → E = P t = 2000 × 300 = <b>600 000 J = 600 kJ</b>'
    },
    tip: 'E = IVt = Pt. Use seconds for joules; if the time is in hours and the power in kW, the energy comes out directly in kWh.',
    keys: 'electrical energy joules ivt power time kwh kilowatt hour'
  },

  {
    id: 'kwh-cost', name: 'Kilowatt-hours and cost', topic: 't4', section: '4.2 Electrical quantities', level: 'core',
    formula: `energy (kWh) = power (kW) × time (h)`,
    extraForms: [`cost = energy (kWh) × price per kWh`, `1 kWh = 3.6 × 10<sup>6</sup> J`],
    desc: 'The kilowatt-hour is the energy used by a 1 kW appliance in 1 hour. Electricity bills charge for energy in kWh.',
    use: 'Use it to find how many units an appliance uses and how much it costs.',
    symbols: [S('energy', 'energy used', 'kWh (units)'), S('power', 'power of the appliance', 'kW'), S('time', 'time switched on', 'h')],
    example: {
      q: 'A 3.0 kW kettle is used for 0.50 h. Find the energy used and its cost at 15 p per kWh.',
      a: 'E = 3.0 × 0.50 = 1.5 kWh; cost = 1.5 × 15 = <b>22.5 p</b>'
    },
    tip: 'Convert W → kW (÷1000) and minutes → hours (÷60) first. 1 kWh = 1000 W × 3600 s = 3.6 × 10⁶ J.',
    keys: 'kwh cost bill units electricity kilowatt hour price energy'
  },

  {
    id: 'series-resistance', name: 'Resistors in series', topic: 't4', section: '4.3 Electric circuits', level: 'core',
    formula: `R<sub>total</sub> = R<sub>1</sub> + R<sub>2</sub> + …`,
    extraForms: [`I is the same at every point`, `V<sub>total</sub> = V<sub>1</sub> + V<sub>2</sub> + …`],
    desc: 'In a series circuit the current is the same everywhere, the p.d.s add up to the supply p.d., and the total resistance is the sum of the individual resistances.',
    use: 'Use it to find the total resistance, current or p.d. in a series circuit.',
    symbols: [S('R<sub>total</sub>', 'combined resistance', 'Ω'), S('R<sub>1</sub>, R<sub>2</sub>', 'individual resistances', 'Ω'), S('V<sub>1</sub>, V<sub>2</sub>', 'p.d. across each component', 'V')],
    example: {
      q: '6 Ω and 3 Ω resistors are in series with a 4.5 V supply. Find the current.',
      a: 'R = 6 + 3 = 9 Ω → I = V ÷ R = 4.5 ÷ 9 = <b>0.50 A</b> (p.d.s: 3.0 V and 1.5 V)'
    },
    tip: 'In series the total resistance is bigger than the largest resistor, and the largest resistor takes the largest share of the p.d.',
    keys: 'series circuit total resistance current same voltage add resistors'
  },

  {
    id: 'parallel-resistance', name: 'Resistors in parallel', topic: 't4', section: '4.3 Electric circuits', level: 'extended',
    formula: `${F('1', 'R<sub>total</sub>')} = ${F('1', 'R<sub>1</sub>')} + ${F('1', 'R<sub>2</sub>')} + …`,
    extraForms: [`R<sub>total</sub> = ${F('R<sub>1</sub> R<sub>2</sub>', 'R<sub>1</sub> + R<sub>2</sub>')}  (two resistors)`, `I<sub>total</sub> = I<sub>1</sub> + I<sub>2</sub> + …`, `V is the same across each branch`],
    desc: 'In a parallel circuit the p.d. is the same across each branch, the branch currents add to give the current from the supply, and the combined resistance is less than the smallest resistor.',
    use: 'Use it to find the total resistance or the current in each branch of a parallel circuit.',
    symbols: [S('R<sub>total</sub>', 'combined resistance', 'Ω'), S('R<sub>1</sub>, R<sub>2</sub>', 'branch resistances', 'Ω'), S('I<sub>1</sub>, I<sub>2</sub>', 'currents in the branches', 'A')],
    example: {
      q: '6 Ω and 3 Ω resistors are connected in parallel. Find the total resistance.',
      a: '1/R = 1/6 + 1/3 = 0.167 + 0.333 = 0.50 → R = 1 ÷ 0.50 = <b>2.0 Ω</b>'
    },
    tip: 'For two resistors in parallel use R = R₁R₂ ÷ (R₁ + R₂) — quick and always gives a value smaller than the smallest resistor.',
    keys: 'parallel circuit resistance branches current add reciprocal product over sum'
  },

  {
    id: 'potential-divider', name: 'Potential divider', topic: 't4', section: '4.3 Electric circuits', level: 'extended',
    formula: `${F('R<sub>1</sub>', 'R<sub>2</sub>')} = ${F('V<sub>1</sub>', 'V<sub>2</sub>')}`,
    extraForms: [`V<sub>1</sub> = V<sub>total</sub> × ${F('R<sub>1</sub>', 'R<sub>1</sub> + R<sub>2</sub>')}`],
    desc: 'When two resistors are in series, the potential difference is shared between them in the same ratio as their resistances.',
    use: 'Use it to find the p.d. across one resistor in a potential divider, and to understand how thermistors and LDRs produce a change of voltage.',
    symbols: [S('R<sub>1</sub>, R<sub>2</sub>', 'the two resistances', 'Ω'), S('V<sub>1</sub>, V<sub>2</sub>', 'the p.d. across each resistor', 'V')],
    example: {
      q: 'A 6.0 V supply is connected across 4.0 Ω in series with 2.0 Ω. Find the p.d. across the 4.0 Ω resistor.',
      a: 'V₁ = 6.0 × 4.0 ÷ (4.0 + 2.0) = 24 ÷ 6.0 = <b>4.0 V</b> (and 2.0 V across the 2.0 Ω)'
    },
    tip: 'The larger resistance always takes the larger share of the voltage. In a light sensor the LDR is one half of the divider — its resistance falls as light intensity rises, so the output p.d. changes.',
    keys: 'potential divider voltage ratio thermistor ldr sensor series voltage share'
  },

  {
    id: 'transformer-ratio', name: 'Transformer turns ratio', topic: 't4', section: '4.5 Electromagnetic effects', level: 'core',
    formula: `${F('V<sub>p</sub>', 'V<sub>s</sub>')} = ${F('N<sub>p</sub>', 'N<sub>s</sub>')}`,
    extraForms: [`V<sub>s</sub> = V<sub>p</sub> × ${F('N<sub>s</sub>', 'N<sub>p</sub>')}`, `V<sub>p</sub> = V<sub>s</sub> × ${F('N<sub>p</sub>', 'N<sub>s</sub>')}`],
    desc: 'The ratio of the voltages across the primary and secondary coils equals the ratio of their numbers of turns.',
    use: 'Use it to work out the output voltage of a step-up or step-down transformer, or the number of turns needed.',
    symbols: [S('V<sub>p</sub>, V<sub>s</sub>', 'primary and secondary voltages', 'V'), S('N<sub>p</sub>, N<sub>s</sub>', 'primary and secondary numbers of turns', 'turns')],
    example: {
      q: 'A transformer has 1200 turns on the primary and 60 turns on the secondary. The input is 240 V. Find the output voltage.',
      a: 'Vₛ = 240 × (60 ÷ 1200) = <b>12 V</b>'
    },
    tip: 'Step-up: Nₛ > Nₚ (voltage increases). Step-down: Nₛ < Nₚ. Transformers only work with alternating current, because they need a changing magnetic field.',
    keys: 'transformer turns ratio step up step down primary secondary voltage coils induction'
  },

  {
    id: 'transformer-power', name: 'Transformers and power', topic: 't4', section: '4.5 Electromagnetic effects', level: 'extended',
    formula: `I<sub>p</sub> V<sub>p</sub> = I<sub>s</sub> V<sub>s</sub>`,
    extraForms: [`efficiency = ${F('I<sub>s</sub> V<sub>s</sub>', 'I<sub>p</sub> V<sub>p</sub>')} × 100%`],
    desc: 'For an ideal (100% efficient) transformer, the power input equals the power output. A transformer that steps voltage up steps current down by the same ratio.',
    use: 'Use it to find the current in the primary or secondary coil of an ideal transformer.',
    symbols: [S('I<sub>p</sub>, I<sub>s</sub>', 'primary and secondary currents', 'A'), S('V<sub>p</sub>, V<sub>s</sub>', 'primary and secondary voltages', 'V')],
    example: {
      q: 'A transformer steps 240 V down to 12 V. The primary current is 0.50 A. Find the secondary current (100% efficient).',
      a: 'Iₛ = (IₚVₚ) ÷ Vₛ = (0.50 × 240) ÷ 12 = <b>10 A</b>'
    },
    tip: 'Real transformers are less than 100% efficient — some energy is wasted as heat in the core and coils. Power in = power out only for the ideal case stated in the question.',
    keys: 'transformer power ideal efficiency primary secondary current iv'
  },

  {
    id: 'power-loss', name: 'Power loss in transmission cables', topic: 't4', section: '4.5 Electromagnetic effects', level: 'extended',
    formula: `P = I<sup>2</sup> R`,
    extraForms: [`P<sub>loss</sub> = I<sup>2</sup> R<sub>cable</sub>`],
    desc: 'The power wasted as heat in a cable is the current squared times the resistance of the cable. This is why electricity is transmitted at very high voltage and low current.',
    use: 'Use it to explain why high-voltage transmission reduces energy losses in power lines.',
    symbols: [S('P', 'power dissipated in the cable', 'W'), S('I', 'current in the cable', 'A'), S('R', 'resistance of the cable', 'Ω')],
    example: {
      q: 'A cable of resistance 2.0 Ω carries 50 A. How much power is wasted in the cable?',
      a: 'P = I²R = 50² × 2.0 = 2500 × 2.0 = <b>5000 W = 5.0 kW</b>'
    },
    tip: 'Doubling the current quadruples the power loss. Transmitting at high voltage means a small current for the same power (P = IV), so I²R losses are much smaller.',
    keys: 'transmission cables power loss high voltage i2r national grid heat'
  },

  /* ==================== 5  NUCLEAR PHYSICS ==================== */

  {
    id: 'half-life', name: 'Half-life calculations', topic: 't5', section: '5.2 Radioactivity', level: 'derived',
    formula: `activity after n half-lives = A<sub>0</sub> × (${F('1', '2')})<sup>n</sup>`,
    extraForms: [`n = ${F('total time', 'half-life')}`, `fraction remaining = (${F('1', '2')})<sup>n</sup>`],
    desc: 'Half-life is the time for half the radioactive nuclei in a sample to decay. After each half-life the activity (and the number of undecayed nuclei) halves.',
    use: 'Use it with tables, decay curves and word problems about activity, count rate, mass or nuclei remaining.',
    symbols: [S('A<sub>0</sub>', 'initial activity or count rate', 'Bq or counts/min'), S('n', 'number of half-lives that have passed', '—'), S('half-life', 'time for half the nuclei to decay', 's, h, days or years')],
    example: {
      q: 'A source has activity 800 Bq and a half-life of 6 h. Find its activity after 18 h.',
      a: 'n = 18 ÷ 6 = 3 → A = 800 × (½)³ = 800 ÷ 8 = <b>100 Bq</b>'
    },
    tip: 'Half-life calculations are required for all candidates — this is the working rule for the syllabus definition. It never reaches zero: halving goes on forever. If background radiation is mentioned, subtract the background count rate before halving.',
    keys: 'half life radioactivity decay activity count rate nuclei background'
  },

  {
    id: 'decay-equations', name: 'Decay equations (nuclide notation)', topic: 't5', section: '5.2 Radioactivity', level: 'extended',
    formula: `<sup>A</sup><sub>Z</sub>X  →  <sup>A−4</sup><sub>Z−2</sub>Y + <sup>4</sup><sub>2</sub>α  &nbsp;&nbsp;(alpha)<br><span class="formula-sub"><sup>A</sup><sub>Z</sub>X  →  <sup>A</sup><sub>Z+1</sub>Y + <sup>0</sup><sub>−1</sub>β  &nbsp;&nbsp;(beta)</span>`,
    desc: 'In any nuclear equation the total mass number (top) and the total charge / proton number (bottom) must be the same on both sides. An alpha particle is a helium nucleus (⁴₂He); a beta particle is an electron (⁰₋₁e) created when a neutron turns into a proton.',
    use: 'Use it to complete or balance nuclear equations and to work out which isotope is produced after alpha or beta decay.',
    symbols: [S('A', 'mass (nucleon) number — conserved', '—'), S('Z', 'proton (atomic) number — conserved', '—'), S('α', 'alpha particle = ⁴₂He (2 protons, 2 neutrons)', '—'), S('β', 'beta particle = ⁰₋₁e (electron)', '—')],
    example: {
      q: '²³⁸₉₂U emits an alpha particle. Which nucleus is left?',
      a: 'A: 238 − 4 = 234, Z: 92 − 2 = 90 → <b>²³⁴₉₀Th</b> (thorium-234)'
    },
    tip: 'Alpha decay: mass number −4, proton number −2. Beta decay: mass number unchanged, proton number +1. Gamma emission changes neither — it just carries away energy.',
    keys: 'alpha beta gamma decay equation nuclide notation mass number proton number conservation'
  },

  /* ==================== 6  SPACE PHYSICS ==================== */

  {
    id: 'orbital-speed', name: 'Average orbital speed', topic: 't6', section: '6.1 The Earth & the Solar System', level: 'extended',
    formula: `v = ${F('2π r', 'T')}`,
    extraForms: [`r = ${F('v T', '2π')}`, `T = ${F('2π r', 'v')}`],
    desc: 'An object in a circular orbit travels a distance of 2πr (the circumference of its orbit) in one orbital period T.',
    use: 'Use it for satellites, the Moon and planets in circular orbits.',
    symbols: [S('v', 'average orbital speed', 'm/s'), S('r', 'average radius of the orbit (from the centre of the planet)', 'm'), S('T', 'orbital period (time for one orbit)', 's')],
    example: {
      q: 'A satellite orbits at a radius of 7.0 × 10⁶ m with a period of 5.8 × 10³ s. Find its orbital speed.',
      a: 'v = (2π × 7.0 × 10⁶) ÷ (5.8 × 10³) ≈ <b>7.6 × 10³ m/s (7.6 km/s)</b>'
    },
    tip: 'r is measured from the centre of the planet, not from its surface — add the planet’s radius. Use T in seconds. The gravitational attraction of the planet provides the force that keeps the satellite in orbit.',
    keys: 'orbit satellite moon circular speed radius period 2 pi'
  },

  {
    id: 'hubble', name: 'Hubble’s law & the age of the Universe', topic: 't6', section: '6.2 Stars & the Universe', level: 'extended',
    formula: `H<sub>0</sub> = ${F('v', 'd')}`,
    tri: { top: ['v', 'recession speed'], left: ['H<sub>0</sub>', 'Hubble constant'], right: ['d', 'distance'] },
    extraForms: [`v = H<sub>0</sub> d`, `d = ${F('v', 'H<sub>0</sub>')}`, `age of the Universe ≈ ${F('1', 'H<sub>0</sub>')} = ${F('d', 'v')}`],
    desc: 'The Hubble constant is the speed at which a galaxy is moving away from the Earth divided by its distance from the Earth. Redshift shows that distant galaxies recede faster, so the Universe is expanding.',
    use: 'Use it to relate a galaxy’s distance and recession speed, and to estimate the age of the Universe.',
    symbols: [S('H<sub>0</sub>', 'Hubble constant ≈ 2.2 × 10⁻¹⁸ s⁻¹', 's⁻¹'), S('v', 'speed a galaxy is moving away from Earth', 'm/s'), S('d', 'distance of the galaxy from Earth', 'm')],
    example: {
      q: 'A galaxy 1.0 × 10²⁵ m away recedes at 2.2 × 10⁷ m/s. Find the Hubble constant.',
      a: 'H₀ = v ÷ d = (2.2 × 10⁷) ÷ (1.0 × 10²⁵) = <b>2.2 × 10⁻¹⁸ s⁻¹</b>'
    },
    tip: '1/H₀ gives an estimate of the age of the Universe (≈ 1.4 × 10¹⁰ years). Redshift is the increase in wavelength of light from receding galaxies — evidence for the Big Bang.',
    keys: 'hubble constant redshift expanding universe big bang age galaxy recession speed distance'
  },

  /* ==================== MATHS & PRACTICAL SKILLS ==================== */

  {
    id: 'circumference', name: 'Circumference of a circle', topic: 'tm', section: 'Mathematical skills', level: 'core', type: 'maths',
    formula: `C = 2 π r = π d`,
    desc: 'The distance around a circle is 2π × radius, or π × diameter.',
    use: 'Used for circular paths (orbits, waves on a ripple tank), pipes and cylinders.',
    symbols: [S('C', 'circumference', 'm or cm'), S('r', 'radius', 'm or cm'), S('d', 'diameter', 'm or cm')],
    example: { q: 'Find the circumference of a circle of radius 0.10 m.', a: 'C = 2πr = 2 × π × 0.10 ≈ <b>0.63 m</b>' },
    tip: 'Take π ≈ 3.14 (or use the calculator’s π button). Diameter = 2 × radius.',
    keys: 'circle circumference radius diameter pi perimeter'
  },

  {
    id: 'area-rectangle', name: 'Area of a rectangle', topic: 'tm', section: 'Mathematical skills', level: 'core', type: 'maths',
    formula: `A = l × w`,
    desc: 'Area of a rectangle (or square) is length × width.',
    use: 'Used for surface area, pressure calculations (A = F/p) and volume of a block.',
    symbols: [S('A', 'area', 'm² or cm²'), S('l', 'length', 'm or cm'), S('w', 'width', 'm or cm')],
    example: { q: 'A rectangle measures 0.20 m by 0.50 m. Find its area.', a: 'A = 0.20 × 0.50 = <b>0.10 m²</b>' },
    tip: 'Watch out for mixed units — convert cm to m before multiplying if the answer needs m². 1 m² = 10 000 cm².',
    keys: 'area rectangle square length width maths'
  },

  {
    id: 'area-triangle', name: 'Area of a triangle', topic: 'tm', section: 'Mathematical skills', level: 'core', type: 'maths',
    formula: `A = ${F('1', '2')} × b × h`,
    desc: 'Area of a triangle is half the base times the perpendicular height.',
    use: 'Used for the area under a speed–time graph with constant acceleration, and for triangular surfaces.',
    symbols: [S('A', 'area', 'm² or cm²'), S('b', 'base', 'm or cm'), S('h', 'perpendicular height', 'm or cm')],
    example: { q: 'A triangle has base 0.40 m and height 0.30 m. Find its area.', a: 'A = ½ × 0.40 × 0.30 = <b>0.06 m²</b>' },
    tip: 'The height must be perpendicular to the base. A right-angled triangle uses the two sides that meet at 90°.',
    keys: 'area triangle base height half maths graph'
  },

  {
    id: 'area-circle', name: 'Area of a circle', topic: 'tm', section: 'Mathematical skills', level: 'core', type: 'maths',
    formula: `A = π r<sup>2</sup>`,
    desc: 'The area of a circle is π times the radius squared.',
    use: 'Used for the cross-sectional area of a wire, pressure on circular feet, and the area of a lens or mirror.',
    symbols: [S('A', 'area', 'm² or cm²'), S('r', 'radius', 'm or cm')],
    example: { q: 'Find the area of a circle of diameter 2.0 mm.', a: 'r = 1.0 mm → A = π × (1.0)² ≈ <b>3.1 mm²</b>' },
    tip: 'Square the radius, not the diameter. If you are given the diameter, halve it first.',
    keys: 'area circle pi r squared radius diameter cross section wire'
  },

  {
    id: 'volume-block', name: 'Volume of a rectangular block', topic: 'tm', section: 'Mathematical skills', level: 'core', type: 'maths',
    formula: `V = l × w × h`,
    desc: 'The volume of a rectangular block (cuboid) is length × width × height.',
    use: 'Used to find the volume of regularly shaped solids for density calculations.',
    symbols: [S('V', 'volume', 'm³ or cm³'), S('l, w, h', 'length, width and height', 'm or cm')],
    example: { q: 'A block measures 2.0 cm × 3.0 cm × 5.0 cm. Find its volume.', a: 'V = 2.0 × 3.0 × 5.0 = <b>30 cm³</b>' },
    tip: '1 m³ = 1 000 000 cm³ (10⁶ cm³) and 1 cm³ = 1 ml. 1 dm³ = 1000 cm³.',
    keys: 'volume cuboid block rectangular prism length width height maths density'
  },

  {
    id: 'volume-cylinder', name: 'Volume of a cylinder', topic: 'tm', section: 'Mathematical skills', level: 'core', type: 'maths',
    formula: `V = π r<sup>2</sup> h`,
    desc: 'The volume of a cylinder is the area of its circular cross-section (πr²) times its height (length).',
    use: 'Used for measuring cylinders, wires, pipes and any cylindrical object.',
    symbols: [S('V', 'volume', 'm³ or cm³'), S('r', 'radius of the circular face', 'm or cm'), S('h', 'height (or length) of the cylinder', 'm or cm')],
    example: { q: 'A cylinder has radius 2.0 cm and height 10 cm. Find its volume.', a: 'V = π × 2.0² × 10 ≈ <b>126 cm³</b>' },
    tip: 'Same as a prism: area of cross-section × length. Remember to square the radius before multiplying by π and h.',
    keys: 'volume cylinder pi r squared height prism cross section maths'
  },

  {
    id: 'pythagoras', name: 'Pythagoras’ theorem', topic: 'tm', section: 'Mathematical skills', level: 'core', type: 'maths',
    formula: `a<sup>2</sup> + b<sup>2</sup> = c<sup>2</sup>`,
    extraForms: [`c = √(a<sup>2</sup> + b<sup>2</sup>)`],
    desc: 'In a right-angled triangle, the square of the hypotenuse equals the sum of the squares of the other two sides.',
    use: 'Used for the resultant of two perpendicular vectors, distances on scale diagrams and lengths in 3-D problems.',
    symbols: [S('c', 'hypotenuse (side opposite the right angle)', 'm or N'), S('a, b', 'the other two sides', 'm or N')],
    example: { q: 'A right-angled triangle has sides 3.0 N and 4.0 N at 90°. Find the hypotenuse.', a: 'c = √(3.0² + 4.0²) = √25 = <b>5.0 N</b>' },
    tip: 'The hypotenuse is always opposite the right angle and is the longest side. To find a shorter side, subtract: a = √(c² − b²).',
    keys: 'pythagoras right angle triangle hypotenuse resultant vector maths'
  },

  {
    id: 'averaging', name: 'Averaging repeated measurements', topic: 'tm', section: 'Practical skills', level: 'derived', type: 'method',
    formula: `mean = ${F('sum of readings', 'number of readings')}`,
    extraForms: [`period of one oscillation = ${F('total time', 'number of oscillations')}`, `thickness of one sheet = ${F('total thickness', 'number of sheets')}`],
    desc: 'Measure many repeats and divide to get a more reliable value. Measuring multiples of a small quantity (e.g. 20 oscillations, 100 sheets) reduces the percentage uncertainty.',
    use: 'Use it whenever a quantity is too small to measure accurately in one go, such as the period of a pendulum or the thickness of a page.',
    symbols: [S('mean', 'the average value', 'unit of the quantity'), S('n', 'number of readings / oscillations / sheets', '—')],
    example: { q: 'The time for 20 oscillations of a pendulum is 24.0 s. Find the period.', a: 'T = 24.0 ÷ 20 = <b>1.2 s</b>' },
    tip: 'Take the reading from the middle of the swing (equilibrium position) — the pendulum moves fastest there, so timing is most accurate. Ignore anomalous readings and repeat.',
    keys: 'average mean uncertainty repeat readings pendulum period thickness multiples practical'
  },

  /* ==================== BEYOND 0625 ==================== */

  {
    id: 'suvat', name: 'Equations of uniformly accelerated motion', topic: 'tm', section: 'Beyond 0625', level: 'extra',
    formula: `v = u + a t<br><span class="formula-sub">s = u t + ${F('1', '2')} a t<sup>2</sup> &nbsp;&nbsp; v<sup>2</sup> = u<sup>2</sup> + 2 a s</span>`,
    desc: 'The “suvat” equations describe motion with constant acceleration. They are not required for 0625, where motion questions are answered with graphs, v = s/t, average speed and a = Δv/Δt.',
    use: 'Useful for checking answers, and needed for A Level Physics.',
    symbols: [S('s', 'displacement', 'm'), S('u', 'initial velocity', 'm/s'), S('v', 'final velocity', 'm/s'), S('a', 'acceleration', 'm/s²'), S('t', 'time', 's')],
    example: { q: 'A car accelerates from rest at 2.0 m/s² for 5.0 s. Find its speed.', a: 'v = u + at = 0 + 2.0 × 5.0 = <b>10 m/s</b>' },
    tip: 'Only valid when acceleration is constant. In 0625 exams, use the speed–time graph (area and gradient) or the equations listed as Core/Extended.',
    keys: 'suvat kinematics constant acceleration a level extra'
  }
];
