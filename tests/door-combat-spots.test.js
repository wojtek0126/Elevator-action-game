const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;

const spots = (s, floor) => sim.doorCombatSpots(s, floor);
const has = (s, floor, kind, x) => spots(s, floor).some((spot) => spot.kind === kind && spot.x === x);

test('cover spot discovery excludes unavailable floors and obstructed doors', () => {
  const s = sim.createState(44);
  assert.deepEqual(spots(s, -1), []);
  assert.deepEqual(spots(s, config.FLOORS), []);
  assert.deepEqual(spots(s, 1.5), []);
  assert.deepEqual(spots(s, 2), []);
  assert.equal(has(s, 0, 'wc', 354), true);
  assert.equal(has(s, 0, 'door', 30), false);
  assert.equal(has(s, 1, 'door', config.STAFF_HIDEOUT_X), false);
  assert.equal(has(s, 4, 'door', 30), false);
  assert.equal(has(s, 4, 'door', 326), false);
  assert.equal(has(s, 4, 'door', 352), false);
  assert.equal(has(s, 4, 'door', 54), true);
  assert.equal(has(s, 4, 'door', 300), true);
  assert.equal(has(s, 4, 'wc', 354), true);
  assert.equal(has(s, 3, 'door', 30), false, 'fire extinguisher blocks the door');
});

test('furniture and fire dynamically block ordinary door cover', () => {
  const s = sim.createState(44);
  assert.equal(has(s, 4, 'door', 54), true);
  const chair = s.furniture.find((item) => item.floor === 4 && item.kind === 'chair');
  chair.x = 54;
  assert.equal(has(s, 4, 'door', 54), false);
  chair.stolen = true;
  assert.equal(has(s, 4, 'door', 54), true);
  s.incidents.push({ type: 'fire', floor: 4, x: 54, intensity: 1 });
  assert.equal(has(s, 4, 'door', 54), false);
  assert.equal(has(s, 4, 'door', 300), true);
  assert.equal(has(s, 4, 'wc', 354), false);
});

test('WC cover respects occupancy, jams and hostage locks', () => {
  const s = sim.createState(44);
  for (const crew of s.crew.slice(0, config.WC.capacity)) {
    Object.assign(crew, { floor: 4, state: 'toilet' });
  }
  assert.equal(sim.toiletOccupancy(s, 4), config.WC.capacity);
  assert.equal(has(s, 4, 'wc', 354), false);
  s.crew[0].state = 'idle';
  assert.equal(has(s, 4, 'wc', 354), true);
  s.incidents.push({ type: 'toiletjam', floor: 4 });
  assert.equal(has(s, 4, 'wc', 354), false);
  s.incidents.pop();
  s.invasion = { aliens: [{ id: 'hostage-taker', state: 'active', hostage: { phase: 'locked', toiletIndex: 1 } }] };
  assert.equal(has(s, 4, 'wc', 354), false);
  assert.equal(has(s, 4, 'door', 352), false, 'a locked WC does not become an ordinary door');
  s.invasion.aliens[0].hostage.phase = 'departing';
  assert.equal(has(s, 4, 'wc', 354), true);
});

test('extra WC becomes a cover spot only after construction completes', () => {
  const s = sim.createState(44);
  assert.equal(has(s, 26, 'door', 352), true);
  s.upgrades.extraToiletTier1 = true;
  s.construction = { type: 'toilet', upgrade: 'extraToiletTier1', phase: 'building' };
  assert.equal(has(s, 26, 'wc', 354), false);
  s.construction.phase = 'done';
  assert.equal(has(s, 26, 'wc', 354), true);
  assert.equal(has(s, 26, 'door', 352), false);
});
