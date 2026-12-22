const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim, config } = globalThis.KOE;
const advance = (state) => sim.advance(state, 0.05, { noPeople: true, noIncidents: true });

test('a tenant losing patience pays a penalty and searches for a different elevator', () => {
  const state = sim.createState(1);
  state.difficulty = 'normal';
  const person = sim.spawnPerson(state, 8, 0, 'regular');
  Object.assign(state, { money: 1500, joyTotal: 1200 });
  state.stats.joyDay = 1100;
  Object.assign(person, { state: 'waiting', x: 45, patience: 0, replan: 10, elev: 'A' });
  advance(state);
  assert.equal(state.over, null);
  assert.equal(state.money, 500);
  assert.equal(state.joyTotal, 200);
  assert.equal(state.stats.joyDay, 100);
  assert.equal(person.patience, 100);
  assert.equal(person.mood, 0);
  assert.notEqual(person.elev, 'A');
  assert.equal(person.avoidedElev, 'A');
  const event = state.events.find((ev) => ev.tenantRevolt === person.id);
  assert.ok(event);
  assert.deepEqual({ x: event.x, floor: event.floor }, { x: 45, floor: 8 });
  assert.match(event.text, /-\$1000, -1000 joy/);
  const restored = sim.deserialize(sim.serialize(state));
  assert.equal(restored.people.find((p) => p.id === person.id).avoidedElev, 'A');
  advance(state);
  assert.equal(state.money, 500);
});

test('a tenant searches for an alternative even when only their old elevator is available', () => {
  const state = sim.createState(2);
  state.difficulty = 'normal';
  const person = sim.spawnPerson(state, 8, 0, 'regular');
  state.elevators.filter((e) => e.id !== 'A').forEach((e) => { e.oos = true; });
  Object.assign(state, { money: 30, joyTotal: 20 });
  state.stats.joyDay = 20;
  Object.assign(person, { state: 'waiting', x: 45, patience: 0, replan: 10, elev: 'A' });
  advance(state);
  assert.equal(state.money, 0);
  assert.equal(state.joyTotal, 0);
  assert.equal(person.elev, null);
  assert.equal(person.avoidedElev, 'A');
  const restored = sim.deserialize(sim.serialize(state));
  restored.elevators.find((e) => e.id === 'B').oos = false;
  const loadedPerson = restored.people.find((p) => p.id === person.id);
  sim.advance(restored, 10, { noPeople: true, noIncidents: true });
  assert.equal(loadedPerson.elev, 'B');
  assert.equal(restored.over, null);
  for (let i = 0; i < 80 && loadedPerson.avoidedElev; i++) {
    sim.advance(restored, 0.5, { noPeople: true, noIncidents: true });
  }
  assert.equal(loadedPerson.avoidedElev, undefined);
  assert.equal(loadedPerson.lastElev, 'B');
});

test('falling elevator game over records the crash location', () => {
  const state = sim.createState(1);
  const elevator = state.elevators[2];
  sim.startFall(state, elevator);
  elevator.pos = config.MIN_FLOOR - 1.99;
  elevator.fallV = 10;
  advance(state);
  assert.equal(state.over.reason, 'fall');
  assert.deepEqual(state.over.location, { x: sim.doorX(elevator.idx), floor: config.MIN_FLOOR - 2 });
});

test('a trapped visitor death leaves a body and dispatches emergency services', () => {
  const state = sim.createState(1);
  const elevator = state.elevators[0];
  const person = sim.spawnPerson(state, 4, 0, 'claustro');
  Object.assign(person, { state: 'trapped', trappedT: config.PERSON_KINDS.claustro.trappedDeath });
  Object.assign(elevator, { broken: true, pos: 4.4, riders: [person.id] });
  sim.addIncident(state, 'trapped', 4, sim.doorX(elevator.idx), { elev: elevator.id });
  advance(state);
  assert.equal(state.over, null);
  assert.ok(!elevator.riders.includes(person.id));
  const body = state.incidents.find((inc) => inc.visitorDeath);
  assert.deepEqual({ x: body.x, floor: body.floor }, { x: sim.doorX(elevator.idx), floor: 4 });
  assert.equal(state.responders.filter((r) => r.visitorResponse).length, 2);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
});

test('manager injury game over preserves the incident and its location', () => {
  const state = sim.createState(1);
  const incident = sim.addIncident(state, 'injury', 12, 340, {
    victim: 'Injured person',
    crewVictim: state.crew[0].id,
    timer: 0.01,
  });
  advance(state);
  assert.equal(state.over.reason, 'death');
  assert.deepEqual(state.over.location, { x: 340, floor: 12 });
  assert.ok(state.incidents.includes(incident));
  assert.deepEqual(sim.deserialize(sim.serialize(state)).over.location, state.over.location);
});
