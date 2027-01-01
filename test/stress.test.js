// Learners take parts out and turn them around. No such circuit may freeze the page or confuse the solver.
// Runs every project with each part missing, backwards or with a wrong value. Run: node test/stress.test.js [project id]
for (const f of ['solver', 'board', 'lessons', 'draw', 'mastery']) require(`../js/${f}.js`);
const { states } = require('../tools/faults.js');
const Z = globalThis.ZTC, P = Z.Circuit.prototype, step = P.step;
let calls = 0, most = 0, bad = 0;
P.step = function (dt, depth) { if (!depth) calls = 0; calls++; most = Math.max(most, calls); return step.call(this, dt, depth); };

for (const l of Z.LESSONS) {
  if (process.argv[2] && process.argv[2] !== l.id) continue;
  const mods = [{}];
  for (const p of l.parts) {
    if (p.type !== 'BAT') mods.push({ [p.id]: { gone: true } });
    if (Z.PARTS[p.type].flip) mods.push({ [p.id]: { flip: true } });
    if (p.type === 'R') mods.push({ [p.id]: { value: p.value * 100 } }, { [p.id]: { value: 10 } });
    if (p.type === 'C' || p.type === 'CC') mods.push({ [p.id]: { value: p.type === 'C' ? 1e-3 : 1e-9 } });
  }
  let runs = 0, top = 0;
  for (const m of mods) for (const ctl of states(l)) {
    most = 0; runs++;
    const r = Z.trial(l, m, [{ ctl, t: l.dt * 400 }]);
    top = Math.max(top, most);
    // Up to one step in a hundred may be rough; the circuit carries on from there.
    if (most > 400 || r.fails > 4) { bad++; console.log(`  FAIL ${l.id} ${JSON.stringify(m)} ${JSON.stringify(ctl)}: ${most} solver calls in one step, ${r.fails} did not settle`); }
  }
  console.log(l.id.padEnd(9), `${runs} broken circuits, at most ${top} solver calls in one step`);
}
console.log(bad ? `\n${bad} FAILED` : '\nnothing freezes');
process.exit(bad ? 1 : 0);
