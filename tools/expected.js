// Works out the "in the simulator" readings shown beside each measurement, and saves them to
// js/expected.js. Run it after changing a circuit: node tools/expected.js
require('../js/solver.js');
require('../js/board.js');
require('../js/lessons.js');
const fs = require('fs'), path = require('path');
const Z = globalThis.ZTC;

function readings(l) {
  return l.measure.map(m => {
    const b = Z.build(l), c = new Z.Circuit(b.parts, b.nodes), ctl = { ...(l.ctl || {}), ...(m.when || {}) };
    Z.control(b.parts, ctl);
    const node = ref => { const [id, k] = ref.split('.'); return b.netOf(l.parts.find(p => p.id === id).at[k]); };
    const r = node(m.red), k = node(m.black), go = (t, f) => { for (let j = 0, n = Math.round(t / l.dt); j < n; j++) { Z.hear(b.parts, ctl, c.t); c.step(l.dt); if (f) f(); } };
    go(m.t || (l.dt < 1e-4 ? 0.05 : 0.5));
    if (!m.avg) return +(c.v[r] - c.v[k]).toFixed(2);
    let s = 0, n = 0;
    go(m.avg, () => { s += c.v[r] - c.v[k]; n++; });
    return +(s / n).toFixed(2);
  });
}

module.exports = { readings };
if (require.main === module) {
  const all = Object.fromEntries(Z.LESSONS.map(l => [l.id, readings(l)]));
  const body = Object.entries(all).map(([k, v]) => `  ${k}: ${JSON.stringify(v)}`).join(',\n');
  fs.writeFileSync(path.join(__dirname, '../js/expected.js'), `// Made by tools/expected.js. Do not edit by hand.\n(function (root) {\n  root.ZTC.EXPECTED = {\n${body.replace(/^/gm, '  ')}\n  };\n})(typeof window !== 'undefined' ? window : globalThis);\n`);
  for (const l of Z.LESSONS) l.measure.forEach((m, k) => console.log(l.id.padEnd(10), m.label.padEnd(44), all[l.id][k]));
}
