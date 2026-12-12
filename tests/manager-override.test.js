const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

function setup(tier = 1) {
  const s = sim.createState(84);
  s.money = 100000;
  assert.equal(sim.buyUpgrade(s, 'managerOverride1').ok, true);
  if (tier === 2) assert.equal(sim.buyUpgrade(s, 'managerOverride2').ok, true);
  const manager = s.crew[0];
  const elevator = s.elevators[0];
  Object.assign(manager, { floor: 1, x: sim.doorX(elevator.idx) });
  Object.assign(elevator, { pos: 5, phase: 'idle', dir: 1, stops: [8] });
  return { s, manager, elevator };
}

function ride(s, elevator, dest) {
  const passenger = sim.spawnPerson(s, 0, dest, 'regular');
  Object.assign(passenger, { floor: elevator.pos, state: 'riding', elev: elevator.id, leg: dest });
  elevator.riders.push(passenger.id);
  return passenger;
}

function until(s, predicate, limit = 100) {
  for (let t = 0; t < limit && !predicate(); t += 0.1) advance(s, 0.1);
  assert.ok(predicate(), 'condition did not occur within ' + limit + ' seconds');
}

test('tier 1 pickup preempts queued stops and resumes them after the manager boards', () => {
  const { s, manager, elevator } = setup();
  const passenger = ride(s, elevator, 8);
  assert.equal(sim.requestManagerOverride(s, manager.id, elevator.id).ok, true);
  until(s, () => manager.state === 'riding');
  assert.equal(elevator.pos, 1);
  assert.equal(elevator.managerOverride, undefined);
  assert.equal(passenger.state, 'riding');
  until(s, () => !elevator.riders.includes(passenger.id));
  assert.equal(passenger.floor, 8);
});

test('tier 2 holds queued trips until the manager leaves and persists across saves', () => {
  const { s, manager, elevator } = setup(2);
  const passenger = ride(s, elevator, 8);
  assert.equal(sim.requestManagerOverride(s, manager.id, elevator.id).ok, true);
  until(s, () => manager.state === 'riding');
  const loaded = sim.deserialize(sim.serialize(s));
  const lift = loaded.elevators[0];
  const boss = loaded.crew[0];
  advance(loaded, 10);
  assert.equal(lift.pos, 1);
  assert.ok(lift.riders.includes(passenger.id));
  assert.equal(sim.controlOccupiedElevator(loaded, 0, 'floor', 4).ok, true);
  until(loaded, () => lift.pos === 4 && lift.phase === 'open');
  assert.ok(lift.riders.includes(passenger.id));
  assert.equal(sim.occupyCrewElevator(loaded, boss.id, lift.id).ok, true);
  until(loaded, () => !lift.riders.includes(boss.id));
  until(loaded, () => !lift.riders.includes(passenger.id));
  assert.equal(loaded.people.find((p) => p.id === passenger.id).floor, 8);
});

test('a full elevator drops off an existing rider before priority pickup and reserves the space', () => {
  const { s, manager, elevator } = setup(2);
  const passengers = Array.from({ length: 6 }, (_, index) => ride(s, elevator, index === 0 ? 8 : 10));
  elevator.stops = [8, 10];
  assert.equal(sim.requestManagerOverride(s, manager.id, elevator.id).ok, true);
  until(s, () => !elevator.riders.includes(passengers[0].id));
  assert.equal(passengers[0].floor, 8);
  until(s, () => manager.state === 'riding');
  assert.equal(elevator.pos, 1);
  assert.equal(elevator.riders.length, 6);
  assert.ok(passengers.slice(1).every((p) => elevator.riders.includes(p.id)));
});

test('priority validates availability and cancellation, and preserves safety controls', () => {
  const { s, manager, elevator } = setup(2);
  assert.equal(sim.requestManagerOverride(s, s.crew[1].id, elevator.id).ok, false);
  elevator.broken = true;
  assert.equal(sim.requestManagerOverride(s, manager.id, elevator.id).ok, false);
  elevator.broken = false;
  assert.equal(sim.requestManagerOverride(s, manager.id, elevator.id).ok, true);
  assert.equal(sim.requestManagerOverride(s, manager.id, elevator.id).ok, true);
  assert.equal(elevator.managerOverride, undefined);
  assert.equal(sim.requestManagerOverride(s, manager.id, elevator.id).ok, true);
  elevator.broken = true;
  const position = elevator.pos;
  advance(s, 1);
  assert.equal(elevator.pos, position);
});

test('underground priority destinations first let ordinary passengers leave above ground', () => {
  const { s, manager, elevator } = setup(2);
  const passenger = ride(s, elevator, 8);
  assert.equal(sim.requestManagerOverride(s, manager.id, elevator.id).ok, true);
  until(s, () => manager.state === 'riding');
  assert.equal(sim.controlOccupiedElevator(s, elevator.idx, 'floor', -1).ok, true);
  until(s, () => !elevator.riders.includes(passenger.id));
  assert.equal(passenger.floor, 8);
  until(s, () => elevator.pos === -1 && elevator.phase === 'open');
  assert.ok(elevator.riders.includes(manager.id));
});

test('underground priority pickups first let ordinary passengers leave above ground', () => {
  const { s, manager, elevator } = setup(2);
  manager.floor = -1;
  const passenger = ride(s, elevator, 8);
  assert.equal(sim.requestManagerOverride(s, manager.id, elevator.id).ok, true);
  until(s, () => !elevator.riders.includes(passenger.id));
  assert.equal(passenger.floor, 8);
  until(s, () => manager.state === 'riding');
  assert.equal(elevator.pos, -1);
});

test('pickup priority survives loading and ends when the manager receives another order', () => {
  const { s, manager, elevator } = setup(2);
  assert.equal(sim.requestManagerOverride(s, manager.id, elevator.id).ok, true);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.elevators[0].managerOverride, elevator.managerOverride);
  assert.equal(sim.commandCrew(loaded, manager.id, 4, 200), true);
  advance(loaded, 0.1);
  assert.equal(loaded.elevators[0].managerOverride, undefined);
  assert.ok(loaded.events.some((event) => event.text && event.text.includes('priority') && event.text.includes('ended')));
});
