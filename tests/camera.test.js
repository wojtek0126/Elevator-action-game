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

test('game-over camera stops at either tower edge instead of centering outside it', () => {
    for (const dpr of [1, 2]) {
      for (const width of [320, 1440]) {
        for (const x of [0, 6, config.WORLD_W - 6, config.WORLD_W]) {
          const renderer = camera();
          renderer.canvas.width = width * dpr;
          renderer.view.dpr = dpr;
          renderer.view.selected = 1;
          renderer.focusGameOver({ floor: 10, x });
          const halfWidth = renderer.canvas.width / renderer.view.zoom / 2;
          assert.ok(renderer.view.cx - halfWidth >= 0);
          assert.ok(renderer.view.cx + halfWidth <= config.WORLD_W);
          assert.equal(renderer.view.cx, x < config.WORLD_W / 2 ? halfWidth : config.WORLD_W - halfWidth);
          assert.equal(renderer.view.zoom, 5 * dpr);
          assert.equal(renderer.view.selected, null);
        }
      }
    }
});

test('game-over camera preserves centered interior framing and clamps extreme floors', () => {
    const renderer = camera();
    const x = config.WORLD_W / 2;
    renderer.focusGameOver({ floor: 10, x });
    assert.equal(renderer.view.cx, x);
    assert.equal(renderer.view.cy, renderer.feetY(10) - 8 - renderer.canvas.height * 0.15 / renderer.view.zoom);
    const halfHeight = renderer.canvas.height / renderer.view.zoom / 2;
    renderer.focusGameOver({ floor: config.FLOORS - 1, x });
    assert.ok(renderer.view.cy - halfHeight >= -30);
    renderer.focusGameOver({ floor: config.MIN_FLOOR - 2, x });
    assert.ok(renderer.view.cy + halfHeight <= config.WORLD_H + 10);
});
