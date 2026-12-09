const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim, config } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

test('a dog can board the service elevator, save mid-trip, and leave at its destination', () => {
  const tripRate = config.PERSON_KINDS.dog.serviceTripRate;
  const accidentRate = config.PERSON_KINDS.dog.pooRate;
  config.PERSON_KINDS.dog.serviceTripRate = 100;
  config.PERSON_KINDS.dog.pooRate = 0;
  try {
    const s = sim.createState(84);
    const dog = sim.spawnPerson(s, 0, 5, 'dog');
    const lift = s.elevators.find((e) => e.service);
    Object.assign(dog, { state: 'waiting', floor: 0, x: sim.doorX(lift.idx), patience: 100, replan: 1000 });
    Object.assign(lift, { pos: 0, phase: 'open', doorT: 1, timer: 10, stops: [], riders: [] });

    advance(s, 0.1);
    assert.equal(dog.serviceRide, true);
    assert.equal(dog.state, 'riding');
    assert.ok(lift.riders.includes(dog.id));

    const restored = sim.deserialize(sim.serialize(s));
    const savedDog = restored.people.find((person) => person.id === dog.id);
    assert.equal(savedDog.serviceRide, true);
    assert.ok(restored.elevators.find((e) => e.service).riders.includes(dog.id));

    const restoredLift = restored.elevators.find((e) => e.service);
    Object.assign(savedDog, { dest: 2, leg: 2 });
    restoredLift.stops = [2];
    for (let elapsed = 0; elapsed < 90 && restored.people.includes(savedDog); elapsed += 1) advance(restored, 1);
    assert.ok(!restored.people.includes(savedDog), 'dog should leave after reaching the destination floor');
    assert.ok(!restoredLift.riders.includes(savedDog.id));
  } finally {
    config.PERSON_KINDS.dog.serviceTripRate = tripRate;
    config.PERSON_KINDS.dog.pooRate = accidentRate;
  }
});

test('dogs can leave pee, poo or vomit in a service cab, which a janitor can clean', () => {
  const tripRate = config.PERSON_KINDS.dog.serviceTripRate;
  const accidentRate = config.PERSON_KINDS.dog.pooRate;
  config.PERSON_KINDS.dog.serviceTripRate = 0;
  config.PERSON_KINDS.dog.pooRate = 100;
  try {
    const found = new Set();
    for (let seed = 1; seed <= 30 && found.size < 3; seed += 1) {
      const s = sim.createState(seed);
      const dog = sim.spawnPerson(s, 5, 0, 'dog');
      const lift = s.elevators.find((e) => e.service);
      Object.assign(lift, { pos: 5, broken: true, riders: [dog.id] });
      Object.assign(dog, { state: 'riding', floor: 5, x: sim.doorX(lift.idx) });
      s.seed = seed;
      advance(s, 0.05);
      if (!['pee', 'poo', 'vomit'].includes(lift.soiled)) continue;
      assert.equal(dog.vomitT, lift.soiled === 'vomit' ? config.TUNING.vomitAnimationSeconds : undefined);
      found.add(lift.soiled);
      assert.ok(lift.dirt >= 30);
      assert.match(s.events.find((event) => event.kind === 'alarm').text, /service elevator S/);

      lift.riders = [];
      lift.broken = false;
      const janitor = s.crew.find((crew) => crew.role === 'janitor');
      Object.assign(janitor, { floor: 5, x: sim.doorX(lift.idx), item: { type: 'mop', uses: 1 } });
      assert.equal(sim.applyItem(s, janitor, { elev: lift.id }), true);
      assert.equal(lift.soiled, null);
    }
    assert.deepEqual([...found].sort(), ['pee', 'poo', 'vomit']);
  } finally {
    config.PERSON_KINDS.dog.serviceTripRate = tripRate;
    config.PERSON_KINDS.dog.pooRate = accidentRate;
  }
});
