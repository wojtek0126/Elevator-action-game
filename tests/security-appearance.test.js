const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
require('../js/render.js');
const { sim, render } = globalThis.KOE;

function withGuardSprite(run) {
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) {
        if (this.fillStyle === '#2c4c78') rectangles.push({ x, y, width, height });
      },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const s = sim.createState(20);
    Object.assign(s, { day: 3, money: 10000 });
    Object.assign(s.upgrades, { cctv: true, securityBooth: true });
    const guard = sim.hire(s, 'security').crew;
    s.crew = [guard];
    Object.assign(guard, { floor: 10, x: 180, state: 'idle', task: null, patrol: false });
    const draw = (time) => {
      rectangles.length = 0;
      const before = sim.serialize(s);
      renderer.draw(s, time, 0);
      assert.equal(sim.serialize(s), before, 'appearance must not mutate simulation state');
      return rectangles.slice();
    };
    run(guard, draw);
  } finally {
    globalThis.document = previous;
  }
}

test('both guard sprites have rounded bellies, with a visibly smaller female silhouette', () => {
  withGuardSprite((guard, draw) => {
    guard.gender = 'm';
    const male = draw(0);
    guard.gender = 'f';
    const female = draw(0);
    assert.ok(male.length >= 5 && female.length >= 5);
    assert.ok(Math.max(...male.map((row) => row.width)) > Math.max(...female.map((row) => row.width)));
    assert.ok(male[0].width < male[2].width && female[0].width < female[2].width,
      'bellies should have a rounded outline rather than a rectangular torso');
  });
});

test('guard bellies flop with walking and stairs but stay still while idle or riding', () => {
  withGuardSprite((guard, draw) => {
    for (const gender of ['m', 'f']) {
      guard.gender = gender;
      for (const state of ['idle', 'riding', 'seated']) {
        guard.state = state;
        guard.x = 180;
        assert.deepEqual(draw(0), draw(1.7), gender + ' ' + state);
      }
      guard.state = 'walk';
      guard.x = 180;
      const start = draw(0);
      const shapes = new Set([JSON.stringify(start.map((row) => ({ ...row, x: row.x - guard.x })))]);
      for (let step = 1; step <= 8; step++) {
        guard.x = 180 + step;
        shapes.add(JSON.stringify(draw(step / 8).map((row) => ({ ...row, x: row.x - guard.x }))));
      }
      assert.ok(shapes.size > 2, gender + ' walking should sway and sag, not just translate');
      guard.state = 'stairs';
      assert.notDeepEqual(draw(0), draw(0.3), gender + ' stairs');
      guard.state = 'down';
      assert.deepEqual(draw(0), [], 'downed guards retain their existing lying pose');
    }
  });
});
