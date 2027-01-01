/*
 * The 19 projects. parts[] is in build order, and is also the circuit the simulator runs.
 * sch holds the schematic: part positions on a grid, then wires as "x,y x,y ...".
 * test/lessons.test.js checks that both describe the same circuit.
 */
(function (root) {
  'use strict';
  const ZTC = root.ZTC = root.ZTC || {};

  const k = 1e3, M = 1e6, u = 1e-6, n = 1e-9;
  const W = (id, a, b, color, bend) => ({ id, type: 'W', at: [a, b], color, bend });
  const R = (id, value, a, b) => ({ id, type: 'R', value, at: [a, b] });
  const C = (id, value, plus, minus) => ({ id, type: 'C', value, at: [plus, minus] });
  const CC = (id, value, a, b) => ({ id, type: 'CC', value, at: [a, b] });
  const LED = (id, color, a, c) => ({ id, type: 'LED', color, at: [a, c] });
  const D = (id, value, a, c) => ({ id, type: 'D', value, at: [a, c] });
  const Q = (id, e, b, c) => ({ id, type: 'NPN', value: 'NPN', at: [e, b, c] });
  const SW = (id, a, b) => ({ id, type: 'SW', at: ['e' + a, 'f' + a, 'e' + b, 'f' + b] });
  const BAT = (at, value = 9) => ({ id: 'BAT1', type: 'BAT', value, at });
  const chip = (id, type, col, pins) => {
    const h = pins / 2, at = [];
    for (let j = 0; j < h; j++) at.push('e' + (col + j));
    for (let j = h - 1; j >= 0; j--) at.push('f' + (col + j));
    return { id, type, value: type, at };
  };

  // The order of the course. Each project only uses ideas from the ones before it.
  const LEVELS = [
    { id: 'basics', name: 'Basics', text: 'Current, resistors, capacitors, your first transistor and your first chip.',
      lessons: ['led', 'button', 'dimmer', 'fade', 'switch', 'blinker'] },
    { id: 'fun', name: 'Fun projects', text: 'Games, instruments and light shows. You know enough to build all of these now.',
      lessons: ['steady', 'theremin', 'piano', 'chaser', 'dice', 'sound'] },
    { id: 'sense', name: 'Sensing and timing', text: 'More ways to use transistors: touch, light and time.',
      lessons: ['touch', 'night', 'timer', 'flasher'] },
    { id: 'useful', name: 'Advanced and useful', text: 'A power supply, an alarm and a motor controller worth keeping.',
      lessons: ['supply', 'alarm', 'motor'] }
  ];

  const LESSONS = [
    // ---------------------------------------------------------------- Beginner
    {
      id: 'led', title: 'Light an LED',
      goal: 'Make a complete loop from the battery, through a resistor and an LED, and back.',
      dt: 1e-3, rate: 1,
      parts: [
        R('R1', 470, 'i5', 'i9'),
        LED('LED1', 'red', 'g9', 'g10'),
        W('W1', 'T+5', 'j5', 'red'),
        W('W2', 'f10', 'B-10', 'black'),
        BAT(['T+1', 'B-1'])
      ],
      sch: {
        parts: { BAT1: [1, 1, 1, 9], R1: [1, 1, 8, 1], LED1: [8, 1, 8, 9] },
        wires: ['1,9 8,9']
      },
      how: [
        'Current only flows when there is an unbroken loop. It leaves the battery’s + side, goes through R1, through the LED, and returns to the − side. Open the loop anywhere and everything stops.',
        'An LED is a one-way part. It needs about 2 V across it before it lights, and above that it lets almost any amount of current through. Left alone it would burn itself out, so the resistor sets the current.',
        'The battery gives 9 V. The LED uses about 2 V, so the other 7 V appears across R1. Ohm’s law then gives the current.'
      ],
      sums: [['Voltage left for R1', '9 V − 2 V = 7 V'], ['Current', '7 V ÷ 470 Ω = 0.015 A = 15 mA'], ['Heat in R1', '7 V × 0.015 A = 0.1 W, safe for a ¼ W resistor']],
      scope: [],
      measure: [
        { label: 'Battery', red: 'BAT1.0', black: 'BAT1.1' },
        { label: 'Across R1', red: 'R1.0', black: 'R1.1' },
        { label: 'Across LED1', red: 'LED1.0', black: 'LED1.1' }
      ],
      tries: [
        { name: 'Turn the LED around', set: { LED1: { flip: true } }, say: 'No light. An LED only conducts one way. No harm done, so turn it back.' },
        { name: 'Use 10 kΩ for R1', set: { R1: { value: 10 * k } }, say: 'The current falls to about 0.7 mA and the LED is dim. More resistance means less current.' },
        { name: 'Use 47 Ω for R1', set: { R1: { value: 47 } }, say: 'About 140 mA. The LED burns out within a moment. Do this one on screen only.' }
      ],
      trouble: [
        ['LED stays dark', 'Turn the LED around first: the long leg goes to the resistor. Then check that the LED legs are in two different columns.'],
        ['Battery clip gets warm', 'Disconnect at once. The + and − rails are touching through a wire or a misplaced leg.'],
        ['Works only when you press on it', 'A leg is not pushed fully into its hole. Push each one down until it stops.']
      ],
      solder: 'A perfect first solder job: only six joints on the board parts. Bend the LED legs slightly outwards so it stays put when you turn the board over.'
    },
    {
      id: 'button', title: 'Two lights, one button',
      goal: 'Switch two LEDs together and see how a current splits into two paths.',
      dt: 1e-3, rate: 1,
      parts: [
        SW('SW1', 5, 7),
        R('R1', 470, 'h7', 'h11'),
        R('R2', 470, 'g7', 'g14'),
        LED('LED1', 'red', 'i11', 'i12'),
        LED('LED2', 'green', 'i14', 'i15'),
        W('W1', 'T+5', 'j5', 'red'),
        W('W2', 'f12', 'B-12', 'black'),
        W('W3', 'f15', 'B-15', 'black'),
        BAT(['T+1', 'B-1'])
      ],
      sch: {
        parts: { BAT1: [1, 1, 1, 9], SW1: [1, 1, 6, 1], R1: [6, 1, 6, 5], LED1: [6, 5, 6, 9], R2: [11, 1, 11, 5], LED2: [11, 5, 11, 9] },
        wires: ['6,1 11,1', '1,9 6,9 11,9']
      },
      how: [
        'The button is a gap in the loop. Pressing it closes the gap. The four legs are really two pairs: legs on opposite sides of the middle channel are always joined, and pressing joins the left pair to the right pair.',
        'After the button the current has two paths. These paths are in parallel. Both get the full battery voltage, and each takes its own current. The battery supplies the total.',
        'Each LED has its own resistor. If two different LEDs shared one resistor, the one that needs less voltage would take nearly all the current and the other would stay dim.'
      ],
      sums: [['Red path', '(9 − 2.0) ÷ 470 = 15 mA'], ['Green path', '(9 − 2.1) ÷ 470 = 14.7 mA'], ['From the battery', '15 + 14.7 = about 30 mA']],
      scope: [],
      measure: [
        { label: 'After the button, pressed', red: 'SW1.3', black: 'BAT1.1', when: { SW1: 1 } },
        { label: 'After the button, released', red: 'SW1.3', black: 'BAT1.1', when: { SW1: 0 } },
        { label: 'Across LED2, pressed', red: 'LED2.0', black: 'LED2.1', when: { SW1: 1 } }
      ],
      tries: [
        { name: 'Take out LED1', set: { LED1: { gone: true } }, ctl: { SW1: 1 }, say: 'LED2 still works. Parallel paths do not depend on each other. House lights are wired this way.' },
        { name: 'Use 2.2 kΩ for R2', set: { R2: { value: 2200 } }, ctl: { SW1: 1 }, say: 'Only LED2 dims. Each path has its own current.' }
      ],
      trouble: [
        ['LEDs are always on', 'The button is turned by 90°. Lift it out, turn it a quarter turn and put it back across the channel.'],
        ['Only one LED works', 'The dark one is probably backwards. Its long leg goes to its resistor.'],
        ['Nothing happens', 'The button legs may not be fully in. They are stiff, so straighten them with pliers and press firmly.']
      ],
      solder: 'The button’s four legs snap into the board and hold by themselves. Solder one leg, check that the button sits flat, then do the other three.'
    },
    {
      id: 'dimmer', title: 'Dimmer knob',
      goal: 'Divide the battery voltage with a knob and find the point where an LED starts to glow.',
      dt: 1e-3, rate: 1,
      parts: [
        { id: 'POT1', type: 'POT', value: 10 * k, at: ['e5', 'e7', 'e9'], dir: 'up' },
        R('R1', 470, 'c7', 'c12'),
        LED('LED1', 'yellow', 'd12', 'd13'),
        W('W1', 'T+10', 'd9', 'red', 14),
        W('W2', 'a5', 'B-5', 'black'),
        W('W3', 'a13', 'B-13', 'black'),
        BAT(['T+1', 'B-1'])
      ],
      ctl: { POT1: 0.55 },
      sch: {
        parts: { BAT1: [1, 1, 1, 9], POT1: [5, 9, 5, 1], R1: [7, 5, 11, 5], LED1: [11, 5, 11, 9] },
        wires: ['1,1 5,1', '1,9 5,9 11,9']
      },
      how: [
        'A potentiometer is one long resistor with a sliding contact, the wiper, on the middle pin. With 9 V across the two outer pins, the wiper can pick off any voltage between 0 V and 9 V. This is a voltage divider.',
        'Turn the knob up slowly. Nothing happens until the LED gets close to 1.7 V, then it glows and gets brighter. Diodes and transistors share this threshold behaviour, and you will use it in every later project.',
        'The wiper voltage is a little lower with the LED connected than without it. The LED takes current through the track of the pot, and that costs some voltage. This is called loading.'
      ],
      sums: [['Divider rule', 'V(wiper) = 9 V × lower part ÷ whole track'], ['Knob at half, no LED', '9 V × 5 kΩ ÷ 10 kΩ = 4.5 V']],
      scope: [],
      measure: [
        { label: 'Wiper, knob at minimum', red: 'POT1.1', black: 'BAT1.1', when: { POT1: 0 } },
        { label: 'Wiper, knob in the middle', red: 'POT1.1', black: 'BAT1.1', when: { POT1: 0.5 } },
        { label: 'Wiper, knob at maximum', red: 'POT1.1', black: 'BAT1.1', when: { POT1: 1 } }
      ],
      tries: [
        { name: 'Knob in the middle, LED out', set: { LED1: { gone: true } }, ctl: { POT1: 0.5 }, say: 'With nothing loading it, the wiper sits at half the battery voltage. Put the LED back and watch the voltage drop.' },
        { name: 'Swap in a 100 kΩ pot', set: { POT1: { value: 100 * k } }, ctl: { POT1: 0.5 }, say: 'The LED hardly glows at half turn. A divider made from large resistors cannot supply much current.' }
      ],
      trouble: [
        ['Brightness runs backwards', 'Swap the two outer pins of the pot. Nothing is damaged.'],
        ['The pot will not fit', 'Pin spacing varies. Any three separate columns will do, as long as the middle pin goes to R1. You can also solder short wires to the pins.'],
        ['LED is on or off, never in between', 'The middle pin and an outer pin are in the same column.']
      ],
      solder: 'Solder the pot after the flat parts. For a knob on a box, run three short wires from the board to the pot instead.'
    },
    {
      id: 'fade', title: 'Fade-out light',
      goal: 'Store charge in a capacitor and let it run an LED after you let go of the button.',
      dt: 1e-3, rate: 1,
      parts: [
        SW('SW1', 5, 7),
        W('W1', 'T+5', 'j5', 'red'),
        W('W2', 'f11', 'e11', 'yellow'),
        W('W3', 'a13', 'B-13', 'black'),
        W('W4', 'f17', 'B-17', 'black'),
        R('R1', 100, 'g7', 'g11'),
        R('R2', 1 * k, 'h11', 'h16'),
        LED('LED1', 'red', 'g16', 'g17'),
        C('C1', 470 * u, 'c11', 'c13'),
        BAT(['T+1', 'B-1'])
      ],
      sch: {
        parts: { BAT1: [1, 1, 1, 9], SW1: [1, 1, 5, 1], R1: [5, 1, 9, 1], C1: [9, 1, 9, 9], R2: [9, 1, 14, 1], LED1: [14, 1, 14, 9] },
        wires: ['1,9 9,9 14,9']
      },
      how: [
        'A capacitor stores charge. Press the button and C1 fills quickly through R1, up to nearly the battery voltage. Release it and C1 becomes the supply: it empties through R2 and the LED.',
        'The light fades instead of stopping, because the capacitor’s voltage falls gradually. As it falls the current falls too, so the last part of the fade is the slowest.',
        'Resistance times capacitance is a time in seconds, called the time constant. After one time constant, about 63 % of the change has happened. R1 is small so that C1 charges fast. It is there to limit the first rush of current through the button.'
      ],
      sums: [['Charging', '100 Ω × 470 µF = 0.047 s'], ['Fading', '1 kΩ × 470 µF = 0.47 s per time constant']],
      scope: [{ at: 'C1.0', name: 'C1 voltage' }], span: 6, max: 9,
      measure: [
        { label: 'C1 with the button held', red: 'C1.0', black: 'C1.1', when: { SW1: 1 }, t: 2 }
      ],
      tries: [
        { name: 'Use 100 µF for C1', set: { C1: { value: 100 * u } }, say: 'Press and release. The fade is nearly five times shorter.' },
        { name: 'Use 4.7 kΩ for R2', set: { R2: { value: 4700 } }, say: 'Dimmer, but it lasts much longer. The same charge is used up more slowly.' },
        { name: 'Turn C1 around', set: { C1: { flip: true } }, ctl: { SW1: 1 }, say: 'Never do this for real. A reversed electrolytic capacitor heats up and can burst.' }
      ],
      trouble: [
        ['No fade, the light just stops', 'C1 is not connected. Check its legs, and check the jumper across the middle channel.'],
        ['LED never lights', 'Check the LED direction, then measure C1 with the button held. It should read more than 8 V.']
      ],
      solder: 'Check the stripe on C1 twice before soldering: the stripe marks the − leg. Leave a 1 mm gap under it so that heat from the joint does not reach the can.'
    },

    // ------------------------------------------------------------- Transistors
    {
      id: 'switch', title: 'Transistor switch',
      goal: 'Use a current too small to light an LED to switch one on.',
      dt: 1e-3, rate: 1,
      parts: [
        Q('Q1', 'b12', 'b13', 'b14'),
        SW('SW1', 5, 7),
        R('R1', 10 * k, 'd7', 'd13'),
        R('R2', 470, 'e19', 'e15'),
        LED('LED1', 'red', 'd15', 'd14'),
        W('W1', 'T+5', 'j5', 'red'),
        W('W2', 'T+19', 'd19', 'red'),
        W('W3', 'a12', 'B-12', 'black'),
        BAT(['T+1', 'B-1'])
      ],
      sch: {
        parts: { BAT1: [1, 1, 1, 13], SW1: [5, 1, 5, 9], R1: [5, 9, 10, 9], Q1: [10, 9], R2: [12, 1, 12, 4], LED1: [12, 4, 12, 7] },
        wires: ['1,1 5,1 12,1', '12,11 12,13', '1,13 12,13']
      },
      how: [
        'An NPN transistor has three legs. A small current into the base lets a much larger current flow from the collector to the emitter. The ratio is called gain, and for a small transistor it is usually between 100 and 300.',
        'The base behaves like a diode to the emitter. It takes no current until it reaches about 0.6 V, and it stays near 0.7 V when the transistor is on. R1 limits the base current, just as R2 limits the LED current.',
        'Here the base gets about 0.8 mA. With a gain of 180 that could control 150 mA, but R2 only allows 15 mA. The transistor is fully on, or saturated, with almost no voltage left across it. That is what you want from a switch.'
      ],
      sums: [['Base current', '(9 − 0.7) ÷ 10 kΩ = 0.83 mA'], ['LED current', '(9 − 2 − 0.05) ÷ 470 Ω = 15 mA'], ['Base current needed', '15 mA ÷ 100 = 0.15 mA, so there is plenty to spare']],
      scope: [],
      measure: [
        { label: 'Base, pressed', red: 'Q1.1', black: 'Q1.0', when: { SW1: 1 } },
        { label: 'Collector, pressed', red: 'Q1.2', black: 'Q1.0', when: { SW1: 1 } },
        { label: 'Across R1, pressed', red: 'R1.0', black: 'R1.1', when: { SW1: 1 } }
      ],
      tries: [
        { name: 'Use 1 MΩ for R1', set: { R1: { value: 1 * M } }, ctl: { SW1: 1 }, say: 'Only 8 µA reaches the base. The transistor is half on and the LED is dim. Now it is amplifying, not switching.' },
        { name: 'Turn the transistor around', set: { Q1: { flip: true } }, ctl: { SW1: 1 }, say: 'It may still light here, but the gain is tiny when collector and emitter are swapped. In more demanding circuits it will fail. Always check the pin order.' }
      ],
      trouble: [
        ['LED always on', 'The transistor may be turned around, or its collector and emitter legs are touching.'],
        ['LED never on', 'Check which transistor you have. A 2N3904 and a BC547 have opposite pin orders. Set yours in the Bench guide and the drawing will match.'],
        ['Transistor gets hot', 'R1 is missing or much too small. Disconnect and check its colour bands.']
      ],
      solder: 'Transistors dislike long heating. Keep the iron on each leg for no more than 3 seconds and let the part cool between legs.'
    },
    {
      id: 'touch', title: 'Touch switch',
      goal: 'Light an LED with the tiny current that flows through your fingertip.',
      dt: 1e-3, rate: 1,
      parts: [
        Q('Q1', 'b10', 'b11', 'b12'),
        Q('Q2', 'b15', 'b16', 'b17'),
        R('R1', 100 * k, 'd6', 'd11'),
        R('R2', 470, 'e22', 'e18'),
        LED('LED1', 'green', 'd18', 'd17'),
        W('W1', 'T+4', 'e4', 'red'),
        W('W2', 'c10', 'c16', 'yellow', -6),
        W('W3', 'e12', 'e17', 'blue', -8),
        W('W4', 'a15', 'B-15', 'black'),
        W('W5', 'T+22', 'd22', 'red'),
        { id: 'TP1', type: 'TOUCH', at: ['b4', 'b6'] },
        BAT(['T+1', 'B-1'])
      ],
      sch: {
        parts: { BAT1: [1, 1, 1, 15], TP1: [5, 1, 5, 9], R1: [5, 9, 10, 9], Q1: [10, 9], Q2: [14, 11], R2: [16, 1, 16, 4], LED1: [16, 4, 16, 7] },
        wires: ['1,1 5,1 16,1', '12,11 14,11', '12,7 16,7 16,9', '16,13 16,15', '1,15 16,15']
      },
      how: [
        'Dry skin has a resistance of about a million ohms. Nine volts across it gives only a few microamps, far too little for one transistor to turn into LED current.',
        'So use two. Everything that leaves the emitter of Q1 goes into the base of Q2. The gains multiply: 180 × 180 is over 30,000. This pair is called a Darlington.',
        'The cost is voltage. There are two base junctions in a row, so the input needs about 1.3 V before anything happens, and the output cannot go below about 0.7 V.'
      ],
      sums: [['Finger current', '(9 − 1.3) ÷ 1.1 MΩ = 7 µA'], ['Possible output', '7 µA × 30,000 = 200 mA, so the LED is fully on']],
      scope: [],
      measure: [
        { label: 'Q1 base to ground, touched', red: 'Q1.1', black: 'BAT1.1', when: { TP1: 1 } },
        { label: 'Q2 base to ground, touched', red: 'Q2.1', black: 'BAT1.1', when: { TP1: 1 } },
        { label: 'Q2 collector, touched', red: 'Q2.2', black: 'BAT1.1', when: { TP1: 1 } }
      ],
      tries: [
        { name: 'Skip the second transistor', set: { Q2: { gone: true } }, ctl: { TP1: 1 }, say: 'Nothing. With Q2 missing, the emitter of Q1 has no path to ground.' },
        { name: 'Use 1 MΩ for R1', set: { R1: { value: 1 * M } }, ctl: { TP1: 1 }, say: 'Still works. With a gain of 30,000 the input resistor hardly matters.' }
      ],
      trouble: [
        ['LED glows without touching', 'The circuit is very sensitive. Keep the two touch wires apart, and clean off any flux or finger grease between them.'],
        ['Very weak glow', 'Your skin is dry. Press harder or dampen your finger slightly.'],
        ['It flickers near mains wiring', 'Your body picks up mains hum. Touch both wires with the same finger.']
      ],
      solder: 'For the touch pads, solder two bare wire loops 3 mm apart, or use two drawing pins or coins with wires soldered on. Only use this with a battery, never with a mains-powered supply.'
    },
    {
      id: 'night', title: 'Automatic night light',
      goal: 'Turn an LED on when it gets dark, using a light sensor in a voltage divider.',
      dt: 1e-3, rate: 1,
      parts: [
        Q('Q1', 'b12', 'b13', 'b14'),
        R('R1', 100 * k, 'h8', 'h13'),
        { id: 'LDR1', type: 'LDR', at: ['d13', 'd10'] },
        R('R2', 470, 'e19', 'e15'),
        LED('LED1', 'yellow', 'd15', 'd14'),
        W('W1', 'f13', 'e13', 'yellow'),
        W('W2', 'T+8', 'j8', 'red'),
        W('W3', 'T+19', 'd19', 'red'),
        W('W4', 'a10', 'B-10', 'black'),
        W('W5', 'a12', 'B-12', 'black'),
        BAT(['T+1', 'B-1'])
      ],
      ctl: { LDR1: 200 },
      sch: {
        parts: { BAT1: [1, 1, 1, 14], R1: [5, 1, 5, 8], LDR1: [5, 8, 5, 14], Q1: [10, 8], R2: [12, 1, 12, 3.5], LED1: [12, 3.5, 12, 6] },
        left: ['LDR1'],
        wires: ['1,1 5,1 12,1', '5,8 10,8', '12,10 12,14', '1,14 5,14 12,14']
      },
      how: [
        'A light-dependent resistor changes from a few hundred ohms in bright light to over 100 kΩ in the dark. With R1 it makes a voltage divider whose output depends on the light.',
        'In daylight the LDR is small and pulls the base close to 0 V, so the transistor is off. As it gets dark the base voltage rises. At about 0.6 V the transistor starts to conduct and the LED comes on.',
        'R1 sets the darkness level. A larger R1 needs a darker room, because the LDR has to be larger to lift the base to 0.6 V.'
      ],
      sums: [['Switching point', 'LDR = 100 kΩ × 0.65 ÷ (9 − 0.65) = about 7.8 kΩ'], ['That is roughly', '25 lux, a dim room']],
      scope: [{ at: 'Q1.1', name: 'Base voltage' }], span: 10, max: 1,
      measure: [
        { label: 'Base in a bright room (200 lux)', red: 'Q1.1', black: 'Q1.0', when: { LDR1: 200 } },
        { label: 'Base in the dark (LDR covered)', red: 'Q1.1', black: 'Q1.0', when: { LDR1: 1 } }
      ],
      tries: [
        { name: 'Use 22 kΩ for R1', set: { R1: { value: 22 * k } }, ctl: { LDR1: 200 }, say: 'The LED now lights even in an ordinary room. The switching point moved to about 200 lux.' },
        { name: 'Use 1 MΩ for R1', set: { R1: { value: 1 * M } }, ctl: { LDR1: 1 }, say: 'Now the LED hardly lights even in the dark. R1 lets too little current through to the base.' }
      ],
      trouble: [
        ['LED always on', 'Your room is darker than it looks. Shine a torch on the LDR. If that turns it off, use a smaller light level or a larger R1.'],
        ['LED always off', 'Cover the LDR completely. If nothing changes, measure the base. Below 0.5 V means the LDR or R1 is in the wrong column.'],
        ['It flickers at the switching point', 'The LED’s own light is reaching the LDR. Point them in opposite directions.']
      ],
      solder: 'Keep the LDR legs long and bend it away from the LED, so that it sees the room and not the LED.'
    },
    {
      id: 'timer', title: 'Stay-on timer',
      goal: 'Press once and the light stays on for a few seconds, like a stairway light.',
      dt: 2e-3, rate: 1,
      parts: [
        Q('Q1', 'b16', 'b17', 'b18'),
        SW('SW1', 5, 7),
        W('W1', 'T+5', 'j5', 'red'),
        W('W2', 'f11', 'e11', 'yellow'),
        W('W3', 'f17', 'e17', 'yellow'),
        W('W4', 'a13', 'B-13', 'black'),
        W('W5', 'a16', 'B-16', 'black'),
        W('W6', 'T+23', 'd23', 'red'),
        R('R1', 100, 'g7', 'g11'),
        R('R2', 47 * k, 'h11', 'h17'),
        R('R3', 470, 'e23', 'e19'),
        LED('LED1', 'red', 'd19', 'd18'),
        C('C1', 100 * u, 'c11', 'c13'),
        BAT(['T+1', 'B-1'])
      ],
      sch: {
        parts: { BAT1: [1, 1, 1, 15], SW1: [5, 1, 5, 5], R1: [5, 5, 5, 9], C1: [5, 9, 5, 15], R2: [5, 9, 10, 9], Q1: [10, 9], R3: [12, 1, 12, 4], LED1: [12, 4, 12, 7] },
        wires: ['1,1 5,1 12,1', '12,11 12,15', '1,15 5,15 12,15']
      },
      how: [
        'This joins two ideas you already know: a capacitor that stores charge, and a transistor that needs very little current.',
        'Press the button and C1 fills to 9 V. After you let go, C1 feeds the base through R2. The base needs only about 0.1 mA to keep the LED fully on, so the charge lasts for seconds.',
        'The light stays at full brightness until C1 falls to about 4.5 V, then fades slowly over the next ten seconds. Compare it with the fade-out light: a capacitor nearly five times smaller now lasts much longer, because the transistor does the heavy work.'
      ],
      sums: [['Time constant', '47 kΩ × 100 µF = 4.7 s'], ['Base current for full light', '15 mA ÷ 180 = 0.08 mA'], ['Full brightness lasts', '4.7 s × ln(8.2 ÷ 3.8) = about 3.6 s']],
      scope: [{ at: 'C1.0', name: 'C1 voltage' }, { at: 'Q1.2', name: 'Collector' }], span: 15, max: 9,
      measure: [
        { label: 'C1 with the button held', red: 'C1.0', black: 'C1.1', when: { SW1: 1 }, t: 2 },
        { label: 'Base with the button held', red: 'Q1.1', black: 'Q1.0', when: { SW1: 1 }, t: 2 }
      ],
      tries: [
        { name: 'Use 470 µF for C1', set: { C1: { value: 470 * u } }, say: 'Press and release. The light stays on nearly five times longer.' },
        { name: 'Use 10 kΩ for R2', set: { R2: { value: 10 * k } }, say: 'Shorter time, but more base current. Good if you want to drive a bigger load.' }
      ],
      trouble: [
        ['Goes out at once', 'C1 is reversed or not connected, or R2 is much smaller than 47 kΩ.'],
        ['Time does not match', 'Electrolytic capacitors can be 20 % off their marking and transistor gain varies a lot. A difference of a few seconds is normal.'],
        ['Never switches off completely', 'Normal. The last faint glow takes a while because the capacitor empties more and more slowly.']
      ],
      solder: 'Solder the resistors and jumpers first, then the button and transistor, and C1 last. Tall parts get in the way when the board is upside down.'
    },
    {
      id: 'flasher', title: 'Twin flasher',
      goal: 'Two transistors that keep switching each other off, so two LEDs take turns.',
      dt: 1e-3, rate: 1,
      parts: [
        Q('Q1', 'b9', 'b10', 'b11'),
        Q('Q2', 'b20', 'b21', 'b22'),
        W('W1', 'a9', 'B-9', 'black'),
        W('W2', 'a20', 'B-20', 'black'),
        W('W3', 'T+10', 'j10', 'red'),
        W('W4', 'T+12', 'j12', 'red'),
        W('W5', 'T+21', 'j21', 'red'),
        W('W6', 'T+23', 'j23', 'red'),
        W('W7', 'a11', 'a14', 'yellow'),
        W('W8', 'e16', 'c21', 'yellow', -6),
        W('W9', 'e22', 'f17', 'blue', -6),
        W('W10', 'd10', 'f15', 'blue', -10),
        R('R1', 470, 'g12', 'e12'),
        R('R2', 47 * k, 'g21', 'e21'),
        R('R3', 47 * k, 'g10', 'e10'),
        R('R4', 470, 'g23', 'e23'),
        LED('LED1', 'red', 'd12', 'd11'),
        LED('LED2', 'green', 'd23', 'd22'),
        { ...C('C1', 10 * u, 'c14', 'c16'), v0: 4 },
        C('C2', 10 * u, 'i17', 'i15'),
        BAT(['T+1', 'B-1'])
      ],
      sch: {
        parts: {
          BAT1: [0, 1, 0, 16], R1: [4, 1, 4, 4], LED1: [4, 4, 4, 7], R2: [9, 1, 9, 8], R3: [14, 1, 14, 8], R4: [19, 1, 19, 4], LED2: [19, 4, 19, 7],
          C1: [4, 8, 9, 8], C2: [19, 8, 14, 8], Q1: [6, 12, 'L'], Q2: [17, 12]
        },
        wires: ['0,1 4,1 9,1 14,1 19,1', '4,7 4,8 4,10', '19,7 19,8 19,10', '9,8 9,9 14,12 17,12', '14,8 14,9 9,12 6,12', '4,14 4,16', '19,14 19,16', '0,16 4,16 19,16']
      },
      how: [
        'Each transistor’s collector connects through a capacitor to the other one’s base. When Q1 turns on, its collector drops suddenly. C1 passes that drop on and pushes the base of Q2 well below 0 V, so Q2 switches off.',
        'C1 then recharges slowly through R2. When the base of Q2 reaches 0.6 V, Q2 turns on and does the same thing to Q1 through C2. The two swap places for ever. The full name is an astable multivibrator.',
        'Watch the base voltage in the graph. The slow rise from below zero is the timing. The circuit has no stable state, and small differences between the two halves are enough to get it started.'
      ],
      sums: [['Time for each half', '0.69 × 47 kΩ × 10 µF = 0.33 s'], ['Flashes per second', '1 ÷ (2 × 0.33) = about 1.5']],
      scope: [{ at: 'Q2.1', name: 'Q2 base' }, { at: 'Q1.2', name: 'Q1 collector' }], span: 3, max: 9, min: -8,
      measure: [
        { label: 'Battery while running', red: 'BAT1.0', black: 'BAT1.1' }
      ],
      tries: [
        { name: 'Use 100 µF for C1', set: { C1: { value: 100 * u } }, say: 'Uneven flashing. C1 times one half only, so that half is now ten times longer.' },
        { name: 'Use 10 kΩ for R2 and R3', set: { R2: { value: 10 * k }, R3: { value: 10 * k } }, say: 'About five times faster. Both halves are shorter.' },
        { name: 'Take out C2', set: { C2: { gone: true } }, say: 'It stops. Without the second capacitor nothing switches Q1 off again.' }
      ],
      trouble: [
        ['Both LEDs stay on', 'It has not started, or a capacitor is missing. Disconnect the battery and reconnect it quickly. Then check C1 and C2.'],
        ['One on, one off, no flashing', 'One capacitor is reversed or in the wrong column. The + leg goes to a collector.'],
        ['Both look dimly lit', 'It is flashing too fast to see. Check that C1 and C2 are 10 µF and not 10 nF.']
      ],
      solder: 'This has the most joints so far. Solder in groups and tick them off. The two crossing wires must be insulated where they cross.'
    },

    // ------------------------------------------------------------------- Chips
    {
      id: 'supply', title: 'Steady 5 V supply',
      goal: 'Turn a battery that sags into a fixed 5 V for chips and sensors.',
      dt: 1e-3, rate: 1,
      parts: [
        { id: 'U1', type: 'REG5', value: '7805', at: ['b10', 'b11', 'b12'] },
        W('W1', 'T+10', 'e10', 'red'),
        W('W2', 'a11', 'B-11', 'black'),
        W('W3', 'a8', 'B-8', 'black'),
        W('W4', 'e12', 'f16', 'orange'),
        W('W5', 'f18', 'B-18', 'black'),
        W('W6', 'f22', 'B-22', 'black'),
        R('R1', 330, 'g16', 'g21'),
        CC('C1', 100 * n, 'd10', 'd8'),
        LED('LED1', 'green', 'i21', 'i22'),
        C('C2', 10 * u, 'i16', 'i18'),
        BAT(['T+1', 'B-1'])
      ],
      ctl: { BAT1: 9 }, batCtl: [5, 12],
      sch: {
        parts: { BAT1: [0, 2, 0, 11], C1: [4, 2, 4, 11], U1: [9, 2], C2: [14, 2, 14, 11], R1: [18, 2, 18, 6], LED1: [18, 6, 18, 11] },
        wires: ['0,2 4,2 6,2', '12,2 14,2 18,2', '9,5 9,11', '0,11 4,11 9,11 14,11 18,11']
      },
      how: [
        'A 7805 compares its output with an internal reference and adjusts itself thousands of times a second to hold 5 V. The extra voltage is turned into heat inside it.',
        'It needs headroom. The input must stay about 2 V above the output, so below roughly 7 V in, the output starts to fall. Move the battery slider down and watch the output follow.',
        'The capacitors keep it stable. C1 sits close to the input and absorbs fast spikes. C2 supplies short bursts of current before the regulator can react.'
      ],
      sums: [['Heat at 100 mA', '(9 − 5) V × 0.1 A = 0.4 W, gets warm'], ['Without a heatsink', 'stay under about 1 W'], ['LED current', '(5 − 2) ÷ 330 Ω = 9 mA']],
      scope: [{ at: 'BAT1.0', name: 'Input' }, { at: 'U1.2', name: 'Output' }], span: 10, max: 12,
      measure: [
        { label: 'Output with a 9 V battery', red: 'U1.2', black: 'U1.1', when: { BAT1: 9 } },
        { label: 'Output with a flat battery (6 V)', red: 'U1.2', black: 'U1.1', when: { BAT1: 6 } }
      ],
      tries: [
        { name: 'Flat battery, 6 V', set: {}, ctl: { BAT1: 6 }, say: 'The regulator has run out of headroom and the output drops below 5 V. Chips may start to misbehave.' },
        { name: 'Draw more current (R1 = 100 Ω)', set: { R1: { value: 100 } }, ctl: { BAT1: 9 }, say: 'More current, but still 5 V. That is the whole point of a regulator.' }
      ],
      trouble: [
        ['Output is the same as the input', 'The ground pin is not connected. The middle leg goes to the − rail.'],
        ['Regulator too hot to touch', 'Too much current or a short at the output. Disconnect and check the output wiring.'],
        ['No output', 'The part is turned around. With the printed side facing you, the legs are IN, GND, OUT from left to right.']
      ],
      solder: 'Solder this one and keep it. It makes a useful 5 V module for everything you build later. Add screw terminals at the input and the output.'
    },
    {
      id: 'blinker', title: '555 blinker',
      goal: 'Meet the 555 timer, and choose the speed with two resistors and a capacitor.',
      dt: 1e-3, rate: 1,
      parts: [
        chip('U1', 'NE555', 14, 8),
        W('W1', 'T+14', 'j14', 'red'),
        W('W2', 'a14', 'B-14', 'black'),
        W('W3', 'T+18', 'd17', 'red', -6),
        W('W4', 'd15', 'd11', 'yellow'),
        W('W5', 'f11', 'e11', 'yellow'),
        W('W6', 'g16', 'g11', 'yellow'),
        W('W7', 'T+20', 'j20', 'red'),
        W('W8', 'a9', 'B-9', 'black'),
        W('W9', 'a22', 'B-22', 'black'),
        R('R1', 10 * k, 'i20', 'i15'),
        R('R2', 47 * k, 'h15', 'h11'),
        R('R3', 470, 'c16', 'c21'),
        LED('LED1', 'red', 'b21', 'b22'),
        C('C1', 10 * u, 'b11', 'b9'),
        BAT(['T+1', 'B-1'])
      ],
      sch: {
        parts: { BAT1: [0, 1, 0, 17], R1: [4, 1, 4, 7], R2: [4, 7, 4, 11], C1: [4, 11, 4, 17], U1: [10, 9], R3: [14, 9, 18, 9], LED1: [18, 9, 18, 17] },
        left: ['R2'],
        wires: ['0,1 4,1 9,1 11,1', '4,7 6,7', '4,11 5,11 6,11', '5,11 5,9 6,9', '9,4 9,1', '11,4 11,1', '9,14 9,17', '0,17 4,17 9,17 18,17']
      },
      how: [
        'Inside the 555 are two comparators watching the voltage on C1. Below one third of the supply, the output goes high. Above two thirds, it goes low.',
        'While the output is high, C1 charges through R1 and R2. When it goes low, pin 7 connects to ground and C1 empties through R2. So C1 moves up and down between 3 V and 6 V for ever.',
        'Both limits are fractions of the supply, so the speed does not change as the battery runs down. This is why the 555 has been popular for over 50 years.'
      ],
      sums: [['Speed', '1.44 ÷ ((R1 + 2 × R2) × C1) = 1.4 flashes per second'], ['Time on', '0.69 × (R1 + R2) × C1 = 0.39 s'], ['Time off', '0.69 × R2 × C1 = 0.32 s']],
      scope: [{ at: 'C1.0', name: 'C1 voltage' }, { at: 'U1.2', name: 'Output, pin 3' }], span: 3, max: 9,
      measure: [
        { label: 'Supply at pin 8', red: 'U1.7', black: 'U1.0' },
        { label: 'Control voltage at pin 5', red: 'U1.4', black: 'U1.0' }
      ],
      tries: [
        { name: 'Use 1 µF for C1', set: { C1: { value: 1 * u } }, say: 'Ten times faster, about 14 flashes a second. Any faster and your eye sees steady light.' },
        { name: 'Use 100 kΩ for R2', set: { R2: { value: 100 * k } }, say: 'About half the speed, and the on and off times become nearly equal.' },
        { name: 'Use 100 kΩ for R1', set: { R1: { value: 100 * k } }, say: 'The off time is the same but the on time is longer. R1 is only used while charging.' }
      ],
      trouble: [
        ['LED stays on', 'C1 is not connected or pins 2 and 6 are not joined.'],
        ['Nothing at all', 'Check that the notch or dot is on the left, so pin 1 is bottom left. Then check 9 V between pins 8 and 1.'],
        ['Chip gets hot', 'It is in the wrong way round. Disconnect quickly. It may have survived.'],
        ['Flashes at random', 'Pin 4 must go to +. Left open, it picks up noise and resets the chip.']
      ],
      solder: 'Use an 8-pin socket. Solder the socket, then push the chip in at the end. It protects the chip from heat and lets you swap it.'
    },
    {
      id: 'theremin', title: 'Light theremin',
      goal: 'Play notes by moving the shadow of your hand over a light sensor.',
      dt: 5e-6, rate: 0.04,
      parts: [
        chip('U1', 'NE555', 14, 8),
        W('W1', 'T+14', 'j14', 'red'),
        W('W2', 'a14', 'B-14', 'black'),
        W('W3', 'T+18', 'd17', 'red', -6),
        W('W4', 'd15', 'd11', 'yellow'),
        W('W5', 'f11', 'e11', 'yellow'),
        W('W6', 'g16', 'g11', 'yellow'),
        W('W7', 'T+20', 'j20', 'red'),
        W('W8', 'a9', 'B-9', 'black'),
        R('R1', 1 * k, 'i20', 'i15'),
        R('R2', 100, 'c16', 'c21'),
        CC('C1', 100 * n, 'b11', 'b9'),
        { id: 'LDR1', type: 'LDR', at: ['h15', 'h11'] },
        C('C2', 100 * u, 'e21', 'e23'),
        { id: 'SPK1', type: 'SPK', at: ['b23', 'B-26'] },
        BAT(['T+1', 'B-1'])
      ],
      ctl: { LDR1: 30 },
      sch: {
        parts: { BAT1: [-1, 1, -1, 17], R1: [3, 1, 3, 7], LDR1: [3, 7, 3, 11], C1: [3, 11, 3, 17], U1: [10, 9], R2: [14, 9, 18, 9], C2: [18, 9, 22, 9], SPK1: [22, 9, 22, 17] },
        left: ['LDR1'],
        wires: ['-1,1 3,1 9,1 11,1', '3,7 6,7', '3,11 5,11 6,11', '5,11 5,9 6,9', '9,4 9,1', '11,4 11,1', '9,14 9,17', '-1,17 3,17 9,17 22,17']
      },
      how: [
        'It is the blinker again, a hundred times faster. C1 is 100 times smaller, so the output switches hundreds of times a second. Your ear hears that as a note.',
        'The LDR replaces the timing resistor. More light means less resistance, faster charging and a higher note. Your hand’s shadow lowers it.',
        'C2 blocks the steady part of the output and passes only the changes. A speaker needs that, because steady current just heats its coil. R2 keeps the current at a level the 555 can handle.'
      ],
      sums: [['Dim light, LDR = 7 kΩ', '1.44 ÷ (15 kΩ × 100 nF) = 960 Hz'], ['Hand close, LDR = 50 kΩ', '1.44 ÷ (101 kΩ × 100 nF) = 143 Hz']],
      scope: [{ at: 'C1.0', name: 'C1 voltage' }, { at: 'U1.2', name: 'Output, pin 3' }], span: 6e-3, max: 9, trig: 1,
      measure: [
        { label: 'Supply at pin 8', red: 'U1.7', black: 'U1.0' },
        { label: 'Control voltage at pin 5', red: 'U1.4', black: 'U1.0' }
      ],
      tries: [
        { name: 'Use 10 nF for C1', set: { C1: { value: 10 * n } }, say: 'Ten times higher, close to the limit of hearing.' },
        { name: 'Almost dark', set: {}, ctl: { LDR1: 1 }, say: 'The note falls to a slow growl. Each click is one cycle of the 555.' }
      ],
      trouble: [
        ['No sound', 'Touch the speaker leads briefly to the battery clip. A good speaker clicks. Then check C2 and pin 4.'],
        ['A very high squeal only', 'Too much light. Work in a dim room or put a paper tube around the LDR.'],
        ['Very quiet', 'Rest the speaker on a box or in a cup. Without an enclosure, sound from the back cancels the front.']
      ],
      solder: 'Use thin flexible wire for the speaker and knot it or glue it down, so that pulling the wire does not pull on the joint.'
    },
    {
      id: 'steady', title: 'Steady-hand game',
      goal: 'Guide a loop along a bent wire. Touch the wire and the buzzer gives you away.',
      dt: 1e-3, rate: 1,
      parts: [
        Q('Q1', 'b15', 'b16', 'b17'),
        W('W1', 'f22', 'e22', 'yellow'),
        W('W2', 'f16', 'e16', 'yellow'),
        W('W3', 'a24', 'B-24', 'black'),
        W('W4', 'a15', 'B-15', 'black'),
        W('W5', 'T+18', 'i18', 'red'),
        W('W6', 'T+10', 'j10', 'red'),
        W('W7', 'e17', 'f13', 'blue', -6),
        R('R1', 100, 'g26', 'g22'),
        R('R2', 10 * k, 'h22', 'h16'),
        R('R3', 470, 'g18', 'e18'),
        LED('LED1', 'red', 'd18', 'd17'),
        C('C1', 100 * u, 'c22', 'c24'),
        { id: 'BZ1', type: 'BUZ', at: ['h10', 'h13'] },
        { id: 'LOOP1', type: 'LOOP', at: ['T+28', 'j26'] },
        BAT(['T+1', 'B-1'])
      ],
      sch: {
        parts: { BAT1: [1, 1, 1, 15], LOOP1: [5, 1, 5, 5], R1: [5, 5, 5, 9], C1: [5, 9, 5, 15], R2: [5, 9, 10, 9], Q1: [10, 9], BZ1: [12, 1, 12, 7], R3: [16, 1, 16, 4], LED1: [16, 4, 16, 7] },
        wires: ['1,1 5,1 12,1 16,1', '12,7 16,7', '12,11 12,15', '1,15 5,15 12,15']
      },
      how: [
        'The bent wire and the loop in your hand are the two halves of a switch. When they touch, current flows and C1 fills up in a hundredth of a second, so even the lightest touch counts.',
        'C1 then feeds the transistor’s base through R2 for about two seconds. You cannot hide a quick touch, because the buzzer keeps going after you have moved away.',
        'This is the fade-out light and the transistor switch joined together. Most circuits are built from small blocks like these.'
      ],
      sums: [['Time to fill C1', '100 Ω × 100 µF = 0.01 s'], ['Time constant of the buzz', '10 kΩ × 100 µF = 1 s']],
      scope: [{ at: 'C1.0', name: 'C1 voltage' }], span: 5, max: 9,
      measure: [
        { label: 'C1 while touching', red: 'C1.0', black: 'C1.1', when: { LOOP1: 1 }, t: 1 },
        { label: 'Across the buzzer while touching', red: 'BZ1.0', black: 'BZ1.1', when: { LOOP1: 1 }, t: 1 }
      ],
      tries: [
        { name: 'Use 470 µF for C1', set: { C1: { value: 470 * u } }, say: 'Each mistake now costs almost five times as much noise.' },
        { name: 'Take out C1', set: { C1: { gone: true } }, say: 'The buzzer only sounds during the touch. Quick touches are easy to miss.' }
      ],
      trouble: [
        ['Buzzer never stops', 'The loop is resting on the wire, or the start of the wire is not insulated. Wrap tape around both ends as parking places.'],
        ['LED works but no sound', 'The buzzer is backwards, or it is a passive type. The + mark goes to the + rail.'],
        ['Touches are missed', 'Copper wire tarnishes. Rub the wire and the loop with fine sandpaper.']
      ],
      solder: 'Bend the track from 1 mm bare copper wire or a coat hanger and fix it to a piece of wood. The joints on thick wire need more heat, so hold the iron there longer before you add solder.'
    },
    {
      id: 'piano', title: 'Mini piano',
      goal: 'Play five notes, from C to G, with one 555 and a chain of resistors.',
      dt: 1e-5, rate: 0.1,
      parts: [
        chip('U1', 'NE555', 17, 8),
        SW('SW1', 1, 3), SW('SW2', 4, 6), SW('SW3', 7, 9), SW('SW4', 10, 12), SW('SW5', 13, 15),
        W('W1', 'T+17', 'j17', 'red'),
        W('W2', 'a17', 'B-17', 'black'),
        W('W3', 'T+21', 'd20', 'red', -6),
        W('W4', 'T+22', 'j22', 'red'),
        W('W5', 'b3', 'b6', 'yellow'),
        W('W6', 'c6', 'c9', 'yellow'),
        W('W7', 'b9', 'b12', 'yellow'),
        W('W8', 'c12', 'c15', 'yellow'),
        W('W9', 'd15', 'd18', 'yellow'),
        W('W10', 'c18', 'g19', 'yellow'),
        R('R1', 1 * k, 'i22', 'i18'),
        R('R2', 18 * k, 'g18', 'g13'),
        R('R3', 2200, 'i13', 'i10'),
        R('R4', 1200, 'h10', 'h7'),
        R('R5', 2700, 'i7', 'i4'),
        R('R6', 2700, 'h4', 'h1'),
        R('R7', 100, 'c19', 'c24'),
        CC('C1', 100 * n, 'b15', 'b17'),
        C('C2', 100 * u, 'e24', 'e26'),
        { id: 'SPK1', type: 'SPK', at: ['b26', 'B-28'] },
        BAT(['T+1', 'B-1'])
      ],
      names: { SW1: 'C', SW2: 'D', SW3: 'E', SW4: 'F', SW5: 'G' },
      sch: {
        parts: {
          BAT1: [0, 1, 0, 20], R1: [22, 1, 22, 7], R2: [22, 7, 18, 7], R3: [18, 7, 14, 7], R4: [14, 7, 10, 7], R5: [10, 7, 6, 7], R6: [6, 7, 2, 7],
          SW5: [18, 7, 18, 11], SW4: [14, 7, 14, 11], SW3: [10, 7, 10, 11], SW2: [6, 7, 6, 11], SW1: [2, 7, 2, 11],
          C1: [22, 11, 22, 20], U1: [28, 9], R7: [32, 9, 36, 9], C2: [36, 9, 40, 9], SPK1: [40, 9, 40, 20]
        },
        wires: ['0,1 22,1 27,1 29,1', '22,7 24,7', '2,11 6,11 10,11 14,11 18,11 22,11 23,11 24,11', '23,11 23,9 24,9', '27,4 27,1', '29,4 29,1', '27,14 27,20', '0,20 22,20 27,20 40,20']
      },
      how: [
        'Each key connects a different amount of resistance between pin 7 and C1. For G that is only R2. For F it is R2 + R3, and so on down the chain. More resistance means a slower 555 and a lower note.',
        'With no key pressed, C1 has no way to charge, so the 555 waits silently. Press two keys and the higher note wins, because the current takes the shorter way through the chain.',
        'Musical notes are ratios. If your C1 is not exactly 100 nF, the whole piano shifts up or down, but it stays in tune with itself.'
      ],
      sums: [['G, 18 kΩ', '1.44 ÷ ((1 + 36) kΩ × 100 nF) = 389 Hz'], ['C, 26.8 kΩ', '1.44 ÷ ((1 + 53.6) kΩ × 100 nF) = 264 Hz'], ['A real piano', 'G = 392 Hz, middle C = 262 Hz']],
      scope: [{ at: 'C1.0', name: 'C1 voltage' }, { at: 'U1.2', name: 'Output, pin 3' }], span: 12e-3, max: 9, trig: 1,
      measure: [
        { label: 'Supply at pin 8', red: 'U1.7', black: 'U1.0' },
        { label: 'Control voltage at pin 5', red: 'U1.4', black: 'U1.0' }
      ],
      tries: [
        { name: 'Use 47 nF for C1', set: { C1: { value: 47 * n } }, say: 'Press the keys. Everything is about one octave higher, and still in tune.' },
        { name: 'Use 10 kΩ for R2', set: { R2: { value: 10 * k } }, say: 'Now it is out of tune. R2 belongs to every note, but it changes the high notes more than the low ones.' }
      ],
      trouble: [
        ['One key is silent', 'That button is turned by 90° or a leg is bent under it.'],
        ['One key always sounds', 'The button is turned by 90°, so it is permanently on.'],
        ['Notes in the wrong order', 'Two resistors are swapped. Check the colours: 18k is brown-grey-orange, 2.2k is red-red-red, 1.2k is brown-red-red, 2.7k is red-violet-red.']
      ],
      solder: 'Fit all five buttons and solder one leg of each. Line them up straight, then solder the other legs. Straight keys make the piano much nicer to play.'
    },
    {
      id: 'chaser', title: 'LED chaser',
      goal: 'Count pulses with a 4017 chip, and send a light around a ring of six LEDs.',
      dt: 1e-3, rate: 1,
      parts: [
        chip('U1', 'NE555', 7, 8),
        chip('U2', 'CD4017', 14, 16),
        W('W1', 'T+7', 'j7', 'red'),
        W('W2', 'a7', 'B-7', 'black'),
        W('W3', 'T+11', 'd10', 'red', -6),
        W('W4', 'd8', 'd4', 'yellow'),
        W('W5', 'f4', 'e4', 'yellow'),
        W('W6', 'g9', 'g4', 'yellow'),
        W('W7', 'T+12', 'j12', 'red'),
        W('W8', 'a2', 'B-2', 'black'),
        W('W9', 'T+14', 'j14', 'red'),
        W('W10', 'a21', 'B-21', 'black'),
        W('W11', 'T-22', 'B-22', 'black'),
        W('W12', 'j17', 'T-17', 'black'),
        W('W13', 'c9', 'g16', 'orange', -14),
        W('W14', 'd18', 'g15', 'blue'),
        W('W15', 'c16', 'c23', 'green', -6),
        W('W16', 'b15', 'e26', 'white', 18),
        W('W17', 'd17', 'e29', 'green', -10),
        W('W18', 'c20', 'f29', 'white', -6),
        W('W19', 'g20', 'j26', 'green', -8),
        W('W20', 'c14', 'j23', 'white', -10),
        R('R1', 10 * k, 'i12', 'i8'),
        R('R2', 100 * k, 'h8', 'h4'),
        R('R3', 470, 'c24', 'B-24'),
        R('R4', 470, 'c27', 'B-27'),
        R('R5', 470, 'c30', 'B-30'),
        R('R6', 470, 'h30', 'T-30'),
        R('R7', 470, 'h27', 'T-27'),
        R('R8', 470, 'h24', 'T-24'),
        LED('LED1', 'red', 'd23', 'd24'),
        LED('LED2', 'yellow', 'd26', 'd27'),
        LED('LED3', 'green', 'd29', 'd30'),
        LED('LED4', 'red', 'g29', 'g30'),
        LED('LED5', 'yellow', 'g26', 'g27'),
        LED('LED6', 'green', 'g23', 'g24'),
        C('C1', 1 * u, 'b4', 'b2'),
        BAT(['T+1', 'B-1'])
      ],
      sch: {
        parts: {
          BAT1: [0, 1, 0, 18], R1: [4, 1, 4, 7], R2: [4, 7, 4, 11], C1: [4, 11, 4, 18], U1: [10, 9], U2: [23, 9],
          LED1: [27, 3, 31, 3], R3: [31, 3, 35, 3], LED2: [27, 5, 31, 5], R4: [31, 5, 35, 5], LED3: [27, 7, 31, 7], R5: [31, 7, 35, 7],
          LED4: [27, 9, 31, 9], R6: [31, 9, 35, 9], LED5: [27, 11, 31, 11], R7: [31, 11, 35, 11], LED6: [27, 13, 31, 13], R8: [31, 13, 35, 13]
        },
        left: ['R2'],
        wires: ['0,1 4,1 9,1 11,1 23,1', '4,7 6,7', '4,11 5,11 6,11', '5,11 5,9 6,9', '9,4 9,1', '11,4 11,1', '9,14 9,18', '14,9 19,9',
          '19,11 16,11 16,18', '27,15 28,15 28,17 17,17 17,13 19,13', '35,3 35,5 35,7 35,9 35,11 35,13 35,18', '0,18 4,18 9,18 16,18 23,18 35,18']
      },
      how: [
        'The 4017 is a counter. Each time its clock pin goes from low to high, it moves one step: output 0 goes off and output 1 comes on, and so on. Only one output is on at a time.',
        'The 555 supplies the steady pulses. This division of work is common: one part makes the time, another decides what happens.',
        'The chip can count to ten. We only want six, so output 6 is wired to the reset pin. The moment output 6 turns on, it sends the counter back to 0. That takes less than a millionth of a second, so you never see it.'
      ],
      sums: [['Steps per second', '1.44 ÷ (210 kΩ × 1 µF) = 6.9'], ['One lap', '6 ÷ 6.9 = 0.9 s']],
      scope: [{ at: 'U1.2', name: 'Clock' }, { at: 'U2.2', name: 'Output 0, pin 3' }], span: 2, max: 9,
      measure: [
        { label: 'Supply at U2 pin 16', red: 'U2.15', black: 'U2.7' },
        { label: 'Clock inhibit, U2 pin 13', red: 'U2.12', black: 'U2.7' }
      ],
      tries: [
        { name: 'Use 10 kΩ for R2', set: { R2: { value: 10 * k } }, say: 'Seven times faster. The dots blur into a ring.' },
        { name: 'Remove the reset wire (W14)', set: { W14: { gone: true } }, say: 'The counter goes all the way to ten, so there is a pause while the four unused outputs take their turn.' }
      ],
      trouble: [
        ['Skips or runs at random', 'An input is not connected. Pins 13 and 15 must never float on a CMOS chip.'],
        ['Stuck on one LED', 'No clock. Move the clock wire to another LED’s input to see if the 555 is pulsing.'],
        ['Wrong order', 'The outputs are not in order around the chip. Count pin numbers from the notch: 3, 2, 4, 7, 10, 1.'],
        ['One LED is dark', 'That LED is backwards, or its wire is one column off.']
      ],
      solder: 'Use sockets for both chips. The CD4017 can be damaged by static, so touch something earthed before you handle it, and fit it last.'
    },
    {
      id: 'alarm', title: 'Temperature alarm',
      goal: 'Compare a sensor with a knob setting, and sound a buzzer when it gets too warm.',
      dt: 1e-3, rate: 1,
      parts: [
        chip('U1', 'LM358', 16, 8),
        { id: 'POT1', type: 'POT', value: 10 * k, at: ['e3', 'e5', 'e7'], dir: 'up' },
        Q('Q1', 'b10', 'b11', 'b12'),
        W('W1', 'T+16', 'j16', 'red'),
        W('W2', 'a19', 'B-19', 'black'),
        W('W3', 'T+2', 'c7', 'red', 50),
        W('W4', 'a3', 'B-3', 'black'),
        W('W5', 'd5', 'd17', 'yellow', -6),
        W('W6', 'a10', 'B-10', 'black'),
        W('W7', 'e12', 'f11', 'blue'),
        W('W8', 'j11', 'j13', 'blue'),
        W('W9', 'T+8', 'j8', 'red'),
        W('W10', 'd18', 'd23', 'orange'),
        W('W11', 'T+26', 'd26', 'red'),
        W('W12', 'a28', 'B-28', 'black'),
        R('R1', 10 * k, 'c23', 'c28'),
        R('R2', 470 * k, 'b16', 'b23'),
        R('R3', 4700, 'c16', 'c11'),
        R('R4', 470, 'T+14', 'h14'),
        { id: 'NTC1', type: 'NTC', at: ['e26', 'e23'] },
        LED('LED1', 'red', 'g14', 'g13'),
        { id: 'BZ1', type: 'BUZ', at: ['h8', 'h11'] },
        BAT(['T+1', 'B-1'])
      ],
      ctl: { NTC1: 25, POT1: 0.6 },
      sch: {
        parts: {
          BAT1: [0, 0, 0, 18], POT1: [4, 18, 4, 0], NTC1: [8, 0, 8, 7], R1: [8, 7, 8, 18], U1: [13, 8], R2: [18, 3, 14, 3], R3: [18, 8, 22, 8],
          Q1: [22, 8], BZ1: [24, 0, 24, 6], R4: [28, 0, 28, 3], LED1: [28, 3, 28, 6]
        },
        left: ['NTC1'],
        wires: ['0,0 4,0 8,0 13,0 24,0 28,0', '8,7 10,7', '10,7 10,3 14,3', '6,9 10,9', '18,3 18,8', '16,8 18,8', '13,5 13,0', '13,11 13,18', '24,6 28,6', '24,10 24,18', '0,18 4,18 8,18 13,18 24,18']
      },
      how: [
        'The sound light used an op-amp as an amplifier. Without that feedback to the − input it becomes a comparator. If its + input is even slightly above its − input, the output goes high. If not, it goes low.',
        'The − input gets a fixed voltage from the knob. The + input gets a voltage from the thermistor divider, which rises with temperature because an NTC’s resistance falls as it warms up.',
        'R2 feeds a little of the output back to the + input. Once the alarm is on, the temperature must fall by almost 1 °C before it goes off again. This is called hysteresis, and it stops the buzzer from chattering right at the limit.'
      ],
      sums: [['Sensor at 25 °C', '10 kΩ ÷ (10 kΩ + 10 kΩ) × 9 V = 4.5 V'], ['Sensor at 35 °C', '10 kΩ ÷ (6.5 kΩ + 10 kΩ) × 9 V = 5.5 V']],
      scope: [{ at: 'U1.2', name: 'Sensor, pin 3' }, { at: 'U1.1', name: 'Setting, pin 2' }], span: 15, max: 9,
      measure: [
        { label: 'Sensor at 25 °C', red: 'U1.2', black: 'U1.3', when: { NTC1: 25 } },
        { label: 'Sensor held in your fingers (33 °C)', red: 'U1.2', black: 'U1.3', when: { NTC1: 33, POT1: 1 } },
        { label: 'Setting with the knob in the middle', red: 'U1.1', black: 'U1.3', when: { POT1: 0.5 } }
      ],
      tries: [
        { name: 'Warm the sensor to 45 °C', set: {}, ctl: { NTC1: 45, POT1: 0.6 }, say: 'The sensor voltage passes the setting, the output jumps high and the alarm sounds.' },
        { name: 'Take out R2', set: { R2: { gone: true } }, say: 'Move the temperature slowly through the limit. On and off now happen at the same temperature, so a real sensor would make the buzzer chatter there.' }
      ],
      trouble: [
        ['Alarm always on', 'Turn the knob fully both ways. If it never stops, compare pins 2 and 3 with the meter. The output is high when pin 3 is higher.'],
        ['Works backwards', 'The thermistor and R1 are swapped. That makes a frost alarm, which is useful too.'],
        ['Buzzer clicks but does not beep', 'You have a passive buzzer. This circuit needs an active one, which beeps when connected straight to a battery.']
      ],
      solder: 'Put the thermistor on two long wires and cover each joint with heat-shrink tube. Then you can place the sensor where you need it.'
    },
    {
      id: 'sound', title: 'Sound-reactive light',
      goal: 'Amplify a microphone’s tiny signal over 200 times, until it can flash two LEDs.',
      dt: 5e-5, rate: 0.25, start: { C1: { v: 3.622 }, C2: { v: 2.876 }, C3: { v: 8.998 } },
      parts: [
        chip('U1', 'LM358', 14, 8),
        W('W1', 'T+14', 'j14', 'red'),
        W('W2', 'a17', 'B-17', 'black'),
        W('W3', 'd16', 'd20', 'orange'),
        W('W4', 'd15', 'd10', 'yellow'),
        W('W5', 'T+20', 'j20', 'red'),
        W('W6', 'T+22', 'j22', 'red'),
        W('W7', 'a24', 'B-24', 'black'),
        W('W8', 'a4', 'B-4', 'black'),
        W('W9', 'b14', 'f12', 'blue', -8),
        W('W10', 'j6', 'T-6', 'black'),
        W('W11', 'T+26', 'j26', 'red'),
        W('W12', 'f28', 'B-28', 'black'),
        W('W13', 'T-2', 'B-2', 'black'),
        R('R1', 10 * k, 'g22', 'e22'),
        R('R2', 1 * M, 'g20', 'e20'),
        R('R3', 470 * k, 'b20', 'B-20'),
        R('R4', 220 * k, 'c14', 'c10'),
        R('R5', 1 * k, 'b10', 'b6'),
        R('R6', 470, 'g12', 'g8'),
        CC('C1', 100 * n, 'c22', 'c20'),
        LED('LED1', 'red', 'i8', 'i7'),
        LED('LED2', 'red', 'g7', 'g6'),
        C('C2', 10 * u, 'c6', 'c4'),
        C('C3', 100 * u, 'g26', 'g28'),
        { id: 'MIC1', type: 'MIC', at: ['b22', 'b24'] },
        BAT(['T+1', 'B-1'])
      ],
      ctl: { MIC1: 0.5 },
      sch: {
        parts: {
          BAT1: [0, 0, 0, 19], R1: [4, 0, 4, 8], MIC1: [4, 8, 4, 19], C1: [4, 8, 8, 8], R2: [8, 0, 8, 8], R3: [8, 8, 8, 19], U1: [14, 9],
          R4: [19, 13, 15, 13], R5: [11, 13, 11, 16], C2: [11, 16, 11, 19], R6: [19, 9, 23, 9], LED1: [23, 9, 23, 14], LED2: [23, 14, 23, 19], C3: [27, 0, 27, 19]
        },
        wires: ['0,0 4,0 8,0 14,0 27,0', '8,8 11,8', '11,10 11,13', '11,13 15,13', '19,13 19,9', '17,9 19,9', '14,6 14,0', '14,12 14,19', '0,19 4,19 8,19 11,19 14,19 23,19 27,19']
      },
      how: [
        'An electret microphone changes its current slightly with sound. R1 turns that into a voltage change of a few thousandths of a volt. C1 passes the changes and blocks the steady voltage.',
        'The LM358 is an op-amp: an amplifier with two inputs. It adjusts its output until both inputs are equal. R4 and R5 return only 1/221 of the output to the − input, so the output has to move 221 times as much as the + input. Two resistors set the gain. The chip’s own gain hardly matters.',
        'R2 and R3 set the resting voltage. They are large so that they do not load the microphone. C2 stops the amplifier from multiplying that steady voltage too. At rest the output sits near 2.9 V, just too low to light two LEDs in series. Any sound pushes it above 3.6 V and they flash in time.'
      ],
      sums: [['Gain', '1 + 220 kΩ ÷ 1 kΩ = 221'], ['Resting voltage', '9 V × 470 ÷ 1470 = 2.9 V'], ['Loud voice, 10 mV at the mic', '10 mV × 221 = 2.2 V of swing']],
      scope: [{ at: 'U1.0', name: 'Output, pin 1' }], span: 0.15, max: 9,
      measure: [
        { label: 'Microphone + leg, quiet room', red: 'MIC1.0', black: 'MIC1.1', when: { MIC1: 0 }, t: 3 },
        { label: 'Output in a quiet room', red: 'U1.0', black: 'U1.3', when: { MIC1: 0 }, t: 3 },
        { label: 'Bias at pin 3', red: 'U1.2', black: 'U1.3', when: { MIC1: 0 }, t: 3 }
      ],
      tries: [
        { name: 'Use 22 kΩ for R4', set: { R4: { value: 22 * k } }, say: 'The gain drops to 23. Only very loud sounds light the LEDs now.' },
        { name: 'Shout', set: {}, ctl: { MIC1: 1 }, say: 'The output cannot go below 0 V, so the bottom of the wave is cut flat. That is clipping, which you know as distortion.' }
      ],
      trouble: [
        ['LEDs are always on', 'Check C2 and R5. Without C2 the steady voltage is multiplied as well and the output goes to its limit.'],
        ['No reaction to sound', 'The microphone may be backwards. The leg joined to its metal case is the − leg. The + leg should read about 6 to 7 V, and anything from 2 to 8 V is fine.'],
        ['Flashes by itself', 'The battery is weak or C3 is missing. The amplifier is picking up its own supply changes.']
      ],
      solder: 'Keep the wires between the microphone, C1 and pin 3 short. That part of the circuit carries the smallest signal and picks up hum.'
    },
    {
      id: 'motor', title: 'Motor speed control',
      goal: 'Control a motor’s speed without wasting power, by switching it very quickly.',
      dt: 1e-5, rate: 0.1, start: { M1: { e: 3.68 }, C2: { v: 5.95 } },
      parts: [
        chip('U1', 'NE555', 14, 8),
        { id: 'POT1', type: 'POT', value: 10 * k, at: ['f9', 'f7', 'f5'], dir: 'down' },
        W('W1', 'T+14', 'j14', 'red'),
        W('W2', 'a14', 'B-14', 'black'),
        W('W3', 'T+18', 'd17', 'red', -6),
        W('W4', 'i7', 'i15', 'yellow', -4),
        W('W5', 'g12', 'g16', 'orange'),
        W('W6', 'f12', 'e12', 'orange'),
        W('W7', 'd12', 'd15', 'orange'),
        W('W8', 'a10', 'B-10', 'black'),
        W('W9', 'T+20', 'j20', 'red'),
        W('W10', 'a23', 'B-23', 'black'),
        W('W11', 'b22', 'b27', 'blue', -6),
        W('W12', 'T+27', 'j27', 'red'),
        W('W13', 'T+23', 'j23', 'red'),
        W('W14', 'f25', 'B-25', 'black'),
        R('R1', 1 * k, 'h20', 'h15'),
        R('R2', 100, 'c16', 'c21'),
        R('R3', 10 * k, 'b21', 'B-21'),
        D('D1', '1N4148', 'h9', 'h12'),
        D('D2', '1N4148', 'j12', 'j5'),
        D('D3', '1N4007', 'e27', 'g27'),
        CC('C1', 100 * n, 'b12', 'b10'),
        { id: 'Q1', type: 'NMOS', value: 'IRLZ44N', at: ['d21', 'd22', 'd23'] },
        C('C2', 100 * u, 'g23', 'g25'),
        { id: 'M1', type: 'MOTOR', at: ['T+29', 'c27'] },
        BAT(['T+1', 'B-1'], 6)
      ],
      ctl: { POT1: 0.5 },
      sch: {
        parts: {
          BAT1: [-3, 0, -3, 18], POT1: [5, 4, 5, 10], D1: [3, 4, 3, 14], D2: [5, 14, 5, 10], R1: [8, 0, 8, 7], U1: [14, 9], C1: [8, 14, 8, 18], R2: [18, 9, 22, 9], R3: [22, 9, 22, 18],
          Q1: [23, 9], M1: [25, 0, 25, 7], D3: [29, 7, 29, 0], C2: [33, 0, 33, 18]
        },
        left: ['D1'],
        wires: ['-3,0 8,0 13,0 15,0 25,0 29,0 33,0', '5,4 3,4', '7,7 8,7 10,7', '3,14 5,14 8,14', '8,14 8,11 9,11 10,11', '9,11 9,9 10,9', '13,4 13,0', '15,4 15,0', '13,14 13,18', '22,9 23,9', '25,7 29,7', '25,11 25,18', '-3,18 8,18 13,18 22,18 25,18 33,18']
      },
      how: [
        'The transistor is either fully on or fully off, more than a thousand times a second. The motor is too heavy to follow, so it responds to the average. On for half the time gives about half the power. This is pulse-width modulation, or PWM.',
        'The two diodes split the knob’s track. C1 charges through one side and empties through the other, so turning the knob makes one shorter and the other longer. The pulse width changes while the speed of the pulses stays nearly the same.',
        'The MOSFET is a switch controlled by voltage, not current. Use a logic-level type such as the IRLZ44N, which turns fully on with the 4.5 V available here. A motor’s coil fights every switch-off with a voltage spike, and D3 gives that current a safe path. Without D3 the spike can destroy the transistor.'
      ],
      sums: [['Pulse speed', 'about 1.44 ÷ (11 kΩ × 100 nF) = 1.3 kHz'], ['Heat in a slow-down resistor', '3 V × 0.2 A = 0.6 W wasted'], ['Heat in the MOSFET', 'less than 0.01 W']],
      scope: [{ at: 'U1.2', name: 'Gate drive, pin 3' }, { at: 'C1.0', name: 'C1 voltage' }], span: 3e-3, max: 6, trig: 0,
      measure: [
        { label: 'Average across the motor, knob at half', red: 'M1.0', black: 'M1.1', when: { POT1: 0.5 }, avg: 0.02, t: 2 },
        { label: 'Supply at pin 8', red: 'U1.7', black: 'U1.0', when: { POT1: 0.5 }, avg: 0.02, t: 0.1 }
      ],
      tries: [
        { name: 'Slowest setting', set: {}, ctl: { POT1: 0 }, say: 'Short pulses. The motor may hum without turning, because each pulse is too short to beat friction.' },
        { name: 'Fastest setting', set: {}, ctl: { POT1: 1 }, say: 'The output is on nearly all the time.' },
        { name: 'Remove D3', set: { D3: { gone: true } }, say: 'Look at the voltage on the MOSFET’s drain with the red probe. Spikes appear at every switch-off. Do not try this with real parts.' }
      ],
      trouble: [
        ['Motor always at full speed', 'The MOSFET is turned around or damaged. With the printed side facing you, the legs are gate, drain, source.'],
        ['Motor twitches but does not turn', 'Turn the knob up. If it still fails, the batteries are weak. A small 9 V battery cannot run a motor.'],
        ['MOSFET gets hot', 'It is not turning on fully. Check that the part number starts with IRL, not IRF.'],
        ['The 555 resets when the motor starts', 'Motor noise on the supply. Fit C2, and solder a 100 nF capacitor straight across the motor terminals.']
      ],
      solder: 'The motor current flows through the + bus, the MOSFET and the − bus. Use thick wire or a generous line of solder there. The 555 side can stay thin.'
    }
  ];

  // ------------------------------------------------------------------ Dice
  // Same board as the chaser, with a faster clock and a button that starts and stops it.
  {
    const base = LESSONS.find(l => l.id === 'chaser');
    const parts = base.parts.filter(p => p.id !== 'BAT1' && p.id !== 'W3').map(p =>
      p.id === 'C1' ? CC('C1', 100 * n, 'b4', 'b2') : p.type === 'LED' ? { ...p, color: 'red' } : p);
    const at = parts.findIndex(p => p.id === 'W4');
    parts.splice(at, 0, W('W3', 'T+11', 'j11', 'red'), W('W21', 'd10', 'd13', 'purple'));
    parts.splice(2, 0, SW('SW1', 11, 13));
    parts.splice(parts.findIndex(p => p.id === 'LED1'), 0, R('R9', 10 * k, 'b10', 'B-10'));
    parts.push(BAT(['T+1', 'B-1']));
    LESSONS.push({
      id: 'dice', title: 'Electronic dice',
      goal: 'Hold the button to roll. Let go, and one of six lights stays on.',
      dt: 5e-4, rate: 1,
      parts,
      names: { SW1: 'Roll' },
      sch: {
        parts: { ...base.sch.parts, BAT1: [-4, -3, -4, 18], R1: [4, 3, 4, 7], SW1: [9, -3, 9, 1], R9: [0, 2, 0, 18] },
        left: ['R2', 'R9', 'SW1'],
        wires: ['-4,-3 4,-3 9,-3 11,-3 23,-3', '4,-3 4,3', '23,-3 23,1', '4,7 6,7', '4,11 5,11 6,11', '5,11 5,9 6,9', '9,4 9,2 9,1', '9,2 0,2', '11,4 11,-3', '9,14 9,18',
          ...base.sch.wires.slice(7, 11), '-4,18 0,18 4,18 9,18 16,18 23,18 35,18']
      },
      how: [
        'This is the LED chaser running about ten times faster: 70 steps a second. At that speed all six lights seem to glow at once, and nobody can choose where it stops.',
        'The button controls pin 4, the 555’s reset. While you hold it, pin 4 is high and the clock runs. When you let go, R9 pulls pin 4 to 0 V, the clock stops and the counter keeps its last position.',
        'R9 is called a pull-down resistor. Without it, pin 4 would be connected to nothing when the button is open, and the dice might keep rolling by itself.'
      ],
      sums: [['Steps per second', '1.44 ÷ (210 kΩ × 100 nF) = 69'], ['One lap of six', '0.09 s, far faster than you can react']],
      scope: [{ at: 'U1.2', name: 'Clock' }, { at: 'U1.3', name: 'Reset, pin 4' }], span: 0.5, max: 9,
      measure: [
        { label: 'Pin 4, button released', red: 'U1.3', black: 'U1.0', when: { SW1: 0 } },
        { label: 'Pin 4, button held', red: 'U1.3', black: 'U1.0', when: { SW1: 1 } }
      ],
      tries: [
        { name: 'Use 1 µF for C1', set: { C1: { value: 1 * u } }, say: 'Seven steps a second. Now you can cheat by letting go at the right moment.' },
        { name: 'Remove the reset wire (W14)', set: { W14: { gone: true } }, say: 'Sometimes no light is left on, because the counter stopped on one of the four unused outputs.' }
      ],
      trouble: [
        ['It never stops rolling', 'R9 is missing or the button is turned by 90°.'],
        ['It never rolls', 'Measure pin 4 with the button held. It should be at the battery voltage.'],
        ['One number never comes up', 'That LED is backwards or its wire is one column off.']
      ],
      solder: 'Write the numbers 1 to 6 next to the LEDs before you put it in a box. If you already soldered the chaser, you can change it into this one: swap C1, and add the button and R9.'
    });
  }

  const order = LEVELS.flatMap(l => l.lessons);
  LESSONS.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  LESSONS.forEach((l, j) => { l.no = j + 1; l.level = LEVELS.find(v => v.lessons.includes(l.id)).id; });

  Object.assign(ZTC, { LEVELS, LESSONS });
})(typeof window !== 'undefined' ? window : globalThis);
