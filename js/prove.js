/*
 * The pages where the learner does the work: three checks per project, the final test, the blank board
 * and the mastery page. app.js calls Z.prove(tools) once and gets the pages back.
 */
(function () {
  'use strict';
  const Z = window.ZTC, D = Z.Draw;
  const NAMES = { ask: 'Work it out', fault: 'Find the fault', fix: 'Change it' }, KINDS = ['ask', 'fault', 'fix'];

  Z.prove = A => {
    const { $, $$, esc, clamp, view, saved, save } = A;
    const lesson = id => Z.LESSONS.find(l => l.id === id);
    const proof = id => saved.proof[id] || (saved.proof[id] = {});
    const score = l => KINDS.filter(k => saved.proof[l.id] && saved.proof[l.id][k]).length;
    const any = a => a[Math.floor(Math.random() * a.length)];
    const shuffle = a => a.map(x => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
    const marks = rows => `<ul class="marks">${rows.map(r => `<li class="${r.ok ? 'ok' : 'off'}"><b>${r.ok ? 'Yes' : 'No'}</b><span>${esc(r.say)}</span>${r.got ? `<i>${esc(r.got)}</i>` : ''}</li>`).join('')}</ul>`;
    const answerBox = (id, q) => `<label class="ans" for="${id}">Your answer<span><input id="${id}" inputmode="decimal" autocomplete="off">${q.unit}</span></label>`;

    // ------------------------------------------------------------ what a fault was
    function faultSays(l, [id, x]) {
      const p = l.parts.find(q => q.id === id), name = p.type === 'W' ? `The ${D.describe(p)[0].toLowerCase()} from ${p.at[0]} to ${p.at[1]}` : id;
      if (x !== 'gone') return `${name} is ${D.fmt('R', x)}. The plan says ${D.fmt('R', p.value)}. The colour bands show it.`;
      return name + ({ W: ' is broken inside its insulation.', R: ' is cracked inside.', SW: ' never makes contact.', C: ' has dried out and stores nothing.', CC: ' is cracked and stores nothing.', LED: ' is dead.', POT: ' has a broken track.' }[p.type] || ' is dead.');
    }
    const faultFor = (l, not) => any(Z.FAULTS[l.id].filter(f => !not || f[0] !== not[0]));

    // ------------------------------------------------------------ three checks on a project page
    function checksHtml(l) {
      const f = Z.CHECKS[l.id].fix, p = proof(l.id), head = k => `<h3>${NAMES[k]} <b class="ok" data-ok="${k}" ${p[k] ? '' : 'hidden'}>Done</b></h3>`;
      return `<section class="band tint" id="checks"><div class="wrap"><h2>Show you’ve got it</h2><p>Do these without looking back at the page. That is how you find out what you really know.</p>
        <div class="three">
          <div>${head('ask')}<div id="q-ask"></div></div>
          <div>${head('fault')}<p>We secretly break one part of this circuit, or fit a wrong one. Find it with the multimeter, as you would on your own table.</p><p class="row"><button class="btn main" id="q-fault">Hide a fault</button></p></div>
          <div>${head('fix')}<p>${f.text}</p><p class="row"><button class="btn main" id="q-fix">Test my change</button><button class="btn" id="q-hint">Hint</button></p><p class="verdict" id="q-say" hidden>${f.hint}</p><div id="q-marks" role="status" aria-live="polite"><p class="small">Press a part on the board at the top and change its value. Then test it here.</p></div></div>
        </div></div></section>`;
    }
    function passed(l, k) {
      proof(l.id)[k] = 1; save();
      const b = $(`[data-ok="${k}"]`); if (b) b.hidden = false;
    }
    function askBox(l) {
      const box = $('#q-ask'), q = Z.CHECKS[l.id].ask(Math.random);
      let wrong = 0, over = false;
      box.innerHTML = `<p>${q.q}</p>${answerBox('q-in', q)}<p class="row"><button class="btn main" id="q-go">Check</button></p><p class="verdict" id="q-out" role="status" aria-live="polite"></p>`;
      const out = $('#q-out'), go = $('#q-go'), inp = $('#q-in');
      go.onclick = () => {
        if (over) { askBox(l); $('#q-in').focus(); return; }
        if (!Number.isFinite(Z.read(inp.value))) { out.className = 'verdict'; out.textContent = 'Type a number, for example 2.05'; return; }
        if (Z.right(q, inp.value)) { over = true; out.className = 'verdict ok'; out.textContent = 'Right. ' + q.why; passed(l, 'ask'); } else if (!wrong++) { out.className = 'verdict off'; out.textContent = `Not yet. Use: ${q.f}.`; } else { over = true; out.className = 'verdict off'; out.textContent = 'This is how it goes: ' + q.why; }
        if (over) go.textContent = 'Try other numbers';
      };
      inp.onkeydown = e => { if (e.key === 'Enter') go.click(); };
    }
    /* o.mods() gives the learner's changes, or null while a fault is hidden. */
    function checks(l, o) {
      askBox(l);
      $('#q-hint').onclick = () => { $('#q-say').hidden = false; };
      $('#q-fault').onclick = o.fault;
      $('#q-fix').onclick = () => {
        const m = o.mods(), box = $('#q-marks');
        if (!m) { box.innerHTML = '<p class="small">Finish the fault search first.</p>'; return; }
        const r = Z.markFix(l, m);
        box.innerHTML = marks(r.rows) + `<p class="verdict ${r.ok ? 'ok' : 'off'}">${r.ok ? 'It does what was asked.' : Object.keys(m).length ? 'Not there yet.' : 'This is still the original circuit. Change a part on the board first.'}</p>`;
        if (r.ok) passed(l, 'fix');
      };
    }

    // ------------------------------------------------------------ where the learner stands
    function status() {
      const G = Z.GOAL, built = Z.LESSONS.filter(l => saved.done[l.id]).length, n = Z.LESSONS.length * 3, sum = Z.LESSONS.reduce((a, l) => a + score(l), 0), own = Z.BRIEFS.filter(b => saved.proof[b.id]).length;
      const rows = [
        { ok: built >= G.built, at: built, of: G.built, t: `Build at least ${G.built} projects with real parts`, x: 'The simulator cannot teach your hands. Mark each project as built when yours works.', go: (Z.LESSONS.find(l => !saved.done[l.id]) || {}).id, b: 'Next to build' },
        { ok: sum >= n, at: sum, of: n, t: 'Pass all three checks in every project', x: 'Work it out, find the fault, change it.', go: (Z.LESSONS.find(l => score(l) < 3) || {}).id, b: 'Next check' },
        { ok: own >= Z.BRIEFS.length, at: own, of: Z.BRIEFS.length, t: 'Design four circuits of your own', x: 'You get a task and an empty board. There is no plan to copy.', go: (Z.BRIEFS.find(b => !saved.proof[b.id]) || {}).id, b: 'Next design' },
        { ok: !!saved.test.pass, at: saved.test.pass ? 1 : 0, of: 1, t: 'Pass the final test', x: `${G.of} questions and ${G.faults} hidden faults from the whole course, without hints. You need ${G.ask} and ${G.fault} right.`, go: 'test', b: 'Take the test' }
      ];
      return { rows, done: rows.every(r => r.ok), part: rows.reduce((a, r) => a + Math.min(1, r.at / r.of), 0) / rows.length };
    }

    function mastery() {
      const s = status(), last = saved.test.last;
      const skills = Object.entries(Z.SKILLS).map(([k, name]) => { const ls = Z.LESSONS.filter(l => Z.CHECKS[l.id].skill === k), got = ls.reduce((a, l) => a + score(l), 0); return { k, name, ls, got, of: ls.length * 3, weak: last && last.weak.includes(k) }; });
      view.innerHTML = `
        <section class="band mat"><div class="wrap"><header class="title"><div><h1>${s.done ? 'You have mastered this course' : 'Master the course'}</h1><p>${s.done ? 'You can calculate, build, repair and design small battery circuits without help.' : 'You have mastered it when you can calculate, build, repair and design a small circuit without help. These four things prove it.'}</p></div></header>
          <div class="bar" style="--p:${s.part}" role="img" aria-label="${Math.round(s.part * 100)} percent done"></div>
          <ol class="goals">${s.rows.map(r => `<li><div><h2>${r.t}</h2><p>${r.x}</p></div><p class="count">${r.ok ? 'Done' : `${r.at} of ${r.of}`}</p>${r.ok || !r.go ? '<span></span>' : `<a class="btn main" href="#${r.go}">${r.b}</a>`}</li>`).join('')}</ol>
        </div></section>
        <section class="band"><div class="wrap"><h2>What you can do so far</h2>
          ${last ? `<p>Your last final test: ${last.ask} of ${Z.GOAL.of} questions and ${last.fault} of ${Z.GOAL.faults} faults.${last.weak.length ? ' Practise the topics marked below, then try again.' : ''}</p>` : ''}
          <div class="skills">${skills.map(k => `<div><h3>${k.name}${k.weak ? ' <b class="off">Practise this</b>' : ''}</h3><p>${k.got} of ${k.of} checks</p><div class="bar" style="--p:${k.got / k.of}"></div><p>${k.ls.map(l => `<a href="#${l.id}">${l.title}</a> ${score(l)}/3`).join(', ')}</p></div>`).join('')}</div></div></section>
        <section class="band tint"><div class="wrap"><h2>Designs of your own</h2><p>Each one combines ideas from several projects. The simulator tests your circuit, also with a tired battery. When it passes, build it for real.</p>
          <ul class="cards">${Z.BRIEFS.map(b => `<li><a href="#${b.id}"><h3>${b.title}</h3><p>${b.text}</p><p class="state">${saved.proof[b.id] ? '<b>Done</b>' : (saved.own[b.id] || []).length > 1 ? 'Started' : 'Not started'}</p></a></li>`).join('')}<li><a href="#own"><h3>Blank board</h3><p>No task. Try out an idea, or start from any project and change it.</p><p class="state">Always open</p></a></li></ul></div></section>
        <section class="band"><div class="wrap two"><div><h2>What mastery means here</h2><p>You can take an idea for a small battery circuit, choose the parts, build it, and find out why it does not work. That is the base for everything else in electronics.</p><p>It does not cover everything. Mains voltage, radio and lithium battery charging need their own training, because mistakes there can hurt you.</p></div>
          <div><h2>Where to go next</h2><p><b>Microcontrollers.</b> An Arduino or Raspberry Pi Pico replaces many timer and counter chips with a few lines of code. Your sensors, transistors and motor drivers connect to it unchanged.</p><p><b>Your own circuit boards.</b> Draw a schematic in KiCad, which is free, and order the board. Start with a project you already know works.</p><p><b>Reading datasheets.</b> Look up the limits of every part you use. Start with the NE555 and the IRLZ44N.</p></div></div></section>`;
      A.still();
    }

    // ------------------------------------------------------------ the final test
    let exam = null;
    function newExam() {
      const by = k => Z.LESSONS.filter(l => Z.CHECKS[l.id].skill === k), one = Object.keys(Z.SKILLS).map(k => any(by(k)));
      const more = shuffle(Z.LESSONS.filter(l => !one.includes(l))).slice(0, Z.GOAL.of - one.length);
      const qs = shuffle([...one, ...more]).map(l => ({ l, q: Z.CHECKS[l.id].ask(Math.random) }));
      const fs = shuffle(Z.LESSONS.filter(l => !['led', 'button', 'dimmer'].includes(l.id))).slice(0, Z.GOAL.faults).map(l => ({ l, f: faultFor(l) }));
      exam = { qs, fs, at: 0 };
    }
    function test() {
      if (!exam) {
        view.innerHTML = `<section class="band mat"><div class="wrap"><header class="title"><div><h1>Final test</h1><p>${Z.GOAL.of} questions and ${Z.GOAL.faults} circuits with a hidden fault, from the whole course.</p></div></header>
          <ul><li>Use paper, a calculator and the formulas you remember. Keep the project pages closed.</li><li>You get one try at each. The answers come at the end.</li><li>To pass, get ${Z.GOAL.ask} questions and ${Z.GOAL.fault} faults right. You can take it as often as you like, and it is different every time.</li></ul>
          <p class="row"><button class="btn main" id="t-go">Start the test</button><a class="btn ghost" href="#mastery">Back to mastery</a></p></div></section>`;
        $('#t-go').onclick = () => { newExam(); again(); };
        return A.still();
      }
      const n = exam.at, Q = Z.GOAL.of, F = Z.GOAL.faults;
      if (n < Q) {
        const e = exam.qs[n];
        view.innerHTML = `<section class="band mat"><div class="wrap ask"><div class="bar" style="--p:${n / (Q + F)}"></div><h1>Question ${n + 1} of ${Q}</h1><p class="lead">${e.q.q}</p>${answerBox('t-in', e.q)}<p class="row"><button class="btn main" id="t-ok">Next</button><button class="btn" id="t-skip">I don’t know</button></p><p class="small" id="t-say" role="status"></p></div></section>`;
        const inp = $('#t-in'), next = s => { e.said = s; e.ok = Z.right(e.q, s); exam.at++; again(); };
        $('#t-ok').onclick = () => { if (Number.isFinite(Z.read(inp.value))) next(inp.value); else $('#t-say').textContent = 'Type a number first.'; };
        $('#t-skip').onclick = () => next('');
        inp.onkeydown = ev => { if (ev.key === 'Enter') $('#t-ok').click(); };
        A.still(); inp.focus({ preventScroll: true });
      } else if (n < Q + F) {
        const e = exam.fs[n - Q];
        A.project(e.l, { title: `Fault ${n - Q + 1} of ${F}: ${e.l.title}`, text: 'One part is broken or has the wrong value. Find it. You have one try.', fault: e.f, answer: (ok, id) => { e.ok = ok; e.said = id; exam.at++; again(); } });
      } else result();
    }
    const again = () => { test(); scrollTo(0, 0); };
    function result() {
      const { qs, fs } = exam, a = qs.filter(x => x.ok).length, f = fs.filter(x => x.ok).length, ok = a >= Z.GOAL.ask && f >= Z.GOAL.fault, bad = [...qs, ...fs].filter(x => !x.ok);
      if (!exam.kept) { exam.kept = true; saved.test.last = { ask: a, fault: f, weak: [...new Set(bad.map(x => Z.CHECKS[x.l.id].skill))] }; if (ok) saved.test.pass = 1; save(); }
      const s = status();
      view.innerHTML = `<section class="band mat"><div class="wrap"><header class="title"><div><h1>${ok ? 'You passed' : 'Not yet'}</h1><p>${a} of ${Z.GOAL.of} questions and ${f} of ${Z.GOAL.faults} faults right. ${ok ? (s.done ? 'That was the last thing. You have mastered this course.' : 'See what is left on the mastery page.') : `You need ${Z.GOAL.ask} and ${Z.GOAL.fault}. Go through the answers below, practise those projects and try again.`}</p></div></header>
          <p class="row"><a class="btn main" href="#mastery">See your progress</a><button class="btn" id="t-new">Take a new test</button></p></div></section>
        ${bad.length ? `<section class="band"><div class="wrap"><h2>What went wrong</h2><ul class="wrongs">${bad.map(x => `<li>${x.q ? `<p><b>${x.q.q}</b></p><p>${x.said ? `You said ${esc(x.said)}. ` : ''}${x.q.why}</p>` : `<p><b>The fault in ${x.l.title}</b></p><p>${x.said ? `You said ${esc(x.said)}. ` : ''}${faultSays(x.l, x.f)}</p>`}<p><a href="#${x.l.id}">Practise with ${x.l.title}</a></p></li>`).join('')}</ul></div></section>` : ''}`;
      $('#t-new').onclick = () => { exam = null; again(); };
      A.still();
    }

    // ------------------------------------------------------------ the blank board
    const KIT = [['Wires and controls', { W: 'Wire', SW: 'Push button', POT: 'Knob (potentiometer)' }], ['Basic parts', { R: 'Resistor', C: 'Electrolytic capacitor', CC: 'Ceramic capacitor', LED: 'LED', D: 'Diode' }], ['Transistors and chips', { NPN: 'NPN transistor', NMOS: 'MOSFET', NE555: '555 timer', CD4017: '4017 counter', LM358: 'LM358 op-amp', REG5: '7805 regulator' }], ['Sensors', { LDR: 'Light sensor (LDR)', NTC: 'Thermistor (NTC)', MIC: 'Microphone' }], ['Sound and motion', { BUZ: 'Buzzer', SPK: 'Speaker', MOTOR: 'Motor' }]];
    const KIND = Object.assign({}, ...KIT.map(k => k[1]));
    const VALUES = { ...Z.KIT, D: ['1N4007', '1N4148'], LED: ['red', 'yellow', 'green'], NMOS: ['IRLZ44N'] }, FIRST = { R: 1e3, C: 1e-5, CC: 1e-7, POT: 1e4, NPN: 'NPN', NE555: 'NE555', CD4017: 'CD4017', LM358: 'LM358', REG5: '7805' };
    const REST = { LDR: 100, NTC: 25, POT: 0.5, MIC: 0 };
    const copy = x => JSON.parse(JSON.stringify(x));

    // Fast circuits are calculated in finer steps and shown slowed down, like in the projects.
    function pace(l) {
      const near = new Set(), at = Z.build(l).netOf;
      for (const p of l.parts) if (p.type === 'NE555') near.add(at(p.at[1])).add(at(p.at[5]));
      const fast = l.parts.some(p => (p.type === 'C' || p.type === 'CC') && p.value <= 4.7e-7 && p.at.some(h => near.has(at(h))));
      const mic = l.parts.some(p => p.type === 'MIC');
      Object.assign(l, fast ? { dt: 1e-5, rate: 0.1, span: 0.012 } : mic ? { dt: 5e-5, rate: 0.25, span: 0.15 } : { dt: 1e-3, rate: 1, span: 4 });
    }

    function design(brief) {
      const key = brief ? brief.id : 'own', volts = brief ? brief.volts : 9, empty = () => [{ id: 'BAT1', type: 'BAT', value: volts, at: ['T+1', 'B-1'] }];
      const l = Z.ownLesson(brief, Array.isArray(saved.own[key]) && saved.own[key].length ? copy(saved.own[key]) : empty());
      l.batCtl = volts > 7 ? [6, 9.6] : [4, 6.4]; l.max = volts + 1; l.ctl = { BAT1: volts };
      const S = { tool: null, first: null, sel: null, arm: null, past: [], say: '', hints: 0, wire: 0 };
      pace(l);
      const ready = () => { for (const p of l.parts) if (b.ctl[p.id] === undefined && REST[p.type] !== undefined) b.ctl[p.id] = REST[p.type]; };
      for (const p of l.parts) if (REST[p.type] !== undefined) l.ctl[p.id] = REST[p.type];
      const b = new A.Bench(l);
      b.probe = 'T+30'; b.black = 'B-30'; b.showProbe = true;

      view.innerHTML = `
        <section class="band mat bench"><div class="wrap">
          <header class="title"><div><h1>${brief ? brief.title : 'Blank board'}</h1><p>${brief ? brief.text : 'Build anything you like. The circuit runs while you build it.'}</p></div><nav><a href="#mastery">Back to mastery</a></nav></header>
          <div class="work">
            <div class="left"><div class="steps own"><p id="d-say" role="status" aria-live="polite"></p><div class="row">${brief ? '<button class="btn main" id="d-test">Test my design</button>' : ''}<button class="btn" id="d-undo">Undo</button><button class="btn" id="d-clear">Clear the board</button></div></div><div class="stage" id="stage"></div></div>
            <aside class="panel" id="panel">
              <div id="warn" role="status" aria-live="polite"></div>
              <section><h2>Add a part</h2><label class="pick" for="d-type">Part<select id="d-type">${KIT.map(([t, o]) => `<optgroup label="${t}">${Object.entries(o).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</optgroup>`).join('')}</select></label>
                <div id="d-vals"></div><button class="btn main wide" id="d-place" aria-pressed="false">Place it</button>
                <label class="pick typed" for="d-hole">Or type a hole<input id="d-hole" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="a5 or T+5"></label></section>
              <section id="insp"></section>
              <div id="d-ctl"></div>
              <div id="d-snd"></div>
              <section class="meter"><h2>Multimeter</h2><div class="lcd"><output id="volt">– –</output><span>V ⎓</span></div><div class="row"><button data-arm="red" aria-pressed="false"><i class="red"></i><span id="p-red"></span></button><button data-arm="black" aria-pressed="false"><i></i><span id="p-black"></span></button></div></section>
              <section><h2>Graph of the red probe</h2><canvas id="scope" role="img" aria-label="Voltage at the red probe over time"></canvas><p class="small" id="d-slow"></p></section>
            </aside>
          </div></div></section>
        ${brief ? `<section class="band tint" id="d-out"><div class="wrap two"><div><h2>Test results</h2><div id="d-marks" role="status" aria-live="polite"></div></div><div><h2>Stuck?</h2><div id="d-hints"></div><p class="row"><button class="btn" id="d-hint">Show a hint</button></p></div></div></section>` : `<section class="band tint"><div class="wrap"><h2>Start from a project</h2><p>Copy any project onto this board and change it. Undo brings back what you had.</p><p class="row"><label class="pick" for="d-from">Project<select id="d-from">${Z.LESSONS.map(x => `<option value="${x.id}">${x.title}</option>`).join('')}</select></label><button class="btn" id="d-copy">Copy it here</button></p></div></section>`}
        <section class="band"><div class="wrap"><h2>Build list</h2><p id="d-none">The parts you place appear here, with the holes they go in, so that you can build your circuit for real.</p><ol class="build" id="d-list"></ol></div></section>`;

      const stage = $('#stage'), part = id => l.parts.find(p => p.id === id);
      let hands = null;
      const tell = t => { $('#d-say').textContent = t; };
      const idle = 'Choose a part, press “Place it”, then press holes on the board. Press a part on the board to change or remove it.';
      function prompt() {
        for (const a of $$('[data-arm]')) a.setAttribute('aria-pressed', S.arm === a.dataset.arm);
        $('#p-red').textContent = D.spot(b.probe).replace(', column ', ' '); $('#p-black').textContent = D.spot(b.black).replace(', column ', ' ');
        $('#d-place').setAttribute('aria-pressed', !!S.tool); $('#d-place').textContent = S.tool ? 'Stop placing' : 'Place it';
        stage.classList.toggle('aim', !!(S.tool || S.arm));
        const t = S.tool && S.tool.type, wide = t && Z.clicks(t) === 1;
        tell(S.say || (S.arm ? `Press a hole for the ${S.arm} probe.` : !S.tool ? idle : S.first ? `${KIND[t]}: now press the hole for the ${Z.legs(t, 1)}.` : `${KIND[t]}: press the hole for the ${Z.legs(t, 0)}.${wide ? ` ${t === 'SW' || /555|4017|358/.test(t) ? 'It sits across the middle channel. ' : ''}The other legs go to its right.` : ''}`));
        const svg = $('svg', stage); if (!svg) return;
        $('.probes', svg).innerHTML = A.probeSvg(b); $('.probes', svg).setAttribute('opacity', S.tool ? 0.3 : 1);
        const q = S.first && Z.hole(S.first);
        $('.rings', svg).innerHTML = q ? `<circle cx="${q.x}" cy="${q.y}" r="9" fill="none" stroke="#fff" stroke-width="6"/><circle class="ring" cx="${q.x}" cy="${q.y}" r="9" fill="none" stroke="#d6006c" stroke-width="3"/>` : '';
        $('#d-undo').disabled = !S.past.length;
      }
      function draw() {
        const keep = stage.scrollLeft;
        stage.innerHTML = D.breadboard(l, { mods: b.mods, npn: saved.npn }); stage.scrollLeft = keep;
        A.live.svg = $('svg', stage);
        $$('.part', stage).forEach(g => g.classList.toggle('sel', g.dataset.p === S.sel));
        prompt();
      }
      function panel() {
        $('#d-ctl').innerHTML = A.controlRows(l, b); hands = A.controls(b, stage); A.live.release = hands.release;
        $('#d-slow').textContent = l.rate < 1 ? `Slowed down ${Math.round(1 / l.rate)} times so that you can follow it.` : '';
        const loud = l.parts.some(p => p.type === 'BUZ' || p.type === 'SPK'), box = $('#d-snd');
        box.hidden = !loud; A.soundButton(box, loud);
        const list = l.parts.filter(p => p.type !== 'BAT');
        $('#d-none').hidden = list.length > 0;
        $('#d-list').innerHTML = [...list, ...(list.length ? [part('BAT1')] : [])].map(p => { const [t, x] = D.describe(p, saved.npn); return `<li><b>${t}.</b> ${x}</li>`; }).join('');
      }
      /* Every change to the parts goes through here. */
      function change(parts, quiet) {
        if (!quiet) { S.past.push(copy(l.parts)); if (S.past.length > 60) S.past.shift(); }
        l.parts = parts; saved.own[key] = copy(parts); save();
        if (S.sel && !part(S.sel)) S.sel = null;
        for (const id in b.mods) if (!part(id)) delete b.mods[id];
        for (const id in b.ctl) if (!part(id)) delete b.ctl[id];
        ready(); pace(l); b.rebuild(); draw(); inspect(); panel();
      }
      function inspect() {
        const box = $('#insp'), p = part(S.sel), m = p && b.mods[p.id];
        if (!p) { box.innerHTML = ''; return; }
        const [t, x] = D.describe(p, saved.npn), own = p.type === 'LED' ? p.color : p.value, vals = VALUES[p.type] && VALUES[p.type].length > 1 && [...new Set([...VALUES[p.type], own])], num = typeof own === 'number';
        if (num && vals) vals.sort((u, v) => u - v);
        box.innerHTML = `<h2>${t}</h2><p class="small">${x}</p><p class="now" id="now"></p>${vals ? `<label class="pick" for="pv">${num ? 'Value' : 'Type'}<select id="pv">${vals.map(v => `<option value="${v}" ${v === own ? 'selected' : ''}>${num ? D.fmt(p.type, v) : v}</option>`).join('')}</select></label>` : ''}
          <div class="row">${m && m.dead ? '<button class="btn main" data-do="new">Replace it</button>' : ''}${p.type !== 'BAT' && Z.PARTS[p.type].flip ? '<button class="btn" data-do="turn">Turn it around</button>' : ''}${p.type === 'BAT' ? '' : '<button class="btn" data-do="out">Take it out</button>'}</div>`;
        const swap = q => change(l.parts.map(y => (y.id === p.id ? q : y)));
        if (vals) $('#pv').onchange = e => swap(p.type === 'LED' ? { ...p, color: e.target.value } : { ...p, value: num ? +e.target.value : e.target.value });
        box.onclick = e => {
          const d = e.target.closest('[data-do]'); if (!d) return;
          if (d.dataset.do === 'new') { delete b.mods[p.id]; b.rebuild(); draw(); inspect(); } else if (d.dataset.do === 'turn') swap(Z.turn(p)); else change(l.parts.filter(y => y.id !== p.id));
        };
      }

      // ---- placing
      const colour = hs => (hs.some(h => h[1] === '+') ? 'red' : hs.some(h => h[1] === '-') ? 'black' : ['yellow', 'blue', 'green', 'orange', 'white'][S.wire++ % 5]);
      function tool() {
        const t = $('#d-type').value, v = $('#d-val');
        return { type: t, value: t === 'LED' ? undefined : v ? (typeof FIRST[t] === 'number' ? +v.value : v.value) : t === 'NMOS' ? 'IRLZ44N' : FIRST[t], color: t === 'LED' ? v.value : undefined };
      }
      function values() {
        const t = $('#d-type').value, v = VALUES[t];
        $('#d-vals').innerHTML = v && v.length > 1 ? `<label class="pick" for="d-val">${typeof v[0] === 'number' ? 'Value' : t === 'LED' ? 'Colour' : 'Type'}<select id="d-val">${v.map(x => `<option value="${x}" ${x === FIRST[t] ? 'selected' : ''}>${typeof x === 'number' ? D.fmt(t, x) : x}</option>`).join('')}</select></label>` : '';
        const s = $('#d-val'); if (s) s.onchange = () => { if (S.tool) S.tool = tool(); };
        if (S.tool) { S.tool = tool(); S.first = null; S.say = ''; prompt(); }
      }
      function press(h) {
        S.say = '';
        if (S.arm) { if (S.arm === 'red') b.probe = h; else b.black = h; S.arm = null; prompt(); return; }
        if (!S.tool) { S.tool = tool(); }
        const t = S.tool, taken = l.parts.find(p => p.at.includes(h));
        if (Z.clicks(t.type) === 2 && !S.first) {
          if (taken) S.say = `Hole ${h} is taken by ${taken.id}. One leg per hole. Use another hole in the same column.`; else S.first = h;
          prompt(); return;
        }
        const hs = S.first ? [S.first, h] : [h];
        if (S.first === h) { S.first = null; prompt(); return; }
        const r = Z.place(l.parts, t.type === 'W' ? { ...t, color: colour(hs) } : t, hs);
        if (r.err) { S.say = r.err; prompt(); return; }
        S.first = null;
        if (t.type !== 'W') { S.tool = null; S.sel = r.part.id; }   // wires usually come in rows, so stay ready for the next
        change([...l.parts, r.part]);
      }
      $('#d-type').onchange = values; values();
      $('#d-place').onclick = () => { S.tool = S.tool ? null : tool(); S.first = null; S.arm = null; S.say = ''; prompt(); const q = stage.getBoundingClientRect(); if (S.tool && (q.top < 0 || q.bottom > innerHeight + 120)) $('.steps').scrollIntoView({ block: 'start' }); };
      $('#d-hole').onkeydown = e => {
        if (e.key !== 'Enter') return;
        const m = /^\s*([a-jtb][+-]?)\s*(\d+)\s*$/i.exec(e.target.value), h = m && (m[1].length === 2 ? m[1].toUpperCase() : m[1].toLowerCase()) + +m[2];
        try { Z.hole(h); } catch (x) { S.say = 'Holes are called a1 to j30, and T+1, T-1, B+1 or B-1 on the rails.'; prompt(); return; }
        e.target.value = ''; press(h);
      };
      $$('[data-arm]').forEach(a => { a.onclick = () => { S.arm = S.arm === a.dataset.arm ? null : a.dataset.arm; S.tool = S.first = null; S.say = ''; prompt(); }; });
      stage.onpointerdown = e => {
        if (S.tool || S.arm) return;
        const g = e.target.closest('.part'), p = g && part(g.dataset.p);
        if (p && A.HOLD.includes(p.type)) { e.preventDefault(); hands.hold(p.id); }
      };
      stage.onclick = e => {
        if (S.tool || S.arm) { const h = A.nearest($('svg', stage), e); if (h) press(h); return; }
        const g = e.target.closest('.part'); S.sel = g ? g.dataset.p : null; S.say = ''; inspect(); draw();
      };
      stage.onkeydown = e => { const g = e.target.closest('.part'); if (!g || S.tool || (e.key !== 'Enter' && e.key !== ' ')) return; e.preventDefault(); S.sel = g.dataset.p; inspect(); $$('.part', stage).forEach(x => x.classList.toggle('sel', x === g)); };
      view.onkeydown = e => { if (e.key === 'Escape' && (S.tool || S.arm)) { S.tool = S.first = S.arm = null; S.say = ''; prompt(); } };
      $('#d-undo').onclick = () => { if (S.past.length) { S.first = null; S.say = ''; change(S.past.pop(), true); } };
      $('#d-clear').onclick = () => { S.first = null; S.say = l.parts.length > 1 ? 'The board is empty. Undo brings your circuit back.' : ''; change(empty()); };

      if (brief) {
        const box = $('#d-marks'), old = saved.proof[brief.id];
        box.innerHTML = `<p>${old ? 'You have passed this one. You can still improve it.' : 'Press “Test my design” when you think it works.'}</p>`;
        $('#d-test').onclick = () => {
          const r = Z.markBrief(brief, l.parts);
          if (r.ok) { saved.proof[brief.id] = 1; save(); }
          box.innerHTML = `<p class="verdict ${r.ok ? 'ok' : 'off'}">${r.ok ? 'It works. This design is yours. Now build it for real, with the list below.' : 'Not yet. Look at the first line that says No, and measure there.'}</p>${marks(r.rows)}`;
          $('#d-out').scrollIntoView({ behavior: A.calm ? 'auto' : 'smooth', block: 'start' });
        };
        const hint = () => { $('#d-hints').innerHTML = S.hints ? `<ol>${brief.hints.slice(0, S.hints).map(h => `<li>${h}</li>`).join('')}</ol>${S.hints >= brief.hints.length ? `<p>Look back at ${brief.from.map(id => `<a href="#${id}">${lesson(id).title}</a>`).join(' and ')}. Your board is saved.</p>` : ''}` : '<p>Draw it on paper first. Split the job into blocks: what senses, what decides, what switches?</p>'; $('#d-hint').hidden = S.hints >= brief.hints.length; };
        $('#d-hint').onclick = () => { S.hints++; hint(); }; hint();
      } else $('#d-copy').onclick = () => { S.say = ''; S.tool = S.first = null; const x = lesson($('#d-from').value); change(copy(x.parts)); Object.assign(b.ctl, copy(x.ctl || {})); panel(); tell(`This is a copy of ${x.title}.`); scrollTo(0, 0); };

      A.run({ b, cv: $('#scope'), svg: null, volt: $('#volt'), warn: $('#warn'), release: null, ui() {
        if (b.changed) { b.changed = false; draw(); inspect(); }
        A.showMeter(b); A.showNotes(b); A.showNow(b, S.sel);
      } });
      draw(); inspect(); panel();
    }

    return { checksHtml, checks, passed, score, status, mastery, test, design, faultFor, faultSays };
  };
})();
