/*
 * Proof that the learner can do it alone.
 *   CHECKS  three checks per project: work it out (ask), find the fault, change it (fix)
 *   BRIEFS  four designs to make on an empty board
 *   trial() runs a circuit through a script and measures it, so the simulator does the marking
 * js/faults.js holds the faults, made by tools/faults.js. test/mastery.test.js checks everything here.
 */
(function (root) {
  'use strict';
  const Z = root.ZTC;
  const k = 1e3, M = 1e6, u = 1e-6, n = 1e-9;
  const fmt = (t, v) => Z.Draw.fmt(t, v), ohm = v => fmt('R', v), cap = v => fmt(v < 1e-6 ? 'CC' : 'C', v);
  const les = id => Z.LESSONS.find(l => l.id === id);

  // ------------------------------------------------------------------ measuring a circuit
  /*
   * seq: [{ ctl, t, skip, m: [{ i | v, to, stat, level, min, max, unit, say }] }], one step after another.
   *   i: 'LED1' is a current in mA (for a battery, what it delivers). v: 'U1.2' is a pin voltage.
   *   stat: avg, max, min, pp (peak to peak), freq (Hz), duty (0..1), until (last second above level)
   */
  function trial(l, mods, seq, dt) {
    const b = Z.build(l, mods || {}), c = new Z.Circuit(b.parts, b.nodes), ctl = { ...(l.ctl || {}) };
    const by = new Map(b.parts.map(p => [p.id, p])), out = [], worn = new Map(), h = dt || l.dt;
    const pin = ref => { const [id, q] = ref.split('.'), p = l.parts.find(x => x.id === id); return p && p.at[q] ? b.netOf(p.at[q]) : -1; };
    for (const s of seq) {
      Object.assign(ctl, s.ctl || {});
      Z.control(b.parts, ctl);
      const jobs = (s.m || []).map(m => {
        const p = m.i && by.get(m.i), a = m.v ? pin(m.v) : 0, z = m.to ? pin(m.to) : 0;
        return { m, get: m.i ? () => (p ? (p.type === 'BAT' ? -p.ip[0] : p.ip[0]) * 1000 : 0) : () => (a < 0 ? 0 : c.v[a]) - (z < 0 ? 0 : c.v[z]), sum: 0, lo: Infinity, hi: -Infinity, x: [], last: 0 };
      });
      const N = Math.max(1, Math.round(s.t / h)), skip = Math.round((s.skip || 0) / h), heat = b.parts.map(() => 0);
      for (let j = 0; j < N; j++) {
        Z.hear(b.parts, ctl, c.t); c.step(h);
        b.parts.forEach((p, q) => { heat[q] += p.type === 'R' ? p.ip[0] * p.ip[0] * p.r : p.type === 'C' ? p.s.v : p.type === 'BAT' ? -p.ip[0] : p.ip[0]; });
        if (j < skip) continue;
        for (const o of jobs) { const v = o.get(); o.sum += v; o.lo = Math.min(o.lo, v); o.hi = Math.max(o.hi, v); if (o.m.stat === 'freq' || o.m.stat === 'duty') o.x.push(v); if (o.m.stat === 'until' && v > o.m.level) o.last = (j + 1) * h; }
      }
      b.parts.forEach((p, q) => {
        const a = heat[q] / N;
        if (p.type === 'LED' && a > 0.025) worn.set(p.id, `${p.id} carries ${Math.round(a * 1000)} mA. Keep LEDs under 20 mA.`);
        if (p.type === 'R' && a > 0.27) worn.set(p.id, `${p.id} turns ${a.toFixed(1)} W into heat. A ¼ W resistor would burn.`);
        if (p.type === 'C' && p.polar && a < -1) worn.set(p.id, `${p.id} is the wrong way round.`);
        if (p.type === 'BAT' && a > 0.6) worn.set(p.id, `The battery delivers ${a.toFixed(1)} A. Something is close to a short circuit.`);
      });
      for (const o of jobs) {
        const cnt = N - skip, md = (o.lo + o.hi) / 2;
        let got = o.sum / cnt;
        if (o.m.stat === 'max') got = o.hi; else if (o.m.stat === 'min') got = o.lo; else if (o.m.stat === 'pp') got = o.hi - o.lo; else if (o.m.stat === 'until') got = o.last;
        else if (o.m.stat === 'duty') got = o.x.filter(v => v > md).length / cnt;
        else if (o.m.stat === 'freq') {
          const up = []; let on = o.x[0] > md;
          o.x.forEach((v, j) => { if (!on && v > md + (o.hi - md) * 0.3) { on = true; up.push(j); } else if (on && v < md - (md - o.lo) * 0.3) on = false; });
          got = o.hi - o.lo < (o.m.swing || 1) || up.length < 2 ? 0 : (up.length - 1) / ((up[up.length - 1] - up[0]) * h);
        }
        out.push({ m: o.m, got, ok: !(got < o.m.min) && !(got > o.m.max) });
      }
    }
    return { rows: out, worn: [...worn.values()], fails: c.fails };
  }
  const one = (l, mods, ctl, t, m, skip = t / 2, dt) => trial(l, mods, [{ ctl, t, skip, m: [m] }], dt).rows[0].got;
  const show = (v, unit) => { const a = Math.abs(v); return `${a < 0.005 ? 0 : a >= 100 ? Math.round(v) : +v.toPrecision(a < 1 ? 2 : 3)} ${unit}`; };

  /* Marks a change or a design. Returns { ok, rows: [{ ok, say, got }] }. */
  function judge(l, mods, seq, dt) {
    const r = trial(l, mods, seq, dt);
    const rows = r.rows.filter(x => x.m.say).map(x => ({ ok: x.ok, say: x.m.say, got: show(x.m.scale ? x.got * x.m.scale : x.got, x.m.unit || 'mA') }));
    for (const w of r.worn) rows.push({ ok: false, say: w, got: '' });
    return { ok: rows.every(x => x.ok), rows };
  }

  /* Reads what people type: 4.7k, 0,5, 220 µ, 1.5 M. */
  function read(s) {
    const m = /^\s*(-?[\d.,]+)\s*([kKMmuµμn]?)/.exec(s);
    if (!m) return NaN;
    return parseFloat(m[1].replace(',', '.')) * ({ k: 1e3, K: 1e3, M: 1e6, m: 1e-3, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6, n: 1e-9 }[m[2]] || 1);
  }
  /* An answer counts in the unit shown, or in basic units with its own prefix (47k for 47 kΩ). */
  function right(q, s) {
    const v = read(s), t = q.tol === undefined ? 0.06 : q.tol, near = x => Math.abs(x - q.a) <= Math.abs(q.a) * t + 1e-9;
    const w = read(String(s).replace(/(\d),(?=\d{3}(\D|$))/g, '$1'));   // 1,440 can also mean 1440
    return near(v) || near(v / (q.base || 1)) || near(w);
  }

  // ------------------------------------------------------------------ three checks per project
  const pick = (r, a) => a[Math.floor(r() * a.length)];
  const lux = ohms => 10 * Math.pow(ohms / 15000, -1 / 0.7);
  const SKILLS = {
    current: 'Currents and resistor values', divide: 'Voltage dividers and sensors', time: 'Timing with capacitors', switch: 'Transistors as switches',
    chips: 'Timer and counter chips', amps: 'Op-amps', power: 'Power, heat and motors'
  };
  // mA through an LED, with limits
  const mA = (id, min, max, say, x) => ({ i: id, min, max, say, unit: 'mA', ...x });

  const CHECKS = {
    led: {
      skill: 'current',
      ask(r) {
        const [V, R] = pick(r, [[5, 220], [5, 330], [6, 330], [6, 470], [9, 470], [9, 680], [9, 1000], [12, 680], [12, 1000]]);
        return { q: `A red LED needs 2 V. You run it from ${V} V through ${ohm(R)}. How much current flows?`, a: (V - 2) / R * 1000, unit: 'mA', base: 1e-3,
          f: 'current = (supply − LED voltage) ÷ resistance', why: `${V} V − 2 V = ${V - 2} V across the resistor. ${V - 2} V ÷ ${ohm(R)} = ${show((V - 2) / R * 1000, 'mA')}.`,
          sim: () => one(les('led'), { BAT1: { value: V }, R1: { value: R } }, {}, 0.05, { i: 'LED1' }) };
      },
      fix: { text: 'Your LED is too bright for a night table. Run it at about 5 mA, still from 9 V.', hint: 'The resistor has 7 V across it. Which value lets 5 mA through?', sol: { R1: { value: 1500 } },
        seq: [{ t: 0.05, skip: 0.02, m: [mA('LED1', 4, 5.9, 'LED1 runs at 4 to 6 mA')] }] }
    },
    button: {
      skill: 'current',
      ask(r) {
        const [a, b] = pick(r, [[470, 680], [470, 1000], [680, 680], [680, 1000], [1000, 1000], [470, 1500]]);
        return { q: `Two red LEDs are side by side across 9 V. One has a ${ohm(a)} resistor, the other ${ohm(b)}. Each LED needs 2 V. How much current does the battery deliver in total?`, a: 7000 / a + 7000 / b, unit: 'mA', base: 1e-3,
          f: 'work out each path by itself, then add them', why: `7 V ÷ ${ohm(a)} = ${show(7000 / a, 'mA')} and 7 V ÷ ${ohm(b)} = ${show(7000 / b, 'mA')}. Side by side, currents add up.`,
          sim: () => one(les('button'), { R1: { value: a }, R2: { value: b } }, { SW1: 1 }, 0.05, { i: 'BAT1' }) };
      },
      fix: { text: 'Make LED1 the main light and LED2 a faint marker: leave LED1 as it is, and run LED2 at about 3 mA.', hint: 'Each path has its own resistor, so change only the one in the LED2 path.', sol: { R2: { value: 2200 } },
        seq: [{ ctl: { SW1: 1 }, t: 0.05, skip: 0.02, m: [mA('LED1', 13, 16.5, 'LED1 still runs at about 15 mA'), mA('LED2', 2.4, 3.6, 'LED2 runs at about 3 mA')] }] }
    },
    dimmer: {
      skill: 'divide',
      ask(r) {
        const V = pick(r, [6, 9, 12]), [a, b] = pick(r, [[10 * k, 4.7 * k], [4.7 * k, 10 * k], [22 * k, 10 * k], [10 * k, 22 * k], [3.3 * k, 1 * k], [1 * k, 2.2 * k]]);
        return { q: `${V} V sits across two resistors in a row: ${ohm(a)} at the top and ${ohm(b)} at the bottom. What is the voltage at the point between them?`, a: V * b / (a + b), unit: 'V',
          f: 'V = supply × bottom ÷ (top + bottom)', why: `${V} V × ${ohm(b)} ÷ ${ohm(a + b)} = ${show(V * b / (a + b), 'V')}.`,
          sim: () => one(les('dimmer'), { BAT1: { value: V }, POT1: { value: a + b }, LED1: { gone: true } }, { POT1: b / (a + b) }, 0.05, { v: 'POT1.1' }) };
      },
      fix: { text: 'With the knob fully up, the LED may take at most 6 mA. It must still go out when the knob is fully down.', hint: 'With the knob fully up, the wiper is at 9 V. Then it is the same sum as for a single LED.', sol: { R1: { value: 1500 } },
        seq: [{ ctl: { POT1: 1 }, t: 0.05, skip: 0.02, m: [mA('LED1', 3.5, 6, 'Fully up: 3.5 to 6 mA')] }, { ctl: { POT1: 0 }, t: 0.05, skip: 0.02, m: [mA('LED1', -1, 0.1, 'Fully down: LED1 is off')] }] }
    },
    fade: {
      skill: 'time',
      ask(r) {
        const R = pick(r, [1 * k, 2.2 * k, 4.7 * k, 10 * k, 47 * k]), C = pick(r, [47 * u, 100 * u, 220 * u, 470 * u]);
        return { q: `A ${cap(C)} capacitor empties through ${ohm(R)}. How long is one time constant?`, a: R * C, unit: 's', f: 'time constant = R × C',
          why: `${ohm(R)} × ${cap(C)} = ${show(R * C, 's')}. After one time constant, 37 % of the voltage is left.` };
      },
      fix: { text: 'Make the light fade more slowly: at least 1 mA must still flow 2 seconds after you let go. While the button is held, LED1 needs at least 3 mA.', hint: 'A larger C1, a larger R2, or a bit of both. R2 also limits the LED current.', sol: { C1: { value: 1e-3 }, R2: { value: 1500 } },
        seq: [{ ctl: { SW1: 1 }, t: 2, skip: 1.5, m: [mA('LED1', 3, 20, 'Button held: at least 3 mA')] }, { ctl: { SW1: 0 }, t: 2 }, { t: 0.05, m: [mA('LED1', 1, 20, '2 seconds after letting go: at least 1 mA')] }] }
    },
    switch: {
      skill: 'switch',
      ask(r) {
        const V = pick(r, [5, 6, 9, 12]), I = pick(r, [0.2, 0.5, 1]), a = (V - 0.7) / I;
        return { q: `You want ${I} mA to flow into the base of an NPN transistor from ${V} V. Which base resistor do you need, in kΩ?`, a, unit: 'kΩ', base: 1e3, tol: 0.1, f: 'R = (supply − 0.7 V) ÷ base current',
          why: `The base sits at 0.7 V, so ${V - 0.7} V is left. ${(V - 0.7).toFixed(1)} V ÷ ${I} mA = ${show(a, 'kΩ')}. Use the nearest value you have.`,
          sim: () => a * I / one(les('switch'), { BAT1: { value: V }, R1: { value: a * 1000 } }, { SW1: 1 }, 0.05, { i: 'R1' }) };
      },
      fix: { text: 'The button may carry no more than 0.25 mA, but LED1 must stay fully on (13 mA or more).', hint: 'The transistor multiplies the base current by 100 or more. How much base current does 15 mA need?', sol: { R1: { value: 47 * k } },
        seq: [{ ctl: { SW1: 1 }, t: 0.05, skip: 0.02, m: [mA('LED1', 13, 20, 'LED1 is fully on'), mA('R1', 0, 0.25, 'Base current is 0.25 mA or less')] }] }
    },
    blinker: {
      skill: 'chips',
      ask(r) {
        const a = pick(r, [1 * k, 10 * k]), b = pick(r, [22 * k, 47 * k, 100 * k]), C = pick(r, [4.7 * u, 10 * u, 22 * u]), f = 1.44 / ((a + 2 * b) * C);
        return { q: `A 555 blinker has R1 = ${ohm(a)}, R2 = ${ohm(b)} and C1 = ${cap(C)}. How many flashes per second does it make?`, a: f, unit: 'Hz', f: 'f = 1.44 ÷ ((R1 + 2 × R2) × C1)',
          why: `1.44 ÷ (${ohm(a + 2 * b)} × ${cap(C)}) = ${show(f, 'Hz')}.`,
          sim: () => one(les('blinker'), { R1: { value: a }, R2: { value: b }, C1: { value: C } }, {}, 9 / f, { v: 'U1.2', stat: 'freq' }, 2 / f) };
      },
      fix: { text: 'Slow it down to one flash every two seconds.', hint: 'That is 0.5 Hz, about a third of the speed it has now. Change C1, R2, or both.', sol: { C1: { value: 22 * u }, R1: { value: 33 * k } },
        seq: [{ t: 12, skip: 3, m: [{ v: 'U1.2', stat: 'freq', min: 0.43, max: 0.57, unit: 'Hz', say: 'Output runs at about 0.5 Hz' }] }] }
    },
    steady: {
      skill: 'time',
      ask(r) {
        const R = pick(r, [4.7 * k, 10 * k, 22 * k]), C = pick(r, [47 * u, 100 * u, 220 * u]), T = +(R * C).toPrecision(2);
        return { q: `You want a time constant of ${T} s, and the resistor is ${ohm(R)}. Which capacitor do you need, in µF?`, a: T / R * 1e6, unit: 'µF', base: 1e-6, tol: 0.1, f: 'C = time ÷ R',
          why: `${T} s ÷ ${ohm(R)} = ${show(T / R * 1e6, 'µF')}.` };
      },
      fix: { text: 'Make the game crueller: after one quick touch, the buzzer must keep going for 3 to 7 seconds.', hint: 'C1 holds the charge that keeps Q1 on. How much more charge do you need?', sol: { C1: { value: 220 * u } },
        seq: [{ ctl: { LOOP1: 1 }, t: 0.15 }, { ctl: { LOOP1: 0 }, t: 12, m: [{ i: 'BZ1', stat: 'until', level: 8, min: 3, max: 7, unit: 's', say: 'The buzzer sounds for 3 to 7 s' }] }] }
    },
    theremin: {
      skill: 'chips',
      ask(r) {
        const L = pick(r, [4.7 * k, 10 * k, 22 * k, 47 * k]), C = pick(r, [47 * n, 100 * n]), f = 1.44 / ((1 * k + 2 * L) * C);
        return { q: `In the theremin, R1 is 1 kΩ and C1 is ${cap(C)}. With your hand over it, the light sensor measures ${ohm(L)}. Which note comes out, in Hz?`, a: f, unit: 'Hz', f: 'f = 1.44 ÷ ((R1 + 2 × sensor) × C1)',
          why: `1.44 ÷ (${ohm(1 * k + 2 * L)} × ${cap(C)}) = ${show(f, 'Hz')}.`,
          sim: () => one(les('theremin'), { C1: { value: C } }, { LDR1: lux(L) }, 9 / f, { v: 'U1.2', stat: 'freq' }, 2 / f) };
      },
      fix: { text: 'It sounds like a mosquito. In the same dim light (30 lux), bring the note down by about one octave, to 400 to 530 Hz.', hint: 'One octave down is half the frequency. Which part sets the whole range?', sol: { C1: { value: 220 * n } },
        seq: [{ ctl: { LDR1: 30 }, t: 0.03, skip: 0.01, m: [{ v: 'U1.2', stat: 'freq', min: 400, max: 530, unit: 'Hz', say: 'At 30 lux: 400 to 530 Hz' }] }] }
    },
    piano: {
      skill: 'chips',
      ask(r) {
        const [nm, f] = pick(r, [['C', 262], ['D', 294], ['E', 330], ['F', 349], ['G', 392], ['A', 440]]), a = (1.44 / (f * 100 * n) - 1 * k) / 2;
        return { q: `You want the note ${nm}, ${f} Hz, from a 555 with R1 = 1 kΩ and C1 = 100 nF. How large must R2 be, in kΩ?`, a: a / 1000, unit: 'kΩ', base: 1e3, f: 'R2 = (1.44 ÷ (f × C1) − R1) ÷ 2',
          why: `1.44 ÷ (${f} Hz × 100 nF) = ${ohm(1.44 / (f * 100 * n))}. Take away 1 kΩ and halve it: ${show(a / 1000, 'kΩ')}.`,
          sim: () => a / 1000 * f / one(les('piano'), { R2: { value: a } }, { SW5: 1 }, 9 / f, { v: 'U1.2', stat: 'freq' }, 2 / f) };
      },
      fix: { text: 'Move the whole keyboard up by one octave: G should sound at about 784 Hz and C at about 523 Hz (within 8 %).', hint: 'You can do this with one part. Which part do all five notes share?', sol: { C1: { value: 47 * n } },
        seq: [{ ctl: { SW5: 1 }, t: 0.02, skip: 0.006, m: [{ v: 'U1.2', stat: 'freq', min: 721, max: 847, unit: 'Hz', say: 'Key G sounds at about 784 Hz' }] }, { ctl: { SW5: 0, SW1: 1 }, t: 0.025, skip: 0.008, m: [{ v: 'U1.2', stat: 'freq', min: 481, max: 565, unit: 'Hz', say: 'Key C sounds at about 523 Hz' }] }] }
    },
    chaser: {
      skill: 'chips',
      ask(r) {
        const C = pick(r, [0.22 * u, 0.47 * u, 1 * u, 2.2 * u, 3.3 * u, 4.7 * u]), a = 6 * 210 * k * C / 1.44;
        return { q: `The LED chaser has R1 = 10 kΩ, R2 = 100 kΩ and C1 = ${cap(C)}. How long does one lap of six LEDs take?`, a, unit: 's', f: 'one step = (R1 + 2 × R2) × C1 ÷ 1.44, and a lap has six steps',
          why: `One step takes 210 kΩ × ${cap(C)} ÷ 1.44 = ${show(a / 6, 's')}. Six steps take ${show(a, 's')}.`,
          sim: () => 6 / one(les('chaser'), { C1: { value: C } }, {}, a * 1.5, { v: 'U1.2', stat: 'freq' }, a / 4) };
      },
      fix: { text: 'Calm it down: one lap should take 1.7 to 2.4 seconds.', hint: 'One lap is six steps, so the 555 should run at about 3 steps per second.', sol: { C1: { value: 2.2 * u } },
        seq: [{ t: 9, skip: 1, m: [{ i: 'LED1', stat: 'freq', min: 1 / 2.4, max: 1 / 1.7, swing: 5, unit: 'laps per second', say: 'One lap takes 1.7 to 2.4 s (0.42 to 0.59 laps per second)' }] }] }
    },
    dice: {
      skill: 'chips',
      ask(r) {
        const q = pick(r, [3, 4, 5, 7, 8, 9]);
        return { q: `You move the reset wire of the 4017 to output Q${q}. How many LEDs take turns now?`, a: q, unit: 'LEDs', tol: 0, f: 'counting starts at Q0, and the output wired to reset never stays on',
          why: `Q0 to Q${q - 1} light up in turn. That makes ${q}. Q${q} lights for less than a millionth of a second and resets the counter.` };
      },
      fix: { text: 'Players do not trust it. Slow the rolling down until you can just see it: 8 to 16 steps per second.', hint: 'The clock runs at 69 steps per second. R2 has the most influence on it.', sol: { R2: { value: 680 * k } },
        seq: [{ ctl: { SW1: 1 }, t: 1.5, skip: 0.4, m: [{ v: 'U1.2', stat: 'freq', min: 8, max: 16, unit: 'steps per second', say: 'The clock makes 8 to 16 steps per second' }] }, { ctl: { SW1: 0 }, t: 0.5, skip: 0.3, m: [{ v: 'U1.2', stat: 'pp', min: -1, max: 0.2, unit: 'V', say: 'It still stops when you let go' }] }] }
    },
    sound: {
      skill: 'amps',
      ask(r) {
        const [f, g] = pick(r, [[100 * k, 1 * k], [47 * k, 1 * k], [220 * k, 2.2 * k], [100 * k, 4.7 * k], [470 * k, 10 * k]]), i = pick(r, [5, 10, 20]), a = i * (1 + f / g) / 1000;
        return { q: `An amplifier like this one has ${ohm(f)} from output to input and ${ohm(g)} to ground. A voice makes ${i} mV at the input. How large is the signal at the output?`, a, unit: 'V', f: 'gain = 1 + feedback resistor ÷ resistor to ground',
          why: `Gain = 1 + ${ohm(f)} ÷ ${ohm(g)} = ${show(1 + f / g, 'times')}. ${i} mV × ${Math.round(1 + f / g)} = ${show(a, 'V')}.` };
      },
      fix: { text: 'The light reacts to every whisper. Halve the gain, to 85 to 125 times.', hint: 'Gain = 1 + R4 ÷ R5. Change one of them.', sol: { R4: { value: 100 * k } },
        start: 1, seq: [{ ctl: { MIC1: 0.1 }, t: 4, skip: 2.6, m: [{ v: 'U1.0', stat: 'pp', ratio: 1, min: 0, max: 1e9 }, { v: 'U1.2', stat: 'pp', min: 0, max: 1e9 }] }] }
    },
    touch: {
      skill: 'switch',
      ask(r) {
        const R = pick(r, [47 * k, 100 * k, 220 * k, 330 * k, 470 * k, 680 * k, 1 * M]), a = 7.7 / (1 * M + R) * 1e6;
        return { q: `Your finger is about 1 MΩ, in series with ${ohm(R)}. The battery gives 9 V and the two transistors use 1.3 V. How many µA flow through your finger?`, a, unit: 'µA', base: 1e-6, f: 'I = (9 V − 1.3 V) ÷ (finger + resistor)',
          why: `7.7 V ÷ ${ohm(1 * M + R)} = ${show(a, 'µA')}. You cannot feel that.`,
          sim: () => one(les('touch'), { R1: { value: R } }, { TP1: 1 }, 0.05, { i: 'R1' }) * 1000 };
      },
      fix: { text: 'Make it gentler still: no more than 5 µA through the finger, with LED1 still fully on.', hint: 'R1 is in series with the finger. Two transistors multiply by thousands, so there is plenty to spare.', sol: { R1: { value: 1 * M } },
        seq: [{ ctl: { TP1: 1 }, t: 0.05, skip: 0.02, m: [mA('LED1', 12, 20, 'LED1 is fully on'), { i: 'R1', min: 0, max: 0.005, scale: 1000, unit: 'µA', say: 'Finger current is 5 µA or less' }] }] }
    },
    night: {
      skill: 'divide',
      ask(r) {
        const R = pick(r, [47 * k, 100 * k, 220 * k]), L = pick(r, [1 * k, 2.2 * k, 4.7 * k, 10 * k, 22 * k]), a = 9 * L / (L + R);
        return { q: `A light sensor of ${ohm(L)} sits below a ${ohm(R)} resistor, across 9 V. The transistor is not connected yet. What is the voltage at the middle?`, a, unit: 'V', f: 'V = supply × sensor ÷ (sensor + resistor)',
          why: `9 V × ${ohm(L)} ÷ ${ohm(L + R)} = ${show(a, 'V')}. ${a > 0.65 ? 'That is above 0.65 V, so a transistor would switch on.' : 'That is below 0.65 V, so a transistor would stay off.'}`,
          sim: () => one(les('night'), { R1: { value: R }, Q1: { gone: true } }, { LDR1: lux(L) }, 0.05, { v: 'LDR1.0' }) };
      },
      fix: { text: 'Your hallway is brighter. Make the light come on (8 mA or more) at 60 lux, and stay off at 300 lux.', hint: 'At 60 lux the sensor measures 4.3 kΩ. Aim for about 1 V there without the transistor, so that some current is left over for the base.', sol: { R1: { value: 33 * k } },
        seq: [{ ctl: { LDR1: 60 }, t: 0.1, skip: 0.05, m: [mA('LED1', 8, 20, 'At 60 lux: on')] }, { ctl: { LDR1: 300 }, t: 0.1, skip: 0.05, m: [mA('LED1', -1, 0.3, 'At 300 lux: off')] }] }
    },
    timer: {
      skill: 'time',
      ask(r) {
        const R = pick(r, [22 * k, 47 * k, 100 * k]), C = pick(r, [47 * u, 100 * u, 220 * u]), v = pick(r, [2, 3, 4.5]), a = R * C * Math.log(9 / v);
        return { q: `A ${cap(C)} capacitor is charged to 9 V and empties through ${ohm(R)}. After how many seconds has it dropped to ${v} V?`, a, unit: 's', f: 't = R × C × ln(start ÷ end)',
          why: `${ohm(R)} × ${cap(C)} = ${show(R * C, 's')}. ln(9 ÷ ${v}) = ${Math.log(9 / v).toFixed(2)}. Together that is ${show(a, 's')}.` };
      },
      fix: { text: 'The stairs are long. Keep LED1 above 5 mA for 12 to 20 seconds after you let go.', hint: 'It now lasts about 7 seconds. Time grows in step with R2 × C1, but a larger R2 also leaves less base current.', sol: { C1: { value: 220 * u } },
        seq: [{ ctl: { SW1: 1 }, t: 0.5 }, { ctl: { SW1: 0 }, t: 40, m: [{ i: 'LED1', stat: 'until', level: 5, min: 12, max: 20, unit: 's', say: 'LED1 stays above 5 mA for 12 to 20 s' }] }] }
    },
    flasher: {
      skill: 'switch',
      ask(r) {
        const R = pick(r, [22 * k, 47 * k, 68 * k]), C = pick(r, [10 * u, 22 * u, 47 * u]), a = 0.69 * R * C;
        return { q: `In the twin flasher, both base resistors are ${ohm(R)} and both capacitors are ${cap(C)}. How long does each LED stay on?`, a, unit: 's', f: 'time = 0.69 × R × C', why: `0.69 × ${ohm(R)} × ${cap(C)} = ${show(a, 's')}.`, loose: 0.15,
          sim: () => 0.5 / one(les('flasher'), { R2: { value: R }, R3: { value: R }, C1: { value: C }, C2: { value: C } }, {}, a * 11, { i: 'LED1', stat: 'freq', swing: 5 }, a * 2) };
      },
      fix: { text: 'Make it uneven, like a lighthouse: one LED should be on for about twice as long as the other.', hint: 'Each LED’s time is set by its own resistor and capacitor pair. Change only one pair.', sol: { R2: { value: 100 * k } },
        seq: [{ t: 9, skip: 3, m: [{ i: 'LED1', stat: 'duty', any: [[0.62, 0.74], [0.26, 0.38]], scale: 100, unit: '% of the time', say: 'LED1 is on for about a third or two thirds of the time' }, { i: 'LED1', stat: 'freq', swing: 5, min: 0.3, max: 3, unit: 'Hz', say: 'It keeps flashing' }] }] }
    },
    supply: {
      skill: 'power',
      ask(r) {
        const V = pick(r, [7.5, 9, 12]), I = pick(r, [50, 100, 150, 200]), a = (V - 5) * I / 1000;
        return { q: `A 7805 gets ${V} V and delivers ${I} mA at 5 V. How much power does it turn into heat?`, a, unit: 'W', base: 1, f: 'heat = (input − 5 V) × current', why: `(${V} − 5) V × ${I / 1000} A = ${show(a, 'W')}. ${a > 1 ? 'Above 1 W it needs a heatsink.' : 'Below 1 W it can do without a heatsink.'}` };
      },
      fix: { text: 'Save the battery: run the power LED at 2.4 to 3.4 mA. The output must stay at 5 V, even with a tired 7.5 V battery.', hint: 'The LED now runs from 5 V, so the resistor only has about 3 V across it.', sol: { R1: { value: 1 * k } },
        seq: [{ ctl: { BAT1: 7.5 }, t: 0.3, skip: 0.2, m: [mA('LED1', 2.4, 3.4, 'LED1 runs at about 3 mA'), { v: 'U1.2', min: 4.8, max: 5.2, unit: 'V', say: 'The output stays at 5 V' }] }] }
    },
    alarm: {
      skill: 'amps',
      ask(r) {
        const T = pick(r, [15, 20, 30, 35, 40, 50]), R = +Z.ntcOhms(T).toPrecision(2), a = 9 * 10 * k / (10 * k + R);
        return { q: `At ${T} °C the thermistor measures ${ohm(R)}. It sits above a 10 kΩ resistor, across 9 V. Which voltage reaches the op-amp?`, a, unit: 'V', f: 'V = supply × 10 kΩ ÷ (sensor + 10 kΩ)',
          why: `9 V × 10 kΩ ÷ ${ohm(10 * k + R)} = ${show(a, 'V')}. The alarm goes off when this is above the knob voltage.`,
          sim: () => one(les('alarm'), { R2: { gone: true } }, { NTC1: T }, 0.1, { v: 'U1.2' }) };
      },
      fix: { text: 'It chatters near the limit. Widen the gap: once the alarm is on, it must stay on down to 34 °C, and be off at 30 °C.', hint: 'R2 feeds the output back to the input. Less resistance means more push, so a wider gap.', sol: { R2: { value: 150 * k } },
        seq: [{ ctl: { NTC1: 30, POT1: 0.6 }, t: 0.3 }, { ctl: { NTC1: 42 }, t: 0.3, skip: 0.2, m: [mA('LED1', 5, 20, 'On at 42 °C')] }, { ctl: { NTC1: 34 }, t: 0.3, skip: 0.2, m: [mA('LED1', 5, 20, 'Cooling down, still on at 34 °C')] }, { ctl: { NTC1: 30 }, t: 0.3, skip: 0.2, m: [mA('LED1', -1, 0.3, 'Off again at 30 °C')] }] }
    },
    motor: {
      skill: 'power',
      ask(r) {
        const V = pick(r, [6, 9, 12]), [a, b] = pick(r, [[1, 4], [3, 4], [1, 2], [2, 5], [4, 5], [3, 10]]);
        return { q: `A MOSFET connects a motor to ${V} V for ${a} ms out of every ${b} ms. What is the average voltage across the motor?`, a: V * a / b, unit: 'V', f: 'average = supply × on time ÷ total time', why: `${V} V × ${a} ÷ ${b} = ${show(V * a / b, 'V')}.` };
      },
      fix: { text: 'The motor whines. Make the pulses about twice as fast: 2 to 3 kHz.', hint: 'It is still a 555. The pulses get faster when C1 fills and empties sooner.', sol: { C1: { value: 47 * n } },
        seq: [{ ctl: { POT1: 0.5 }, t: 0.02, skip: 0.005, m: [{ v: 'U1.2', stat: 'freq', min: 2000, max: 3000, unit: 'Hz', say: 'The pulses run at 2000 to 3000 Hz' }] }] }
    }
  };

  /* Marks a changed project. Two checks need more than simple limits. */
  function markFix(l, mods) {
    const f = CHECKS[l.id].fix, warm = f.start ? { ...l, parts: l.parts.map(p => (l.start && l.start[p.id] ? { ...p, v0: l.start[p.id].v } : p)) } : l;
    if (l.id === 'sound') {
      const r = trial(warm, mods, f.seq), g = r.rows[1].got > 1e-5 ? r.rows[0].got / r.rows[1].got : 0;
      return { ok: g >= 85 && g <= 125, rows: [{ ok: g >= 85 && g <= 125, say: 'The output is 85 to 125 times larger than the input', got: show(g, 'times') }] };
    }
    for (const s of f.seq) for (const m of s.m || []) if (m.any) { const r = trial(l, mods, f.seq).rows.find(x => x.m === m), w = m.any.find(([a, b]) => r.got >= a && r.got <= b) || [2, 3]; m.min = w[0]; m.max = w[1]; }
    return judge(l, mods, f.seq);
  }

  // ------------------------------------------------------------------ designs on an empty board
  const W = (id, a, b, color) => ({ id, type: 'W', at: [a, b], color }), P = (id, type, value, ...at) => ({ id, type, value, at });
  const L = (id, color, a, c) => ({ id, type: 'LED', color, at: [a, c] }), DIP = id => P(id, 'LM358', 'LM358', 'e14', 'e15', 'e16', 'e17', 'f17', 'f16', 'f15', 'f14');
  const bat = v => P('BAT1', 'BAT', v, 'T+1', 'B-1');

  const BRIEFS = [
    {
      id: 'stairs', title: 'Stair light', volts: 9, dt: 2e-3,
      text: 'One short press on a button switches on an LED. It stays on while you climb the stairs, then goes out by itself. Waiting for the next press must not drain the battery. It must also work with a tired 7.5 V battery.', from: ['timer', 'switch'],
      need: { SW: 'a push button', LED: 'an LED' },
      hints: ['Something has to remember that the button was pressed. What can store a little energy?', 'A capacitor alone empties into the LED within a second. Let it feed the base of a transistor instead, through a large resistor.', 'The time depends on that base resistor × the capacitor. Start with about 5 seconds.'],
      seq: [9, 7.5].flatMap(v => [
        { ctl: { $BAT: v, $SW: 0 }, t: 40, skip: 39, m: [{ i: '$BAT', min: -1, max: 0.1, unit: 'mA', say: `${v} V: waiting, the battery gives less than 0.1 mA` }] },
        { ctl: { $SW: 1 }, t: 0.4, skip: 0.3, m: [mA('$LED', 4, 20, `${v} V: button pressed, LED on`)] },
        { ctl: { $SW: 0 }, t: 4 }, { t: 0.1, m: [mA('$LED', 3, 20, `${v} V: 4 seconds later, still on (3 mA or more)`)] },
        { t: 26 }, { t: 0.1, m: [mA('$LED', -1, 0.3, `${v} V: 30 seconds later, out`)] }]),
      sol: [bat(9), P('Q1', 'NPN', 'NPN', 'b16', 'b17', 'b18'), P('SW1', 'SW', undefined, 'e5', 'f5', 'e7', 'f7'), W('W1', 'T+5', 'j5', 'red'), W('W2', 'f11', 'e11', 'yellow'), W('W3', 'f17', 'e17', 'yellow'), W('W4', 'a13', 'B-13', 'black'), W('W5', 'a16', 'B-16', 'black'), W('W6', 'T+23', 'd23', 'red'),
        P('R1', 'R', 100, 'g7', 'g11'), P('R2', 'R', 47e3, 'h11', 'h17'), P('R3', 'R', 470, 'e23', 'e19'), L('LED1', 'red', 'd19', 'd18'), P('C1', 'C', 1e-4, 'c11', 'c13')]
    },
    {
      id: 'beacon', title: 'Dark beacon', volts: 9, dt: 1e-3,
      text: 'A garden marker. In the dark, an LED blinks one to four times per second. In daylight it stays off. It must also work with a tired 7.5 V battery.', from: ['blinker', 'night'],
      need: { LDR: 'a light sensor', LED: 'an LED' },
      hints: ['You have already built a blinker and a light sensor. What is left is joining them.', 'Pin 4 of the 555 is reset. Below about 0.7 V, the chip stops and its output is off.', 'Make a divider for pin 4: a large resistor to +, and the light sensor to −. In the dark the sensor’s resistance rises, and so does the voltage.'],
      seq: [9, 7.5].flatMap(v => [
        { ctl: { $BAT: v, $LDR: 3 }, t: 7, skip: 2, m: [{ i: '$LED', stat: 'freq', swing: 4, min: 0.8, max: 4.2, unit: 'Hz', say: `${v} V: dark (3 lux), it blinks 1 to 4 times per second` }, { i: '$LED', stat: 'max', min: 4, max: 25, unit: 'mA', say: `${v} V: each flash is 4 to 25 mA` }] },
        { ctl: { $LDR: 300 }, t: 3, skip: 1, m: [{ i: '$LED', stat: 'max', min: -1, max: 0.3, unit: 'mA', say: `${v} V: daylight (300 lux), it stays off` }] }]),
      sol: [bat(9), P('U1', 'NE555', 'NE555', 'e14', 'e15', 'e16', 'e17', 'f17', 'f16', 'f15', 'f14'), W('W1', 'T+14', 'j14', 'red'), W('W2', 'a14', 'B-14', 'black'), W('W3', 'T+25', 'e25', 'red'), W('W4', 'd15', 'd11', 'yellow'), W('W5', 'f11', 'e11', 'yellow'), W('W6', 'g16', 'g11', 'yellow'), W('W7', 'T+20', 'j20', 'red'), W('W8', 'a9', 'B-9', 'black'), W('W9', 'a22', 'B-22', 'black'),
        P('R1', 'R', 1e4, 'i20', 'i15'), P('R2', 'R', 47e3, 'h15', 'h11'), P('R3', 'R', 470, 'c16', 'c21'), P('R4', 'R', 1e5, 'd25', 'd17'), P('LDR1', 'LDR', undefined, 'a17', 'B-17'), L('LED1', 'red', 'b21', 'b22'), P('C1', 'C', 1e-5, 'b11', 'b9')]
    },
    {
      id: 'guard', title: 'Battery checker', volts: 9, dt: 1e-3,
      text: 'A green LED that is on while the 9 V battery is good, and off when it is tired. On at 9 V, off at 7 V.', from: ['alarm', 'dimmer'],
      need: { green: 'a green LED' },
      hints: ['You have to compare the battery with something that does not change when the battery does.', 'The voltage across a red LED hardly changes: about 1.8 V at 1 to 2 mA. That can be your reference.', 'Give an op-amp the reference on its − input, and a divided battery voltage on its + input. Choose the divider so that both are equal at about 8 V.'],
      seq: [{ ctl: { $BAT: 9 }, t: 0.5, skip: 0.3, m: [mA('$green', 3, 20, '9 V: green LED on')] }, { ctl: { $BAT: 7 }, t: 0.5, skip: 0.3, m: [mA('$green', -1, 0.3, '7 V: green LED off')] }, { ctl: { $BAT: 9 }, t: 0.5, skip: 0.3, m: [mA('$green', 3, 20, 'New battery: on again')] }],
      sol: [bat(9), DIP('U1'), W('W1', 'T+14', 'j14', 'red'), W('W2', 'a17', 'B-17', 'black'), W('W3', 'T+7', 'd7', 'red'), P('R1', 'R', 4700, 'c7', 'c11'), L('LED1', 'red', 'b11', 'b12'), W('W4', 'a12', 'B-12', 'black'), W('W5', 'd11', 'd15', 'yellow'), W('W6', 'T+21', 'c21', 'red'), P('R2', 'R', 33e3, 'd21', 'd16'), P('R3', 'R', 1e4, 'c16', 'c19'), W('W7', 'a19', 'B-19', 'black'),
        W('W8', 'c14', 'f12', 'blue'), P('R4', 'R', 470, 'g12', 'g8'), L('LED2', 'green', 'h8', 'h7'), W('W9', 'j7', 'T-7', 'black'), W('W10', 'T-2', 'B-2', 'black')]
    },
    {
      id: 'fan', title: 'Automatic fan', volts: 6, dt: 5e-4,
      text: 'A motor that starts by itself when it gets warm. Off at 25 °C, running at 45 °C, from four AA cells. Protect the transistor from the motor’s voltage spike. It must also work with tired cells that give 5.2 V.', from: ['alarm', 'motor'],
      need: { NTC: 'a thermistor', MOTOR: 'a motor' },
      hints: ['There are three blocks: a sensor divider, something that decides, and something strong enough to switch a motor.', 'An op-amp can compare the sensor voltage with a fixed divider. Its output can drive the gate of a logic-level MOSFET.', 'The motor goes between + and the drain. Put a diode across the motor, with its band towards +.'],
      rule: l => (flyback(l) ? null : 'Put a diode across the motor, with the band towards +. Without it, the spike at switch-off kills the transistor.'),
      seq: [6, 5.2].flatMap(v => [
        { ctl: { $BAT: v, $NTC: 25 }, t: 0.6, skip: 0.4, m: [{ i: '$MOTOR', min: -5, max: 5, unit: 'mA', say: `${v} V: motor off at 25 °C` }] },
        { ctl: { $NTC: 45 }, t: 1.5, skip: 1.2, m: [{ v: '$MOTOR.0', to: '$MOTOR.1', min: v * 0.7, max: 9, unit: 'V', say: `${v} V: motor gets at least ${(v * 0.7).toFixed(1)} V at 45 °C` }] },
        { ctl: { $NTC: 25 }, t: 1, skip: 0.8, m: [{ i: '$MOTOR', min: -5, max: 5, unit: 'mA', say: `${v} V: off again when it has cooled down` }] }]),
      sol: [bat(6), DIP('U1'), W('W1', 'T+14', 'j14', 'red'), W('W2', 'a17', 'B-17', 'black'), W('W3', 'T+7', 'd7', 'red'), P('R2', 'R', 1e4, 'c7', 'c11'), P('R3', 'R', 15e3, 'b11', 'B-11'), W('W4', 'd11', 'd15', 'yellow'), W('W5', 'T+21', 'c21', 'red'), P('NTC1', 'NTC', undefined, 'd21', 'd16'), P('R1', 'R', 1e4, 'c16', 'c19'), W('W6', 'a19', 'B-19', 'black'),
        W('W7', 'b14', 'd24', 'blue'), P('Q1', 'NMOS', 'IRLZ44N', 'b24', 'b25', 'b26'), W('W8', 'a26', 'B-26', 'black'), P('D1', 'D', '1N4007', 'e25', 'e28'), W('W9', 'T+28', 'd28', 'red'), P('M1', 'MOTOR', undefined, 'T+29', 'c25')]
    }
  ];

  function joined(l) {
    const g = new Z.Nets();
    for (const p of l.parts) if (p.type === 'W') g.join(Z.hole(p.at[0]).strip, Z.hole(p.at[1]).strip);
    return h => g.find(Z.hole(h).strip);
  }
  const flyback = l => { const f = joined(l); return l.parts.filter(p => p.type === 'MOTOR').every(m => l.parts.some(d => d.type === 'D' && f(d.at[1]) === f(m.at[0]) && f(d.at[0]) === f(m.at[1]))); };

  /* Turns a learner's parts into something the simulator and the drawings can use. */
  const ownLesson = (brief, parts) => ({ id: 'own', title: brief ? brief.title : 'your own circuit', dt: 1e-3, rate: 1, ctl: {}, parts, own: true, scope: [], measure: [], tries: [] });

  function markBrief(brief, parts) {
    const l = ownLesson(brief, parts), rows = [], role = {};
    for (const p of parts) { if (!role[p.type]) role[p.type] = p.id; if (p.type === 'LED' && !role[p.color]) role[p.color] = p.id; }
    for (const q in brief.need) if (!role[q]) rows.push({ ok: false, say: `Add ${brief.need[q]}.`, got: '' });
    if (rows.length) return { ok: false, rows };
    const real = s => s.replace(/\$(\w+)/, (m, q) => role[q]);
    const seq = brief.seq.map(s => ({ ...s, ctl: Object.fromEntries(Object.entries(s.ctl || {}).map(([a, v]) => [real(a), v])), m: (s.m || []).map(m => ({ ...m, ...(m.i ? { i: real(m.i) } : { v: real(m.v), to: m.to && real(m.to) }) })) }));
    const r = judge(l, {}, seq, brief.dt), x = brief.rule && brief.rule(l);
    if (x) { r.rows.push({ ok: false, say: x, got: '' }); r.ok = false; }
    return r;
  }

  // ------------------------------------------------------------------ putting parts on the board
  const TWO = { R: 3, D: 3, CC: 2, LDR: 2, NTC: 2, BUZ: 3, MIC: 2, LED: 1, C: 2, W: 1, SPK: 0, MOTOR: 0 };   // least distance between the legs, in holes
  const REACH = { LED: 4, MIC: 4, BUZ: 5 };
  const WIDTH = { NE555: 4, LM358: 4, CD4017: 8, SW: 3, POT: 5, NPN: 3, NMOS: 3, REG5: 3 };
  const ASK = { LED: ['long leg (+)', 'short leg (−)'], C: ['long leg (+)', 'striped side (−)'], D: ['end without the band', 'end with the band'], BUZ: ['+ leg', '− leg'], MIC: ['+ leg', '− leg, joined to the case'], W: ['start', 'end'], SPK: ['first wire', 'second wire'], MOTOR: ['red wire', 'black wire'] };
  const PREFIX = { NE555: 'U', LM358: 'U', CD4017: 'U', REG5: 'U', NPN: 'Q', NMOS: 'Q', CC: 'C', SPK: 'SPK', MOTOR: 'M', BUZ: 'BZ' };
  const clicks = type => (type in TWO ? 2 : 1);
  const legs = (type, j) => (type in TWO ? (ASK[type] || ['first leg', 'second leg'])[j] : type === 'NPN' ? 'emitter' : type === 'NMOS' ? 'gate' : type === 'REG5' ? 'IN' : type === 'SW' || type === 'POT' ? 'left leg' : 'pin 1');

  /* tool: { type, value, color }. holes: where the learner pressed. Returns { part } or { err }. */
  function place(parts, tool, holes) {
    const q = holes.map(Z.hole), t = tool.type, pre = PREFIX[t] || t, c = q[0].col;
    let num = 1; while (parts.some(p => p.id === pre + num)) num++;
    const p = { id: pre + num, type: t, value: tool.value, at: holes };
    if (tool.color) p.color = tool.color;
    if (t in TWO) {
      const d = Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y) / Z.P;
      if (q[0].strip === q[1].strip) return { err: t === 'W' ? 'The board already joins these two holes. This wire would do nothing.' : 'The board joins these two holes, so the part would be bypassed. Put the second leg in another column.' };
      if (d < TWO[t] - 0.01) return { err: 'Too close. This part needs more room between its legs.' };
      if (REACH[t] && d > REACH[t]) return { err: 'Too far. The legs of this part do not reach that hole. Use a wire for the distance.' };
    } else {
      const w = WIDTH[t], row = q[0].row;
      if (c + w - 1 > Z.COLS) return { err: 'It does not fit here. Start further to the left.' };
      if (t === 'SW') p.at = ['e' + c, 'f' + c, 'e' + (c + 2), 'f' + (c + 2)];
      else if (t === 'POT') { const hi = 'fghij'.includes(row) || row[0] === 'T'; p.at = hi ? ['f' + (c + 4), 'f' + (c + 2), 'f' + c] : ['e' + c, 'e' + (c + 2), 'e' + (c + 4)]; p.dir = hi ? 'down' : 'up'; }
      else if (w === 3) { if (row.length === 2) return { err: 'All holes of a rail are joined. Put this part in rows a to j.' }; p.at = [0, 1, 2].map(j => row + (c + j)); }
      else p.at = [...Array.from({ length: w }, (_, j) => 'e' + (c + j)), ...Array.from({ length: w }, (_, j) => 'f' + (c + w - 1 - j))];
    }
    const used = new Map(parts.flatMap(x => x.at.map(h => [h, x.id]))), hit = p.at.find(h => used.has(h));
    if (hit) return { err: `Hole ${hit} is taken by ${used.get(hit)}. One leg per hole.` };
    return { part: p };
  }
  /* The same part, turned around. */
  const turn = p => ({ ...p, at: p.at.slice().reverse(), turned: !p.turned });

  // The values a learner can choose from: what a normal assortment box holds.
  const KIT = {
    R: [10, 22, 47, 100, 150, 220, 330, 470, 680, 1e3, 1500, 2200, 3300, 4700, 6800, 1e4, 1.5e4, 2.2e4, 3.3e4, 4.7e4, 6.8e4, 1e5, 1.5e5, 2.2e5, 3.3e5, 4.7e5, 6.8e5, 1e6],
    C: [1e-6, 2.2e-6, 4.7e-6, 1e-5, 2.2e-5, 4.7e-5, 1e-4, 2.2e-4, 4.7e-4, 1e-3], CC: [1e-9, 1e-8, 2.2e-8, 4.7e-8, 1e-7, 2.2e-7, 4.7e-7], POT: [1e3, 5e3, 1e4, 5e4, 1e5]
  };

  // ------------------------------------------------------------------ when is it mastery?
  const GOAL = { ask: 9, of: 10, fault: 4, faults: 5, built: 10 };

  Object.assign(Z, { trial, judge, markFix, markBrief, right, read, show, SKILLS, CHECKS, BRIEFS, ownLesson, place, turn, clicks, legs, KIT, GOAL, flyback });
})(typeof window !== 'undefined' ? window : globalThis);
