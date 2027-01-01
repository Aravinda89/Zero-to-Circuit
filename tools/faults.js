// Finds fair faults for every project and writes js/faults.js.
// Run after changing a circuit: node tools/faults.js
// Fair means: it changes something you can measure, no other fault looks the same on a multimeter,
// and nothing burns out while you search. Each fault is [part id, 'gone'] or [resistor id, wrong value].
require('../js/solver.js');
require('../js/board.js');
require('../js/lessons.js');
require('../js/draw.js');
require('../js/mastery.js');
const fs = require('fs'), path = require('path');
const Z = globalThis.ZTC;

// Settings a learner can try while measuring: everything at rest, each button, each knob low and high.
function states(l) {
  const s = [{}];
  for (const p of l.parts) {
    if (['SW', 'TOUCH', 'LOOP'].includes(p.type)) s.push({ [p.id]: 1 });
    if (p.type === 'POT') s.push({ [p.id]: 0.1 }, { [p.id]: 0.9 });
    if (p.type === 'LDR') s.push({ [p.id]: 1 }, { [p.id]: 1000 });
    if (p.type === 'NTC') s.push({ [p.id]: 50 });
  }
  return s;
}
// What a multimeter shows at every used strip of the board: average, lowest and highest.
function reading(l, mods) {
  const pins = new Map();
  for (const p of l.parts) p.at.forEach((h, k) => { const s = Z.hole(h).strip; if (!pins.has(s)) pins.set(s, `${p.id}.${k}`); });
  const t = l.rate < 1 ? Math.max(0.02, (l.span || 0) * 3) : Math.min(4, Math.max(0.6, l.span || 0)), m = [...pins.values()].flatMap(v => ['avg', 'min', 'max'].map(stat => ({ v, stat })));
  const all = [], worn = [];
  for (const ctl of states(l)) { const r = Z.trial(l, mods, [{ ctl, t, skip: t / 3, m }]); all.push(...r.rows.map(x => x.got)); worn.push(...r.worn); }
  return { all, worn };
}
const apart = (a, b) => Math.max(...a.map((v, k) => Math.abs(v - b[k])));

function faults(l) {
  const ok = reading(l, {}).all, list = [];
  for (const p of l.parts) {
    if (p.type === 'BAT') continue;
    list.push([p.id, 'gone']);
    if (p.type === 'R' && p.value * 100 <= 1e7) list.push([p.id, p.value * 100]);
  }
  const seen = list.map(([id, x]) => ({ id, x, ...reading(l, { [id]: x === 'gone' ? { gone: true } : { value: x } }) }));
  return seen.filter(f => !f.worn.length && apart(f.all, ok) > 0.5 && seen.every(g => g.id === f.id || apart(f.all, g.all) > 0.25)).map(f => [f.id, f.x]);
}

module.exports = { faults, reading, apart, states };
if (require.main === module) {
  const { execFile } = require('child_process');
  if (process.argv[2]) { console.log(JSON.stringify(faults(Z.LESSONS.find(l => l.id === process.argv[2])))); return; }
  const out = {}, todo = Z.LESSONS.map(l => l.id);
  const next = () => new Promise((done, fail) => { const id = todo.shift(); if (!id) return done(); execFile(process.execPath, [__filename, id], (e, s) => { if (e) return fail(e); out[id] = JSON.parse(s); console.log(id.padEnd(9), out[id].length, out[id].map(f => f[0] + (f[1] === 'gone' ? '' : '=' + f[1])).join(' ')); next().then(done, fail); }); });
  Promise.all(Array.from({ length: 6 }, next)).then(() => {
    const body = Z.LESSONS.map(l => `    ${l.id}: ${JSON.stringify(out[l.id])}`).join(',\n');
    fs.writeFileSync(path.join(__dirname, '../js/faults.js'), `// Made by tools/faults.js. Do not edit by hand.\n(function (root) {\n  root.ZTC.FAULTS = {\n${body}\n  };\n})(typeof window !== 'undefined' ? window : globalThis);\n`);
  });
}
