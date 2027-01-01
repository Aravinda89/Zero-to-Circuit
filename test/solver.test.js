// Checks the solver against results you can work out by hand. Run: node test/solver.test.js
require('../js/solver.js');
const { Circuit } = globalThis.ZTC;
let bad = 0;
function near(name, got, want, tol) {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name.padEnd(52) + ' got ' + got.toPrecision(5) + '  want ' + want + ' ±' + tol);
}
const bat = v => ({ id: 'B', type: 'BAT', n: [1, 0], v, rint: 0.001 });
const run = (c, t, dt, f) => { for (let k = 0; k < t / dt; k++) { c.step(dt); if (f) f(c); } return c; };

{ // two resistors share 9 V in proportion
  const c = run(new Circuit([bat(9), { id: 'a', type: 'R', n: [1, 2], r: 1000 }, { id: 'b', type: 'R', n: [2, 0], r: 2000 }], 3), 0.01, 0.001);
  near('divider 1k/2k from 9 V', c.v[2], 6, 0.001);
}
{ // RC charge: 63.2 % after one time constant
  const c = run(new Circuit([bat(10), { id: 'r', type: 'R', n: [1, 2], r: 1000 }, { id: 'c', type: 'C', n: [2, 0], c: 1e-3 }], 3), 1, 0.0005);
  near('RC after one time constant', c.v[2], 6.321, 0.01);
}
{ // LED: 470 ohm from 9 V
  const p = [bat(9), { id: 'r', type: 'R', n: [1, 2], r: 470 }, { id: 'd', type: 'LED', j: 'red', n: [2, 0] }];
  const c = run(new Circuit(p, 3), 0.01, 0.001);
  near('red LED forward voltage', c.v[2], 1.97, 0.06);
  near('red LED current (mA)', p[2].i * 1000, 15, 0.4);
  near('KCL: LED current equals resistor current (mA)', p[2].i * 1000, p[1].i * 1000, 0.001);
}
{ // a reversed LED passes nothing
  const p = [bat(9), { id: 'r', type: 'R', n: [1, 2], r: 470 }, { id: 'd', type: 'LED', j: 'red', n: [0, 2] }];
  run(new Circuit(p, 3), 0.01, 0.001);
  near('reversed LED current (mA)', p[2].i * 1000, 0, 0.0001);
}
{ // transistor, active region: Ic = gain * Ib
  const p = [bat(9), { id: 'rb', type: 'R', n: [1, 2], r: 1e6 }, { id: 'rc', type: 'R', n: [1, 3], r: 1000 }, { id: 'q', type: 'NPN', n: [0, 2, 3] }];
  const c = run(new Circuit(p, 4), 0.01, 0.001);
  near('NPN gain in active region', p[3].ip[2] / p[3].ip[1], 180, 1);
  near('NPN Vbe', c.v[2], 0.67, 0.05);
}
{ // transistor, saturated
  const p = [bat(9), { id: 'rb', type: 'R', n: [1, 2], r: 10000 }, { id: 'rc', type: 'R', n: [1, 3], r: 470 }, { id: 'q', type: 'NPN', n: [0, 2, 3] }];
  const c = run(new Circuit(p, 4), 0.01, 0.001);
  near('NPN saturated Vce', c.v[3], 0.06, 0.05);
  near('NPN pin currents sum to zero', p[3].ip.reduce((a, b) => a + b), 0, 1e-12);
}
{ // 555 astable: f = 1.44 / ((R1 + 2 R2) C)
  const p = [bat(9), { id: 'u', type: 'NE555', n: [0, 2, 3, 1, 4, 2, 5, 1] }, { id: 'r1', type: 'R', n: [1, 5], r: 10000 },
    { id: 'r2', type: 'R', n: [5, 2], r: 47000 }, { id: 'c', type: 'C', n: [2, 0], c: 1e-5 }];
  let last = 0, rises = [];
  run(new Circuit(p, 6), 6, 0.0005, c => { const q = p[1].s.q; if (q && !last) rises.push(c.t); last = q; });
  near('555 frequency (Hz)', (rises.length - 2) / (rises[rises.length - 1] - rises[1]), 1.44 / (104000 * 1e-5), 0.02);
}
{ // non-inverting amplifier, gain 11, single supply
  const p = [bat(9), { id: 'u', type: 'LM358', n: [2, 3, 4, 0, 5, 6, 7, 1] }, { id: 'rf', type: 'R', n: [2, 3], r: 10000 },
    { id: 'rg', type: 'R', n: [3, 0], r: 1000 }, { id: 'a', type: 'R', n: [1, 4], r: 85000 }, { id: 'b', type: 'R', n: [4, 0], r: 1000 }, { id: 'l', type: 'R', n: [2, 0], r: 10000 }];
  const c = run(new Circuit(p, 8), 0.1, 0.0001);
  near('op-amp gain of 11', c.v[2] / c.v[4], 11, 0.08);
}
{ // regulator holds 5 V, and drops out when the input is too low
  const mk = v => [bat(v), { id: 'u', type: 'REG5', n: [1, 0, 2] }, { id: 'r', type: 'R', n: [2, 0], r: 330 }, { id: 'c', type: 'C', n: [2, 0], c: 1e-5 }];
  near('7805 from 9 V', run(new Circuit(mk(9), 3), 0.1, 0.001).v[2], 5, 0.02);
  near('7805 from 6 V (dropout)', run(new Circuit(mk(6), 3), 0.1, 0.001).v[2], 4.3, 0.05);
}
{ // MOSFET switch
  const p = [bat(6), { id: 'rl', type: 'R', n: [1, 2], r: 20 }, { id: 'rg', type: 'R', n: [1, 3], r: 100 }, { id: 'm', type: 'NMOS', n: [3, 2, 0] }];
  const c = run(new Circuit(p, 4), 0.01, 0.001);
  near('MOSFET switched on, Vds', c.v[2], 0.014, 0.01);
}
console.log(bad ? bad + ' FAILED' : 'all solver checks passed');
process.exit(bad ? 1 : 0);
