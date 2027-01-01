/*
 * Circuit solver: nodal analysis with Newton-Raphson iteration and backward-Euler
 * time steps. Every source is written as a Norton equivalent, so the only unknowns
 * are node voltages. Node 0 is the battery's negative side.
 *
 * A part is { id, type, n: [node per pin], ...values }. After each step a part has
 *   i   current through a two-pin part, pin 0 to pin 1 (amps)
 *   ip  current flowing into each pin (amps)
 */
(function (root) {
  'use strict';

  const VT = 0.02585;
  const GMIN = 1e-9;

  // Junction constants: Is and n*Vt, fitted to typical datasheet forward voltages.
  const JUNCTION = {
    red: { is: 2e-12, nvt: 0.087 },     // 2.0 V at 20 mA
    yellow: { is: 1.2e-12, nvt: 0.0875 },
    green: { is: 6e-13, nvt: 0.0885 },  // 2.15 V at 20 mA
    d4148: { is: 6.2e-10, nvt: 0.0434 }, // 0.62 V at 1 mA
    d4007: { is: 3e-9, nvt: 0.0465 }    // 0.7 V at 10 mA
  };
  // cj is a stray capacitance at both junctions. It is larger than in a real part, which slows the
  // switching enough for the solver to follow it, but still far too small to see in these circuits.
  const BJT = { is: 1e-14, bf: 180, br: 4, bv: 7, cj: 2e-10 };
  const FET = { vt: 1.8, k: 5, cj: 5e-10 };  // cj: a drain with nothing connected still has somewhere to keep its charge

  const ex = x => (x > 60 ? Math.exp(60) * (1 + x - 60) : Math.exp(x));

  // SPICE's junction limiter: stops the exponential from running away between iterations.
  function limit(vn, vo, nvt, is) {
    const vc = nvt * Math.log(nvt / (1.4142 * is));
    if (vn > vc && Math.abs(vn - vo) > 2 * nvt) {
      if (vo > 0) {
        const a = 1 + (vn - vo) / nvt;
        return a > 0 ? vo + nvt * Math.log(a) : vc;
      }
      return nvt * Math.log(vn / nvt);
    }
    return vn;
  }

  class Circuit {
    constructor(parts, nodes) {
      this.parts = parts;
      this.N = Math.max(1, nodes - 1);
      this.A = new Float64Array(this.N * this.N);
      this.b = new Float64Array(this.N);
      this.v = new Float64Array(this.N + 1);
      this.t = 0;
      this.fails = 0;
      for (const p of parts) {
        p.i = 0;
        p.ip = p.n.map(() => 0);
        p.s = {};
        if (p.type === 'C') p.s.v = p.v0 || 0;
        if (p.type === 'MOTOR') { p.s.i = 0; p.s.e = 0; }
        if (p.type === 'NE555') p.s.q = 0;
        if (p.type === 'CD4017') { p.s.c = 0; p.s.k = 1; }
        if (p.type === 'LM358') p.s.x = 0;
      }
    }

    // --- matrix stamps -------------------------------------------------------
    g(a, b, g) {
      const { A, N } = this;
      if (a) A[(a - 1) * N + a - 1] += g;
      if (b) A[(b - 1) * N + b - 1] += g;
      if (a && b) { A[(a - 1) * N + b - 1] -= g; A[(b - 1) * N + a - 1] -= g; }
    }
    // a current g*(Vc - Vd) flowing from a to b
    tg(a, b, c, d, g) {
      const { A, N } = this;
      if (a) { if (c) A[(a - 1) * N + c - 1] += g; if (d) A[(a - 1) * N + d - 1] -= g; }
      if (b) { if (c) A[(b - 1) * N + c - 1] -= g; if (d) A[(b - 1) * N + d - 1] += g; }
    }
    // a fixed current flowing from a to b
    cur(a, b, i) {
      if (a) this.b[a - 1] -= i;
      if (b) this.b[b - 1] += i;
    }

    stamp(p, v, dt) {
      const n = p.n, s = p.s;
      switch (p.type) {
        case 'R': case 'LDR': case 'NTC': case 'SPK': case 'BUZ':
          this.g(n[0], n[1], 1 / p.r); break;
        case 'TOUCH':
          if (p.on) this.g(n[0], n[1], 1 / p.r); break;
        case 'SW':                       // pins: A, A, B, B
          this.g(n[0], n[1], 1000); this.g(n[2], n[3], 1000);
          if (p.on) this.g(n[0], n[2], 20);
          break;
        case 'POT': {
          const k = Math.min(0.999, Math.max(0.001, p.k));
          this.g(n[0], n[1], 1 / (p.r * k));
          this.g(n[1], n[2], 1 / (p.r * (1 - k)));
          break;
        }
        case 'BAT': {
          const g = 1 / p.rint;
          this.g(n[0], n[1], g); this.cur(n[1], n[0], g * p.v); break;
        }
        case 'C': {
          const g = p.c / dt;
          this.g(n[0], n[1], g); this.cur(n[1], n[0], g * s.v); break;
        }
        case 'MOTOR': {
          const lt = p.l / dt, g = 1 / (p.r + lt);
          this.g(n[0], n[1], g); this.cur(n[0], n[1], g * (lt * s.i - s.e)); break;
        }
        case 'LED': case 'D': {
          const j = JUNCTION[p.j];
          let vd = limit(v[n[0]] - v[n[1]], s.vd || 0, j.nvt, j.is);
          s.vd = vd; this.held = Math.max(this.held, Math.abs(v[n[0]] - v[n[1]] - vd));
          const e = ex(vd / j.nvt), g = j.is * e / j.nvt + 1e-12, i = j.is * (e - 1);
          this.g(n[0], n[1], g); this.cur(n[0], n[1], i - g * vd); break;
        }
        case 'NPN': {                    // pins: E, B, C
          const [e, b, c] = n;
          let be = v[b] - v[e], bc = v[b] - v[c];
          const o = s.be === undefined ? 0 : s.be;
          be = limit(be, o, VT, BJT.is);
          if (be < -BJT.bv) be = Math.max(be, Math.min(o, -BJT.bv + 0.2) - 0.2);
          bc = limit(bc, s.bc || 0, VT, BJT.is);
          s.be = be; s.bc = bc; this.held = Math.max(this.held, Math.abs(v[b] - v[e] - be), Math.abs(v[b] - v[c] - bc));
          const ef = ex(be / VT), er = ex(bc / VT);
          const gf = BJT.is * ef / VT, gr = BJT.is * er / VT;
          const If = BJT.is * (ef - 1), Ir = BJT.is * (er - 1);
          this.tg(c, e, b, e, gf); this.tg(c, e, b, c, -gr);
          this.cur(c, e, If - Ir - gf * be + gr * bc);
          const zb = be < -BJT.bv + 1 ? 1e-6 * ex(-(be + BJT.bv) / 0.1) : 0;
          const gbe = gf / BJT.bf + zb / 0.1 + 1e-12;
          this.g(b, e, gbe); this.cur(b, e, If / BJT.bf - zb - gbe * be);
          const gbc = gr / BJT.br + 1e-12;
          this.g(b, c, gbc); this.cur(b, c, Ir / BJT.br - gbc * bc);
          const gj = BJT.cj / dt;
          this.g(b, e, gj); this.cur(e, b, gj * (s.qe || 0));
          this.g(b, c, gj); this.cur(c, b, gj * (s.qc || 0));
          break;
        }
        case 'NMOS': {                   // pins: G, D, S
          const [g, d, e] = n;
          const cl = (x, o, m) => o + Math.max(-m, Math.min(m, x - o));
          const gs = s.gs = cl(v[g] - v[e], s.gs || 0, 1);
          const ds = s.ds = cl(v[d] - v[e], s.ds || 0, 2);
          const f = fet(gs, ds);
          this.tg(d, e, g, e, f.gm); this.g(d, e, f.gd);
          this.cur(d, e, f.i - f.gm * gs - f.gd * ds);
          const gj = FET.cj / dt;
          this.g(d, e, gj); this.cur(e, d, gj * (s.qd || 0));
          break;
        }
        case 'MIC': {
          const vd = v[n[0]] - v[n[1]], I = p.idc * (1 + (p.sig || 0)), th = Math.tanh(vd / 0.5);
          const g = I * (1 - th * th) / 0.5 + 1e-9;
          this.g(n[0], n[1], g); this.cur(n[0], n[1], I * th - g * vd); break;
        }
        case 'REG5': {                   // pins: IN, GND, OUT
          const [a, g, o] = n;
          if (s.m === 2) { this.tg(a, o, g, 0, 5); this.tg(a, o, o, 0, -5); this.cur(a, o, 25); }
          else if (s.m === 1) { this.g(a, o, 5); this.cur(o, a, 5 * 1.7); }
          if (s.m) this.cur(a, g, 0.0045);
          break;
        }
        case 'NE555': {                  // pins 1..8: GND TRIG OUT RST CTRL THR DIS VCC
          const gd = n[0], out = n[2], ct = n[4], dis = n[6], vc = n[7];
          this.g(vc, ct, 1 / 5000); this.g(ct, gd, 1 / 10000); this.g(vc, gd, 1 / 1800);
          if (s.pw) {
            if (s.q) { this.g(vc, out, 1 / 15); this.cur(out, vc, 1.3 / 15); }
            else this.g(out, gd, 1 / 12);
            if (!s.q) this.g(dis, gd, 1 / 15);
          }
          break;
        }
        case 'CD4017': {
          const vss = n[7], vdd = n[15];
          this.g(vdd, vss, 1e-6);
          if (s.pw) Q_PINS.forEach((pin, k) => this.g(n[pin], k === s.c ? vdd : vss, 1 / 330));
          break;
        }
        case 'LM358': {                  // pins 1..8: OUT IN- IN+ V- ... V+
          const o = n[0], m = n[1], q = n[2], ve = n[3], vc = n[7];
          this.g(vc, ve, 1 / 12000);
          if (s.pw) {
            const d = v[q] - v[m], f = amp(d, s.lo, s.hi), a = dt / AMP_TAU, w = a / (1 + a);
            const x = (s.x + a * f.y) / (1 + a), k = w * f.k, rail = s.src ? vc : ve, go = 1 / 40;
            this.tg(rail, o, q, m, go * k); this.tg(rail, o, o, 0, -go);
            this.cur(rail, o, go * (x - k * d));
          }
          break;
        }
      }
    }

    solve() {
      const { A, b, N } = this;
      for (let k = 0; k < N; k++) {
        let p = k, m = Math.abs(A[k * N + k]);
        for (let r = k + 1; r < N; r++) { const q = Math.abs(A[r * N + k]); if (q > m) { m = q; p = r; } }
        if (m < 1e-18) return false;
        if (p !== k) {
          for (let c = k; c < N; c++) { const t = A[k * N + c]; A[k * N + c] = A[p * N + c]; A[p * N + c] = t; }
          const t = b[k]; b[k] = b[p]; b[p] = t;
        }
        const d = A[k * N + k];
        for (let r = k + 1; r < N; r++) {
          const f = A[r * N + k] / d;
          if (f === 0) continue;
          for (let c = k + 1; c < N; c++) A[r * N + c] -= f * A[k * N + c];
          b[r] -= f * b[k];
        }
      }
      for (let k = N - 1; k >= 0; k--) {
        let t = b[k];
        for (let c = k + 1; c < N; c++) t -= A[k * N + c] * b[c];
        b[k] = t / A[k * N + k];
      }
      return true;
    }

    step(dt, depth = 0) {
      if (!depth) this.tries = 0;
      this.tries++;
      const keep = this.v.slice();
      const memo = this.parts.map(p => ({ ...p.s }));
      const { N } = this;
      let ok = false;
      for (const p of this.parts) this.before(p);
      for (let it = 0; it < 40; it++) {
        this.A.fill(0); this.b.fill(0); this.held = 0;
        for (let k = 0; k < N; k++) this.A[k * N + k] = GMIN;
        for (const p of this.parts) this.stamp(p, this.v, dt);
        if (!this.solve()) break;
        let worst = 0;
        for (let k = 0; k < N; k++) {
          const e = Math.abs(this.b[k] - this.v[k + 1]);
          if (!(e < 1e9)) { worst = Infinity; break; }
          worst = Math.max(worst, e / (1 + Math.abs(this.b[k])));
          this.v[k + 1] = this.b[k];
        }
        if (worst === Infinity) break;
        // Not settled while a junction is still being held back by the limiter.
        if (worst < 2e-6 && it > 0 && this.held < 1e-5) { ok = true; break; }
      }
      if (!ok && depth < 10 && this.tries < 400) { // too sharp a change: take it in four smaller steps, but never without end
        this.v.set(keep);
        this.parts.forEach((p, k) => { p.s = memo[k]; });
        for (let k = 0; k < 4; k++) this.step(dt / 4, depth + 1);
        return;
      }
      if (!ok) {
        this.fails++;
        for (let k = 0; k <= N; k++) if (!Number.isFinite(this.v[k])) this.v.set(keep);
      }
      this.t += dt;
      for (const p of this.parts) this.after(p, dt);
    }

    // Choose the operating region of the chips from the last accepted voltages.
    before(p) {
      const v = this.v, n = p.n, s = p.s;
      if (p.type === 'NE555') s.pw = v[n[7]] - v[n[0]] > 3.5;
      else if (p.type === 'CD4017') s.pw = v[n[15]] - v[n[7]] > 3;
      else if (p.type === 'LM358') {
        s.pw = v[n[7]] - v[n[3]] > 2.5; s.lo = v[n[3]] + 0.01; s.hi = v[n[7]] - 1.4; s.src = s.x >= v[n[0]];
      } else if (p.type === 'REG5') {
        const vin = v[n[0]] - v[n[1]]; s.m = vin > 6.7 ? 2 : vin > 2.5 ? 1 : 0;
      }
    }

    // Store charge, flip flip-flops and work out every pin current.
    after(p, dt) {
      const v = this.v, n = p.n, s = p.s, ip = p.ip;
      const two = i => { p.i = i; ip[0] = i; ip[1] = -i; };
      const d = n.length > 1 ? v[n[0]] - v[n[1]] : 0;
      switch (p.type) {
        case 'R': case 'LDR': case 'NTC': case 'SPK': case 'BUZ': two(d / p.r); break;
        case 'TOUCH': two(p.on ? d / p.r : 0); break;
        case 'SW': {
          const i = p.on ? (v[n[0]] - v[n[2]]) * 20 : 0;
          const a = (v[n[0]] - v[n[1]]) * 1000, b = (v[n[2]] - v[n[3]]) * 1000;
          p.i = i; ip[0] = i + a; ip[1] = -a; ip[2] = -i + b; ip[3] = -b; break;
        }
        case 'POT': {
          const k = Math.min(0.999, Math.max(0.001, p.k));
          const a = d / (p.r * k), b = (v[n[1]] - v[n[2]]) / (p.r * (1 - k));
          p.i = a; ip[0] = a; ip[1] = b - a; ip[2] = -b; break;
        }
        case 'BAT': { const i = (p.v - d) / p.rint; p.i = i; ip[0] = -i; ip[1] = i; break; }
        case 'C': { const i = p.c * (d - s.v) / dt; s.v = d; two(i); break; }
        case 'MOTOR': {
          const lt = p.l / dt, i = (d - s.e + lt * s.i) / (p.r + lt);
          s.i = i;
          s.e = Math.max(0, s.e + dt * (i - p.i0 - s.e * p.kl) / p.cm);
          two(i); break;
        }
        case 'LED': case 'D': { const j = JUNCTION[p.j]; two(j.is * (ex(d / j.nvt) - 1)); break; }
        case 'NPN': {
          const be = v[n[1]] - v[n[0]], bc = v[n[1]] - v[n[2]];
          const If = BJT.is * (ex(be / VT) - 1), Ir = BJT.is * (ex(bc / VT) - 1);
          const zb = be < -BJT.bv + 1 ? 1e-6 * ex(-(be + BJT.bv) / 0.1) : 0;
          const je = BJT.cj * (be - (s.qe || 0)) / dt, jc = BJT.cj * (bc - (s.qc || 0)) / dt;
          s.qe = be; s.qc = bc;
          const ib = If / BJT.bf + Ir / BJT.br - zb + je + jc, ic = If - Ir - Ir / BJT.br - jc;
          p.i = ic; ip[1] = ib; ip[2] = ic; ip[0] = -ib - ic; break;
        }
        case 'NMOS': {
          const ds = v[n[1]] - v[n[2]], i = fet(v[n[0]] - v[n[2]], ds).i + FET.cj * (ds - (s.qd || 0)) / dt;
          s.qd = ds;
          p.i = i; ip[0] = 0; ip[1] = i; ip[2] = -i; break;
        }
        case 'MIC': two(p.idc * (1 + (p.sig || 0)) * Math.tanh(d / 0.5)); break;
        case 'REG5': {
          const i = s.m === 2 ? 5 * (v[n[1]] + 5 - v[n[2]]) : s.m === 1 ? 5 * (v[n[0]] - 1.7 - v[n[2]]) : 0;
          const q = s.m ? 0.0045 : 0;
          p.i = i; ip[0] = i + q; ip[1] = -q; ip[2] = -i; break;
        }
        case 'NE555': {
          const gd = v[n[0]], vc = v[n[7]], ct = v[n[4]] - gd, a = (vc - v[n[4]]) / 5000, b = ct / 10000, q = (vc - gd) / 1800;
          ip.fill(0);
          let hi = 0, lo = 0, di = 0;
          if (s.pw) {
            if (s.q) hi = (vc - 1.3 - v[n[2]]) / 15;
            else { lo = (v[n[2]] - gd) / 12; di = (v[n[6]] - gd) / 15; }
          }
          ip[7] = a + q + hi; ip[4] = b - a; ip[2] = lo - hi; ip[6] = di; ip[0] = -(b + q + lo + di);
          p.i = -ip[2];
          if (!s.pw || v[n[3]] - gd < 0.7) s.q = 0;
          else if (v[n[1]] - gd < ct / 2) s.q = 1;
          else if (v[n[5]] - gd > ct) s.q = 0;
          break;
        }
        case 'CD4017': {
          const vs = v[n[7]], vd = v[n[15]], half = (vd - vs) / 2;
          ip.fill(0);
          ip[15] = (vd - vs) * 1e-6; ip[7] = -ip[15];
          if (s.pw) Q_PINS.forEach((pin, k) => {
            const i = ((k === s.c ? vd : vs) - v[n[pin]]) / 330;
            ip[pin] = -i; ip[k === s.c ? 15 : 7] += i;
          });
          const ck = v[n[13]] - vs, lv = s.k ? (ck > half * 0.7 ? 1 : 0) : (ck > half * 1.3 ? 1 : 0);
          if (!s.pw) s.c = 0;
          else if (v[n[14]] - vs > half) s.c = 0;
          else if (lv && !s.k && v[n[12]] - vs < half) s.c = (s.c + 1) % 10;
          s.k = lv; break;
        }
        case 'LM358': {
          ip.fill(0);
          const q = (v[n[7]] - v[n[3]]) / 12000; ip[7] = q; ip[3] = -q;
          if (s.pw) {
            const f = amp(v[n[2]] - v[n[1]], s.lo, s.hi), a = dt / AMP_TAU;
            s.x = (s.x + a * f.y) / (1 + a);
            const i = (s.x - v[n[0]]) / 40;
            ip[0] = -i; ip[s.src ? 7 : 3] += i; p.i = i;
          } else { s.x = v[n[0]]; p.i = 0; }
          break;
        }
      }
    }
  }

  const Q_PINS = [2, 1, 3, 6, 9, 0, 4, 5, 8, 10]; // CD4017: pin index of Q0..Q9
  const AMP_GAIN = 5000, AMP_TAU = AMP_GAIN / (2 * Math.PI * 1e6);

  function amp(d, lo, hi) {
    const h = Math.max(0.01, (hi - lo) / 2), t = Math.tanh(AMP_GAIN * d / h);
    return { y: lo + h + h * t, k: AMP_GAIN * (1 - t * t) };
  }

  function fet(gs, ds) {
    const z = (gs - FET.vt) / 0.05;
    const ov = z > 30 ? gs - FET.vt : 0.05 * Math.log(1 + Math.exp(z));
    const dv = z > 30 ? 1 : 1 - 1 / (1 + Math.exp(z));
    if (ds < 0) {                        // body diode plus the channel's linear region
      const e = ex(-ds / 0.03), ch = FET.k * ov;
      return { i: ch * ds - 1e-12 * (e - 1), gm: FET.k * dv * ds, gd: ch + 1e-12 * e / 0.03 + 1e-9 };
    }
    if (ds < ov) return { i: FET.k * (ov * ds - ds * ds / 2), gm: FET.k * dv * ds, gd: FET.k * (ov - ds) + 1e-9 };
    return { i: FET.k * ov * ov / 2, gm: FET.k * ov * dv, gd: 1e-9 };
  }

  root.ZTC = root.ZTC || {};
  root.ZTC.Circuit = Circuit;
})(typeof window !== 'undefined' ? window : globalThis);
