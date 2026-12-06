const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim } = globalThis.KOE;

test('save and load preserve a running simulation and its deterministic future', () => {
  const state = sim.createState(1234);
  sim.advance(state, 30, { noIncidents: true });
  const incident = sim.addIncident(state, 'injury', 12, 340, { victim: 'Injured tenant' });
  assert.equal(sim.callService(state, 'ambulance').ok, true);
  sim.commandCrew(state, state.crew[1].id, 12, 340, { type: 'incident', id: incident.id });
  const loaded = sim.deserialize(sim.serialize(state));
  assert.deepEqual(loaded, JSON.parse(sim.serialize(state)));
  sim.advance(state, 5, { noIncidents: true });
  sim.advance(loaded, 5, { noIncidents: true });
  assert.deepEqual(JSON.parse(sim.serialize(loaded)), JSON.parse(sim.serialize(state)));
});

test('load rejects malformed, incomplete, and incompatible saves', () => {
  assert.throws(() => sim.deserialize('{'));
  for (const mutate of [
    (s) => { s.version = 2; },
    (s) => { delete s.dispensers; },
    (s) => { s.crew = []; },
    (s) => { s.elevators[0].model = 'unknown'; },
    (s) => { s.crew[0].task = {}; },
    (s) => { s.crew[0].item = { type: 'unknown', uses: 1 }; },
    (s) => { s.incidents.push({ type: 'unknown', floor: 1, x: 100 }); },
    (s) => { s.dayEnded = true; s.summary = null; },
  ]) {
    const state = sim.createState(1234);
    mutate(state);
    assert.throws(() => sim.deserialize(JSON.stringify(state)), /Invalid or incompatible save file/);
  }
});

test('save and load preserve shift summaries and bonuses', () => {
  const state = sim.createState(1);
  state.stats.joyDay = 101;
  state.stats.shpDay = 20;
  state.minutes = KOE.config.TUNING.shiftMinutes - 0.01;
  sim.advance(state, 0.05, { noPeople: true, noIncidents: true });
  const loaded = sim.deserialize(sim.serialize(state));
  assert.equal(loaded.summary.bonus, 40.5);
  sim.nextDay(loaded);
  assert.equal(loaded.money, 540.5);
});
