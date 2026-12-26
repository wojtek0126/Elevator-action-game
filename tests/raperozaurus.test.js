const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };
const advance = (s, seconds) => sim.advance(s, seconds, opts);

function encounter(seed = 68) {
  const s = sim.createState(seed);
  s.day = 3;
  s.shp = 3000;
  s.holidayRollDay = 3;
  sim.step(s, 0, { noPeople: true });
  const a = s.invasion.aliens.find((alien) => alien.type === 'raperozaurus');
  assert.ok(a);
  return { s, a };
}

test('occasional shift-3 encounter lands with up to two companions and survives a save', () => {
  const { s, a } = encounter();
  assert.equal(a.hp, 500);
  assert.equal(s.invasion.shipKind, 'rapRocket');
  assert.deepEqual(s.invasion.aliens.map((alien) => alien.type), ['raperozaurus', 'scoorvol', 'scoorvol']);
  assert.ok(s.invasion.aliens.every((alien) => alien.rapLeader === a.id));
  assert.equal(sim.deserialize(sim.serialize(s)).invasion.aliens[0].hp, 500);
});

test('Raperozaurus does not spawn before shift 3', () => {
  const s = sim.createState(68);
  s.day = 2;
  s.shp = 3000;
  sim.step(s, 0, { noPeople: true });
  assert.ok(!s.invasion?.aliens.some((a) => a.type === 'raperozaurus'));
});

test('concert raises joy, then produces cleanable graffiti and leaves without a kill bonus', () => {
  let { s, a } = encounter(22);
  Object.assign(a, { mode: 'wander', dropT: 0, floor: C.CANTEEN.floor, x: C.CANTEEN.x });
  const joy = s.joyTotal;
  advance(s, 0.1);
  assert.equal(a.rap.phase, 'concert');
  advance(s, 27);
  assert.equal(a.rap.phase, 'toilet');
  assert.ok(s.joyTotal > joy);
  s = sim.deserialize(sim.serialize(s));
  a = s.invasion.aliens.find((alien) => alien.type === 'raperozaurus');
  const toilet = sim.toiletLocations(s)[a.rap.toilet];
  Object.assign(a, { floor: toilet.floor, x: toilet.x });
  delete a.lift;
  advance(s, 0.1);
  assert.equal(a.rap.phase, 'tagging');
  advance(s, 4);
  assert.ok(s.incidents.some((inc) => inc.type === 'mess' && inc.kind === 'graffiti'));
  assert.equal(a.rap.phase, 'return');
  sim.deserialize(sim.serialize(s));
  Object.assign(a, { floor: C.FLOORS - 1, x: 250 });
  delete a.lift;
  const money = s.money;
  advance(s, 4.2);
  assert.equal(a.state, 'departed');
  assert.equal(s.money, money);
  sim.deserialize(sim.serialize(s));
});

test('the paid cleaning crew removes Raperozaurus graffiti', () => {
  const s = sim.createState(775);
  s.day = 3;
  s.money = 10000;
  s.upgrades.cleaningCrew1 = true;
  const graffiti = sim.addIncident(s, 'mess', 0, 100, { kind: 'graffiti', tag: 'HWDP' });
  assert.equal(sim.callCleaningCrew(s).ok, true);
  for (let i = 0; i < 600 && s.incidents.includes(graffiti); i++) advance(s, 0.25);
  assert.ok(!s.incidents.includes(graffiti));
});

test('the group naturally completes its visit and reunites at the rocket', () => {
  const { s, a } = encounter();
  s.crew.forEach((c) => Object.assign(c, {
    state: 'hidden', floor: C.STAFF_HIDEOUT_FLOOR, x: C.STAFF_HIDEOUT_X, goal: null,
  }));
  const phases = new Set();
  for (let i = 0; i < 1200 && a.state === 'active'; i++) {
    advance(s, 0.25);
    if (!phases.has(a.rap.phase)) {
      phases.add(a.rap.phase);
      sim.deserialize(sim.serialize(s));
    }
  }
  assert.deepEqual([...phases], ['canteen', 'concert', 'toilet', 'tagging', 'return', 'pickup']);
  assert.ok(s.invasion.aliens.every((alien) => alien.state === 'departed'));
  sim.deserialize(sim.serialize(s));
});

test('laser hits for 7 HP with approximately 30 percent accuracy', () => {
  const { s, a } = encounter(22);
  s.crew.forEach((c) => { c.state = 'hidden'; });
  const manager = s.crew[0];
  Object.assign(manager, { state: 'idle', floor: 2, x: 140, hp: 100, goal: null });
  Object.assign(a, { mode: 'wander', dropT: 0, floor: 2, x: 180 });
  let hits = 0;
  for (let i = 0; i < 1000; i++) {
    manager.hp = 100;
    a.rap.shotT = 0;
    sim.step(s, 0, opts);
    if (manager.hp < 100) {
      assert.equal(manager.hp, 93);
      hits++;
    }
  }
  assert.ok(hits > 250 && hits < 350, `observed ${hits} hits`);
});

test('Star Patrol can shoot the last Raperozaurus and earn its kill bonus', () => {
  const { s, a } = encounter(22);
  s.money = 10000;
  s.upgrades.starPatrol = true;
  const manager = s.crew[0];
  Object.assign(manager, { state: 'idle', floor: 0, x: 60 });
  assert.equal(sim.callStarPatrol(s, manager.id).ok, true);
  const p = s.invasion.patrol;
  p.phase = 'hunt';
  Object.assign(a, { mode: 'wander', dropT: 0, floor: 5, x: 240, hp: 5 });
  const m = p.members[0];
  Object.assign(m, { floor: 5, x: 220 });
  advance(s, 0.1);
  assert.equal(p.holdFire, false);
  assert.equal(sim.patrolCommand(s, m.id, { type: 'shoot', target: a.id }).ok, true);
  const money = s.money, joy = s.joyTotal, relief = s.divineShpOffset;
  for (let i = 0; i < 300 && a.state !== 'dead'; i++) advance(s, 0.1);
  assert.equal(a.state, 'dead');
  assert.ok(s.money >= money + 2000);
  assert.ok(s.joyTotal >= joy + 2000);
  assert.ok(s.divineShpOffset >= relief + 300);
  sim.deserialize(sim.serialize(s));
});
