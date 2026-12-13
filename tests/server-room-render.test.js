const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
require('../js/render.js');
const { config, sim, render } = globalThis.KOE;

test('server racks leave the full right-hand doors, windows and cooling units visible', () => {
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const s = sim.createState(20);
    s.upgrades.cooling3 = s.upgrades.cooling13 = true;
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const before = sim.serialize(s);
    renderer.draw(s, 0, 0);
    assert.equal(sim.serialize(s), before);
    for (const floor of [3, 13]) {
      const y = render.floorTop(floor);
      const racks = rectangles.filter((r) => r.color === '#1c2626' && r.y === y + 6 && r.width === 8 && r.height === 16);
      assert.equal(racks.length, 3);
      for (const dx of config.RIGHT_DOORS) {
        assert.ok(rectangles.some((r) => r.color === '#1d1d1d' && r.x === dx - 5 &&
          r.y === y + 6 && r.width === 10 && r.height === 16));
      }
      const openings = config.RIGHT_DOORS.map((dx) => [dx - 5, dx + 5])
        .concat([[313, 319], [338, 344], [372, 382]]);
      for (const rack of racks) {
        for (const [left, right] of openings) {
          assert.ok(rack.x + rack.width <= left || rack.x >= right,
            `rack at ${rack.x} overlaps an opening on floor ${floor}`);
        }
      }
      for (let floor = 1; floor < config.FLOORS; floor++) {
        const y = render.floorTop(floor);
        assert.ok(!rectangles.some((r) => r.color === '#1d1d1d' && r.x === 450 &&
          r.y === y + 6 && r.width === 10 && r.height === 16), `extra door on floor ${floor}`);
      }
    }
  } finally {
    globalThis.document = previous;
  }
});
