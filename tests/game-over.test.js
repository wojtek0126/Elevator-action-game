const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim, config } = globalThis.KOE;
const advance = (state) => sim.advance(state, 0.05, { noPeople: true, noIncidents: true });

test('stranded passenger game over records the passenger location', () => {
  const state = sim.createState(1);
  const person = sim.spawnPerson(state, 8, 0, 'regular');
  Object.assign(person, { state: 'waiting', x: 45, patience: 0, replan: 10 });
  advance(state);
  assert.equal(state.over.reason, 'stranded');
  assert.deepEqual(state.over.location, { x: 45, floor: 8 });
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

test('trapped passenger game over records the exact cabin position', () => {
  const state = sim.createState(1);
  const elevator = state.elevators[0];
  const person = sim.spawnPerson(state, 4, 0, 'claustro');
  Object.assign(person, { state: 'trapped', trappedT: config.PERSON_KINDS.claustro.trappedDeath });
  Object.assign(elevator, { broken: true, pos: 4.4, riders: [person.id] });
  sim.addIncident(state, 'trapped', 4, sim.doorX(elevator.idx), { elev: elevator.id });
  advance(state);
  assert.equal(state.over.reason, 'death');
  assert.deepEqual(state.over.location, { x: sim.doorX(elevator.idx), floor: 4.4 });
});

for (const crewVictim of [false, true]) {
  test((crewVictim ? 'crew' : 'tenant') + ' injury game over preserves the incident and its location', () => {
    const state = sim.createState(1);
    const incident = sim.addIncident(state, 'injury', 12, 340, {
      victim: 'Injured person',
      crewVictim: crewVictim ? state.crew[0].id : null,
      timer: 0.01,
    });
    advance(state);
    assert.equal(state.over.reason, 'death');
    assert.deepEqual(state.over.location, { x: 340, floor: 12 });
    assert.ok(state.incidents.includes(incident));
    assert.deepEqual(sim.deserialize(sim.serialize(state)).over.location, state.over.location);
  });
}
