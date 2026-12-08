const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/render.js');
const { config, sim, render } = globalThis.KOE;

function camera() {
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
  try {
    return render.create({ width: 320, height: 400, getContext: () => ({}) });
  } finally {
    globalThis.document = previous;
  }
}

test('crew camera follows walking positions and fractional stair progress', () => {
  const renderer = camera();
  const s = sim.createState(1);
  const c = s.crew[0];
  Object.assign(c, { floor: 10, x: config.WORLD_W / 2 });
  assert.equal(renderer.focusCrew(s, c), true);
  assert.equal(renderer.view.cy, renderer.feetY(10) - 8);
  Object.assign(c, { state: 'stairs', stairsDir: 1, stairsT: config.TUNING.stairsSecondsPerFloor / 2 });
  renderer.focusCrew(s, c);
  assert.equal(renderer.view.cy, renderer.feetY(10.5) - 8);
  c.stairsDir = -1;
  renderer.focusCrew(s, c);
  assert.equal(renderer.view.cy, renderer.feetY(9.5) - 8);
});

test('crew camera follows the actual elevator position instead of the rounded crew floor', () => {
  const renderer = camera();
  const s = sim.createState(2);
  const c = s.crew[0];
  Object.assign(c, { state: 'riding', floor: 10 });
  Object.assign(s.elevators[0], { pos: 10.25, riders: [c.id] });
  assert.equal(renderer.focusCrew(s, c), true);
  assert.equal(renderer.view.cy, renderer.feetY(10.25) - 8);
  s.elevators[0].pos = 11.75;
  renderer.focusCrew(s, c);
  assert.equal(renderer.view.cy, renderer.feetY(11.75) - 8);
  s.elevators[0].riders = [];
  assert.equal(renderer.focusCrew(s, c), false);
});

test('elevator camera follows the shaft and fractional cabin position', () => {
  const renderer = camera();
  const s = sim.createState(3);
  const e = s.elevators[3];
  e.pos = 10.25;
  renderer.focusElevator(e);
  assert.equal(renderer.view.cx, sim.doorX(e.idx));
  assert.equal(renderer.view.cy, renderer.feetY(10.25) - 8);
  e.pos = 11.75;
  renderer.focusElevator(e);
  assert.equal(renderer.view.cy, renderer.feetY(11.75) - 8);
});

test('CCTV camera follows animals and NPCs inside passenger and service elevators, including entrapment', () => {
  const renderer = camera();
  for (const kind of ['dog', 'chicken', 'regular']) {
    const s = sim.createState(4);
    const person = sim.spawnPerson(s, 10, 0, kind);
    for (const elevator of [s.elevators[0], s.elevators.find((e) => e.service)]) {
      elevator.pos = 10.375;
      elevator.riders = [person.id];
      for (const state of ['riding', 'trapped']) {
        Object.assign(person, { state, floor: 10, x: sim.doorX(elevator.idx) });
        assert.equal(renderer.focusCrew(s, person), true);
        assert.equal(renderer.view.cy, renderer.feetY(elevator.pos) - 8);
        assert.equal(renderer.view.cx, person.x);
      }
      elevator.riders = [];
    }
    assert.equal(renderer.focusCrew(s, person), false);
  }
});
