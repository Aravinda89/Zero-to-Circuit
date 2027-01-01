/*
 * The breadboard. Holes are named the way a real board is printed:
 *   a1..e30 lower half, f1..j30 upper half, T+ T- top rails, B+ B- bottom rails.
 * build() works out which holes are joined, so the simulator runs the exact layout
 * the learner sees, and schematicNets() does the same for the drawn schematic.
 */
(function (root) {
  'use strict';
  const ZTC = root.ZTC = root.ZTC || {};

  const COLS = 30;
  const P = 20;                          // one 0.1 inch pitch, in drawing units
  const ROW_Y = { 'T+': 30, 'T-': 50, j: 90, i: 110, h: 130, g: 150, f: 170, e: 230, d: 250, c: 270, b: 290, a: 310, 'B+': 350, 'B-': 370 };
  const X0 = 120;

  function hole(h) {
    const m = /^(T\+|T-|B\+|B-|[a-j])(\d+)$/.exec(h);
    if (!m) throw new Error('Bad hole name: ' + h);
    const row = m[1], col = +m[2];
    if (col < 1 || col > COLS) throw new Error('Hole off the board: ' + h);
    const strip = row.length === 2 ? row : ('abcde'.includes(row) ? 'lo' : 'hi') + col;
    return { row, col, strip, x: X0 + col * P, y: ROW_Y[row] };
  }

  class Nets {
    constructor() { this.p = new Map(); }
    find(a) {
      if (!this.p.has(a)) this.p.set(a, a);
      let r = a;
      while (this.p.get(r) !== r) r = this.p.get(r);
      this.p.set(a, r);
      return r;
    }
    join(a, b) { this.p.set(this.find(a), this.find(b)); }
  }

  const PARTS = {
    R: { flip: false }, C: { flip: true }, CC: { flip: false }, LED: { flip: true }, D: { flip: true },
    NPN: { flip: true }, NMOS: { flip: true }, SW: { flip: false }, POT: { flip: false }, LDR: { flip: false },
    NTC: { flip: false }, NE555: {}, CD4017: {}, LM358: {}, REG5: { flip: true }, SPK: {}, BUZ: { flip: true },
    MIC: { flip: true }, MOTOR: {}, TOUCH: {}, LOOP: {}, BAT: { flip: true }, W: {}
  };

  const LED_COL = { red: 'red', yellow: 'yellow', green: 'green' };

  // Light level (lux) to a common GL5528 photoresistor, and temperature to a 10k NTC.
  const ldrOhms = lux => Math.min(1e6, 15000 * Math.pow(lux / 10, -0.7));
  const ntcOhms = c => 10000 * Math.exp(3950 * (1 / (c + 273.15) - 1 / 298.15));

  /* lesson.parts -> solver parts. mods: { R1: {value, flip, gone, dead} }, upto: how many parts are placed. */
  function build(lesson, mods = {}, upto = Infinity) {
    const nets = new Nets();
    nets.find('B-');
    const placed = lesson.parts.filter((p, k) => k < upto && !(mods[p.id] && (mods[p.id].gone || mods[p.id].dead)));
    for (const p of placed) if (p.type === 'W') nets.join(hole(p.at[0]).strip, hole(p.at[1]).strip);
    const num = new Map([[nets.find('B-'), 0]]);
    const node = h => {
      const r = nets.find(hole(h).strip);
      if (!num.has(r)) num.set(r, num.size);
      return num.get(r);
    };
    const out = [];
    for (const p of placed) {
      if (p.type === 'W') continue;
      const m = mods[p.id] || {};
      let n = p.at.map(node);
      if (m.flip) n = n.slice().reverse();
      const val = m.value === undefined ? p.value : m.value;
      const e = { id: p.id, type: p.type, n, src: p };
      switch (p.type) {
        case 'R': e.r = val; break;
        case 'C': e.c = val; e.polar = true; e.v0 = p.v0; break;
        case 'CC': e.type = 'C'; e.c = val; break;
        case 'LED': e.j = LED_COL[p.color]; break;
        case 'D': e.j = p.value === '1N4148' ? 'd4148' : 'd4007'; break;
        case 'POT': e.r = val; e.k = 0.5; break;
        case 'LDR': e.r = ldrOhms(100); break;
        case 'NTC': e.r = ntcOhms(25); break;
        case 'SPK': e.r = 8; break;
        case 'BUZ': e.r = 450; break;
        case 'TOUCH': e.r = 1e6; e.on = false; break;
        case 'LOOP': e.type = 'TOUCH'; e.r = 0.5; e.on = false; break;
        case 'SW': e.on = false; break;
        case 'MIC': e.idc = 0.00025; e.sig = 0; break;
        case 'MOTOR': Object.assign(e, { r: 5, l: 0.001, i0: 0.05, kl: 0.03, cm: 0.03 }); break;
        case 'BAT': e.v = val; e.rint = val > 7 ? 1.7 : 0.6; break;
      }
      out.push(e);
    }
    const netOf = h => { const r = nets.find(hole(h).strip); return num.has(r) ? num.get(r) : -1; };
    return { parts: out, nodes: num.size, netOf };
  }

  /* Apply the learner's controls (buttons, knobs, light...) to solver parts. */
  function control(parts, ctl) {
    for (const p of parts) {
      const c = ctl[p.id];
      if (c === undefined) continue;
      if (p.type === 'SW' || p.type === 'TOUCH') p.on = !!c;
      else if (p.type === 'POT') p.k = c;
      else if (p.type === 'LDR') p.r = ldrOhms(c);
      else if (p.type === 'NTC') p.r = ntcOhms(c);
      else if (p.type === 'BAT') p.v = c;
    }
  }

  /* Sound reaching the microphone at time t: a 300 Hz voice in bursts, three syllables a second. */
  function hear(parts, ctl, t) {
    for (const p of parts) {
      if (p.type !== 'MIC') continue;
      const a = ctl[p.id] || 0;
      p.sig = a ? 0.012 * a * Math.sin(1885 * t) * Math.max(0, Math.sin(18.85 * t)) : 0;
    }
  }

  // --- Schematic -------------------------------------------------------------
  // Pin positions relative to a symbol's anchor, in schematic grid units.
  const SYM = {
    NPN: [[2, 2], [0, 0], [2, -2]],                          // E B C, base at the anchor
    NPNL: [[-2, 2], [0, 0], [-2, -2]],                       // mirrored
    NMOS: [[0, 0], [2, -2], [2, 2]],                         // G D S
    REG5: [[-3, 0], [0, 3], [3, 0]],
    NE555: [[-1, 5], [-4, 2], [4, 0], [-1, -5], [1, 5], [-4, 0], [-4, -2], [1, -5]],
    LM358: [[3, 0], [-3, 1], [-3, -1], [0, 3], null, null, null, [0, -3]],
    CD4017: [[4, 4], [4, -4], [4, -6], [4, -2], [4, 6], null, [4, 0], [0, 9], null, [4, 2], null, null, [-4, 2], [-4, 0], [-4, 4], [0, -8]]
  };

  function schPins(p, pos) {
    if (p.type === 'SW') { const a = [pos[0], pos[1]], b = [pos[2], pos[3]]; return [a, a, b, b]; }
    if (p.type === 'POT') return [[pos[0], pos[1]], [pos[0] + 2, (pos[1] + pos[3]) / 2], [pos[2], pos[3]]];
    if (pos.length === 4) return [[pos[0], pos[1]], [pos[2], pos[3]]];
    const s = SYM[pos[2] === 'L' ? p.type + 'L' : p.type];
    return s.map(q => q && [pos[0] + q[0], pos[1] + q[1]]);
  }

  const key = (x, y) => x + ',' + y;
  const on = (q, a, b) => {              // is point q on segment ab?
    const cr = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
    if (Math.abs(cr) > 1e-9) return false;
    const d = (q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1]);
    return d >= -1e-9 && d <= (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + 1e-9;
  };

  /* Split the drawn wires at every joint. Returns edges, pin points and the net of each point. */
  function schematicNets(lesson) {
    const pins = [], pts = new Map();
    const add = q => { const k = key(q[0], q[1]); if (!pts.has(k)) pts.set(k, q); return k; };
    for (const p of lesson.parts) {
      if (p.type === 'W') continue;
      const pos = lesson.sch.parts[p.id];
      if (!pos) throw new Error(lesson.id + ': ' + p.id + ' is missing from the schematic');
      schPins(p, pos).forEach((q, k) => { if (q) pins.push({ id: p.id, pin: k, at: add(q) }); });
    }
    const segs = [];
    for (const w of lesson.sch.wires) {
      const q = w.split(' ').map(s => s.split(',').map(Number));
      for (let k = 1; k < q.length; k++) { add(q[k - 1]); add(q[k]); segs.push([q[k - 1], q[k]]); }
    }
    const nets = new Nets(), edges = [];
    for (const k of pts.keys()) nets.find(k);
    for (const [a, b] of segs) {
      const mid = [...pts.entries()].filter(([, q]) => on(q, a, b))
        .sort((m, n) => Math.hypot(m[1][0] - a[0], m[1][1] - a[1]) - Math.hypot(n[1][0] - a[0], n[1][1] - a[1]));
      for (let k = 1; k < mid.length; k++) {
        edges.push({ a: mid[k - 1][0], b: mid[k][0] });
        nets.join(mid[k - 1][0], mid[k][0]);
      }
    }
    return { pins, pts, edges, nets };
  }

  /* Order for working out wire currents: each wire net is a tree, so strip leaves one at a time. */
  function flowPlan(sn) {
    const at = new Map();
    for (const [k] of sn.pts) at.set(k, { pins: [], edges: new Set() });
    sn.pins.forEach(p => at.get(p.at).pins.push(p));
    sn.edges.forEach((e, k) => { at.get(e.a).edges.add(k); at.get(e.b).edges.add(k); });
    const plan = [], deg = new Map([...at].map(([k, o]) => [k, o.edges.size]));
    const live = new Set(sn.edges.keys());
    const stack = [...deg].filter(([, d]) => d === 1).map(([k]) => k);
    while (stack.length) {
      const k = stack.pop(), e = [...at.get(k).edges].find(x => live.has(x));
      if (e === undefined) continue;
      live.delete(e);
      const far = sn.edges[e].a === k ? sn.edges[e].b : sn.edges[e].a;
      plan.push({ edge: e, from: k, to: far, sign: sn.edges[e].a === k ? 1 : -1 });
      deg.set(far, deg.get(far) - 1);
      if (deg.get(far) === 1) stack.push(far);
    }
    return { plan, at, loops: live.size };
  }

  Object.assign(ZTC, { COLS, P, X0, ROW_Y, hole, Nets, PARTS, build, control, hear, schPins, schematicNets, flowPlan, ldrOhms, ntcOhms });
})(typeof window !== 'undefined' ? window : globalThis);
