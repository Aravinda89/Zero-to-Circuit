// Checks that the mastery checks are right and fair: answers agree with the simulator, every task can
// be solved, and nothing passes without doing the work. Run: node test/mastery.test.js [project or brief id]
for (const f of ['solver', 'board', 'lessons', 'draw', 'mastery', 'faults']) require(`../js/${f}.js`);
const { reading, apart } = require('../tools/faults.js');
const Z = globalThis.ZTC, only = process.argv[2];
let bad = 0;
const check = (ok, msg) => { if (!ok) { bad++; console.log('  FAIL ' + msg); } };
const dice = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const list = r => r.rows.map(x => `${x.ok ? 'ok ' : 'NO '}${x.say}: ${x.got}`).join(' | ');

for (const l of Z.LESSONS) {
  if (only && only !== l.id) continue;
  console.log(l.title);
  const c = Z.CHECKS[l.id];
  check(c && Z.SKILLS[c.skill], 'has no checks');
  if (!c) continue;

  // Questions: text is clean, the answer is accepted as typed, and the simulator agrees.
  const seen = new Set();
  for (let s = 1; s <= 40; s++) {
    const q = c.ask(dice(s * 977));
    if (seen.has(q.q)) continue;
    seen.add(q.q);
    check(!/NaN|undefined|Infinity/.test(q.q + q.why + q.f) && Number.isFinite(q.a), 'broken question: ' + q.q);
    check(Z.right(q, String(+q.a.toPrecision(3))), `does not accept its own answer ${q.a}`);
    check(!Z.right(q, String(q.a * 1.3)) && !Z.right(q, String(q.a * 0.7)) && !Z.right(q, '') && !Z.right(q, String(q.a * 10)), 'accepts a wrong answer: ' + q.q);
    if (q.sim && seen.size <= 6) { const g = q.sim(); check(Math.abs(g / q.a - 1) < (q.loose || 0.1), `simulator gives ${g.toPrecision(3)}, the answer says ${q.a.toPrecision(3)} ${q.unit}: ${q.q}`); }
  }
  check(seen.size >= 5, `only ${seen.size} different questions`);

  // The change: fails as built, and passes with the worked solution.
  const was = Z.markFix(l, {}), now = Z.markFix(l, c.fix.sol);
  check(!was.ok, 'passes without any change: ' + list(was));
  check(now.ok, 'the solution does not pass: ' + list(now));
  console.log('    change: ' + list(now));

  for (const id in c.fix.sol) { const p = l.parts.find(x => x.id === id); check(Z.KIT[p.type].some(v => Math.abs(v / c.fix.sol[id].value - 1) < 1e-9), `${id} needs a value that is not in the kit`); }

  // Faults: enough of them, each visible on a meter and different from the others.
  const F = (Z.FAULTS || {})[l.id] || [], ok = reading(l, {}).all;
  check(new Set(F.map(f => f[0])).size >= 3, `only ${F.length} faults`);
  const sig = F.map(([id, x]) => ({ id, ...reading(l, { [id]: x === 'gone' ? { gone: true } : { value: x } }) }));
  sig.forEach((f, k) => {
    check(apart(f.all, ok) > 0.4, `fault ${F[k]} cannot be measured`);
    check(!f.worn.length, `fault ${F[k]} burns something: ${f.worn[0]}`);
    sig.forEach(g => check(g.id === f.id || apart(f.all, g.all) > 0.2, `faults ${f.id} and ${g.id} look the same`));
  });
  console.log(`    ${seen.size} questions, ${F.length} faults`);
}

for (const b of Z.BRIEFS) {
  if (only && only !== b.id) continue;
  console.log('Design: ' + b.title);
  const holes = b.sol.flatMap(p => p.at);
  check(new Set(holes).size === holes.length, 'two legs share a hole in the solution');
  const r = Z.markBrief(b, b.sol);
  check(r.ok, 'the solution does not pass: ' + list(r));
  console.log('    ' + list(r).replace(/ \| /g, '\n    '));
  check(!Z.markBrief(b, b.sol.slice(0, 1)).ok, 'an empty board passes');
  // Without any one of its parts, the solution should stop working.
  for (const p of b.sol) if (Z.markBrief(b, b.sol.filter(x => x !== p)).ok) console.log(`    (still passes without ${p.id})`);
  for (const p of b.sol) if (Z.KIT[p.type]) check(Z.KIT[p.type].some(v => Math.abs(v / p.value - 1) < 1e-9), `${p.id} needs a value that is not in the kit`);
  // The learner must be able to place every part of the solution.
  const mine = [];
  for (const p of b.sol) {
    if (p.type === 'BAT') { mine.push(p); continue; }
    const g = Z.place(mine, p, Z.clicks(p.type) === 2 ? p.at : [p.at[0]]);
    check(g.part && g.part.at.join() === p.at.join(), `cannot place ${p.id}: ${g.err || g.part.at}`);
    if (g.part) mine.push(g.part);
  }
  check(Z.markBrief(b, mine).ok, 'the placed solution does not pass');
}

if (!only || only === 'place') {
  console.log('Placing parts');
  const err = (t, h, parts = []) => Z.place(parts, t, h).err;
  check(err({ type: 'R', value: 1 }, ['a5', 'c5']), 'a bypassed resistor is allowed');
  check(err({ type: 'W' }, ['T+3', 'T+9']), 'a useless wire is allowed');
  check(err({ type: 'NE555' }, ['e28']), 'a chip may hang off the board');
  check(err({ type: 'NPN' }, ['B-3']), 'a transistor may sit in a rail');
  check(err({ type: 'R', value: 1 }, ['a5', 'a9'], [{ id: 'X', type: 'W', at: ['a5', 'b9'] }]), 'two legs fit in one hole');
  check(err({ type: 'LED', color: 'red' }, ['a5', 'a20']), 'an LED reaches across the board');
  const t = Z.place([], { type: 'NPN' }, ['b10']).part;
  check(Z.turn(t).at.join() === 'b12,b11,b10' && Z.turn(Z.turn(t)).turned === false, 'turning a transistor around');
  check([['4.7k', 4700], ['0,5', 0.5], ['220 µ', 2.2e-4], ['1.5 M', 1.5e6], ['15 mA', 0.015]].every(([s, v]) => Math.abs(Z.read(s) - v) < 1e-9 * Math.max(1, v)), 'reading numbers');
}
console.log(bad ? `\n${bad} FAILED` : '\nall mastery checks pass');
process.exit(bad ? 1 : 0);
