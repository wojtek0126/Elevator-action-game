const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };

function aftermath() {
  const s = sim.createState(531);
  s.day = C.TUNING.lastDay;
  s.minutes = C.TUNING.shiftMinutes - 0.01;
  sim.advance(s, 0.05, quiet);
  assert.equal(sim.continueToEndlessNight(s).ok, true);
  s.minutes = 1140;
  sim.step(s, 0, { noPeople: true });
  const boss = s.incidents.find((inc) => inc.type === 'imperator');
  s.incidents = s.incidents.filter((inc) => inc !== boss);
  s.endlessNight.bossStage = 'defeated';
  sim.step(s, 0, quiet);
  assert.equal(s.endlessNight.phase, 'aftermath');
  return s;
}

test('two-minute in-tower celebration uses adult visitors and staff, freezes hazards and survives saves', () => {
  let s = aftermath();
  sim.step(s, 0, quiet);
  assert.equal(s.endlessNight.phase, 'celebrating');
  assert.equal(s.finaleCelebration.remaining, 120);
  assert.equal(s.finaleCelebration.pairs.length, 2);
  const pairs = s.finaleCelebration.pairs.map((pair) => pair.map((id) => sim.getAgent(s, id)));
  assert.deepEqual(pairs[0].map((p) => p.name), ['Mr. Valentine', 'Ms. Valentine']);
  assert.ok(pairs[1].every((p) => p.role));
  assert.ok(pairs.every((pair) => pair[0].gender !== pair[1].gender));
  const crew = JSON.stringify(s.crew);
  const elevators = JSON.stringify(s.elevators);
  s = sim.deserialize(sim.serialize(s));
  sim.advance(s, 119.9, {});
  assert.ok(s.finaleCelebration.remaining > 0);
  assert.equal(s.won, false);
  assert.equal(s.minutes, 1140);
  assert.equal(JSON.stringify(s.crew), crew);
  assert.equal(JSON.stringify(s.elevators), elevators);
  s = sim.deserialize(sim.serialize(s));
  sim.advance(s, 0.1, {});
  assert.equal(s.finaleCelebration.remaining, 0);
  assert.equal(s.endlessNight.phase, 'complete');
  assert.equal(s.won, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const finished = sim.serialize(s);
  sim.advance(s, 10, {});
  assert.equal(sim.serialize(s), finished);
});

test('celebration does not invent staff if none are available and rejects malformed state', () => {
  const s = aftermath();
  s.crew.forEach((c) => { c.state = 'hospital'; });
  sim.step(s, 0, quiet);
  assert.equal(s.finaleCelebration.pairs.length, 1);
  const valid = sim.serialize(s);
  for (const corrupt of [
    (state) => { state.finaleCelebration.remaining = 121; },
    (state) => { state.finaleCelebration.pairs[0][1] = state.finaleCelebration.pairs[0][0]; },
    (state) => { state.finaleCelebration.pairs = [null]; },
    (state) => { state.people.find((p) => p.id === state.finaleCelebration.pairs[0][0]).gender = 'unknown'; },
    (state) => { state.endlessNight.bossStage = 'pending'; },
    (state) => { state.won = true; },
  ]) {
    const invalid = JSON.parse(valid);
    corrupt(invalid);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  }
});

test('one available worker celebrates with an adult guest instead of unavailable staff', () => {
  const s = aftermath();
  s.crew.forEach((c) => { c.state = 'hospital'; });
  const worker = s.crew.find((c) => c.gender === 'm' || c.gender === 'f');
  worker.state = 'idle';
  const unavailable = s.crew.find((c) => c !== worker && c.gender !== worker.gender);
  if (unavailable) {
    unavailable.state = 'idle';
    unavailable.exhausted = true;
  }
  sim.step(s, 0, quiet);
  const pair = s.finaleCelebration.pairs[1].map((id) => sim.getAgent(s, id));
  assert.equal(pair[0].id, worker.id);
  assert.ok(['Mr. Valentine', 'Ms. Valentine'].includes(pair[1].name));
  assert.notEqual(pair[0].gender, pair[1].gender);
});
