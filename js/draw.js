/*
 * All the drawing, as SVG strings: breadboard, solder board (both sides) and schematic.
 * Parts that move or light up carry a class (glow, knob, cap...) that app.js updates.
 */
(function (root) {
  'use strict';
  const Z = root.ZTC;
  const { P, X0, ROW_Y, COLS, hole } = Z;
  const H = 400;

  // --- values and names --------------------------------------------------------
  const BAND = [
    ['black', '#1d1d1d'], ['brown', '#7a4422'], ['red', '#d2261f'], ['orange', '#ef7d1a'], ['yellow', '#f4cf1c'],
    ['green', '#2e9447'], ['blue', '#2b62c0'], ['violet', '#8a4fb8'], ['grey', '#8b9093'], ['white', '#f7f7f4']
  ];
  const GOLD = ['gold', '#c79a3c'];
  function bands(v) {
    let e = Math.floor(Math.log10(v) + 1e-9) - 1, d = Math.round(v / Math.pow(10, e));
    if (d >= 100) { d /= 10; e++; }
    const mult = e === -1 ? GOLD : BAND[e];
    return [BAND[Math.floor(d / 10)], BAND[d % 10], mult, GOLD];
  }
  const trim = x => String(+x.toPrecision(3));
  function fmt(type, v) {
    if (v === undefined) return '';
    if (type === 'R' || type === 'POT') return v >= 1e6 ? trim(v / 1e6) + ' MΩ' : v >= 1e3 ? trim(v / 1e3) + ' kΩ' : trim(v) + ' Ω';
    if (type === 'C' || type === 'CC') return v >= 1e-6 - 1e-12 ? trim(v * 1e6) + ' µF' : trim(v * 1e9) + ' nF';
    return String(v);
  }
  // the three-digit code printed on small capacitors, in picofarads
  function capCode(v) {
    const pf = Math.round(v * 1e12), e = Math.floor(Math.log10(pf) + 1e-9) - 1;
    return '' + Math.round(pf / Math.pow(10, e)) + e;
  }
  const NPNS = { EBC: '2N3904', CBE: 'BC547' };
  const WIRE = { red: '#d8322c', black: '#2a2f33', yellow: '#e9b400', blue: '#2a6fc4', green: '#2c9a55', orange: '#e8761e', white: '#f2f4f4', purple: '#7d4bb0' };
  const LEDC = { red: '#e0302a', yellow: '#f5b800', green: '#2fb357' };
  const MOUNT = { SPK: 1, MOTOR: 1, LOOP: 1, BAT: 1, TOUCH: 1 }; // wired to the board, not sitting on it

  const val = (p, m) => (m && m.value !== undefined ? m.value : p.value);
  const el = (t, a, body) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}>${body || ''}</${t}>`;
  const line = (a, b, c = '#9ba6ab', w = 3) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  const pin = q => `<circle cx="${q.x}" cy="${q.y}" r="3.2" fill="#dfe5e7" stroke="#4d565b" stroke-width="1.2"/>`;
  const text = (x, y, s, o = {}) => `<text x="${x}" y="${y}" text-anchor="${o.a || 'middle'}" font-size="${o.s || 11}" font-weight="${o.w || 600}" fill="${o.c || '#fff'}"${o.r ? ` transform="rotate(${o.r} ${x} ${y})"` : ''}${o.k ? ` class="${o.k}"` : ''}>${s}</text>`;
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;

  // --- one part, seen from above -------------------------------------------------
  const SHAPE = {
    W(p, h) {
      const [a, b] = h, m = mid(a, b), d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const k = p.bend === undefined ? Math.min(14, d * 0.07) : p.bend;
      const cx = m.x - (b.y - a.y) / d * k * 2, cy = m.y + (b.x - a.x) / d * k * 2;
      const path = `M${a.x} ${a.y}Q${cx} ${cy} ${b.x} ${b.y}`, c = WIRE[p.color] || WIRE.yellow;
      return `<path d="${path}" fill="none" stroke="#0c1315" stroke-opacity=".38" stroke-width="7.5" stroke-linecap="round"/><path d="${path}" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>` + pin(a) + pin(b);
    },
    R(p, h, m) {
      const [a, b] = h, c = mid(a, b);
      const s = bands(val(p, m)).map((q, k) => `<rect x="${[-17, -9, -1, 13][k]}" y="-7.5" width="4.5" height="15" fill="${q[1]}"/>`).join('');
      return line(a, b) + `<g transform="translate(${c.x} ${c.y}) rotate(${ang(a, b)})"><rect x="-24" y="-7.5" width="48" height="15" rx="6" fill="#dcc7a2" stroke="#8d7a58"/>${s}</g>` + pin(a) + pin(b);
    },
    D(p, h, m) {
      let [a, b] = h;
      if (m && m.flip) [a, b] = [b, a];
      const c = mid(a, b), big = p.value !== '1N4148', w = big ? 17 : 14, y = big ? 8 : 5;
      return line(a, b) + `<g transform="translate(${c.x} ${c.y}) rotate(${ang(a, b)})"><rect x="${-w}" y="${-y}" width="${2 * w}" height="${2 * y}" rx="3" fill="${big ? '#25292c' : '#d9793a'}" stroke="#3b2a1c"/><rect x="${w - 8}" y="${-y}" width="4.5" height="${2 * y}" fill="${big ? '#d8dddf' : '#1d1d1d'}"/></g>` + pin(a) + pin(b);
    },
    LED(p, h, m) {
      let [a, b] = h;
      if (m && m.flip) [a, b] = [b, a];
      const c = mid(a, b), k = LEDC[p.color], dead = m && m.dead;
      return line(a, c) + line(b, c) +
        `<g transform="translate(${c.x} ${c.y}) rotate(${ang(a, b)})"><path d="M14 -10.5A17.5 17.5 0 1 0 14 10.5Z" fill="${dead ? '#3c3a38' : k}" stroke="#0005" stroke-width="1.5"/><circle r="10.5" fill="#fff" opacity="${dead ? 0.08 : 0.28}"/></g>` +
        `<circle class="glow" cx="${c.x}" cy="${c.y}" r="62" fill="url(#g-${p.color})" opacity="0" pointer-events="none"/><circle class="core" cx="${c.x}" cy="${c.y}" r="12" fill="#fffdf0" opacity="0" pointer-events="none"/>` +
        pin(a) + pin(b) + text(a.x + (a.x < b.x ? -13 : 13), a.y + 5, '+', { c: '#b3201b', s: 15, w: 700, k: 'mark' }) +
        (dead ? `<path d="M${c.x - 9} ${c.y - 9}l18 18m0 -18l-18 18" stroke="#fff" stroke-width="3"/>` : '');
    },
    C(p, h, m) {
      let [a, b] = h;
      if (m && m.flip) [a, b] = [b, a];
      const c = mid(a, b), v = val(p, m), r = v < 47e-6 ? 18 : v < 300e-6 ? 25 : 31, t = ang(a, b) * Math.PI / 180;
      const s = Math.sin(0.62), q = Math.cos(0.62);
      return line(a, b) + `<g transform="translate(${c.x} ${c.y}) rotate(${ang(a, b)})"><circle r="${r}" fill="#22406b" stroke="#12233d" stroke-width="1.5"/><path d="M${r * q} ${-r * s}A${r} ${r} 0 0 1 ${r * q} ${r * s}L${(r - 7) * q} ${(r - 7) * s}A${r - 7} ${r - 7} 0 0 0 ${(r - 7) * q} ${-(r - 7) * s}Z" fill="#dfe7ee"/><circle r="${r - 6}" fill="#c3ccd1"/><path d="M${-r * 0.45} 0H${r * 0.45}M0 ${-r * 0.45}V${r * 0.45}" stroke="#8c979d" stroke-width="1.5"/></g>` +
        pin(a) + pin(b) + text(c.x + Math.cos(t) * (r + 8), c.y + Math.sin(t) * (r + 8) + 5, '−', { c: '#1d3a63', s: 16, w: 700, k: 'mark' });
    },
    CC(p, h, m) {
      const [a, b] = h, c = mid(a, b);
      return line(a, b) + `<g transform="translate(${c.x} ${c.y}) rotate(${ang(a, b)})"><ellipse rx="18" ry="8" fill="#d89a3e" stroke="#8d5f1d"/></g>` + text(c.x, c.y + 3.5, capCode(val(p, m)), { c: '#3a2508', s: 10 }) + pin(a) + pin(b);
    },
    NPN(p, h, m, o) {
      const c = h[1], f = !!(m && m.flip) !== !!p.turned, up = (o.npn === 'CBE') !== f, ids = f ? 'CBE' : 'EBC';   // turned: placed the other way on the blank board
      return h.map(pin).join('') + `<g transform="translate(${c.x} ${c.y}) rotate(${up ? 180 : 0})"><path d="M-16.5 11L16.5 11A19.8 19.8 0 1 0 -16.5 11Z" fill="#23282b" stroke="#0a0d0e"/><path d="M-16.5 11H16.5" stroke="#727c81" stroke-width="2.5"/></g>` +
        [0, 1, 2].map(k => text(c.x + (k - 1) * 12, c.y + (up ? -1 : 8), ids[k], { s: 10.5, c: '#ffe9a6' })).join('') + text(c.x, c.y + (up ? 12 : -5), p.id, { s: 10 });
    },
    NMOS: (p, h, m) => to220(p, h, m, 'GDS'),
    REG5: (p, h, m) => to220(p, h, m, 'IGO'),
    SW(p, h, m, o) {
      const x = h[0].x - 9, w = h[2].x - h[0].x + 18, y = h[1].y - 6, t = h[0].y - h[1].y + 12, cx = x + w / 2, cy = y + t / 2;
      const key = o.names && o.names[p.id], lg = key && key.length === 1;
      return h.map(q => `<rect x="${q.x - 3}" y="${q.y - 9}" width="6" height="18" fill="#aab3b7"/>`).join('') +
        `<rect x="${x + 2}" y="${y + 4}" width="${w - 4}" height="${t - 8}" rx="5" fill="#343b40" stroke="#14181a"/><g class="cap"><circle cx="${cx}" cy="${cy}" r="18" fill="${lg ? '#f3f5f5' : '#d8322c'}" stroke="#0007" stroke-width="1.5"/>${lg ? text(cx, cy + 6, key, { c: '#14262b', s: 18, w: 700 }) : ''}</g>`;
    },
    POT(p, h) {
      const up = p.dir !== 'down', x = h[1].x, y = h[0].y + (up ? -40 : 40);
      return h.map(q => `<line x1="${q.x}" y1="${q.y}" x2="${q.x}" y2="${y}" stroke="#aab3b7" stroke-width="5"/>`).join('') +
        `<rect x="${x - 47}" y="${y - 32}" width="94" height="64" rx="7" fill="#2f5f9e" stroke="#16335a"/><g class="knob"><circle cx="${x}" cy="${y}" r="26" fill="#e9edee" stroke="#6b767b" stroke-width="2"/><line x1="${x}" y1="${y - 6}" x2="${x}" y2="${y - 23}" stroke="#d8322c" stroke-width="5" stroke-linecap="round"/></g>` + h.map(pin).join('');
    },
    LDR(p, h) {
      const [a, b] = h, c = mid(a, b);
      return line(a, b) + `<circle cx="${c.x}" cy="${c.y}" r="15" fill="#e7d9bd" stroke="#8d6b3a" stroke-width="2"/><path d="M${c.x - 9} ${c.y - 6}h18v4h-18v4h18v4h-18" fill="none" stroke="#a4431f" stroke-width="2"/>` + pin(a) + pin(b);
    },
    NTC(p, h) {
      const [a, b] = h, c = mid(a, b);
      return line(a, b) + `<circle cx="${c.x}" cy="${c.y}" r="9" fill="#2b3033" stroke="#0a0d0e"/><circle class="heat" cx="${c.x}" cy="${c.y}" r="24" fill="#e8461e" opacity="0" pointer-events="none"/>` + pin(a) + pin(b);
    },
    BUZ(p, h, m) {
      const [a, b] = m && m.flip ? [h[1], h[0]] : h, c = mid(a, b);
      return `<circle cx="${c.x}" cy="${c.y}" r="36" fill="#1d2225" stroke="#000"/><circle cx="${c.x}" cy="${c.y}" r="6" fill="#55606a"/>${waves(c.x, c.y, 42)}` + pin(a) + pin(b) + text(a.x, a.y - 12, '+', { s: 15 });
    },
    MIC(p, h) {
      const [a, b] = h, c = mid(a, b);
      return `<circle cx="${c.x}" cy="${c.y}" r="23" fill="#c5cdd1" stroke="#6b767b" stroke-width="2"/><circle cx="${c.x}" cy="${c.y}" r="16" fill="#1f2426"/>` + pin(a) + pin(b) + text(a.x - 10, a.y - 10, '+', { c: '#b3201b', s: 14, k: 'mark' });
    },
    NE555: (p, h) => dip(p, h), CD4017: (p, h) => dip(p, h), LM358: (p, h) => dip(p, h),
    TOUCH(p, h) {
      const c = mid(h[0], h[1]);
      const loop = q => `<path d="M${q.x} ${q.y}V${q.y - 20}a7 7 0 1 1 .1 0" fill="none" stroke="#c9793a" stroke-width="4"/>` + pin(q);
      return h.map(loop).join('') + `<g class="finger" opacity="0"><path d="M${c.x - 20} ${c.y + 74}V${c.y - 22}a20 24 0 0 1 40 0V${c.y + 74}Z" fill="#d9a07c" stroke="#a56b4b" stroke-width="2"/><path d="M${c.x - 11} ${c.y - 20}a11 13 0 0 1 22 0v8h-22Z" fill="#f0c8ae"/></g>`;
    },
    SPK(p, h) {
      const x = X0 + 31 * P + 78, y = 250;
      return lead(h[0], x - 14, y - 46, '#d8322c') + lead(h[1], x - 14, y + 46, '#2a2f33') +
        `<circle cx="${x}" cy="${y}" r="52" fill="#3a4347" stroke="#151a1c" stroke-width="2"/><circle cx="${x}" cy="${y}" r="40" fill="#222829"/><circle class="cone" cx="${x}" cy="${y}" r="17" fill="#59646a"/>` + waves(x, y, 60) + pin(h[0]) + pin(h[1]);
    },
    MOTOR(p, h) {
      const x = X0 + 31 * P + 78, y = 190;
      return lead(h[0], x - 20, y - 48, '#d8322c') + lead(h[1], x - 20, y + 48, '#2a2f33') +
        `<circle cx="${x}" cy="${y}" r="50" fill="#b9c2c6" stroke="#5f6a6f" stroke-width="3"/><g class="spin">${[0, 120, 240].map(r => `<ellipse cx="${x}" cy="${y - 34}" rx="13" ry="32" fill="#f0b400" stroke="#9a7400" transform="rotate(${r} ${x} ${y})"/>`).join('')}<circle cx="${x}" cy="${y}" r="9" fill="#4b565b"/></g>` + pin(h[0]) + pin(h[1]);
    },
    LOOP(p, h) {
      const x = X0 + 31 * P + 22;
      return lead(h[0], x + 14, 60, '#d8322c') + lead(h[1], x + 20, 330, '#2a6fc4') +
        `<path d="M${x + 14} 60h22c44 6 46 44 12 56s-34 46 6 52 50 40 22 62" fill="none" stroke="#c9793a" stroke-width="6" stroke-linecap="round"/><g class="wand"><path d="M${x + 20} 330q10 -30 40 -62" fill="none" stroke="#2a6fc4" stroke-width="9" stroke-linecap="round"/><circle cx="${x + 74}" cy="250" r="17" fill="none" stroke="#c9793a" stroke-width="5"/></g><path class="spark" opacity="0" d="M${x + 74} 210l6 14 15 -5 -9 13 13 9 -16 2 2 16 -11 -12 -12 11 3 -16 -16 -3 14 -8 -8 -14 14 7z" fill="#ffd21f" stroke="#e8761e"/>` + pin(h[0]) + pin(h[1]);
    },
    BAT(p, h, m) {
      const [a, b] = m && m.flip ? [h[1], h[0]] : h;
      const red = '#d8322c', blk = '#2a2f33';
      if (p.value < 8) {
        return lead(a, 70, 112, red) + lead(b, 70, 288, blk) + `<rect x="8" y="108" width="92" height="184" rx="8" fill="#2a2f33"/>` +
          [0, 1, 2, 3].map(k => `<rect x="${14 + k * 21}" y="118" width="17" height="164" rx="4" fill="${k % 2 ? '#d7dde0' : '#3f86c9'}"/><rect x="${19 + k * 21}" y="${k % 2 ? 282 : 113}" width="7" height="5" fill="#cfd6d9"/>`).join('') + text(54, 206, '4 × AA, 6 V', { s: 14, r: -90, c: '#0d1a1f' });
      }
      return lead(a, 34, 128, red) + lead(b, 70, 128, blk, 1) + `<rect x="12" y="146" width="80" height="140" rx="7" fill="#22282b"/><rect x="12" y="146" width="80" height="46" fill="#c98a2b"/><rect x="18" y="126" width="68" height="20" rx="5" fill="#14181a"/>` +
        text(52, 246, '9 V', { s: 26, w: 700 }) + text(30, 176, '+', { s: 22, c: '#1b1206' }) + text(74, 176, '−', { s: 22, c: '#1b1206' });
    }
  };
  function lead(h, x, y, c, under) {
    const d = under ? `M${x} ${y}C${x} 90 104 110 104 200S${h.x - 30} ${h.y} ${h.x} ${h.y}` : `M${x} ${y}C${x} ${h.y} ${(x + h.x) / 2} ${h.y} ${h.x} ${h.y}`;
    return `<path d="${d}" fill="none" stroke="#0c1315" stroke-opacity=".35" stroke-width="7"/><path d="${d}" fill="none" stroke="${c}" stroke-width="4.5"/>`;
  }
  const waves = (x, y, r) => `<g class="waves" opacity="0" fill="none" stroke="#f5b800" stroke-width="4" stroke-linecap="round">${[0, 1].map(k => `<path d="M${x - (r + k * 11) * 0.5} ${y - (r + k * 11) * 0.87}A${r + k * 11} ${r + k * 11} 0 0 1 ${x + (r + k * 11) * 0.5} ${y - (r + k * 11) * 0.87}"/>`).join('')}</g>`;
  function to220(p, h, m, ids) {
    const c = h[1], f = !!(m && m.flip) !== !!p.turned;
    const s = f ? ids.split('').reverse().join('') : ids;
    return h.map(pin).join('') + `<g transform="translate(${c.x} ${c.y}) rotate(${f ? 180 : 0})"><rect x="-39" y="-20" width="78" height="8" fill="#b9c2c6" stroke="#6b767b"/><rect x="-39" y="-12" width="78" height="27" rx="2" fill="#23282b" stroke="#0a0d0e"/></g>` +
      text(c.x, c.y + (f ? 10 : -1), p.value, { s: 11 }) + [0, 1, 2].map(k => text(c.x + (k - 1) * 20, c.y + (f ? -2 : 11), s[k], { s: 10.5, c: '#ffe9a6' })).join('');
  }
  function dip(p, h) {
    const n = h.length, a = h[0], b = h[n / 2 - 1], x = a.x - 10, w = b.x - a.x + 20;
    return h.map(q => `<rect x="${q.x - 3}" y="${q.y < 200 ? q.y - 3 : q.y - 11}" width="6" height="14" fill="#aab3b7"/>`).join('') +
      `<rect x="${x}" y="179" width="${w}" height="42" rx="3" fill="#23282b" stroke="#0a0d0e"/><path d="M${x} 193a7 7 0 0 1 0 14Z" fill="#4b565b"/><circle cx="${a.x}" cy="213" r="2.8" fill="#dfe5e7"/>` +
      text(x + w / 2 + 3, 204, p.value, { s: n > 8 ? 14 : 12 });
  }

  const ORDER = ['NE555', 'CD4017', 'LM358', 'POT', 'SW', 'W', 'R', 'D', 'CC', 'LDR', 'NTC', 'NPN', 'NMOS', 'REG5', 'LED', 'C', 'BUZ', 'MIC', 'SPK', 'MOTOR', 'LOOP', 'TOUCH', 'BAT'];
  const z = p => ORDER.indexOf(p.type);
  const NAME = { R: 'resistor', C: 'capacitor', CC: 'capacitor', LED: 'LED', D: 'diode', NPN: 'transistor', NMOS: 'MOSFET', REG5: 'regulator', SW: 'button', POT: 'knob', LDR: 'light sensor', NTC: 'temperature sensor', BUZ: 'buzzer', MIC: 'microphone', NE555: 'timer chip', CD4017: 'counter chip', LM358: 'op-amp chip', TOUCH: 'touch pads', SPK: 'speaker', MOTOR: 'motor', LOOP: 'loop and track', BAT: 'battery', W: 'wire' };

  function defs() {
    return '<defs>' + Object.entries(LEDC).map(([k, c]) => `<radialGradient id="g-${k}"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".2" stop-color="${c}" stop-opacity=".85"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('') + '</defs>';
  }

  let holesPath = '';
  for (const r in ROW_Y) for (let c = 1; c <= COLS; c++) holesPath += `M${X0 + c * P - 2.7} ${ROW_Y[r] - 2.7}h5.4v5.4h-5.4z`;
  const boardWidth = l => X0 + 31 * P + (l.parts.some(p => ['SPK', 'MOTOR', 'LOOP'].includes(p.type)) ? 156 : 20);

  function partsSvg(l, o) {
    const mods = o.mods || {};
    return l.parts.filter((p, k) => (o.upto === undefined || k < o.upto) && !(mods[p.id] && mods[p.id].gone))
      .filter(p => !o.only || o.only(p)).sort((a, b) => z(a) - z(b))
      .map(p => `<g class="part" data-p="${p.id}"${o.still ? '' : ` tabindex="0" role="button" aria-label="${p.id}, ${NAME[p.type]}"`}>${SHAPE[p.type](p, p.at.map(hole), mods[p.id], { npn: o.npn, names: l.names })}</g>`).join('');
  }

  /* The breadboard with parts up to o.upto. o.hi: part to point out. */
  function breadboard(l, o = {}) {
    const w = boardWidth(l), x = X0 - 6, e = X0 + COLS * P + 26;
    const rail = (y, c) => `<line x1="${x + 10}" y1="${y}" x2="${e - 10}" y2="${y}" stroke="${c}" stroke-width="2"/>`;
    const nums = [1, 5, 10, 15, 20, 25, 30].map(c => text(X0 + c * P, 76, c, { c: '#6b777c', s: 11 }) + text(X0 + c * P, 332, c, { c: '#6b777c', s: 11 })).join('');
    const rows = 'jihgfedcba'.split('').map(r => text(x + 11, ROW_Y[r] + 4, r, { c: '#56636a', s: 12 }) + text(e - 11, ROW_Y[r] + 4, r, { c: '#56636a', s: 12 })).join('');
    const sign = [['T+', '+', '#d8322c'], ['T-', '−', '#2a6fc4'], ['B+', '+', '#d8322c'], ['B-', '−', '#2a6fc4']].map(([r, s, c]) => text(x + 10, ROW_Y[r] + 5, s, { c, s: 16, w: 700 }) + text(e - 11, ROW_Y[r] + 5, s, { c, s: 16, w: 700 })).join('');
    return `<svg viewBox="0 0 ${w} ${H}" class="bb" role="group" aria-label="Breadboard with ${l.title}">${defs()}
      <rect x="${x + 4}" y="18" width="${e - x}" height="376" rx="10" fill="#00262b" opacity=".28"/>
      <rect x="${x}" y="12" width="${e - x}" height="376" rx="9" fill="#f6f6f2" stroke="#cfd3d0"/>
      <rect x="${x}" y="190" width="${e - x}" height="20" fill="#dfe2de"/><path d="M${x} 62H${e}M${x} 338H${e}" stroke="#d6dad6" stroke-width="2"/>
      ${rail(18, '#d8322c')}${rail(61, '#2a6fc4')}${rail(341, '#d8322c')}${rail(381, '#2a6fc4')}
      <path d="${holesPath}" fill="#59646a"/>${nums}${rows}${sign}
      ${partsSvg(l, o)}<g class="rings">${o.hi ? rings(l, o.hi) : ''}</g><g class="probes"></g></svg>`;
  }
  function rings(l, id) {
    const ids = [].concat(id);
    return l.parts.filter(p => ids.includes(p.id)).flatMap(p => p.at.map(hole)).map(q => `<circle cx="${q.x}" cy="${q.y}" r="9" fill="none" stroke="#fff" stroke-width="6"/><circle class="ring" cx="${q.x}" cy="${q.y}" r="9" fill="none" stroke="#d6006c" stroke-width="3"/>`).join('');
  }

  // --- solder board: the same hole positions on perfboard ----------------------------
  function span(l) {
    const cs = l.parts.flatMap(p => p.at.map(h => hole(h).col));
    return [Math.max(1, Math.min(...cs) - 1), Math.min(COLS, Math.max(...cs) + 1)];
  }
  const gridRows = Array.from({ length: 18 }, (_, k) => 30 + k * P);

  /* Lines of bare wire or solder that replace the breadboard's hidden metal strips. */
  function traces(l) {
    const by = new Map();
    for (const p of l.parts) for (const h of p.at) { const q = hole(h); if (!by.has(q.strip)) by.set(q.strip, []); by.get(q.strip).push(q); }
    const out = [];
    for (const [strip, q] of by) {
      if (q.length < 2) continue;
      const rail = strip.length === 2, s = q.slice().sort((a, b) => (rail ? a.x - b.x : a.y - b.y));
      out.push({ strip, a: s[0], b: s[s.length - 1], holes: q });
    }
    return out;
  }
  const joints = l => l.parts.flatMap(p => p.at.map(h => ({ ...hole(h), id: p.id })));

  function solderboard(l, o = {}) {
    const [c0, c1] = span(l), xa = X0 + c0 * P - 14, xb = X0 + c1 * P + 14, under = o.side === 'under';
    const fx = x => (under ? xa + xb - x : x), pad = 92;
    let d = '';
    for (const y of gridRows) for (let c = c0; c <= c1; c++) d += `<circle cx="${X0 + c * P}" cy="${y}" r="6.5" fill="${under ? '#c77a3c' : '#a8763a'}"/><circle cx="${X0 + c * P}" cy="${y}" r="2.8" fill="#3a2a16"/>`;
    const on = id => !o.hi || [].concat(o.hi).includes(id);
    const label = (q, s, c) => { const top = q.y < 200; return `<line x1="${fx(q.x)}" y1="${q.y}" x2="${fx(q.x)}" y2="${top ? -8 : 394}" stroke="${c}" stroke-width="4"/>` + text(fx(q.x), top ? -14 : 411, s, { c: 'currentColor', s: 13 }); };
    const wires = l.parts.filter(p => MOUNT[p.type] && p.type !== 'TOUCH').flatMap(p => p.at.map((h, k) => {
      const nm = p.type === 'BAT' ? ['Battery +', 'Battery −'][k] : p.type === 'SPK' ? 'Speaker' : p.type === 'MOTOR' ? ['Motor +', 'Motor −'][k] : ['Track', 'Loop'][k];
      const q = hole(h);
      if (q.y > 60 && q.y < 340) { const ex = fx(xb) + (under ? -10 : 10); return `<line x1="${fx(q.x)}" y1="${q.y}" x2="${ex}" y2="${q.y}" stroke="#2a6fc4" stroke-width="4"/>` + text(ex + (under ? -4 : 4), q.y + 5, nm, { c: 'currentColor', s: 13, a: under ? 'end' : 'start' }); }
      return label(q, nm, k ? '#2a2f33' : '#d8322c');
    })).join('');
    const body = under
      ? traces(l).map(t => `<line x1="${fx(t.a.x)}" y1="${t.a.y}" x2="${fx(t.b.x)}" y2="${t.b.y}" stroke="#dfe5e7" stroke-width="8" stroke-linecap="round"/><line x1="${fx(t.a.x)}" y1="${t.a.y}" x2="${fx(t.b.x)}" y2="${t.b.y}" stroke="#f9fbfb" stroke-width="2.5" stroke-linecap="round"/>`).join('') +
        joints(l).map(q => `<circle cx="${fx(q.x)}" cy="${q.y}" r="8" fill="#cdd5d8" stroke="#7d888d"/><circle cx="${fx(q.x) - 2}" cy="${q.y - 2}" r="2.6" fill="#fff"/>` + (o.hi && on(q.id) ? `<circle cx="${fx(q.x)}" cy="${q.y}" r="11.5" fill="none" stroke="#fff" stroke-width="5"/><circle class="ring" cx="${fx(q.x)}" cy="${q.y}" r="11.5" fill="none" stroke="#d6006c" stroke-width="3"/>` : '')).join('')
      : partsSvg(l, { ...o, still: true, only: p => !MOUNT[p.type] || p.type === 'TOUCH' }) + (o.hi ? rings(l, o.hi) : '');
    const vx = (under ? fx(xb) : xa) - (under ? pad : 20), vw = xb - xa + pad + 20;
    const cols = [c0, ...[5, 10, 15, 20, 25, 30].filter(c => c > c0 + 1 && c < c1 - 1), c1].map(c => text(fx(X0 + c * P), 15, c, { c: '#2e1f0a', s: 12 })).join('');
    return `<svg viewBox="${vx} -30 ${vw} 448" class="pb" role="img" aria-label="${under ? 'Underside' : 'Top'} of the solder board for ${l.title}">${defs()}
      <rect x="${xa}" y="0" width="${xb - xa}" height="386" rx="4" fill="${under ? '#b98544' : '#cb9a55'}" stroke="#7d5a28"/>${d}${cols}${wires}${body}</svg>`;
  }

  // --- schematic ---------------------------------------------------------------------
  const U = 22;
  const zig = 'M-20 0l3.5 -8 7 16 7 -16 7 16 7 -16 7 16 1.5 -8';
  const TWO = {
    R: () => [20, `<path d="${zig}"/>`],
    LDR: () => [20, `<circle r="25"/><path d="${zig}"/><path class="thin" d="M-26 -40l13 13m-7 -1l7 1 -1 -7M-12 -44l13 13m-7 -1l7 1 -1 -7"/>`],
    NTC: () => [20, `<path d="${zig}"/><path class="thin" d="M-22 16h8L20 -18"/>`],
    C: () => [5, '<path d="M-5 -14V14"/><path d="M12 -14Q-1 0 12 14" /><path d="M5 0h1"/><path class="thin" d="M-18 -13h8m-4 -4v8"/>'],
    CC: () => [5, '<path d="M-5 -14V14M5 -14V14"/>'],
    LED: p => [11, `<path class="fillled" style="--c:${LEDC[p.color]}" d="M-10 -11L10 0L-10 11Z"/><path d="M10 -11V11"/><path class="thin" d="M-2 -15l10 -11m-6 1l6 -1 -1 6M9 -13l10 -11m-6 1l6 -1 -1 6"/>`],
    D: () => [11, '<path class="solid" d="M-10 -10L10 0L-10 10Z"/><path d="M10 -11V11"/>'],
    SW: () => [14, '<circle cx="-14" r="3.5"/><circle cx="14" r="3.5"/><g class="arm"><path d="M-18 -11H18M0 -11V-20M-7 -20H7"/></g>'],
    TOUCH: () => [12, '<path d="M-4 -12V12M4 -12V12"/><path class="thin" d="M-4 -12h-8M-4 12h-8M4 -12h8M4 12h8M-12 0h8M4 0h8"/>'],
    LOOP: () => [14, '<path d="M-14 -12V12"/><circle cx="6" r="8"/>'],
    SPK: () => [12, '<path d="M-12 -7H12V7H-12Z"/><path d="M-12 -7L-20 -21H20L12 -7"/>'],
    BUZ: () => [14, '<path d="M-14 9H14A14 14 0 0 0 -14 9Z"/><path class="thin" d="M-9 0h-5M9 0h5"/>'],
    MIC: () => [14, '<circle r="14"/><path d="M-14 -16H14"/>'],
    MOTOR: () => [17, '<circle r="17"/>'],
    BAT: () => [12, '<path d="M-12 -14V14M4 -14V14"/><path class="thick" d="M-4 -7V7M12 -7V7"/>']
  };
  const at = q => ({ x: q[0] * U, y: q[1] * U });

  function symbol(p, pos, m, l) {
    const t = pos.length === 4 ? TWO[p.type] : null, q = Z.schPins(p, pos);
    const v = val(p, m), name = l.names && l.names[p.id];
    const show = typeof v === 'number' && p.type !== 'BAT' ? fmt(p.type, v) : { BAT: v + ' V', D: p.value, NPN: 'NPN', NMOS: p.value, LED: p.color }[p.type] || name || '';
    if (p.type === 'POT') {
      const a = at(q[0]), b = at(q[2]), w = at(q[1]), c = mid(a, b), L = Math.abs(a.y - b.y) / 2;
      return `<g class="sym" data-p="${p.id}"><g transform="translate(${c.x} ${c.y}) rotate(90)"><path d="M${-L} 0H-20M20 0H${L}"/><path d="${zig}"/></g><path d="M${w.x} ${w.y}H${c.x + 20}"/><path class="solid" d="M${c.x + 11} ${c.y}l10 -5v10Z"/></g>` + tag(c.x + 15, c.y - 24, p.id, show, 'start');
    }
    if (t) {
      const a = at([pos[0], pos[1]]), b = at([pos[2], pos[3]]), c = mid(a, b), L = Math.hypot(b.x - a.x, b.y - a.y) / 2, [h, s] = t(p);
      const vert = Math.abs(a.x - b.x) < 1, left = p.type === 'BAT' || (l.sch.left || []).includes(p.id), off = { LDR: 30, MOTOR: 24, SPK: 26, MIC: 20, LED: left ? 17 : 31, SW: left ? 12 : 26, C: 22, NTC: 22 }[p.type] || 17;
      const extra = p.type === 'MOTOR' ? text(c.x, c.y + 6, 'M', { c: 'currentColor', s: 16 }) : '';
      return `<g class="sym" data-p="${p.id}"><g transform="translate(${c.x} ${c.y}) rotate(${ang(a, b)})"><path d="M${-L} 0H${-h}M${h} 0H${L}"/>${s}</g>${extra}</g><line class="flow" data-f="${p.id}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>` +
        (vert ? tag(c.x + (left ? -off : off), c.y - 3, p.id, show, left ? 'end' : 'start')
          : p.type === 'LED' ? text(c.x - 9, c.y - 14, p.id, { c: 'currentColor', s: 12, a: 'end' })
          : text(c.x, c.y - ({ SW: 28, C: 23 }[p.type] || 19), `${p.id} ${show}`, { c: 'currentColor', s: 12 }));
    }
    const o = at(pos), f = pos[2] === 'L' ? -1 : 1, X = k => o.x + f * k * U, Y = k => o.y + k * U;
    if (p.type === 'NPN') {
      return `<g class="sym" data-p="${p.id}"><circle cx="${X(1.45)}" cy="${Y(0)}" r="25"/><path class="thick" d="M${X(1)} ${Y(-0.75)}V${Y(0.75)}"/><path d="M${X(0)} ${Y(0)}H${X(1)}M${X(1)} ${Y(-0.35)}L${X(2)} ${Y(-1)}V${Y(-2)}M${X(1)} ${Y(0.35)}L${X(2)} ${Y(1)}V${Y(2)}"/>${arrow(X(1), Y(0.35), X(2), Y(1))}</g>` + tag(X(2.8), Y(0) - 2, p.id, show, f > 0 ? 'start' : 'end');
    }
    if (p.type === 'NMOS') {
      return `<g class="sym" data-p="${p.id}"><path d="M${X(0)} ${Y(0)}H${X(0.9)}M${X(0.9)} ${Y(-0.7)}V${Y(0.7)}M${X(2)} ${Y(-2)}V${Y(-0.6)}H${X(1.2)}M${X(2)} ${Y(2)}V${Y(0.6)}H${X(1.2)}M${X(2)} ${Y(0.6)}V${Y(0)}H${X(1.2)}"/><path class="thick" d="M${X(1.2)} ${Y(-0.9)}V${Y(-0.3)}M${X(1.2)} ${Y(-0.2)}V${Y(0.2)}M${X(1.2)} ${Y(0.3)}V${Y(0.9)}"/>${arrow(X(1.9), Y(0), X(1.2), Y(0))}</g>` + tag(X(2.5), Y(0) - 2, p.id, show, 'start');
    }
    if (p.type === 'LM358') {
      return `<g class="sym" data-p="${p.id}"><path class="box" d="M${X(-2)} ${Y(-2.2)}L${X(2)} ${Y(0)}L${X(-2)} ${Y(2.2)}Z"/><path d="M${X(-3)} ${Y(-1)}H${X(-2)}M${X(-3)} ${Y(1)}H${X(-2)}M${X(2)} ${Y(0)}H${X(3)}M${X(0)} ${Y(-1.1)}V${Y(-3)}M${X(0)} ${Y(1.1)}V${Y(3)}"/></g>` +
        text(X(-1.6), Y(-1) + 6, '+', { c: 'currentColor', s: 17 }) + text(X(-1.6), Y(1) + 6, '−', { c: 'currentColor', s: 17 }) + text(X(-0.3), Y(0) + 4, p.id, { c: 'currentColor', s: 12 }) +
        [[-2.5, -1, 3], [-2.5, 1, 2], [2.5, 0, 1]].map(([a, b, n]) => text(X(a), Y(b) - 5, n, { c: 'currentColor', s: 10.5, w: 500 })).join('') + text(X(0) + 9, Y(-2), 8, { c: 'currentColor', s: 10.5, w: 500 }) + text(X(0) + 9, Y(2) + 8, 4, { c: 'currentColor', s: 10.5, w: 500 });
    }
    const B = { NE555: [-3, -4, 3, 4], CD4017: [-3, -7, 3, 7], REG5: [-2, -1, 2, 2] }[p.type];
    const names = { NE555: ['GND', 'TRIG', 'OUT', 'RST', 'CTRL', 'THR', 'DIS', '+V'], CD4017: ['Q5', 'Q1', 'Q0', 'Q2', 'Q6', '', 'Q3', 'GND', '', 'Q4', '', '', 'INH', 'CLK', 'RST', '+V'], REG5: ['IN', 'GND', 'OUT'] }[p.type];
    const rel = q.map(r => r && [r[0] - pos[0], r[1] - pos[1]]);
    return `<g class="sym" data-p="${p.id}"><rect class="box" x="${X(B[0])}" y="${Y(B[1])}" width="${(B[2] - B[0]) * U}" height="${(B[3] - B[1]) * U}" rx="3"/><path d="${rel.map(r => r && (r[0] < B[0] ? `M${X(r[0])} ${Y(r[1])}H${X(B[0])}` : r[0] > B[2] ? `M${X(r[0])} ${Y(r[1])}H${X(B[2])}` : `M${X(r[0])} ${Y(r[1])}V${Y(r[1] < 0 ? B[1] : B[3])}`)).filter(Boolean).join('')}"/></g>` +
      rel.map((r, k) => {
        if (!r) return '';
        const c = { c: 'currentColor', s: 10.5, w: 500 }, L = r[0] < B[0], R = r[0] > B[2], n = p.type === 'REG5' ? '' : k + 1;
        if (L || R) return text(X(L ? B[0] : B[2]) + (L ? 5 : -5), Y(r[1]) + 4, names[k], { ...c, a: L ? 'start' : 'end' }) + text(X(L ? B[0] : B[2]) + (L ? -5 : 5), Y(r[1]) - 4, n, { ...c, a: L ? 'end' : 'start' });
        const tp = r[1] < 0;
        return text(X(r[0]), Y(tp ? B[1] : B[3]) + (tp ? 13 : -5), names[k], c) + text(X(r[0]) + 5, Y(tp ? B[1] : B[3]) + (tp ? -4 : 12), n, { ...c, a: 'start' });
      }).join('') + text(X(0), Y((B[1] + B[3]) / 2) + (p.type === 'REG5' ? 0 : 5), p.value, { c: 'currentColor', s: 13 });
  }
  const tag = (x, y, a, b, anchor) => text(x, y, a, { a: anchor, c: 'currentColor', s: 12 }) + (b ? text(x, y + 14, b, { a: anchor, c: 'currentColor', s: 12, w: 500 }) : '');
  function arrow(x1, y1, x2, y2) {
    const t = Math.atan2(y2 - y1, x2 - x1), x = x1 + (x2 - x1) * 0.82, y = y1 + (y2 - y1) * 0.82, q = a => `${x + 10 * Math.cos(t + a)} ${y + 10 * Math.sin(t + a)}`;
    return `<path class="solid" d="M${x} ${y}L${q(Math.PI - 0.45)}L${q(Math.PI + 0.45)}Z"/>`;
  }

  /* Wires are numbered like schematicNets().edges so that app.js can colour and animate them. */
  function schematic(l, o = {}) {
    const sn = Z.schematicNets(l), mods = o.mods || {};
    const pts = [...sn.pts.values()], xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
    const x = Math.min(...xs) * U - 56, y = Math.min(...ys) * U - 46, w = Math.max(...xs) * U - x + 84, h = Math.max(...ys) * U - y + 26;
    const count = new Map();
    for (const e of sn.edges) for (const k of [e.a, e.b]) count.set(k, (count.get(k) || 0) + 1);
    for (const q of new Set(sn.pins.filter(p => l.parts.find(r => r.id === p.id).type !== 'SW' || p.pin % 2 === 0).map(p => p.id + '|' + p.at))) { const k = q.split('|')[1]; count.set(k, (count.get(k) || 0) + 1); }
    const seg = (e, c, k) => { const a = at(sn.pts.get(e.a)), b = at(sn.pts.get(e.b)); return `<line class="${c}" data-${c === 'wire' ? 'e' : 'w'}="${k}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`; };
    return `<svg viewBox="${x} ${y} ${w} ${h}" class="sch" role="img" aria-label="Schematic of ${l.title}" style="--w:${w}">
      ${sn.edges.map((e, k) => seg(e, 'wire', k)).join('')}
      ${[...count].filter(([, n]) => n > 2).map(([k]) => { const a = at(sn.pts.get(k)); return `<circle class="dot" cx="${a.x}" cy="${a.y}" r="4"/>`; }).join('')}
      ${l.parts.filter(p => p.type !== 'W').map(p => { const g = symbol(p, l.sch.parts[p.id], mods[p.id], l); return mods[p.id] && mods[p.id].gone ? `<g opacity=".25">${g}</g>` : g; }).join('')}
      ${sn.edges.map((e, k) => seg(e, 'flow', k)).join('')}</svg>`;
  }

  // --- words for each building step ----------------------------------------------------
  const spot = h => { const q = hole(h); return q.row.length === 2 ? `${q.row[0] === 'T' ? 'top' : 'bottom'} ${q.row[1] === '+' ? '+' : '−'} rail, column ${q.col}` : h; };
  const colours = v => bands(v).map(b => b[0]).join('-');
  function describe(p, npn, names) {
    const h = p.at.map(spot);
    switch (p.type) {
      case 'W': return [`${p.color[0].toUpperCase() + p.color.slice(1)} wire`, `From ${h[0]} to ${h[1]}.`];
      case 'R': return [`${p.id}, ${fmt('R', p.value)} resistor`, `${colours(p.value)}. Legs in ${h[0]} and ${h[1]}, either way round.`];
      case 'C': return [`${p.id}, ${fmt('C', p.value)} electrolytic capacitor`, `Long leg (+) in ${h[0]}. Striped side (−) in ${h[1]}.`];
      case 'CC': return [`${p.id}, ${fmt('CC', p.value)} ceramic capacitor`, `Marked ${capCode(p.value)}. Legs in ${h[0]} and ${h[1]}, either way round.`];
      case 'LED': return [`${p.id}, ${p.color} LED`, `Long leg (+) in ${h[0]}. Short leg, on the flat side, in ${h[1]}.`];
      case 'D': return [`${p.id}, ${p.value} diode`, `The end with the band goes in ${h[1]}, the other end in ${h[0]}.`];
      case 'NPN': return [`${p.id}, ${NPNS[npn]} transistor`, `Flat side facing ${(npn === 'CBE') !== !!p.turned ? 'away from you, towards row j' : 'you, towards row a'}. Emitter in ${h[0]}, base in ${h[1]}, collector in ${h[2]}.`];
      case 'NMOS': return [`${p.id}, ${p.value} MOSFET`, `Printed side facing ${p.turned ? 'away from you' : 'you'}. Gate in ${h[0]}, drain in ${h[1]}, source in ${h[2]}.`];
      case 'REG5': return [`${p.id}, 7805 regulator`, `Printed side facing ${p.turned ? 'away from you' : 'you'}. IN in ${h[0]}, GND in ${h[1]}, OUT in ${h[2]}.`];
      case 'SW': return [`${p.id}, push button${names && names[p.id] ? ` (${names[p.id]})` : ''}`, `Across the middle channel, legs in ${h[1]}, ${h[3]}, ${h[0]} and ${h[2]}.`];
      case 'POT': return [`${p.id}, ${fmt('POT', p.value)} potentiometer`, `Three pins in ${h.slice().sort().join(', ')}. The middle pin is the wiper.`];
      case 'LDR': return [`${p.id}, light sensor (LDR)`, `Legs in ${h[0]} and ${h[1]}, either way round.`];
      case 'NTC': return [`${p.id}, 10 kΩ thermistor (NTC)`, `Legs in ${h[0]} and ${h[1]}, either way round.`];
      case 'BUZ': return [`${p.id}, active buzzer`, `The + leg (longer, or marked) in ${h[0]}, the other in ${h[1]}.`];
      case 'MIC': return [`${p.id}, electret microphone`, `The − leg is joined to the metal case and goes in ${h[1]}. The + leg goes in ${h[0]}.`];
      case 'TOUCH': return ['Touch pads', `Two short bare wires, standing up from ${h[0]} and ${h[1]}. They must not touch each other.`];
      case 'SPK': return [`${p.id}, 8 Ω speaker`, `Wires to ${h[0]} and ${h[1]}, either way round.`];
      case 'MOTOR': return [`${p.id}, small DC motor`, `Wires to the ${h[0]} and to ${h[1]}. Swap them to reverse the direction.`];
      case 'LOOP': return ['Track and loop', `The bent track wire goes to the ${h[0]}. The hand-held loop goes to ${h[1]}.`];
      case 'BAT': return [p.value < 8 ? 'Battery pack, 4 × AA (6 V)' : '9 V battery', 'Check everything first, then connect this last. Red to the top + rail, black to the bottom − rail.'];
      default: return [`${p.id}, ${p.value} chip`, `Across the middle channel with the notch on the left. Pin 1 in ${h[0]}, pin ${h.length} in ${h[h.length - 1]}.`];
    }
  }

  Z.Draw = { breadboard, solderboard, schematic, describe, rings, bands, fmt, capCode, span, traces, joints, spot, colours, BAND, NPNS, LEDC, MOUNT, NAME, SHAPE, U, H };
})(typeof window !== 'undefined' ? window : globalThis);
