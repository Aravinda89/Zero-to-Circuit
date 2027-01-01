// Checks every project: the breadboard and the schematic must be the same circuit, and it must
// do what the lesson says. Run: node test/lessons.test.js [project id]
require('../js/solver.js');
require('../js/board.js');
require('../js/lessons.js');
const Z = globalThis.ZTC;
let bad = 0;
const check = (ok, msg) => { if (!ok) { bad++; console.log('  FAIL ' + msg); } };

// No two legs may share a hole.
function layout(l) {
  const used = new Map();
  for (const p of l.parts) for (const h of p.at) {
    Z.hole(h);
    check(!used.has(h), `hole ${h} is used by ${used.get(h)} and ${p.id}`);
    used.set(h, p.id);
  }
  const ids = l.parts.map(p => p.id);
  check(new Set(ids).size === ids.length, 'duplicate part id');
}

// The holes that are joined on the board must match the pins that are joined on the schematic.
function sameCircuit(l) {
  const nb = new Z.Nets();
  for (const p of l.parts) {
    const s = p.at.map(h => Z.hole(h).strip);
    if (p.type === 'W') {
      check(nb.find(s[0]) !== nb.find(s[1]), `${p.id} joins holes that are already joined`);
      nb.join(s[0], s[1]);
    }
    if (p.type === 'SW') { nb.join(s[0], s[1]); nb.join(s[2], s[3]); }
  }
  const sn = Z.schematicNets(l), onBoard = new Map(), onPaper = new Map(), drawn = new Set();
  const put = (g, key, me) => { if (!g.has(key)) g.set(key, []); g.get(key).push(me); };
  for (const q of sn.pins) {
    const p = l.parts.find(x => x.id === q.id), me = `${q.id}.${q.pin}`;
    put(onBoard, nb.find(Z.hole(p.at[q.pin]).strip), me);
    put(onPaper, sn.nets.find(q.at), me);
    drawn.add(me);
  }
  const flat = g => [...g.values()].map(a => a.sort().join(' ')).sort();
  const B = flat(onBoard), S = flat(onPaper);
  B.filter(x => !S.includes(x)).forEach(x => check(false, 'only on the breadboard: ' + x));
  S.filter(x => !B.includes(x)).forEach(x => check(false, 'only on the schematic:  ' + x));
  for (const p of l.parts) if (p.type !== 'W') p.at.forEach((h, k) => {
    if (drawn.has(`${p.id}.${k}`)) return;
    check(!onBoard.has(nb.find(Z.hole(h).strip)), `${p.id} pin ${k + 1} is wired on the board but not drawn`);
  });
  for (const p of l.parts) if (p.at.length === 2 && p.type !== 'W') {
    check(nb.find(Z.hole(p.at[0]).strip) !== nb.find(Z.hole(p.at[1]).strip), `${p.id} is short-circuited`);
  }
  check(Z.flowPlan(sn).loops === 0, 'a schematic wire forms a loop');
  for (const q of sn.pts.keys()) {
    const ends = sn.edges.filter(e => e.a === q || e.b === q).length;
    if (!sn.pins.some(p => p.at === q) && ends < 2) check(false, 'loose wire end at ' + q);
  }
}

function sim(l, ctl = {}, mods = {}) {
  const b = Z.build(l, mods), c = new Z.Circuit(b.parts, b.nodes), all = { ...(l.ctl || {}), ...ctl };
  Z.control(b.parts, all);
  const part = id => b.parts.find(p => p.id === id);
  const volts = s => { const [id, k] = s.split('.'); return c.v[part(id).n[k]]; };
  const o = {
    c, part,
    set: x => { Object.assign(all, x); Z.control(b.parts, all); return o; },
    V: (a, r) => volts(a) - (r ? volts(r) : 0),
    run: (t, f) => {
      const n = Math.round(t / l.dt);
      for (let k = 0; k < n; k++) { Z.hear(b.parts, all, c.t); c.step(l.dt); if (f) f(); }
      return o;
    },
    avg: (t, f) => { let s = 0, n = 0; o.run(t, () => { s += f(); n++; }); return s / n; },
    mA: id => part(id).i * 1000,
    freq: (t, f, mid) => {
      let last = f() > mid; const r = [];
      o.run(t, () => { const q = f() > mid; if (q && !last) r.push(c.t); last = q; });
      return r.length > 1 ? (r.length - 1) / (r[r.length - 1] - r[0]) : 0;
    }
  };
  return o;
}
const say = (n, v) => console.log('    ' + n.padEnd(44) + (typeof v === 'number' ? +v.toPrecision(4) : v));
const near = (n, v, lo, hi) => { say(n, v); check(v >= lo && v <= hi, `${n} = ${v}, expected ${lo} to ${hi}`); };
const six = [1, 2, 3, 4, 5, 6];

const T = {
  led(l) {
    near('LED mA', sim(l).run(0.1).mA('LED1'), 14, 15.5);
    near('47 ohm mA', sim(l, {}, { R1: { value: 47 } }).run(0.1).mA('LED1'), 120, 160);
    near('10k mA', sim(l, {}, { R1: { value: 1e4 } }).run(0.1).mA('LED1'), 0.6, 0.8);
    near('flipped mA', sim(l, {}, { LED1: { flip: true } }).run(0.1).mA('LED1'), -0.001, 0.001);
  },
  button(l) {
    near('released mA', sim(l).run(0.1).mA('LED1'), 0, 0.01);
    const s = sim(l, { SW1: 1 }).run(0.1);
    near('LED1 mA', s.mA('LED1'), 13.5, 15.5);
    near('LED2 mA', s.mA('LED2'), 13.5, 15.5);
  },
  dimmer(l) {
    near('min mA', sim(l, { POT1: 0 }).run(0.1).mA('LED1'), -0.01, 0.01);
    near('half mA', sim(l, { POT1: 0.5 }).run(0.1).mA('LED1'), 0.5, 2);
    near('max mA', sim(l, { POT1: 1 }).run(0.1).mA('LED1'), 13, 16);
    near('wiper, half, no LED', sim(l, { POT1: 0.5 }, { LED1: { gone: true } }).run(0.1).V('POT1.1'), 4.4, 4.6);
    near('100k pot half mA', sim(l, { POT1: 0.5 }, { POT1: { value: 1e5 } }).run(0.1).mA('LED1'), 0.02, 0.2);
  },
  fade(l) {
    const s = sim(l, { SW1: 1 }).run(2);
    near('C1 held', s.V('C1.0'), 8, 9);
    near('LED mA', s.mA('LED1'), 5, 8);
    s.set({ SW1: 0 }).run(0.47);
    near('after 0.47 s mA', s.mA('LED1'), 1.5, 3.5);
    s.run(2.5);
    near('after 3 s mA', s.mA('LED1'), 0, 0.3);
    near('reversed C1 volts', sim(l, { SW1: 1 }, { C1: { flip: true } }).run(1).V('C1.0', 'C1.1'), -9, -5);
  },
  switch(l) {
    near('off mA', sim(l).run(0.1).mA('LED1'), 0, 0.01);
    const s = sim(l, { SW1: 1 }).run(0.1);
    near('on mA', s.mA('LED1'), 14, 15.5);
    near('base mA', s.part('Q1').ip[1] * 1000, 0.78, 0.86);
    near('Vce', s.V('Q1.2', 'Q1.0'), 0.01, 0.15);
    near('1M: mA', sim(l, { SW1: 1 }, { R1: { value: 1e6 } }).run(0.1).mA('LED1'), 1, 2);
    near('flipped Q mA', sim(l, { SW1: 1 }, { Q1: { flip: true } }).run(0.1).mA('LED1'), 0.5, 6);
  },
  blinker(l) {
    const s = sim(l).run(1);
    near('Hz', s.freq(8, () => s.V('U1.2'), 4), 1.3, 1.45);
    const q = sim(l, {}, { C1: { value: 1e-6 } }).run(0.5);
    near('1 uF Hz', q.freq(3, () => q.V('U1.2'), 4), 12.5, 14.5);
  },
  steady(l) {
    near('idle mA', sim(l).run(0.5).mA('BZ1'), 0, 0.05);
    const s = sim(l, { LOOP1: 1 }).run(0.05);
    near('buzz volts', s.V('BZ1.0', 'BZ1.1'), 8, 9);
    s.set({ LOOP1: 0 });
    let t = 0;
    while (s.V('BZ1.0', 'BZ1.1') > 4 && t < 9) { s.run(0.05); t += 0.05; }
    near('buzz time s', t, 1.6, 2.8);
  },
  theremin(l) {
    for (const [x, a, b] of [[200, 2800, 3400], [30, 800, 1100], [2, 120, 210]]) {
      const s = sim(l, { LDR1: x }).run(0.02);
      near(`Hz at ${x} lux`, s.freq(0.06, () => s.V('U1.2'), 4), a, b);
    }
    const s = sim(l).run(0.3);
    near('speaker steady mA', s.avg(0.02, () => s.mA('SPK1')), -6, 6);
  },
  piano(l) {
    const q = sim(l).run(0.1);
    near('no key, Hz', q.freq(0.05, () => q.V('U1.2'), 4), 0, 0);
    const want = { SW1: 261.6, SW2: 293.7, SW3: 329.6, SW4: 349.2, SW5: 392 };
    for (const k in want) {
      const s = sim(l, { [k]: 1 }).run(0.03);
      near(`${l.names[k]} Hz (want ${want[k]})`, s.freq(0.08, () => s.V('U1.2'), 4), want[k] * 0.97, want[k] * 1.02);
    }
    const s = sim(l, { SW1: 1, SW5: 1 }).run(0.03);
    near('C and G together', s.freq(0.08, () => s.V('U1.2'), 4), 380, 400);
  },
  chaser(l) {
    const s = sim(l).run(2), seen = [];
    near('clock Hz', s.freq(3, () => s.V('U1.2'), 4), 6.5, 7.3);
    s.run(1.5, () => {
      const on = six.filter(k => s.mA('LED' + k) > 4).join('+');
      if (on && seen[seen.length - 1] !== on) seen.push(on);
    });
    say('order', seen.join(' '));
    check(seen.length > 7 && seen.every((x, k) => !k || +x === seen[k - 1] % 6 + 1), 'the lights must run 1 to 6 in order');
    near('LED mA', Math.max(...six.map(k => s.mA('LED' + k))), 6, 12);
  },
  dice(l) {
    const s = sim(l, { SW1: 1 }).run(1), hits = new Set();
    near('clock Hz', s.freq(1, () => s.V('U1.2'), 4), 62, 75);
    for (let k = 0; k < 40; k++) {
      s.set({ SW1: 1 }).run(0.1 + 0.0137 * (k * 7 % 11));
      s.set({ SW1: 0 }).run(0.05);
      const on = six.filter(q => s.mA('LED' + q) > 4);
      check(on.length === 1, 'exactly one light after a roll, got ' + on.length);
      s.run(0.1);
      check(s.mA('LED' + on[0]) > 4, 'the roll holds');
      hits.add(on[0]);
    }
    say('numbers seen', [...hits].sort().join(' '));
    check(hits.size === 6, 'all six numbers come up');
  },
  sound(l) {
    const q = sim(l, { MIC1: 0 }).run(4);
    near('mic volts', q.V('MIC1.0'), 5, 7.5);
    near('resting output', q.V('U1.0'), 2.7, 3.0);
    near('quiet LED mA', q.mA('LED1'), 0, 0.05);
    for (const a of [0.5, 1]) {
      const s = sim(l, { MIC1: a }).run(3);
      let hi = 0, lo = 9;
      s.run(0.7, () => { hi = Math.max(hi, s.V('U1.0')); lo = Math.min(lo, s.V('U1.0')); });
      near(`peak output at level ${a}`, hi, a < 1 ? 4.5 : 5.5, 7.9);
      say('lowest output', lo);
    }
    const s = sim(l, { MIC1: 0.5 }, { R4: { value: 22000 } }).run(3);
    let m = 0;
    s.run(0.7, () => { m = Math.max(m, s.mA('LED1')); });
    near('gain 23: peak LED mA', m, 0, 0.5);
  },
  touch(l) {
    near('off mA', sim(l).run(0.1).mA('LED1'), 0, 0.01);
    const s = sim(l, { TP1: 1 }).run(0.1);
    near('touched mA', s.mA('LED1'), 12, 15);
    near('finger uA', s.part('TP1').i * 1e6, 6, 8);
    near('Q2 collector', s.V('Q2.2'), 0.5, 0.95);
    near('no Q2 mA', sim(l, { TP1: 1 }, { Q2: { gone: true } }).run(0.1).mA('LED1'), 0, 0.01);
    near('1M R1 mA', sim(l, { TP1: 1 }, { R1: { value: 1e6 } }).run(0.1).mA('LED1'), 11, 15);
  },
  night(l) {
    near('200 lux mA', sim(l, { LDR1: 200 }).run(0.1).mA('LED1'), 0, 0.05);
    near('20 lux mA', sim(l, { LDR1: 20 }).run(0.1).mA('LED1'), 0.5, 15);
    near('dark mA', sim(l, { LDR1: 1 }).run(0.1).mA('LED1'), 11, 16);
    near('22k at 200 lux mA', sim(l, { LDR1: 200 }, { R1: { value: 22000 } }).run(0.1).mA('LED1'), 0.5, 16);
    near('1M dark mA', sim(l, { LDR1: 1 }, { R1: { value: 1e6 } }).run(0.1).mA('LED1'), 0.01, 1);
  },
  timer(l) {
    const s = sim(l, { SW1: 1 }).run(1);
    near('on mA', s.mA('LED1'), 14, 16);
    s.set({ SW1: 0 });
    let t = 0, full = 0;
    while (s.mA('LED1') > 1 && t < 60) { s.run(0.1); t += 0.1; if (s.mA('LED1') > 13) full = t; }
    near('full brightness s', full, 2.8, 4.5);
    near('off after s', t, 8, 20);
  },
  flasher(l) {
    const s = sim(l).run(2);
    near('Hz', s.freq(6, () => s.V('Q1.2'), 4), 1.3, 1.75);
    let both = 0, n = 0, lo = 0;
    s.run(2, () => { n++; if (s.mA('LED1') > 5 && s.mA('LED2') > 5) both++; lo = Math.min(lo, s.V('Q2.1')); });
    near('time both lit', both / n, 0, 0.05);
    near('lowest base volts', lo, -8, -4);
    const q = sim(l, {}, { R2: { value: 1e4 }, R3: { value: 1e4 } }).run(1);
    near('10k Hz', q.freq(3, () => q.V('Q1.2'), 4), 5.5, 8.5);
    const z = sim(l, {}, { C2: { gone: true } }).run(2);
    near('no C2, Hz', z.freq(3, () => z.V('Q1.2'), 4), 0, 0);
  },
  supply(l) {
    near('9 V in', sim(l, { BAT1: 9 }).run(0.3).V('U1.2', 'U1.1'), 4.95, 5.05);
    near('6 V in', sim(l, { BAT1: 6 }).run(0.3).V('U1.2', 'U1.1'), 4, 4.5);
    near('LED mA', sim(l, { BAT1: 9 }).run(0.3).mA('LED1'), 8, 10);
    near('100 ohm, volts', sim(l, { BAT1: 9 }, { R1: { value: 100 } }).run(0.3).V('U1.2', 'U1.1'), 4.95, 5.05);
  },
  alarm(l) {
    near('25 C buzzer mA', sim(l, { NTC1: 25 }).run(0.3).mA('BZ1'), 0, 0.1);
    const s = sim(l, { NTC1: 45 }).run(0.3);
    near('45 C buzzer mA', s.mA('BZ1'), 17, 21);
    near('45 C LED mA', s.mA('LED1'), 13, 16);
    const edge = (from, to, d, want) => {
      const q = sim(l, { NTC1: from }).run(0.3);
      for (let c = from; d * (to - c) > 0; c += d * 0.1) {
        q.set({ NTC1: c }).run(0.02);
        if ((q.mA('BZ1') > 10) === want) return c;
      }
      return NaN;
    };
    const up = edge(25, 60, 1, true), dn = edge(50, 10, -1, false);
    near('turns on at C', up, 28, 42);
    near('hysteresis C', up - dn, 0.5, 3);
  },
  motor(l) {
    for (const [k, a, b] of [[0, 0, 1.6], [0.5, 2.5, 4.6], [1, 5, 6]]) {
      const s = sim(l, { POT1: k }).run(0.6);
      near(`average volts at knob ${k}`, s.avg(0.02, () => s.V('M1.0', 'M1.1')), a, b);
      if (k === 0.5) {
        near('PWM Hz', s.freq(0.02, () => s.V('U1.2'), 2.5), 900, 1800);
        let m = 0;
        s.run(0.01, () => { m = Math.max(m, s.V('Q1.1')); });
        near('highest drain volts', m, 5.5, 7.2);
        near('speed (back EMF volts)', s.part('M1').s.e, 1, 4);
      }
    }
    const z = sim(l, { POT1: 0.5 }, { D3: { gone: true } }).run(0.1);
    let m = 0;
    z.run(0.01, () => { m = Math.max(m, z.V('Q1.1')); });
    near('no D3: highest drain volts', m, 15, 1e9);
  }
};

require('../js/expected.js');
const { readings } = require('../tools/expected.js');
const only = process.argv[2];
for (const l of Z.LESSONS) {
  if (only && l.id !== only) continue;
  console.log(`${l.no}. ${l.title}`);
  layout(l);
  sameCircuit(l);
  check(!!T[l.id], 'has no behaviour test');
  if (T[l.id]) T[l.id](l);
  // Currents into every net must add up to zero, and the solver must never give up.
  const s = sim(l).run(Math.min(0.5, 4000 * l.dt)), sum = new Float64Array(s.c.N + 1);
  const t1 = process.hrtime.bigint();
  s.run(2000 * l.dt);
  const us = Number(process.hrtime.bigint() - t1) / 2e6;
  s.c.parts.forEach(p => p.n.forEach((q, k) => { sum[q] += p.ip[k]; }));
  const worst = Math.max(...sum.slice(1).map(Math.abs));
  check(worst < 2e-4, 'currents do not balance: ' + worst);
  check(s.c.fails === 0, 'solver failures: ' + s.c.fails);
  // No step may report an impossible current, not even the first one after a switch changes.
  for (const on of [0, 1]) {
    const ctl = { ...(l.ctl || {}) };
    for (const p of l.parts) if (['SW', 'TOUCH', 'LOOP'].includes(p.type)) ctl[p.id] = on;
    const b = Z.build(l), c = new Z.Circuit(b.parts, b.nodes);
    Z.control(b.parts, ctl);
    let top = 0, who = '';
    for (let j = 0; j < 3000; j++) {
      if (j === 1500) { for (const p of l.parts) if (p.id in ctl && ['SW', 'TOUCH', 'LOOP'].includes(p.type)) ctl[p.id] = 1 - on; Z.control(b.parts, ctl); }
      Z.hear(b.parts, ctl, c.t); c.step(l.dt);
      for (const p of b.parts) for (const i of p.ip) if (!(Math.abs(i) <= top)) { top = Math.abs(i); who = p.id; }
    }
    check(top < 12, `impossible current: ${top} A in ${who}`);
  }
  // Every experiment and every half-built stage must also be solvable.
  for (const t of l.tries) {
    const q = sim(l, t.ctl, t.set).run(200 * l.dt);
    check(q.c.fails === 0, `"${t.name}" fails to solve ${q.c.fails} times`);
    for (const id of Object.keys({ ...t.set, ...t.ctl })) check(l.parts.some(p => p.id === id), 'unknown part in an experiment: ' + id);
  }
  for (let k = 0; k <= l.parts.length; k++) {
    const b = Z.build(l, {}, k), c = new Z.Circuit(b.parts, b.nodes);
    for (let j = 0; j < 20; j++) c.step(l.dt);
    check(c.fails === 0 && c.v.every(Number.isFinite), `stage ${k} does not solve`);
  }
  for (const m of [...l.measure.flatMap(x => [x.red, x.black]), ...l.scope.map(x => x.at)]) {
    const [id, k] = m.split('.'), p = l.parts.find(x => x.id === id);
    check(p && p.at[k], 'unknown pin ' + m);
  }
  // The meter readings shown on the page must be the ones this circuit gives.
  const shown = (Z.EXPECTED || {})[l.id], now = readings(l);
  check(JSON.stringify(shown) === JSON.stringify(now), `js/expected.js is out of date (${JSON.stringify(shown)}, now ${JSON.stringify(now)}): run node tools/expected.js`);
  // A burned-out part is an open circuit.
  for (const p of l.parts.filter(x => x.type === 'LED')) check(!Z.build(l, { [p.id]: { dead: true } }).parts.some(x => x.id === p.id), p.id + ' still conducts after burning out');
  const steps = l.rate / 60 / l.dt;
  console.log(`    nodes ${s.c.N}, ${us.toFixed(1)} µs a step, ${(steps * us / 1000).toFixed(1)} ms of each 16.7 ms frame`);
}
console.log(bad ? `\n${bad} FAILED` : '\nall projects pass');
process.exit(bad ? 1 : 0);
