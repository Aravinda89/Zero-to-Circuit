# Zero to Circuit

Learn electronics by building. Run each circuit in the simulator, plug it into a breadboard, check it with a multimeter, then solder it.

19 projects, from one LED to a motor speed controller:

| Level | Projects |
| --- | --- |
| Basics | Light an LED, two lights with one button, dimmer knob, fade-out light, transistor switch, 555 blinker |
| Fun projects | Steady-hand game, light theremin, mini piano, LED chaser, electronic dice, sound-reactive light |
| Sensing and timing | Touch switch, automatic night light, stay-on timer, twin flasher |
| Advanced and useful | Steady 5 V supply, temperature alarm, motor speed control |

Every project has a live breadboard, a schematic with moving current, step-by-step building, a multimeter and graph, experiments, fault finding, and a solder board layout showing both sides. There is also a solder joint trainer, a bench guide and a parts checklist.

## Mastery

The course ends when you can calculate, build, repair and design a small circuit without help. The Mastery page keeps track of four things:

1. **Build** at least 10 projects with real parts.
2. **Pass three checks in every project.** Work out a value, find a hidden fault with the multimeter, and change the circuit to do something new.
3. **Design four circuits** on an empty board: a stair light, a dark beacon, a battery checker and an automatic fan. The simulator tests each one, and most also with a tired battery.
4. **Pass the final test**: 10 questions and 5 hidden faults from the whole course, without hints. You need 9 and 4 right.

The blank board is also open without a task, and can start from a copy of any project. Progress is saved in your browser only.

## Open it

Open `index.html` in a browser. There is nothing to install or build. An internet connection is only used for the fonts.

To put it online with GitHub Pages: Settings, Pages, Deploy from a branch, `main`, `/ (root)`.

## Safety

Everything runs from a 9 V battery or four AA cells. Never connect these circuits to mains electricity.

## How it works

| File | What it does |
| --- | --- |
| `js/solver.js` | Circuit solver: nodal analysis, Newton-Raphson, backward Euler |
| `js/board.js` | Turns breadboard holes into a circuit |
| `js/lessons.js` | The projects: parts, holes, schematics and text |
| `js/expected.js` | Expected meter readings, made by `tools/expected.js` |
| `js/draw.js` | Breadboard, schematic and solder board drawings |
| `js/mastery.js` | Questions, changes, design tasks, and the code that marks them |
| `js/faults.js` | Faults that can be found with a multimeter, made by `tools/faults.js` |
| `js/prove.js` | Checks, final test, blank board and Mastery page |
| `js/app.js` | Pages, live simulation, sound and graphs |

The simulator runs the circuit that the breadboard holes really make, so a wrong hole in a lesson gives a wrong result. The tests also check that the schematic is the same circuit.

## Tests

Needs Node.js.

```
node test/solver.test.js
node test/lessons.test.js
node test/mastery.test.js
node test/stress.test.js
```

`mastery.test.js` checks that answers agree with the simulator, that every task can be solved, and that nothing passes without doing the work. `stress.test.js` runs every project with each part missing or backwards, so that no mistake can freeze the page.

Add a project id to test one project, for example `node test/lessons.test.js dice`. After changing a circuit, run `node tools/expected.js` and `node tools/faults.js` to update the readings and the faults.
