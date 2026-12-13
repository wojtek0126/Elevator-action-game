const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim, config: C } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };
const advance = (s, dt) => sim.advance(s, dt, opts);

function setup(seed = 816) {
  const s = sim.createState(seed);
  s.upgrades.extraElevatorStop = true;
  const e = s.elevators.find((lift) => !lift.service && !lift.floors.includes(C.FLOORS - 1));
  assert.ok(e, 'expected a passenger elevator without the top-floor stop');
  return { s, e, floor: C.FLOORS - 1 };
}

test('construction activation requires ownership, an active shift, and a valid unserved passenger stop', () => {
  const s = sim.createState(810);
  const e = s.elevators.find((lift) => !lift.service);
  const service = s.elevators.find((lift) => lift.service);

  assert.equal(sim.startElevatorConstruction(s, e.idx, 29).ok, false);
  s.upgrades.extraElevatorStop = true;
  for (const [field, value] of [
    ['over', { text: 'closed', clock: '00:00', day: 1 }],
    ['won', true],
    ['dayEnded', true],
  ]) {
    const paused = sim.createState(811);
    paused.upgrades.extraElevatorStop = true;
    paused[field] = value;
    assert.equal(sim.startElevatorConstruction(paused, e.idx, 29).ok, false, field);
  }
  for (const [idx, floor] of [
    [-1, 29],
    [s.elevators.length, 29],
    [service.idx, 29],
    [e.idx, e.floors[0]],
    [e.idx, 0],
    [e.idx, 1],
    [e.idx, C.FLOORS],
    [e.idx, 2.5],
  ]) {
    assert.equal(sim.startElevatorConstruction(s, idx, floor).ok, false, `${idx}, ${floor}`);
    assert.equal(s.construction, null);
  }
});

test('purchased upgrade unlocks on shift 16 and activation does not charge a second time', () => {
  const s = sim.createState(812);
  s.money = 1000000;
  s.day = 15;
  assert.equal(sim.buyUpgrade(s, 'extraElevatorStop').ok, false);
  assert.equal(s.upgrades.extraElevatorStop, undefined);
  s.day = 16;
  assert.equal(sim.buyUpgrade(s, 'extraElevatorStop').ok, true);
  const afterPurchase = s.money;
  const e = s.elevators.find((lift) => !lift.service && !lift.floors.includes(29));
  assert.ok(e);
  assert.equal(sim.startElevatorConstruction(s, e.idx, 29).ok, true);
  assert.equal(s.money, afterPurchase);
  assert.equal(sim.buyUpgrade(s, 'extraElevatorStop').ok, false);
});

test('builders arrive, set up, drill, and permanently add the selected stop in sorted order', () => {
  const { s, e, floor } = setup();
  const originalFloors = [...e.floors];
  const beforeMoney = s.money;

  assert.equal(sim.startElevatorConstruction(s, e.idx, floor).ok, true);
  const job = s.construction;
  assert.equal(job.elev, e.id);
  assert.equal(job.floor, floor);
  assert.equal(job.phase, 'arriving');
  assert.equal(job.builders.length, 2);
  assert.ok(job.builders.every((builder) => builder.hp === 100));
  assert.equal(sim.startElevatorConstruction(s, e.idx, floor - 1).ok, false);
  assert.equal(s.money, beforeMoney);

  advance(s, C.CONSTRUCTION.arrival + 0.05);
  assert.equal(job.phase, 'setup');
  assert.ok(job.builders.every((builder) => builder.floor === floor));
  advance(s, C.CONSTRUCTION.setup + 0.05);
  assert.equal(job.phase, 'working');
  advance(s, C.CONSTRUCTION.work + 0.05);

  assert.equal(job.phase, 'done');
  assert.equal(job.progress, 0);
  assert.deepEqual(e.floors, [...originalFloors, floor].sort((a, b) => a - b));
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.construction.phase, 'done');
  assert.ok(restored.elevators.find((lift) => lift.id === e.id).floors.includes(floor));
  advance(s, 1);
  assert.equal(e.floors.filter((servedFloor) => servedFloor === floor).length, 1);
});

test('passenger routing uses the new stop only after construction completes', () => {
  const { s, e, floor } = setup(819);
  s.elevators.filter((lift) => lift !== e).forEach((lift) => { lift.oos = true; });
  assert.equal(sim.startElevatorConstruction(s, e.idx, floor).ok, true);
  assert.equal(sim.planRoute(s, 0, floor), null);
  advance(s, C.CONSTRUCTION.arrival + C.CONSTRUCTION.setup + C.CONSTRUCTION.work + 0.2);
  assert.equal(s.construction.phase, 'done');
  assert.deepEqual(sim.planRoute(s, 0, floor), { elev: e.id, leg: floor });
});

test('construction pauses for a fire on its floor and resumes when the fire is cleared', () => {
  const { s, e, floor } = setup(813);
  assert.equal(sim.startElevatorConstruction(s, e.idx, floor).ok, true);
  advance(s, C.CONSTRUCTION.arrival + 0.05);
  advance(s, 2);
  const progress = s.construction.progress;

  assert.ok(sim.startFire(s, 'server', floor, 300));
  advance(s, 2);
  assert.equal(s.construction.phase, 'setup');
  assert.equal(s.construction.progress, progress);

  s.incidents = s.incidents.filter((incident) => incident.type !== 'fire');
  s.fireLockdown = false;
  advance(s, C.CONSTRUCTION.setup - progress + 0.05);
  assert.equal(s.construction.phase, 'working');
  const workProgress = s.construction.progress;
  assert.ok(sim.startFire(s, 'server', floor, 300));
  const otherFloor = Array.from({ length: C.FLOORS - 2 }, (_, index) => index + 2).find((candidate) => candidate !== floor);
  assert.ok(sim.startFire(s, 'server', otherFloor, 300));
  assert.equal(s.fireLockdown, true);
  advance(s, 2);
  assert.equal(s.construction.progress, workProgress);
  s.incidents = s.incidents.filter((incident) => incident.type !== 'fire');
  s.fireLockdown = false;
  advance(s, C.CONSTRUCTION.work - workProgress + 0.05);
  assert.equal(s.construction.phase, 'done');
});

test('construction survives save/restore and continues deterministically across a shift break', () => {
  const { s, e, floor } = setup(814);
  assert.equal(sim.startElevatorConstruction(s, e.idx, floor).ok, true);
  advance(s, C.CONSTRUCTION.arrival + C.CONSTRUCTION.setup + 12.05);
  assert.equal(s.construction.phase, 'working');

  let restored = sim.deserialize(sim.serialize(s));
  assert.deepEqual(restored.construction, s.construction);
  advance(s, 4);
  advance(restored, 4);
  assert.equal(sim.serialize(restored), sim.serialize(s));

  s.dayEnded = true;
  s.summary = { day: s.day, delivered: 0, joy: 0, money: 0, shp: 0, bonus: 0 };
  restored = sim.deserialize(sim.serialize(s));
  advance(s, 5);
  advance(restored, 5);
  assert.equal(restored.construction.progress, s.construction.progress);
  assert.equal(s.construction.phase, 'working');

  sim.nextDay(s);
  sim.nextDay(restored);
  advance(s, C.CONSTRUCTION.work + 0.05);
  advance(restored, C.CONSTRUCTION.work + 0.05);
  assert.equal(sim.serialize(restored), sim.serialize(s));
  assert.equal(s.construction.phase, 'done');
  assert.ok(e.floors.includes(floor));
  assert.ok(restored.elevators.find((lift) => lift.id === e.id).floors.includes(floor));
});

test('incapacitated builders trigger a saved replacement phase and return at full health', () => {
  const { s, e, floor } = setup(815);
  assert.equal(sim.startElevatorConstruction(s, e.idx, floor).ok, true);
  advance(s, C.CONSTRUCTION.arrival + 0.05);
  s.construction.builders.forEach((builder) => { builder.hp = 0; });
  advance(s, 0.05);
  assert.equal(s.construction.phase, 'replacement');
  const restored = sim.deserialize(sim.serialize(s));
  advance(restored, C.CONSTRUCTION.replacement + 0.05);
  assert.equal(restored.construction.phase, 'arriving');
  assert.ok(restored.construction.builders.every((builder) => builder.hp === 100));
  assert.equal(restored.construction.elev, e.id);
  assert.equal(restored.construction.floor, floor);
});

test('old saves gain an empty construction slot and malformed projects are rejected', () => {
  const old = JSON.parse(sim.serialize(sim.createState(817)));
  delete old.construction;
  assert.equal(sim.deserialize(JSON.stringify(old)).construction, null);

  const { s, e, floor } = setup(818);
  assert.equal(sim.startElevatorConstruction(s, e.idx, floor).ok, true);
  for (const mutate of [
    (state) => { state.construction.phase = 'unknown'; },
    (state) => { state.construction.floor = 1; },
    (state) => { state.construction.builders[1].id = state.construction.builders[0].id; },
    (state) => { state.construction.builders[0].hp = 101; },
    (state) => { state.upgrades.extraElevatorStop = false; },
  ]) {
    const invalid = JSON.parse(sim.serialize(s));
    mutate(invalid);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid or incompatible save file/);
  }
});
