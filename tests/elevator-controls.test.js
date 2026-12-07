const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function setup() {
  const s = sim.createState(211);
  const e = s.elevators[5];
  const a = s.crew[1], b = s.crew[2];
  for (const c of [a, b]) Object.assign(c, { state: 'riding', liftId: e.id, liftTarget: 29, hp: 40, stamina: 40,
    goal: { floor: 29, x: 340, intent: null } });
  Object.assign(e, { pos: 5.5, phase: 'moving', dir: 1, stops: [29], riders: [a.id, b.id], doorT: 0 });
  return { s, e, a, b };
}
function seedNear(min, max) {
  for (let seed = 0; seed < 100000; seed++) {
    const r = sim._rnd({ seed });
    if (r >= min && r < max) return seed;
  }
  throw new Error('Unable to find test seed');
}

test('emergency stop freezes between floors; controls reject opening doors there and resume without teleporting', () => {
  const { s, e } = setup();
  assert.equal(sim.controlOccupiedElevator(s, 5, 'stop').ok, true);
  assert.equal(e.pos, 5.5);
  assert.equal(sim.controlOccupiedElevator(s, 5, 'open').ok, false);
  assert.equal(sim.controlOccupiedElevator(s, 5, 'stop').ok, false);
  advance(s, 2);
  assert.equal(e.pos, 5.5);
  assert.equal(sim.controlOccupiedElevator(s, 5, 'floor', 7).ok, true);
  advance(s, 0.05);
  assert.ok(e.pos > 5.5 && e.pos < 7);
  advance(s, 1);
  assert.equal(e.pos, 7);
  assert.ok(['open', 'opening', 'closing'].includes(e.phase));
});

test('opposite-gender pair rolls 25% exactly once per emergency stop and restores both instantly for 30 seconds', () => {
  for (const [seed, success] of [[seedNear(0.2499, 0.25), true], [seedNear(0.25, 0.2501), false]]) {
    const { s, e, a, b } = setup();
    Object.assign(a, { level: 4, xp: C.TUNING.crewXpThresholds[3] });
    s.seed = seed;
    assert.equal(sim.controlOccupiedElevator(s, 5, 'stop').ok, true);
    assert.equal(e.loveT, success ? 30 : 0);
    if (success) {
      assert.equal(a.hp, sim.crewMax(a));
      assert.equal(a.stamina, sim.crewMax(a));
      assert.equal(b.hp, sim.crewMax(b));
      assert.equal(b.stamina, sim.crewMax(b));
    }
    const rng = s.seed;
    assert.equal(sim.controlOccupiedElevator(s, 5, 'stop').ok, false);
    assert.equal(s.seed, rng);
    const saved = sim.deserialize(sim.serialize(s));
    assert.equal(saved.elevators[5].manualStop, true);
    assert.equal(saved.elevators[5].loveT, e.loveT);
    advance(saved, 30);
    assert.equal(saved.elevators[5].loveT, 0);
    assert.equal(saved.elevators[5].pos, 5.5);
  }
});

test('same genders, floor-level stops and unoccupied cabins cannot trigger emergency love', () => {
  for (const mode of ['same', 'floor', 'empty']) {
    const { s, e, a, b } = setup();
    if (mode === 'same') b.gender = a.gender;
    if (mode === 'floor') e.pos = 5;
    if (mode === 'empty') e.riders = [];
    s.seed = seedNear(0, 0.01);
    const rng = s.seed;
    assert.equal(sim.controlOccupiedElevator(s, 5, 'stop').ok, mode !== 'empty');
    assert.equal(s.seed, rng);
    assert.equal(e.loveT, 0);
  }
});

test('door operations hold at served floors and cabin control cannot override fire lockdown or a fault', () => {
  const { s, e } = setup();
  e.pos = 5;
  e.phase = 'idle';
  assert.equal(sim.controlOccupiedElevator(s, 5, 'open').ok, true);
  advance(s, 1);
  assert.equal(e.phase, 'open');
  advance(s, 2);
  assert.equal(e.phase, 'open');
  assert.equal(sim.controlOccupiedElevator(s, 5, 'close').ok, true);
  advance(s, 1);
  assert.equal(e.phase, 'idle');
  assert.equal(e.doorT, 0);
  s.fireLockdown = true;
  assert.equal(sim.controlOccupiedElevator(s, 5, 'floor', 10).ok, false);
  s.fireLockdown = false;
  e.broken = true;
  assert.equal(sim.controlOccupiedElevator(s, 5, 'open').ok, false);
  e.broken = false;
  assert.equal(sim.controlOccupiedElevator(s, 5, 'floor', 10).ok, true);
});
