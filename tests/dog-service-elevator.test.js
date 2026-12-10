const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');
require('../js/render.js');
require('../js/locale.js');

const { sim, config, render, locale } = globalThis.KOE;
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
      assert.equal(dog.bodilyKind, lift.soiled === 'vomit' ? undefined : lift.soiled);
      assert.equal(dog.bodilyT, lift.soiled === 'vomit' ? undefined : config.TUNING.bodilyAnimationSeconds);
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

test('4,000 total SHP releases exactly 20 dogs of every breed once, even at the population cap', () => {
  const s = sim.createState(211);
  s.shp = 3999;
  s.danielMilestone = 1;
  s.poisoningMilestone = 5;
  s.harassersSpawned = true;
  s.holidayRollDay = s.day;
  for (let i = 0; i < 140; i++) sim.spawnPerson(s, 4, 0, 'regular');
  sim.advance(s, 0.05, { noIncidents: true });
  assert.equal(s.people.filter((p) => p.kind === 'dog').length, 0);
  sim.shitHappens(s, 1, 'milestone');
  sim.advance(s, 0.05, { noIncidents: true });
  const dogs = s.people.filter((p) => p.kind === 'dog');
  assert.equal(dogs.length, 20);
  assert.equal(s.dogInvasionSpawned, true);
  assert.deepEqual(new Set(dogs.map((p) => p.breed)), new Set(Object.keys(config.DOG_BREEDS)));
  assert.ok(dogs.every((p) => p.floor === 0 && p.state === 'walkIn' && p.dest >= 2));
  assert.equal(s.events.filter((event) => event.text?.startsWith('Doggie invasion!')).length, 1);
  const startingPositions = dogs.map((dog) => dog.x);
  assert.equal(dogs.filter((dog) => dog.x === 10).length, 10);
  assert.equal(dogs.filter((dog) => dog.x === config.WORLD_W - 12).length, 10);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.people.filter((p) => p.kind === 'dog').map((p) => p.breed), dogs.map((p) => p.breed));
  s.events = [];
  loaded.events = [];
  advance(s, 3);
  advance(loaded, 3);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.ok(dogs.filter((dog, i) => startingPositions[i] === 10).some((dog) => dog.x > 10));
  assert.ok(dogs.filter((dog, i) => startingPositions[i] !== 10).some((dog) => dog.x < config.WORLD_W - 12));
  assert.ok(dogs.some((dog, i) => dog.x !== startingPositions[i]), 'dogs move into the lobby');
  sim.advance(loaded, 0.05, { noIncidents: true });
  assert.equal(loaded.events.some((event) => event.text?.startsWith('Doggie invasion!')), false);
});

test('old saves keep their original dogs and trigger a pending invasion without consuming RNG on load', () => {
  const s = sim.createState(212);
  const dog = sim.spawnPerson(s, 4, 0, 'dog');
  s.shp = 4100;
  s.danielMilestone = 1;
  s.poisoningMilestone = 5;
  const old = JSON.parse(sim.serialize(s));
  delete old.dogInvasionSpawned;
  delete old.people.find((p) => p.id === dog.id).breed;
  const loaded = sim.deserialize(JSON.stringify(old));
  assert.equal(loaded.seed, s.seed);
  assert.equal(loaded.people[0].breed, 'mixed');
  assert.equal(loaded.dogInvasionSpawned, false);
  sim.advance(loaded, 0.05, { noIncidents: true });
  assert.equal(loaded.people.filter((p) => p.kind === 'dog').length, 21);
  const saved = JSON.parse(sim.serialize(loaded));
  saved.people[0].breed = 'unknown';
  assert.throws(() => sim.deserialize(JSON.stringify(saved)));
  saved.people[0].breed = 'mixed';
  saved.dogInvasionSpawned = 'yes';
  assert.throws(() => sim.deserialize(JSON.stringify(saved)));
});

test('5000 SHP brings one mixed bird invasion and preserves it across saves', () => {
  const s = sim.createState(213);
  Object.assign(s, { shp: 4999, danielMilestone: 1, poisoningMilestone: 5,
    harassersSpawned: true, dogInvasionSpawned: true, holidayRollDay: s.day });
  sim.advance(s, 0.05, { noIncidents: true });
  assert.equal(s.birdInvasionSpawned, false);
  s.shp = 5000;
  sim.advance(s, 0.05, { noIncidents: true });
  const birds = s.people.filter((p) => ['chicken', 'duck', 'goose'].includes(p.kind));
  assert.equal(birds.length, config.TUNING.birdInvasionCount);
  assert.deepEqual(new Set(birds.map((p) => p.kind)), new Set(['chicken', 'duck', 'goose']));
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.birdInvasionSpawned, true);
  assert.equal(restored.people.filter((p) => ['chicken', 'duck', 'goose'].includes(p.kind)).length, birds.length);
});

test('a chasing goose nips regular visitors for one SHP without injury', () => {
  const s = sim.createState(214);
  const goose = sim.spawnPerson(s, 4, 8, 'goose');
  const visitor = sim.spawnPerson(s, 4, 8, 'regular');
  Object.assign(goose, { floor: 4, x: 200, state: 'waiting', replan: 100,
    animalAction: { kind: 'chase', timer: 4, target: visitor.id } });
  Object.assign(visitor, { floor: 4, x: 205, state: 'waiting', replan: 100 });
  const hp = visitor.hp;
  advance(s, 0.05);
  assert.equal(s.shp, 1);
  assert.equal(visitor.hp, hp);
  assert.equal(goose.animalAction.kind, 'bite');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('all dog breeds use the normal accident behavior and have distinct sprites', () => {
  const rate = config.PERSON_KINDS.dog.floorPooRate;
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  config.PERSON_KINDS.dog.floorPooRate = 100;
  try {
    const s = sim.createState(213);
    const breeds = Object.keys(config.DOG_BREEDS);
    const natural = sim.createState(214);
    for (let i = 0; i < 80; i++) sim.spawnPerson(natural, 4, 0, 'dog');
    assert.deepEqual(new Set(natural.people.map((dog) => dog.breed)), new Set(breeds));
    breeds.forEach((breed, i) => {
      const dog = sim.spawnPerson(s, 4 + i, 0, 'dog');
      Object.assign(dog, { breed, x: 100, state: 'waiting', replan: 100, patience: 100 });
    });
    advance(s, 0.05);
    for (let i = 0; i < breeds.length; i++) {
      assert.ok(s.incidents.some((inc) => inc.type === 'mess' && inc.animal && inc.floor === 4 + i));
      const dog = s.people.find((person) => person.kind === 'dog' && person.breed === breeds[i]);
      const mess = s.incidents.find((inc) => inc.type === 'mess' && inc.animal && inc.floor === 4 + i);
      assert.equal(dog.bodilyKind, mess.kind.includes('pee') ? 'pee' : 'poo');
      assert.equal(dog.bodilyT, config.TUNING.bodilyAnimationSeconds);
    }
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    renderer.draw(s, 0, 0);
    breeds.forEach((breed, i) => {
      const y = render.feetY(4 + i);
      assert.ok(rectangles.some((r) => r.color === config.DOG_BREEDS[breed].coat && r.x >= 90 && r.x <= 105 && r.y >= y - 8 && r.y <= y));
    });
    const before = locale.getLanguage();
    try {
      locale.setLanguage('pl');
      assert.equal(locale.t('German shepherd'), 'Owczarek niemiecki');
      assert.match(locale.t('Doggie invasion! 20 dogs have entered the building at 2,000 total SHP.'), /Psia inwazja/);
    } finally { locale.setLanguage(before); }
  } finally {
    config.PERSON_KINDS.dog.floorPooRate = rate;
    globalThis.document = previous;
  }
});
