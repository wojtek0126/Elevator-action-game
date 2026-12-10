const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;

function atHour(hour, day = 1) {
  const s = sim.createState(230);
  s.day = day;
  s.minutes = ((hour - config.TUNING.shiftStartHour + 24) % 24) * 60;
  return s;
}

test('workday passenger arrivals increase on every shift with distinct 08:00 and 17:00 peaks', () => {
  for (const day of [1, 18, 36]) {
    function arrivalRate(hour) {
      const s = atHour(hour, day);
      sim.advance(s, 0.05, { noIncidents: true });
      return s.spawnAcc;
    }
    const evening = arrivalRate(20);
    const night = arrivalRate(2);
    for (let hour = 9; hour < 17; hour++) {
      assert.ok(arrivalRate(hour) > evening * 1.7, `shift ${day}, ${hour}:00 must be busier than the evening`);
      assert.ok(arrivalRate(hour) > night * 5, `shift ${day}, ${hour}:00 must be busier than the night`);
    }
    assert.ok(arrivalRate(8) > arrivalRate(9) * 1.6);
    assert.ok(arrivalRate(17) > arrivalRate(16) * 1.6);
    assert.ok(arrivalRate(8) > arrivalRate(7));
    assert.ok(arrivalRate(17) > arrivalRate(18));
  }
});

test('morning and evening peaks predominantly travel in the correct office direction', () => {
  function trips(hour) {
    const s = atHour(hour);
    s.spawnAcc = 100;
    sim.advance(s, 0.05, { noIncidents: true });
    assert.equal(s.people.length, 100);
    return s.people;
  }
  const destination = (p) => p.dining ? p.dining.returnDest : p.dest;
  const arrivals = trips(8).filter((p) => p.floor === 0 && config.FLOOR_TYPES[destination(p)] === 'office');
  const departures = trips(17).filter((p) => config.FLOOR_TYPES[p.floor] === 'office' && destination(p) === 0);
  assert.ok(arrivals.length >= 65, `only ${arrivals.length} morning office arrivals`);
  assert.ok(departures.length >= 65, `only ${departures.length} evening office departures`);
});

test('rush hours visibly produce larger passenger crowds during normal spawning', () => {
  function crowd(hour) {
    const s = atHour(hour);
    sim.advance(s, 15, { noIncidents: true });
    return s.people.length;
  }
  const night = crowd(2);
  const workday = crowd(10);
  assert.ok(workday > night);
  assert.ok(crowd(8) > workday);
  assert.ok(crowd(17) > workday);
});

test('traffic and trip generation continue deterministically after saving during a peak', () => {
  const s = atHour(8);
  s.spawnAcc = 0.9;
  const loaded = sim.deserialize(sim.serialize(s));
  sim.advance(s, 2, { noIncidents: true });
  sim.advance(loaded, 2, { noIncidents: true });
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});
