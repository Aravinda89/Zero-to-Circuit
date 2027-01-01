/* Pages, controls and the live simulation. Starts at the bottom with route(). */
(function () {
  'use strict';
  const Z = window.ZTC, D = Z.Draw;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lesson = id => Z.LESSONS.find(l => l.id === id);

  // --- saved on this device only ---------------------------------------------------
  const KEY = 'zero-to-circuit';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* storage may be blocked */ }
  for (const k of ['done', 'have', 'read', 'step', 'solder', 'proof', 'own', 'test']) if (!saved[k] || typeof saved[k] !== 'object') saved[k] = {};
  if (saved.npn !== 'CBE') saved.npn = 'EBC';
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* carry on without saving */ } };

  // --- a running circuit --------------------------------------------------------------
  class Bench {
    constructor(l) {
      this.l = l; this.mods = {}; this.hidden = null; this.ctl = { ...(l.ctl || {}) }; this.upto = Infinity;
      this.phase = {}; this.spin = 0; this.gov = 1; this.left = 0; this.hot = {}; this.notes = new Map();
      // The blank board has no schematic.
      this.sn = l.sch ? Z.schematicNets(l) : { pins: [], pts: new Map(), edges: [], nets: new Z.Nets() };
      this.plan = l.sch ? Z.flowPlan(this.sn).plan : [];
      this.rebuild();
      // Slow circuits open already warmed up, instead of making the visitor wait for them.
      for (const [id, s] of Object.entries(l.start || {})) Object.assign(this.byId.get(id).s, s);
    }
    rebuild() {
      const old = this.parts || [];
      const b = Z.build(this.l, { ...this.mods, ...this.hidden }, this.upto);   // hidden: a fault the learner has to find
      this.c = new Z.Circuit(b.parts, b.nodes);
      for (const p of b.parts) {
        const o = old.find(q => q.id === p.id), f = !!(this.mods[p.id] && this.mods[p.id].flip);
        p.flip = f; p.a = p.n.map(() => 0); p.lum = 0;
        if (o && o.type === p.type && o.flip === f) { Object.assign(p.s, o.s); p.lum = o.lum; }
      }
      this.parts = b.parts; this.netOf = b.netOf;
      this.byId = new Map(b.parts.map(p => [p.id, p]));
      Z.control(this.parts, this.ctl);
      this.buf = []; this.last = -1;
      this.chan = this.l.scope.map(s => b.netOf(this.holeOf(s.at)));
      // node number of every schematic point, through any pin on the same wire
      const net = new Map();
      for (const q of this.sn.pins) {
        const p = this.l.parts.find(x => x.id === q.id), n = b.netOf(p.at[q.pin]), r = this.sn.nets.find(q.at);
        if (n >= 0 && !net.has(r)) net.set(r, n);
      }
      this.edgeNode = this.sn.edges.map(e => { const n = net.get(this.sn.nets.find(e.a)); return n === undefined ? -1 : n; });
      this.spk = { t: [], up: false, f: 0, amp: 0 };
    }
    holeOf(ref) { const [id, k] = ref.split('.'); return this.l.parts.find(p => p.id === id).at[k]; }
    volts(h) { const n = this.netOf(h); return n < 0 ? NaN : this.c.v[n]; }
    set(id, v) { this.ctl[id] = v; Z.control(this.parts, this.ctl); }

    run(real) {
      const l = this.l, c = this.c;
      this.left += Math.min(real, 0.05) * l.rate / l.dt * this.gov;
      let n = Math.floor(this.left);
      this.left -= n;
      if (!n) return;
      for (const p of this.parts) p.a.fill(0);
      const t0 = performance.now(), gap = (l.span || 1) / 500, sp = this.byId.get('SPK1'), probe = this.probe ? this.netOf(this.probe) : -1;
      const black = this.black ? this.netOf(this.black) : -1, meter = probe < 0 || black < 0 ? null : [probe, black];
      let done = 0, sum = 0;
      while (done < n) {
        Z.hear(this.parts, this.ctl, c.t);
        c.step(l.dt); done++;
        if (meter) sum += c.v[meter[0]] - c.v[meter[1]];
        for (const p of this.parts) for (let k = 0; k < p.a.length; k++) p.a[k] += p.ip[k];
        if (c.t - this.last >= gap) {
          this.last = c.t;
          this.buf.push([c.t, ...this.chan.map(q => (q < 0 ? NaN : c.v[q])), probe < 0 ? NaN : c.v[probe]]);
        }
        if (sp) {
          const up = sp.i > 0.002;
          if (up && !this.spk.up) { this.spk.t.push(c.t); if (this.spk.t.length > 5) this.spk.t.shift(); }
          if (Math.abs(sp.i) > 0.002) this.spk.amp = c.t;
          this.spk.up = sp.i > (this.spk.up ? -0.002 : 0.002);
        }
        if ((done & 15) === 0 && performance.now() - t0 > 11) break;
      }
      if (done < n) { this.gov = Math.max(0.1, this.gov * 0.85); this.left = 0; } else if (performance.now() - t0 < 6 && this.gov < 1) this.gov = Math.min(1, this.gov * 1.02);
      const far = c.t - 2.2 * (l.span || 1);
      if (this.buf.length > 1200) this.buf = this.buf.filter(r => r[0] > far);
      for (const p of this.parts) {
        for (let k = 0; k < p.a.length; k++) p.a[k] /= done;
        p.lum += (Math.max(0, p.a[0]) - p.lum) * 0.5;
      }
      this.meter = meter ? sum / done : NaN;
      this.stress(real);
    }

    // Would a real part survive this? Burn LEDs, warn about the rest.
    stress(real) {
      const say = (k, t) => this.notes.set(k, t), keep = new Set();
      const mark = (k, t) => { keep.add(k); say(k, t); };
      for (const p of this.parts) {
        const i = Math.abs(p.a[0]);
        if (p.type === 'LED') {
          this.hot[p.id] = p.a[0] > 0.045 ? (this.hot[p.id] || 0) + real : 0;
          if (this.hot[p.id] > 0.35) {
            this.mods[p.id] = { ...this.mods[p.id], dead: true, mA: Math.round(p.a[0] * 1000) };
            this.hot[p.id] = 0; this.changed = true;
          } else if (p.a[0] > 0.025) mark(p.id, `${p.id} is carrying ${Math.round(p.a[0] * 1000)} mA. Its limit is about 20 mA.`);
        } else if (p.type === 'R' && i * i * p.r > 0.27) mark(p.id, `${p.id} is turning ${(i * i * p.r).toFixed(1)} W into heat. A ¼ W resistor would scorch.`);
        else if (p.type === 'C' && p.polar && p.s.v < -1) mark(p.id, `${p.id} is connected backwards. A real one can burst. Turn it around.`);
        else if (p.type === 'BAT') {
          // A starting motor pulls a lot for a moment, so only complain when it lasts.
          this.hot[p.id] = p.a[1] > 0.6 ? (this.hot[p.id] || 0) + real : 0;
          if (this.hot[p.id] > 0.8) mark(p.id, `The battery is giving ${p.a[1].toFixed(1)} A. This is close to a short circuit.`);
        }
      }
      for (const [id, m] of Object.entries(this.mods)) if (m.dead) mark(id, `${id} burned out at ${m.mA} mA. Select it on the board to replace it.`);
      for (const k of this.notes.keys()) if (!keep.has(k)) this.notes.delete(k);
    }

    get tone() {
      const s = this.spk, c = this.c, b = this.byId.get('BZ1');
      if (b) { const v = b.a[0] * b.r; if (v > 3) return { f: 2300, g: clamp((v - 2) / 6, 0.1, 1) }; }
      if (s.t.length > 2) {
        const f = (s.t.length - 1) / (s.t[s.t.length - 1] - s.t[0]);
        if (c.t - s.t[s.t.length - 1] < 2.5 / f) return { f, g: 1 };
      }
      return null;
    }
  }

  // --- drawing the live state onto an svg ------------------------------------------------
  function paint(b, svg, real) {
    if (!svg) return;
    if (svg.classList.contains('sch')) return b.hidden ? undefined : paintSch(b, svg, real);   // while looking for a fault, the schematic is a plan on paper
    if (svg.$b !== b || !svg.$r) { svg.$b = b; svg.$r = $$('.part', svg).map(g => ({ g, id: g.dataset.p, k: n => $('.' + n, g) })).map(o => ({ ...o, glow: o.k('glow'), core: o.k('core'), cap: o.k('cap'), knob: o.k('knob'), spin: o.k('spin'), waves: o.k('waves'), finger: o.k('finger'), spark: o.k('spark'), wand: o.k('wand'), heat: o.k('heat') })); }
    for (const o of svg.$r) {
      // A hidden dead button or knob still moves, or it would give itself away.
      const p = b.byId.get(o.id) || (b.hidden && b.hidden[o.id] ? { on: !!b.ctl[o.id], k: b.ctl[o.id] === undefined ? 0.5 : b.ctl[o.id], s: { e: 0 }, lum: 0 } : undefined);
      if (o.glow) { const q = p ? clamp(Math.sqrt(p.lum / 0.015), 0, 1.15) : 0; o.glow.setAttribute('opacity', (q * 0.9).toFixed(3)); o.core.setAttribute('opacity', Math.min(1, q).toFixed(3)); }
      if (!p) continue;
      if (o.cap) o.cap.setAttribute('transform', p.on ? 'translate(0 2)' : ''), o.cap.style.filter = p.on ? 'brightness(.78)' : '';
      if (o.knob) { const c = $('circle', o.knob); o.knob.setAttribute('transform', `rotate(${-135 + 270 * p.k} ${c.getAttribute('cx')} ${c.getAttribute('cy')})`); }
      if (o.spin && !calm) { b.spin += p.s.e * real * 320; const c = $('circle', o.spin); o.spin.setAttribute('transform', `rotate(${b.spin % 360} ${c.getAttribute('cx')} ${c.getAttribute('cy')})`); }
      if (o.waves) o.waves.setAttribute('opacity', b.tone ? 0.9 : 0);
      if (o.finger) o.finger.setAttribute('opacity', p.on ? 1 : 0);
      if (o.spark) { o.spark.setAttribute('opacity', p.on ? 1 : 0); o.wand.setAttribute('transform', p.on ? 'translate(-10 -14)' : ''); }
      if (o.heat) o.heat.setAttribute('opacity', clamp(((b.ctl[o.id] || 25) - 28) / 50, 0, 0.6));
    }
  }

  const mix = (v, max) => { const k = clamp(v / max, 0, 1); return `rgb(${Math.round(42 + 180 * k)} ${Math.round(111 - 64 * k)} ${Math.round(190 - 148 * k)})`; };
  const pace = i => (Math.abs(i) < 2e-7 ? 0 : Math.sign(i) * clamp(13 * Math.log10(1 + Math.abs(i) / 2e-5), 0.8, 70));

  function paintSch(b, svg, real) {
    if (!svg.$w) {
      svg.$w = $$('.wire', svg); svg.$wf = $$('.flow[data-w]', svg); svg.$pf = $$('.flow[data-f]', svg);
      svg.$s = $$('.sym', svg).map(g => ({ id: g.dataset.p, arm: $('.arm', g), led: $('.fillled', g) }));
    }
    const max = b.l.parts.find(p => p.type === 'BAT').value;
    svg.$w.forEach((w, k) => { const n = b.edgeNode[k]; w.style.stroke = n < 0 ? '' : mix(b.c.v[n], max); });
    const acc = new Map(), add = (k, i) => acc.set(k, (acc.get(k) || 0) + i);
    for (const q of b.sn.pins) { const p = b.byId.get(q.id); if (p) add(q.at, -p.a[p.flip ? p.a.length - 1 - q.pin : q.pin]); }
    const flow = (el, key, i) => { b.phase[key] = ((b.phase[key] || 0) - pace(i) * real) % 24; el.style.strokeDashoffset = b.phase[key].toFixed(1); el.style.opacity = Math.abs(i) < 2e-7 ? 0 : 1; };
    for (const s of b.plan) { const i = acc.get(s.from) || 0; add(s.to, i); if (!calm) flow(svg.$wf[s.edge], 'w' + s.edge, i * s.sign); }
    for (const el of svg.$pf) { const p = b.byId.get(el.dataset.f); if (!calm) flow(el, 'p' + el.dataset.f, !p ? 0 : p.type === 'SW' ? p.a[0] + p.a[1] : p.flip ? -p.a[0] : p.a[0]); }
    for (const s of svg.$s) { const p = b.byId.get(s.id); if (s.arm) s.arm.setAttribute('transform', p && p.on ? 'translate(0 7)' : ''); if (s.led) s.led.style.fillOpacity = p ? clamp(Math.sqrt(p.lum / 0.015), 0.12, 1) : 0.05; }
  }

  // --- the graph ---------------------------------------------------------------------------
  /* A canvas cannot read light-dark(), so let the browser turn each theme colour into rgb first. */
  const inks = ['--grid', '--soft', '--ch1', '--ch2', '--chp'].map(n => { const s = document.createElement('span'); s.hidden = true; s.style.color = `var(${n})`; document.body.append(s); return [n, getComputedStyle(s)]; });
  const ink = n => inks.find(q => q[0] === n)[1].color;

  function plot(b, cv) {
    const w = cv.clientWidth, h = cv.clientHeight, r = devicePixelRatio || 1;
    if (!w) return;
    if (cv.width !== Math.round(w * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    const x = cv.getContext('2d'), l = b.l;
    x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, w, h);
    const lo = l.min || 0, hi = l.max, Y = v => h - 6 - (v - lo) / (hi - lo) * (h - 12), L = 26;
    x.font = '12px Barlow, sans-serif'; x.textBaseline = 'middle'; x.lineWidth = 1;
    const mark = hi - lo > 12 ? [lo, 0, hi] : hi > 5 ? [0, 3, 6, 9, 12].filter(v => v <= hi) : [0, hi / 2, hi];
    for (const v of mark) { x.strokeStyle = ink('--grid'); x.beginPath(); x.moveTo(L, Y(v)); x.lineTo(w, Y(v)); x.stroke(); x.fillStyle = ink('--soft'); x.fillText(v, 4, clamp(Y(v), 8, h - 8)); }
    const B = b.buf;
    if (B.length < 2) return;
    let end = B[B.length - 1][0];
    if (l.trig !== undefined) {           // hold fast waves still: start each picture at a rising edge
      const k = l.trig + 1, m = (hi + lo) / 2;
      for (let i = B.length - 1; i > 0; i--) if (B[i][0] + l.span <= end && B[i][k] > m && B[i - 1][k] <= m) { end = B[i][0] + l.span; break; }
    }
    const t0 = end - l.span, X = t => L + (t - t0) / l.span * (w - L);
    const cols = ['--ch1', '--ch2', '--chp'], n = l.scope.length;
    for (let k = 0; k <= n; k++) {
      if (k === n && !b.showProbe) break;
      x.strokeStyle = ink(k === n ? '--chp' : cols[k]); x.lineWidth = 2; x.beginPath();
      let on = false;
      for (const s of B) { if (s[0] < t0 || s[0] > end || !Number.isFinite(s[k + 1])) continue; const px = X(s[0]), py = Y(clamp(s[k + 1], lo - 1, hi + 1)); if (on) x.lineTo(px, py); else { x.moveTo(px, py); on = true; } }
      x.stroke();
    }
  }

  // --- sound ----------------------------------------------------------------------------------
  const audio = { on: false };
  function sound(on) {
    audio.on = on;
    if (on && !audio.ctx) {
      try {
        const A = window.AudioContext || window.webkitAudioContext, c = new A(), o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
        o.type = 'square'; f.type = 'lowpass'; f.frequency.value = 2600; g.gain.value = 0;
        o.connect(f); f.connect(g); g.connect(c.destination); o.start();
        Object.assign(audio, { ctx: c, osc: o, gain: g });
      } catch (e) { audio.on = false; }
    }
    if (audio.ctx && on) audio.ctx.resume().catch(() => {});
    if (audio.ctx && !on) audio.gain.gain.value = 0;
  }
  function play(b) {
    if (!audio.ctx || !audio.on) return;
    const t = b && !document.hidden ? b.tone : null, n = audio.ctx.currentTime;
    audio.gain.gain.setTargetAtTime(t ? 0.06 * t.g : 0, n, 0.012);
    if (t) audio.osc.frequency.setTargetAtTime(clamp(t.f, 20, 12000), n, 0.01);
  }

  // --- parts: one key for each thing you can buy --------------------------------------------------
  const keyOf = p => ({ R: 'R' + p.value, C: 'C' + p.value, CC: 'C' + p.value, POT: 'POT' + p.value, D: p.value, NMOS: p.value, REG5: '7805', NE555: 'NE555', CD4017: 'CD4017', LM358: 'LM358', LED: 'LED' + p.color, BAT: 'BAT' + p.value })[p.type] || p.type;
  const SHOP = {
    LED: p => [`LED, ${p.color}, 5 mm`, 'Any colour works. Blue and white need about 3 V, so they will be dimmer.'],
    R: p => [`Resistor, ${D.fmt('R', p.value)}`, `¼ W, ${D.colours(p.value)}`], C: p => [`Electrolytic capacitor, ${D.fmt('C', p.value)}`, '16 V or higher'],
    CC: p => [`Ceramic capacitor, ${D.fmt('CC', p.value)}`, `Marked ${D.capCode(p.value)}`], POT: p => [`Potentiometer, ${D.fmt('POT', p.value)} linear`, 'Often marked B10K'],
    D: p => [`Diode, ${p.value}`, p.value === '1N4148' ? 'Small glass signal diode' : 'Any from 1N4001 to 1N4007'],
    NPN: () => ['NPN transistor', '2N3904, 2N2222, BC547, BC337 or S8050'], NMOS: p => [`MOSFET, ${p.value}`, 'Logic-level type, for example IRLZ44N or IRL540N'],
    REG5: () => ['7805 regulator', 'L7805CV or LM7805'], NE555: () => ['555 timer', 'NE555P, 8-pin DIP'], CD4017: () => ['4017 counter', 'CD4017BE, 16-pin DIP'], LM358: () => ['LM358 op-amp', 'LM358P or LM358N, 8-pin DIP'],
    SW: () => ['Push button', '6 mm tactile switch with 4 legs'], LDR: () => ['Light sensor (LDR)', 'GL5528 or similar'], NTC: () => ['Thermistor, 10 kΩ NTC', 'B value around 3950'],
    SPK: () => ['Small speaker', '8 Ω, 0.25 W or more'], BUZ: () => ['Active buzzer', '5 to 12 V. Beeps when connected to a battery.'], MIC: () => ['Electret microphone', 'Two legs, 6 or 10 mm'],
    MOTOR: () => ['Small DC motor', '3 to 6 V, from a toy or a fan'], TOUCH: () => ['Bare wire, 5 cm', 'For the touch pads'], LOOP: () => ['Stiff bare wire, 1 m', 'Thick copper wire or a metal coat hanger'],
    BAT: p => (p.value < 8 ? ['4 × AA battery holder', 'With four AA cells, 6 V'] : ['9 V battery and clip', 'One battery can be shared by all projects'])
  };
  function needs(l) {
    const m = new Map();
    for (const p of l.parts) if (p.type !== 'W') { const k = keyOf(p), o = m.get(k) || { k, p, n: 0, ids: [] }; o.n++; o.ids.push(p.id); m.set(k, o); }
    return [...m.values()];
  }
  const missing = l => needs(l).filter(x => !saved.have[x.k]).length;

  // --- home ------------------------------------------------------------------------------------------
  let live = null;                            // { b, svg, ...} drawn every frame
  const view = $('#view');
  const num = l => `<span class="no">${l.no}</span>`;

  function home() {
    const l = lesson('flasher'), b = new Bench(l), next = Z.LESSONS.find(x => !saved.done[x.id]) || Z.LESSONS[0];
    const count = Z.LESSONS.filter(x => saved.done[x.id]).length, kit = Object.keys(saved.have).length > 0;
    view.innerHTML = `
      <section class="band mat hero"><div class="wrap">
        <div><h1>Zero to Circuit</h1>
          <p class="lead">Learn electronics by building. Run each circuit here first, plug it into a breadboard, check it with your multimeter, then solder it.</p>
          <p class="row"><a class="btn main" href="#${next.id}">${count ? 'Continue: ' : 'Start: '}${next.title}</a><a class="btn ghost" href="#fun-projects">Fun projects</a></p>
          <p class="small">${count ? `${count} of ${Z.LESSONS.length} built.` : `${Z.LESSONS.length} projects, from one LED to a motor controller.`} This is project ${l.no}, running live.</p></div>
        <div class="stage" id="hero">${D.breadboard(l, { npn: saved.npn })}</div>
      </div></section>
      ${Z.LEVELS.map(v => `<section class="band level ${v.id}" id="${v.id === 'fun' ? 'fun-projects' : v.id + '-projects'}"><div class="wrap"><header><h2>${v.name}</h2><p>${v.text}</p></header>
        <ul class="cards">${v.lessons.map(lesson).map(q => `<li><a href="#${q.id}"><div class="thumb">${D.breadboard(q, { npn: saved.npn, still: true }).replace(/<defs>.*?<\/defs>/s, '')}</div>
          <h3>${num(q)}${q.title}</h3><p>${q.goal}</p><p class="state">${saved.done[q.id] ? '<b>Built</b>' : ''}${prove.score(q) ? `<b>${prove.score(q)} of 3 checks</b>` : ''}${kit ? (missing(q) ? `${missing(q)} part${missing(q) > 1 ? 's' : ''} to get` : 'You have all the parts') : `${q.parts.filter(p => p.type !== 'W').length} parts`}</p></a></li>`).join('')}</ul></div></section>`).join('')}
      <section class="band mat end"><div class="wrap"><div><h2>Prove your mastery</h2><p>Every project ends with three checks: calculate, find a fault and change the circuit. After that come four designs of your own and a final test.</p></div><p class="row"><a class="btn main" href="#mastery">See your progress</a><a class="btn ghost" href="#own">Blank board</a></p></div></section>`;
    live = { b, svg: $('#hero svg') };
    for (const s of $$('.thumb svg')) { s.setAttribute('aria-hidden', 'true'); s.removeAttribute('role'); }
  }

  // --- controls, meter and probes: shared by the project pages and the blank board ------------------------
  const HOLD = ['SW', 'TOUCH', 'LOOP'];
  function ctlRow(l, b, p) {
    const c = b.ctl[p.id], nm = (l.names && l.names[p.id]) || '';
    const range = (lab, min, max, step, v, show) => `<label class="range" for="c-${p.id}"><span>${lab}</span><output id="o-${p.id}">${show}</output><input type="range" id="c-${p.id}" data-c="${p.id}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;
    switch (p.type) {
      case 'SW': return `<button class="hold" data-hold="${p.id}">${nm && nm.length === 1 ? nm : nm ? `Hold to ${nm.toLowerCase()}` : 'Hold the button'}</button>`;
      case 'TOUCH': return `<button class="hold" data-hold="${p.id}">Touch the pads</button>`;
      case 'LOOP': return `<button class="hold" data-hold="${p.id}">Touch the track</button>`;
      case 'POT': return range('Knob', 0, 100, 1, Math.round((c === undefined ? 0.5 : c) * 100), '');
      case 'LDR': return range('Light on the sensor', 0, 100, 1, Math.round(Math.log10(c) / 3 * 100), '');
      case 'NTC': return range('Sensor temperature', 0, 60, 0.5, c, '');
      case 'MIC': return range('Loudness', 0, 100, 1, c * 100, '');
      case 'BAT': return l.batCtl ? range('Battery voltage', l.batCtl[0], l.batCtl[1], 0.1, c, '') : '';
      default: return '';
    }
  }
  function controlRows(l, b) {
    const rows = l.parts.map(p => ctlRow(l, b, p)).filter(Boolean), holds = l.parts.filter(p => HOLD.includes(p.type)).length;
    return rows.length ? `<section><h2>Controls</h2><div class="ctl ${holds > 2 ? 'keys' : ''}">${rows.join('')}</div>${holds ? `<label class="check" for="latch"><input type="checkbox" id="latch"> Keep it pressed</label>` : ''}</section>` : '';
  }
  const word = (p, v) => ({ POT: Math.round(v * 100) + ' %', LDR: `${v < 10 ? v.toFixed(1) : Math.round(v)} lux, ${D.fmt('R', Z.ldrOhms(v))}`, NTC: `${v} °C, ${D.fmt('R', Z.ntcOhms(v))}`, MIC: v ? Math.round(v * 30) + ' mV' : 'Silent', BAT: (+v).toFixed(1) + ' V' })[p.type];
  const toCtl = (p, x) => (p.type === 'POT' || p.type === 'MIC' ? x / 100 : p.type === 'LDR' ? Math.pow(10, x / 100 * 3) : +x), fromCtl = (p, v) => (p.type === 'POT' || p.type === 'MIC' ? v * 100 : p.type === 'LDR' ? Math.log10(v) / 3 * 100 : v);
  /* Makes the buttons and sliders in the panel work. */
  function controls(b, stage) {
    const part = id => b.l.parts.find(p => p.id === id), latch = $('#latch');
    let down = null;
    const press = (id, on) => { b.set(id, on ? 1 : 0); $$(`[data-hold="${id}"]`).forEach(x => x.classList.toggle('down', on)); };
    const hold = id => { if (latch && latch.checked) press(id, !b.ctl[id]); else { press(id, true); down = id; } };
    const release = () => { if (down && !(latch && latch.checked)) press(down, false); down = null; };
    if (latch) latch.onchange = () => { if (!latch.checked) b.l.parts.forEach(p => b.ctl[p.id] === 1 && HOLD.includes(p.type) && press(p.id, false)); };
    $$('[data-hold]').forEach(x => {
      x.onpointerdown = e => { e.preventDefault(); x.focus(); hold(x.dataset.hold); };
      x.onkeydown = e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); hold(x.dataset.hold); } };
      x.onkeyup = e => { if (e.key === ' ' || e.key === 'Enter') release(); };
      x.onblur = release; x.oncontextmenu = e => e.preventDefault();
    });
    function slider(p, v) {
      b.set(p.id, v); const o = $('#o-' + p.id); if (o) o.textContent = word(p, v);
      if (p.type === 'LDR') stage.style.setProperty('--dark', clamp(70 - Math.log10(v) * 30, 0, 70) + '%');
    }
    $$('[data-c]').forEach(x => { const p = part(x.dataset.c); x.oninput = () => slider(p, toCtl(p, +x.value)); slider(p, b.ctl[p.id] === undefined ? toCtl(p, +x.value) : b.ctl[p.id]); });
    function setCtl(c) {
      for (const id in c) {
        const p = part(id);
        if (HOLD.includes(p.type)) { if (latch) latch.checked = !!c[id]; press(id, !!c[id]); } else { slider(p, c[id]); const x = $('#c-' + id); if (x) x.value = fromCtl(p, c[id]); }
      }
    }
    return { press, hold, release, setCtl };
  }
  function probeSvg(b) {
    const one = (h, c, d) => { const q = Z.hole(h), u = q.y < 100 ? 1 : -1; return `<g pointer-events="none" stroke-linecap="round"><path d="M${q.x} ${q.y}l${10 * d} ${14 * u}" stroke="#8f9a9f" stroke-width="4.5"/><path d="M${q.x + 10 * d} ${q.y + 14 * u}l${30 * d} ${42 * u}" stroke="#0006" stroke-width="14"/><path d="M${q.x + 10 * d} ${q.y + 14 * u}l${30 * d} ${42 * u}" stroke="${c}" stroke-width="11"/></g>`; };
    return one(b.black, '#22292c', 1) + one(b.probe, '#e0302a', 1);
  }
  /* The hole closest to where the board was pressed. */
  function nearest(svg, e) {
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    let best = null, d = 400;
    for (const r in Z.ROW_Y) { const c = clamp(Math.round((q.x - Z.X0) / Z.P), 1, Z.COLS), k = (Z.X0 + c * Z.P - q.x) ** 2 + (Z.ROW_Y[r] - q.y) ** 2; if (k < d) { d = k; best = r + c; } }
    return best;
  }
  function showMeter(b) {
    // A DC meter shows the average. Fast waves need a steadier one than slow circuits do.
    const v = b.meter, at = b.probe + b.black, fresh = live.at !== at || !Number.isFinite(live.avg);
    live.at = at;
    live.avg = fresh || (b.l.rate >= 1 && Math.abs(v - live.avg) > 1.5) ? v : live.avg + (v - live.avg) * (b.l.rate < 1 ? 0.06 : 0.25);
    live.volt.textContent = Number.isFinite(live.avg) ? (Math.abs(live.avg) < 0.005 ? 0 : live.avg).toFixed(2) : '– –';
  }
  /* Current and voltage of the selected part. */
  function showNow(b, id) {
    const now = $('#now'), p = id && b.byId.get(id); if (!now) return;
    const amp = i => (Math.abs(i) < 1e-6 ? '0 mA' : Math.abs(i) < 1e-4 ? (i * 1e6).toFixed(1) + ' µA' : (i * 1e3).toFixed(Math.abs(i) < 0.01 ? 2 : 1) + ' mA');
    now.textContent = !p ? '' : p.n.length === 2 ? `${Math.abs(b.c.v[p.n[0]] - b.c.v[p.n[1]]).toFixed(2)} V across it, ${amp(Math.abs(p.a[0]))} through it` : p.type === 'NPN' ? `Base ${amp(p.a[1])}, collector ${amp(p.a[2])}` : p.type === 'SW' ? (p.on ? 'Closed' : 'Open') : '';
  }
  function soundButton(box, loud) {
    box.innerHTML = loud ? '<button class="btn wide" id="snd"></button>' : ''; if (!loud) return;
    const x = $('#snd'), show = () => { x.textContent = audio.on ? 'Turn sound off' : 'Turn sound on'; x.setAttribute('aria-pressed', audio.on); };
    x.onclick = () => { sound(!audio.on); show(); }; show();
  }
  function showNotes(b) {
    const w = [...b.notes.values()].map(t => `<p>${t}</p>`).join('');
    if (w !== live.shown) { live.shown = w; live.warn.innerHTML = w; }
  }

  // --- a project page ----------------------------------------------------------------------------------
  const { R: KIT_R, C: KIT_C, CC: KIT_CC, POT: KIT_P } = Z.KIT;

  function solderSteps(l) {
    const [a, b] = D.span(l), n = b - a + 1, g = (t, ps, x) => ps.length ? [{ t, x, hi: ps.map(p => p.id), side: 'top', list: ps.filter(p => p.type !== 'W').map(p => D.describe(p, saved.npn, l.names)) }] : [];
    const of = (...t) => l.parts.filter(p => t.includes(p.type));
    return [
      { t: 'Prepare the board', x: `Use plain perfboard with at least ${n} × 18 holes. ${n <= 24 ? 'A 5 × 7 cm board fits.' : 'A 7 × 9 cm board fits.'} Every part goes in the same position as on the breadboard, so build that first and copy it. Mark column ${a} and row j with a pen.`, side: 'top' },
      ...g('Wires', of('W'), 'Lowest parts first. Strip 3 mm at each end, push it through, bend the end flat and solder it.'),
      ...g('Resistors and diodes', of('R', 'D'), 'Bend the legs to fit, push the part down to the board and spread the legs so it cannot fall out.'),
      ...g('Chip sockets', of('NE555', 'CD4017', 'LM358'), 'Solder a socket, not the chip. Tack two opposite corners, check that it sits flat, then do the rest.'),
      ...g('Small parts', of('CC', 'LDR', 'NTC', 'SW', 'TOUCH'), 'Solder one leg, straighten the part, then solder the others.'),
      ...g('Transistors and regulators', of('NPN', 'NMOS', 'REG5'), 'Leave 5 mm of leg above the board. Three seconds per leg at most.'),
      ...g('LEDs and tall parts', of('LED', 'C', 'POT', 'BUZ', 'MIC'), 'Check + and − before you solder. These are hard to remove later.'),
      { t: 'Join the pads underneath', x: `Turn the board over. The silver lines replace the metal strips inside the breadboard: ${D.traces(l).length} of them. Lay bare wire or a cut-off resistor leg along each line and solder it at every joint. Nothing may cross.`, side: 'under' },
      ...g('Wires that leave the board', l.parts.filter(p => ['SPK', 'MOTOR', 'LOOP', 'BAT'].includes(p.type)), 'Use flexible wire. Tie a knot or add a drop of hot glue so that pulling the wire does not pull on the joint. Leave the battery unplugged.'),
      { t: 'Check before power', x: 'Set the multimeter to continuity (the beeper). Between the + bus and the − bus it must not beep steadily. Check each silver line from end to end: it should beep. Look for solder bridges between neighbours. Then fit the chips and connect the battery.', side: 'under' }
    ];
  }

  /* test: { title, text, fault, answer } turns the page into one question of the final test. */
  function project(l, test) {
    const b = new Bench(l), L = Z.LESSONS, prev = L[l.no - 2], next = L[l.no], steps = solderSteps(l);
    const exp = Z.EXPECTED[l.id] || [], reads = saved.read[l.id] || (saved.read[l.id] = []);
    const S = { tab: 'bb', stepping: false, step: clamp(saved.step[l.id] || 0, 0, l.parts.length - 1), sstep: clamp(saved.solder[l.id] || 0, 0, steps.length - 1), side: null, arm: null, sel: null };
    const loud = l.parts.some(p => p.type === 'SPK' || p.type === 'BUZ');
    const red0 = b.holeOf(l.measure[0].red), black0 = 'B-3';
    b.probe = red0; b.black = l.parts.some(p => p.at.includes(black0)) ? 'B-4' : black0;

    const T = test || null, P = prove, rows = controlRows(l, b);

    view.innerHTML = `
      <section class="band mat bench"><div class="wrap">
        <header class="title"><div><h1>${T ? T.title : l.title}</h1><p>${T ? T.text : l.goal}</p></div>${T ? '</header>' : `
          <nav aria-label="Other projects">${prev ? `<a href="#${prev.id}">Previous: ${prev.title}</a>` : ''}${next ? `<a href="#${next.id}">Next: ${next.title}</a>` : ''}</nav></header>`}
        <div class="work">
          <div class="left">
            <div class="tabs" role="tablist" aria-label="Views">${[['bb', 'Breadboard'], ['sch', 'Schematic'], ['pb', 'Solder it']].slice(0, T ? 2 : 3).map(([k, t]) => `<button role="tab" id="tab-${k}" data-tab="${k}">${t}</button>`).join('')}</div>
            <div class="steps" id="steps"></div>
            <div class="stage" id="stage"></div>
          </div>
          <aside class="panel" id="panel">
            <div id="warn" role="status" aria-live="polite"></div>
            ${rows}
            <div id="sndbox" ${loud ? '' : 'hidden'}></div>
            <section class="meter"><h2>Multimeter</h2><div class="lcd"><output id="volt">0.00</output><span>V ⎓</span></div>
              <div class="row"><button data-arm="red" aria-pressed="false"><i class="red"></i><span id="p-red"></span></button><button data-arm="black" aria-pressed="false"><i></i><span id="p-black"></span></button></div><p class="small" id="armsay">Press a probe, then a hole on the board.</p></section>
            ${l.scope.length ? `<section><h2>Graph</h2><canvas id="scope" role="img" aria-label="Voltage over time"></canvas><p class="legend">${l.scope.map((s, k) => `<span class="ch${k + 1}">${s.name}</span>`).join('')}<span class="chp" id="chp">Red probe</span></p>${l.rate < 1 ? `<p class="small">Slowed down ${Math.round(1 / l.rate)} times so that you can follow it.</p>` : ''}</section>` : ''}
            <section id="insp"></section>
          </aside>
        </div></div></section>

      ${T ? '' : `<section class="band"><div class="wrap two">
        <div><h2>How it works</h2>${l.how.map(t => `<p>${t}</p>`).join('')}
          <h2>The numbers</h2><dl class="sums">${l.sums.map(([a, c]) => `<div><dt>${a}</dt><dd>${c}</dd></div>`).join('')}</dl></div>
        <div><h2>What you need</h2><ul class="need">${needs(l).map(x => { const [a, c] = SHOP[x.p.type](x.p); return `<li class="${saved.have[x.k] ? 'got' : ''}"><b>${x.n} ×</b> ${a}<span>${x.ids.join(', ')}. ${c}</span></li>`; }).join('')}<li><b>${l.parts.filter(p => p.type === 'W').length} ×</b> Jumper wires<span>Plus a breadboard with at least 30 columns</span></li></ul></div>
      </div></section>

      <section class="band tint"><div class="wrap"><h2>Check yours with a multimeter</h2>
        <p>Set the meter to DC volts, 20 V range. Type in what you measure on your real circuit.</p>
        <div class="reads">${l.measure.map((m, k) => `<div class="read"><div><h3>${m.label}</h3><p>Red probe on ${D.spot(b.holeOf(m.red))}, black probe on ${D.spot(b.holeOf(m.black))}</p></div><p class="exp">${(exp[k] || 0).toFixed(2)} V<span>in the simulator</span></p>
          <label for="m-${k}">Yours<input id="m-${k}" data-m="${k}" inputmode="decimal" autocomplete="off" value="${esc(reads[k] === undefined ? '' : reads[k])}"></label><p class="verdict" id="v-${k}"></p><button class="btn" data-show="${k}">Show me</button></div>`).join('')}</div></div></section>

      <section class="band"><div class="wrap two">
        <div><h2>Try this</h2><p>Change the circuit and watch what happens. Nothing here can break for real.</p><div class="tries">${l.tries.map((t, k) => `<div><button class="btn" data-try="${k}" aria-pressed="false">${t.name}</button><p hidden>${t.say}</p></div>`).join('')}</div></div>
        <div><h2>If yours does not work</h2>${l.trouble.map(([a, c]) => `<details><summary>${a}</summary><p>${c}</p></details>`).join('')}<p class="small">More help in the <a href="#bench">Bench guide</a>.</p></div>
      </div></section>

      ${P.checksHtml(l)}

      <section class="band mat end"><div class="wrap"><div><h2>${saved.done[l.id] ? 'Built. Well done.' : 'Finished building?'}</h2><p>${l.solder}</p></div>
        <p class="row"><button class="btn main" id="done">${saved.done[l.id] ? 'Mark as not built' : 'Mark as built'}</button>${next ? `<a class="btn ghost" href="#${next.id}">Next: ${next.title}</a>` : '<a class="btn ghost" href="#mastery">Prove your mastery</a>'}</p></div></section>`}`;

    const stage = $('#stage'), cv = $('#scope');
    live = { b, cv, svg: null, volt: $('#volt'), warn: $('#warn'), ui: refresh };

    // ---- stage
    function draw() {
      const o = { mods: S.fault && S.tab === 'bb' && S.fault.x !== 'gone' ? { [S.fault.id]: { value: S.fault.x } } : b.mods, npn: saved.npn }, keep = stage.scrollLeft;
      if (S.tab === 'bb') { if (S.stepping) { o.upto = S.step + 1; o.hi = l.parts[S.step].id; } stage.innerHTML = D.breadboard(l, o); }
      else if (S.tab === 'sch') stage.innerHTML = D.schematic(l, o);
      else { const s = steps[S.sstep]; stage.innerHTML = D.solderboard(l, { npn: saved.npn, hi: s.hi, side: S.side || s.side }); }
      stage.className = 'stage ' + S.tab; stage.scrollLeft = keep;
      const ring = S.tab === 'bb' && S.stepping && stage.scrollWidth > stage.clientWidth && $$('.ring', stage);
      if (ring && ring.length) { const x = ring.map(r => r.getBoundingClientRect()), c = (Math.min(...x.map(r => r.left)) + Math.max(...x.map(r => r.right))) / 2, s = stage.getBoundingClientRect(); stage.scrollLeft += c - s.left - s.width / 2; }
      live.svg = S.tab === 'pb' ? null : $('svg', stage);
      for (const t of $$('[data-tab]')) { const on = t.dataset.tab === S.tab; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; }
      b.upto = S.tab === 'bb' && S.stepping ? S.step + 1 : Infinity;
      $('#panel').classList.toggle('dim', S.tab === 'pb');
      stepbar(); probes(); mark();
    }
    function change() { b.rebuild(); draw(); inspect(); }

    function stepbar() {
      const box = $('#steps'), F = S.fault;
      if (F && S.tab !== 'pb') {
        const two = F.said ? `<button class="btn main" data-go="again">Hide another fault</button><button class="btn" data-go="end">Back to the circuit</button>` : `<button class="btn" data-go="end">${T ? 'Skip this one' : 'Give up'}</button>`;
        box.innerHTML = `<p role="status">${F.said || (F.note || '') + (S.tab === 'sch' ? 'This is the plan: how the circuit should be. Measure on the breadboard.' : `One part is broken or has the wrong value. Measure voltages and try the controls. When you know which part it is, press it and say so.${T ? '' : ' The voltages of a healthy circuit are under “Check yours with a multimeter”.'}`)}</p><div class="row">${two}</div>`;
        return;
      }
      if (S.tab === 'sch') { box.innerHTML = '<p>Red wires are near the battery’s + voltage, blue wires are near 0 V. The moving dots are current. Press a probe and then a wire to measure.</p>'; return; }
      if (S.tab === 'bb' && !S.stepping) { box.innerHTML = '<p>This is the finished circuit. Press any part to measure it, change its value or turn it around.</p><button class="btn main" data-go="start">Build it step by step</button>'; return; }
      const pb = S.tab === 'pb', list = pb ? steps : l.parts, k = pb ? S.sstep : S.step;
      const [t, x] = pb ? [steps[k].t, steps[k].x] : D.describe(l.parts[k], saved.npn, l.names);
      box.innerHTML = `<div class="bar" style="--p:${(k + 1) / list.length}"></div><div class="say"><h2>${t}</h2><p>${x}</p>${pb && steps[k].list && steps[k].list.length ? `<ul>${steps[k].list.map(([a, c]) => `<li><b>${a}.</b> ${c}</li>`).join('')}</ul>` : ''}</div>
        <div class="row"><button class="btn" data-go="back" ${k ? '' : 'disabled'}>Back</button><span>${k + 1} of ${list.length}</span><button class="btn main" data-go="next">${k < list.length - 1 ? 'Next' : pb ? 'Start again' : 'Show finished circuit'}</button>
        ${pb ? `<button class="btn" data-go="flip">${(S.side || steps[k].side) === 'under' ? 'See the top' : 'See the underside'}</button>` : '<button class="btn" data-go="all">Leave the steps</button>'}</div>`;
    }
    $('#steps').onclick = e => {
      const g = e.target.closest('[data-go]'); if (!g) return;
      const a = g.dataset.go, pb = S.tab === 'pb';
      if (a === 'end') { if (T) T.answer(false, ''); else if (S.fault.said) endFault(); else { S.fault.said = 'The answer: ' + P.faultSays(l, [S.fault.id, S.fault.x]); stepbar(); inspect(); } return; }
      if (a === 'again') { startFault(); return; }
      if (a === 'flip') S.side = (S.side || steps[S.sstep].side) === 'under' ? 'top' : 'under';
      else if (pb) { S.side = null; S.sstep = a === 'back' ? S.sstep - 1 : (S.sstep + 1) % steps.length; saved.solder[l.id] = S.sstep; }
      else if (a === 'start') { S.stepping = true; if (S.step >= l.parts.length - 1) S.step = 0; }
      else if (a === 'all') S.stepping = false;
      else if (a === 'back') S.step--;
      else if (S.step < l.parts.length - 1) S.step++;
      else S.stepping = false;
      saved.step[l.id] = S.step; save();
      S.sel = null; draw(); b.rebuild(); inspect();
      const f = $(`#steps [data-go="${a}"]`) || $('#steps .main'); if (f && !f.disabled) f.focus({ preventScroll: true });
    };

    // ---- a hidden fault
    function startFault(f) {
      const [id, x] = f || P.faultFor(l, S.fault && [S.fault.id]);
      S.fault = { id, x, left: T ? 1 : 2 }; S.sel = null; S.stepping = false; S.tab = 'bb'; b.mods = {}; b.upto = Infinity;
      b.hidden = { [id]: x === 'gone' ? { gone: true } : { value: x } };
      setCtl(atRest()); change();
      if (!T) $('.bench').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    }
    function endFault() { S.fault = null; b.hidden = null; S.sel = null; setCtl(atRest()); change(); }
    function accuse(p) {
      const F = S.fault, ok = p.id === F.id;
      if (T) { T.answer(ok, p.type === 'W' ? `the wire from ${p.at[0]} to ${p.at[1]}` : p.id); return; }
      if (ok) { F.said = 'Found it. ' + P.faultSays(l, [F.id, F.x]); P.passed(l, 'fault'); } else if (--F.left) F.note = `${p.type === 'W' ? 'That wire' : p.id} is fine. You have one more try. `; else F.said = `${p.type === 'W' ? 'That wire' : p.id} is fine too. ${P.faultSays(l, [F.id, F.x])}`;
      S.sel = null; stepbar(); inspect(); mark();
      $('#steps').scrollIntoView({ block: 'nearest' });
    }
    // everything as it was when the page opened
    const atRest = () => { const c = { ...l.ctl }; for (const p of l.parts) if (HOLD.includes(p.type)) c[p.id] = 0; return c; };

    // ---- probes
    function probes() {
      $('#p-red').textContent = D.spot(b.probe).replace(', column ', ' '); $('#p-black').textContent = D.spot(b.black).replace(', column ', ' ');
      for (const a of $$('[data-arm]')) a.setAttribute('aria-pressed', S.arm === a.dataset.arm);
      stage.classList.toggle('aim', !!S.arm);
      $('#armsay').textContent = S.arm ? `Now press a ${S.tab === 'sch' ? 'wire' : 'hole'} for the ${S.arm} probe.` : 'Press a probe, then a hole on the board.';
      const svg = $('svg', stage);
      if (S.tab === 'bb') {
        $('.probes', svg).innerHTML = probeSvg(b);
        $('.probes', svg).setAttribute('opacity', S.stepping && !S.arm ? 0.3 : 1);
      } else if (S.tab === 'sch' && !S.fault) {
        $$('.pmark', svg).forEach(x => x.remove());
        for (const [h, c] of [[b.black, '#22292c'], [b.probe, '#e0302a']]) {
          const n = b.netOf(h), p = b.sn.pins.find(q => n >= 0 && b.netOf(l.parts.find(x => x.id === q.id).at[q.pin]) === n); if (!p) continue;
          const [x, y] = b.sn.pts.get(p.at);
          svg.insertAdjacentHTML('beforeend', `<circle class="pmark" cx="${x * D.U}" cy="${y * D.U}" r="8" fill="${c}" stroke="#fff" stroke-width="2"/>`);
        }
      }
    }
    $$('[data-arm]').forEach(a => { a.onclick = () => { S.arm = S.arm === a.dataset.arm ? null : a.dataset.arm; if (S.fault && S.tab === 'sch') { S.tab = 'bb'; draw(); } probes(); if (S.arm && (stage.getBoundingClientRect().top < 60 || stage.getBoundingClientRect().top > innerHeight - 200)) stage.scrollIntoView({ block: 'center' }); }; });
    const place = h => { if (S.arm === 'red') { b.probe = h; b.showProbe = true; $('#chp') && $('#chp').classList.add('on'); } else b.black = h; S.arm = null; probes(); };
    function aim(e) {
      const svg = $('svg', stage), m = svg.getScreenCTM().inverse(), q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
      if (S.tab === 'bb') {
        const best = nearest(svg, e);
        if (best) place(best);
      } else if (S.tab === 'sch') {
        let best = -1, d = 500;
        b.sn.edges.forEach((g, k) => {
          const a = b.sn.pts.get(g.a), c = b.sn.pts.get(g.b), dx = c[0] - a[0], dy = c[1] - a[1], t = clamp(((q.x / D.U - a[0]) * dx + (q.y / D.U - a[1]) * dy) / (dx * dx + dy * dy), 0, 1);
          const k2 = ((a[0] + t * dx) * D.U - q.x) ** 2 + ((a[1] + t * dy) * D.U - q.y) ** 2; if (k2 < d) { d = k2; best = k; }
        });
        if (best < 0) return;
        const n = b.edgeNode[best], p = b.sn.pins.find(x => b.netOf(l.parts.find(y => y.id === x.id).at[x.pin]) === n); if (p) place(l.parts.find(y => y.id === p.id).at[p.pin]);
      }
    }

    // ---- pressing parts
    const { press, hold, release, setCtl } = controls(b, stage);
    live.release = release;
    stage.onpointerdown = e => {
      if (S.arm) { e.preventDefault(); aim(e); return; }
      const g = e.target.closest('.part, .sym'); if (!g || S.tab === 'pb') return;
      const p = l.parts.find(x => x.id === g.dataset.p);
      if (HOLD.includes(p.type)) { e.preventDefault(); hold(p.id); }
    };
    stage.onclick = e => { const g = e.target.closest('.part, .sym'); if (!g || S.tab === 'pb') return; S.sel = g.dataset.p; inspect(); mark(); };
    stage.onkeydown = e => { const g = e.target.closest('.part'); if (!g || (e.key !== 'Enter' && e.key !== ' ')) return; e.preventDefault(); const p = l.parts.find(x => x.id === g.dataset.p); if (HOLD.includes(p.type)) { if (!e.repeat) hold(p.id); } else { S.sel = p.id; inspect(); mark(); } };
    stage.onkeyup = release;

    // ---- selected part
    function inspect() {
      const box = $('#insp'), p = l.parts.find(x => x.id === S.sel);
      if (!p || (S.fault && S.fault.said)) { box.innerHTML = ''; return; }
      if (S.fault) {
        const [t, x] = D.describe(p, saved.npn, l.names);
        box.innerHTML = `<h2>${t}</h2><p class="small">In the plan: ${x}</p><p class="row"><button class="btn main wide">This is the faulty part</button></p>`;
        box.onclick = e => { if (e.target.closest('button')) { box.onclick = null; accuse(p); } };
        return;
      }
      const m = b.mods[p.id] || {}, list = { R: KIT_R, C: KIT_C, CC: KIT_CC, POT: KIT_P }[p.type], v = m.value === undefined ? p.value : m.value;
      const opts = list && [...new Set([...list, p.value, v])].sort((a, c) => a - c);
      const [t, x] = D.describe(p, saved.npn, l.names);
      box.innerHTML = `<h2>${p.type === 'W' ? t : `${p.id}, ${D.NAME[p.type]}`}</h2><p class="small">${x}</p><p class="now" id="now"></p>
        ${opts ? `<label class="pick" for="pv">Value<select id="pv">${opts.map(o => `<option value="${o}" ${o === v ? 'selected' : ''}>${D.fmt(p.type, o)}${o === p.value ? ' (planned)' : ''}</option>`).join('')}</select></label>` : ''}
        <div class="row">${m.dead ? '<button class="btn main" data-do="new">Replace it</button>' : ''}${Z.PARTS[p.type].flip ? `<button class="btn" data-do="flip">${m.flip ? 'Turn it back' : 'Turn it around'}</button>` : ''}<button class="btn" data-do="gone">${m.gone ? 'Put it back' : 'Take it out'}</button></div>`;
      if (opts) $('#pv').onchange = e => { b.mods[p.id] = { ...m, value: +e.target.value }; change(); };
      box.onclick = e => {
        const d = e.target.closest('[data-do]'); if (!d) return;
        const q = { ...b.mods[p.id] };
        if (d.dataset.do === 'new') { delete q.dead; delete q.mA; } else q[d.dataset.do] = !q[d.dataset.do];
        b.mods[p.id] = q; change();
      };
    }
    function mark() { $$('.part, .sym', stage).forEach(g => g.classList.toggle('sel', g.dataset.p === S.sel)); }

    // ---- experiments
    $$('[data-try]').forEach(x => {
      x.onclick = () => {
        const t = l.tries[+x.dataset.try], on = x.getAttribute('aria-pressed') !== 'true';
        $$('[data-try]').forEach(y => { y.setAttribute('aria-pressed', 'false'); y.nextElementSibling.hidden = true; y.textContent = l.tries[+y.dataset.try].name; });
        if (S.fault) endFault();
        b.mods = {}; S.stepping = false;
        if (S.tab === 'pb') S.tab = 'bb';
        if (on) { for (const id in t.set) b.mods[id] = { ...t.set[id] }; x.setAttribute('aria-pressed', 'true'); x.nextElementSibling.hidden = false; x.textContent = 'Undo: ' + t.name; setCtl(t.ctl || {}); } else { const c = { ...l.ctl }; for (const id in t.ctl || {}) if (c[id] === undefined) c[id] = 0; setCtl(c); }
        b.upto = Infinity; change();
        if (on) $('.bench').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
      };
    });

    // ---- measuring the real circuit
    function verdict(k) {
      const raw = String(reads[k] === undefined ? '' : reads[k]).trim().replace(',', '.'), v = parseFloat(raw), e = exp[k], o = $('#v-' + k);
      o.className = 'verdict';
      if (!raw) { o.textContent = ''; return; }
      if (!Number.isFinite(v)) { o.textContent = 'Type a number, for example 2.05'; return; }
      const near = Math.abs(v - e) <= Math.max(0.3, Math.abs(e) * 0.15);
      o.classList.add(near ? 'ok' : 'off');
      o.textContent = near ? 'Matches. Small differences are normal.' : Math.abs(v + e) <= Math.max(0.3, e * 0.15) ? 'Right size but negative: swap the two probes.' : Math.abs(v) < 0.1 ? 'No voltage here. Look for a break or a missing connection.' : Math.abs(v) > 50 ? 'The meter may be on the millivolt range.' : 'Different. Check the parts around these two points.';
    }
    $$('[data-m]').forEach(x => { const k = +x.dataset.m; x.oninput = () => { reads[k] = x.value; save(); verdict(k); }; verdict(k); });
    $$('[data-show]').forEach(x => {
      x.onclick = () => {
        const m = l.measure[+x.dataset.show]; S.tab = 'bb'; S.stepping = false; b.upto = Infinity; b.mods = {};
        b.probe = b.holeOf(m.red); b.black = b.holeOf(m.black); setCtl(m.when || {}); change();
        $('.bench').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
      };
    });

    // ---- the rest
    $('.tabs').onclick = e => { const t = e.target.closest('[data-tab]'); if (t) { S.tab = t.dataset.tab; S.arm = null; draw(); b.rebuild(); } };
    $('.tabs').onkeydown = e => { const o = ['bb', 'sch', 'pb'], d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { S.tab = o[(o.indexOf(S.tab) + d + 3) % 3]; S.arm = null; draw(); b.rebuild(); $('#tab-' + S.tab).focus(); } };
    soundButton($('#sndbox'), loud);
    if (!T) P.checks(l, { fault: () => startFault(), mods: () => (S.fault ? null : b.mods) });
    if (!T) $('#done').onclick = () => { if (saved.done[l.id]) delete saved.done[l.id]; else saved.done[l.id] = 1; save(); const y = scrollY; project(l); scrollTo(0, y); };

    function refresh() {
      if (b.changed) { b.changed = false; change(); }
      if (S.tab !== 'pb') showMeter(b);
      showNotes(b);
      if (!S.fault) showNow(b, S.sel);
    }
    draw(); inspect();
    if (T) startFault(T.fault);
  }

  // --- static pages: soldering, bench guide, parts -----------------------------------------------------------
  function page(id) { view.innerHTML = ''; view.append($('#t-' + id).content.cloneNode(true)); }

  function soldering() {
    page('soldering');
    const s = { p: 25, l: 25, a: 0, c: 0, hot: 0, iron: false, feed: false, max: 25, done: false };
    const say = $('#jsay'), iron = $('#j-iron'), feed = $('#j-feed'), svg = $('#joint');
    const reset = () => { Object.assign(s, { p: 25, l: 25, a: 0, c: 0, hot: 0, iron: false, feed: false, max: 25, done: false }); iron.textContent = 'Touch the iron to the joint'; iron.setAttribute('aria-pressed', 'false'); say.className = ''; say.textContent = 'Put the iron on both the pad and the leg, wait about two seconds, then feed solder.'; };
    iron.onclick = () => { if (s.done) reset(); s.iron = !s.iron; iron.textContent = s.iron ? 'Lift the iron' : 'Touch the iron to the joint'; iron.setAttribute('aria-pressed', s.iron); };
    const down = e => { e.preventDefault(); if (!s.done) s.feed = true; feed.classList.add('down'); }, up = () => { s.feed = false; feed.classList.remove('down'); };
    feed.onpointerdown = down; feed.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') down(e); }; feed.onkeyup = up; feed.onblur = up; feed.oncontextmenu = e => e.preventDefault();
    $('#j-again').onclick = reset;
    const judge = () => {
      const t = s.a + s.c; if (t < 0.04) return s.max > 120 ? ['', 'The joint is hot but has no solder on it. Try again and feed some in.'] : null;
      if (s.c / t > 0.35) return ['off', 'Cold joint. The solder melted on the iron before the metal was hot, so it only sits on top. Heat first, then feed.'];
      if (s.hot > 4) return ['off', 'Overheated. After this long the pad starts to come off the board. Aim for three to four seconds in total.'];
      if (s.a < 0.42) return ['off', 'Too little. The solder does not reach all the way around the leg. Reheat and add more.'];
      if (s.a > 1.25) return ['off', 'Too much. A ball like this can hide a bad joint or touch its neighbour. Remove some with solder wick.'];
      return ['ok', 'Good joint. Shiny, shaped like a small volcano, and it covers the whole pad.'];
    };
    function step(dt) {
      const T = 335;
      s.p += ((s.iron ? T : 25) - s.p) * (s.iron ? 0.85 : 0.75) * dt; s.l += ((s.iron ? T : 25) - s.l) * (s.iron ? 0.62 : 0.75) * dt;
      s.max = Math.max(s.max, s.p);
      const wet = Math.min(s.p, s.l) > 190;
      if (s.iron && s.p > 300) s.hot += dt;
      if (s.feed && !s.done) { if (wet) s.a += 0.5 * dt; else if (s.iron) s.c += 0.4 * dt; else say.textContent = 'The joint is not hot enough to melt solder. Use the iron to heat it.'; }
      if (s.iron) say.textContent = wet ? (s.a > 0.85 ? 'That is enough. Take the solder away, then lift the iron.' : 'Hot enough. Feed the solder into the joint, not onto the iron.') : s.feed ? 'Too early: the solder is melting on the iron, not on the metal.' : 'Heating the pad and the leg…';
      if (!s.iron && !s.done && s.max > 60 && s.p < 150) { const j = judge(); if (j) { s.done = true; say.className = j[0]; say.textContent = j[1]; } }
      const hue = t => `rgb(${Math.round(190 + clamp((t - 60) / 280, 0, 1) * 50)} ${Math.round(125 - clamp((t - 60) / 280, 0, 1) * 30)} ${Math.round(70 - clamp((t - 60) / 280, 0, 1) * 35)})`;
      const a = clamp(s.a, 0, 2), w = 12 + Math.min(1, a * 1.7) * 50, h = Math.min(1, a * 1.4) * 62, bulge = clamp((a - 1) * 60, 0, 46), c = clamp(s.c, 0, 1.2);
      $('#j-pad').setAttribute('fill', hue(s.p)); $('#j-pad2').setAttribute('fill', hue(s.p));
      $('#j-fill').setAttribute('d', a > 0.01 ? `M${210 - w - bulge * 0.3} 190Q${210 - 16 - bulge * 1.5} ${184 - bulge * 0.5} ${204 - bulge * 0.3} ${190 - h - bulge * 0.4}H${216 + bulge * 0.3}Q${210 + 16 + bulge * 1.5} ${184 - bulge * 0.5} ${210 + w + bulge * 0.3} 190Z` : '');
      $('#j-fill').setAttribute('fill', s.p > 190 ? '#eef4f6' : s.c > 0.2 ? '#a5adb0' : '#cfd7da');
      $('#j-ball').setAttribute('r', c > 0.01 ? 8 + c * 24 : 0);
      $('#j-tool').setAttribute('transform', s.iron ? '' : 'translate(-46 -46)'); $('#j-wire').setAttribute('transform', s.feed ? '' : 'translate(40 -30)');
      $('#j-tp').style.setProperty('--p', clamp(s.p / 350, 0, 1)); $('#j-tl').style.setProperty('--p', clamp(s.l / 350, 0, 1));
      $('#j-np').textContent = Math.round(s.p) + ' °C'; $('#j-nl').textContent = Math.round(s.l) + ' °C';
    }
    live = { tick: step, release: up }; reset(); step(0);
    if (svg) svg.onclick = () => iron.click();
  }

  function bench() {
    page('bench');
    const sel = ['#r1', '#r2', '#r3'].map(q => $(q)), out = $('#rout'), draw = $('#rdraw');
    const names = D.BAND.map(x => x[0]);
    sel.forEach((s, k) => { s.innerHTML = names.slice(k === 2 ? 0 : 0, k === 2 ? 7 : 10).map((n, i) => `<option value="${i}">${n}</option>`).join('') + (k === 2 ? '<option value="-1">gold</option>' : ''); });
    const show = v => {
      const b = D.bands(v);
      draw.innerHTML = `<line x1="10" y1="50" x2="310" y2="50" stroke="#9ba6ab" stroke-width="7"/><rect x="60" y="20" width="200" height="60" rx="22" fill="#dcc7a2" stroke="#8d7a58" stroke-width="2"/>${b.map((q, k) => `<rect x="${[88, 120, 152, 220][k]}" y="20" width="18" height="60" fill="${q[1]}"/>`).join('')}`;
      out.textContent = D.fmt('R', v) + ', ±5 %';
    };
    const fromBands = () => { const [a, b, m] = sel.map(s => +s.value), v = (a * 10 + b) * Math.pow(10, m); if (a === 0) { out.textContent = 'The first band is never black. Turn the resistor around.'; return; } show(v); $('#rval').value = ''; };
    sel.forEach(s => { s.onchange = fromBands; });
    $('#rval').oninput = e => {
      const m = /^\s*([\d.,]+)\s*(k|m|r|Ω|ohm)?/i.exec(e.target.value); if (!m) return;
      const v = parseFloat(m[1].replace(',', '.')) * ({ k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1); if (!(v >= 1 && v <= 2.2e7)) return;
      show(v); const b = D.bands(v); sel.forEach((s, k) => { const i = names.indexOf(b[k][0]); s.value = i; });
    };
    sel[0].value = 4; sel[1].value = 7; sel[2].value = 1; fromBands();
    const npn = () => {
      $('#qdraw').innerHTML = ['EBC', 'CBE'].map((k, j) => `<g transform="translate(${90 + j * 180} 0)" opacity="${saved.npn === k ? 1 : 0.45}"><path d="M-44 20H44V92H-44Z" fill="#23282b"/><text x="0" y="62" text-anchor="middle" font-size="18" font-weight="600" fill="#fff">${D.NPNS[k]}</text>${[0, 1, 2].map(n => `<path d="M${(n - 1) * 28} 92V150" stroke="#9ba6ab" stroke-width="7"/><text x="${(n - 1) * 28}" y="172" text-anchor="middle" font-size="18" font-weight="700" fill="currentColor">${k[n]}</text>`).join('')}</g>`).join('');
      $$('[name=npn]').forEach(r => { r.checked = r.value === saved.npn; });
    };
    $$('[name=npn]').forEach(r => { r.onchange = () => { saved.npn = r.value; save(); npn(); }; });
    npn();
    const l = lesson('led');
    $('#xray').innerHTML = D.breadboard(l, { upto: 0, still: true }).replace('<g class="rings"></g>', `<g opacity=".75" stroke-linecap="round" stroke-width="10" fill="none">${[['T+', '#d8322c'], ['T-', '#2a6fc4'], ['B+', '#d8322c'], ['B-', '#2a6fc4']].map(([r, c]) => `<path d="M${Z.X0 + Z.P} ${Z.ROW_Y[r]}H${Z.X0 + 30 * Z.P}" stroke="${c}"/>`).join('')}${Array.from({ length: 30 }, (_, k) => `<path d="M${Z.X0 + (k + 1) * Z.P} 90V170M${Z.X0 + (k + 1) * Z.P} 230V310" stroke="${k % 2 ? '#0e6b73' : '#4fa3ab'}"/>`).join('')}</g>`).replace('viewBox="0 0', `viewBox="${Z.X0 - 4} 0`).replace(/(viewBox="\d+ 0 )(\d+)/, (m, a, w) => a + (w - Z.X0 + 4));
    live = null;
  }

  function parts() {
    page('parts');
    const all = new Map();
    for (const l of Z.LESSONS) for (const x of needs(l)) { const o = all.get(x.k) || { ...x, n: 0, in: [] }; o.n = Math.max(o.n, x.n); o.in.push(l); all.set(x.k, o); }
    const group = [['Resistors', ['R', 'POT']], ['Capacitors', ['C', 'CC']], ['Transistors, diodes and LEDs', ['NPN', 'NMOS', 'LED', 'D']], ['Chips', ['NE555', 'CD4017', 'LM358', 'REG5']], ['Sensors and controls', ['SW', 'LDR', 'NTC', 'MIC', 'TOUCH']], ['Sound, motion and power', ['SPK', 'BUZ', 'MOTOR', 'LOOP', 'BAT']]];
    $('#plist').innerHTML = group.map(([t, ty]) => `<section><h2>${t}</h2>${[...all.values()].filter(x => ty.includes(x.p.type)).sort((a, b) => ty.indexOf(a.p.type) - ty.indexOf(b.p.type) || (a.p.value || 0) - (b.p.value || 0)).map(x => { const [a, c] = SHOP[x.p.type](x.p); return `<label class="item" for="h-${x.k}"><input type="checkbox" id="h-${x.k}" data-k="${x.k}" ${saved.have[x.k] ? 'checked' : ''}><span><b>${x.n} × ${a}</b>${c.replace(/\.$/, '')}. Used in ${x.in.length === Z.LESSONS.length ? 'every project' : x.in.length > 4 ? x.in.length + ' projects' : x.in.map(l => `<a href="#${l.id}">${l.title}</a>`).join(', ')}.</span></label>`; }).join('')}</section>`).join('');
    const ready = () => { const r = Z.LESSONS.filter(l => !missing(l)); $('#ready').innerHTML = r.length ? `<h2>You can build ${r.length} of ${Z.LESSONS.length} now</h2><p>${r.map(l => `<a href="#${l.id}">${l.title}</a>`).join(', ')}</p>` : '<h2>Tick what you have</h2><p>The projects you can build right now will appear here.</p>'; };
    $('#plist').onchange = e => { const k = e.target.dataset.k; if (!k) return; if (e.target.checked) saved.have[k] = 1; else delete saved.have[k]; save(); ready(); };
    $('#copy').onclick = async e => {
      const t = [...all.values()].filter(x => !saved.have[x.k]).map(x => `${x.n} x ${SHOP[x.p.type](x.p).join(' - ')}`).join('\n'), btn = e.currentTarget;
      try { await navigator.clipboard.writeText(t || 'Nothing missing'); btn.textContent = 'Copied'; } catch (err) { btn.textContent = 'Copying is blocked here'; }
      setTimeout(() => { btn.textContent = 'Copy shopping list'; }, 2000);
    };
    ready(); live = null;
  }

  // --- checks, final test, blank board and mastery page live in prove.js -----------------------------------------
  const prove = Z.prove({ $, $$, esc, clamp, calm, view, saved, save, Bench, HOLD, project, controlRows, controls, probeSvg, nearest, showMeter, showNotes, showNow, soundButton,
    get live() { return live; }, run(o) { live = o; }, still() { live = null; } });

  // --- routing and the frame loop ---------------------------------------------------------------------------
  let here = null;
  function route() {
    const h = location.hash.slice(1), l = lesson(h), brief = Z.BRIEFS.find(x => x.id === h), own = h === 'own' || brief;
    const pages = { home, soldering, bench, parts, mastery: prove.mastery, test: prove.test }, to = l ? 'lesson' : own ? 'design' : h !== 'home' && Object.hasOwn(pages, h) ? h : 'home';
    if (live && live.release) live.release();
    sound(audio.on && !!(l || own)); view.onkeydown = null;
    if (to !== 'home' || here !== 'home') {
      live = null; here = to;
      if (l) project(l); else if (own) prove.design(brief); else pages[to]();
      const name = l ? l.title : brief ? brief.title : { own: 'Blank board', mastery: 'Mastery', test: 'Final test' }[h];
      document.title = name ? `${name} · Zero to Circuit` : 'Zero to Circuit';
      scrollTo(0, 0);
    }
    const el = to === 'home' && h && document.getElementById(h); if (el) el.scrollIntoView();
    $$('header.top a').forEach(a => { if (a.getAttribute('href') === '#' + (l ? '' : own || h === 'test' ? 'mastery' : h)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  }
  let last = performance.now();
  function frame(now) {
    const real = Math.min(0.1, (now - last) / 1000); last = now;
    if (live) {
      if (live.tick) live.tick(real);
      else {
        live.b.run(real); paint(live.b, live.svg, real);
        if (live.cv) plot(live.b, live.cv);
        if (live.ui) live.ui();
        play(live.b);
      }
    } else play(null);
    requestAnimationFrame(frame);
  }
  addEventListener('hashchange', route);
  for (const e of ['pointerup', 'pointercancel', 'blur']) addEventListener(e, () => live && live.release && live.release());
  route();
  requestAnimationFrame(frame);
  Z.debug = () => live;
})();
