const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim, config } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

test('light injuries add SHP while waiting without a fatal deadline', () => {
  const s = sim.createState(1);
  const inc = sim.addIncident(s, 'injury', 5, 340, { severity: 'light', victim: 'Slippery Sam' });
  const initialShp = s.shp;
  advance(s, 100.1);
  assert.equal(inc.timer, null);
  assert.equal(s.over, null);
  assert.equal(s.shp, initialShp + 5);
  const medic = s.crew.find((c) => c.role === 'medic');
  Object.assign(medic, { floor: inc.floor, x: inc.x, state: 'idle' });
  advance(s, 5.1);
  assert.ok(!s.incidents.includes(inc));
});

test('medium injuries never expire and revive injured crew when treated', () => {
  const s = sim.createState(2);
  const victim = s.crew.find((c) => c.role === 'janitor');
  Object.assign(victim, { floor: 9, x: 340, state: 'down', hp: 0 });
  const inc = sim.addIncident(s, 'injury', 9, 340, { severity: 'medium', victim: victim.name, crewVictim: victim.id });
  advance(s, 100);
  assert.equal(s.over, null);
  assert.equal(victim.state, 'down');
  assert.equal(sim.callService(s, 'ambulance').ok, false);
  const medic = s.crew.find((c) => c.role === 'medic');
  Object.assign(medic, { floor: inc.floor, x: inc.x, state: 'idle' });
  advance(s, 5.1);
  assert.ok(!s.incidents.includes(inc));
  assert.equal(victim.state, 'idle');
  assert.ok(victim.hp > 0);
});

test('serious injuries require stabilization even if an ambulance arrives first', () => {
  const s = sim.createState(3);
  const inc = sim.addIncident(s, 'injury', 9, 340, { severity: 'serious', victim: 'Patient Pat' });
  assert.equal(sim.callService(s, 'ambulance').ok, true);
  Object.assign(s.responders[0], { phase: 'work', floor: inc.floor, x: inc.x });
  advance(s, 8);
  assert.ok(s.incidents.includes(inc));
  assert.equal(inc.stabilized, false);
  assert.ok(inc.timer < config.INCIDENTS.injury.deadline);
  const medic = s.crew.find((c) => c.role === 'medic');
  Object.assign(medic, { floor: inc.floor, x: inc.x, state: 'idle' });
  advance(s, 7.2);
  assert.ok(!s.incidents.includes(inc));
  assert.equal(s.over, null);
});

test('first aid kits treat medium injuries and stabilize serious ones', () => {
  const s = sim.createState(4);
  const medic = s.crew.find((c) => c.role === 'medic');
  Object.assign(medic, { floor: 5, x: 340, item: { type: 'medkit', uses: 2 } });
  const medium = sim.addIncident(s, 'injury', 5, 340, { severity: 'medium', victim: 'Patient One' });
  assert.equal(sim.applyItem(s, medic, { inc: medium.id }), true);
  assert.ok(!s.incidents.includes(medium));
  assert.equal(medic.item, null);
  medic.item = { type: 'medkit', uses: 1 };
  const serious = sim.addIncident(s, 'injury', 5, 340, { severity: 'serious', victim: 'Patient Two' });
  assert.equal(sim.applyItem(s, medic, { inc: serious.id }), true);
  assert.ok(s.incidents.includes(serious));
  assert.equal(serious.stabilized, true);
});

test('random accidents include an amusing cause and a valid severity', () => {
  const s = sim.createState(5);
  const inc = sim.spawnRandomIncident(s, 'injury');
  assert.ok(config.ACCIDENT_DETAILS.some((detail) => inc.victim.includes(detail)));
  assert.ok(['light', 'medium', 'serious'].includes(inc.severity));
});

test('police remove a drunk from a cabin and its rider list', () => {
  const s = sim.createState(6);
  const drunk = sim.spawnPerson(s, 5, 0, 'drunk');
  const cab = s.elevators[0];
  Object.assign(cab, { pos: 5, broken: true, riders: [drunk.id] });
  Object.assign(drunk, { state: 'riding', floor: 5, x: sim.doorX(cab.idx) });
  const incident = s.incidents.find((i) => i.type === 'drunk');
  Object.assign(incident, { floor: 5, x: drunk.x });
  assert.equal(sim.callService(s, 'police').ok, true);
  Object.assign(s.responders[0], { phase: 'work', floor: 5, x: drunk.x });
  advance(s, 4.1);
  assert.ok(!s.people.includes(drunk));
  assert.ok(!cab.riders.includes(drunk.id));
  assert.ok(!s.incidents.includes(incident));
});

test('drunks can vomit, shove and scuffle with an animal', () => {
  const originalRate = config.PERSON_KINDS.drunk.troubleRate;
  config.PERSON_KINDS.drunk.troubleRate = 100;
  try {
    for (const [seed, expected] of [[1, 'vomit'], [5, 'push'], [9, 'fight']]) {
      const s = sim.createState(seed);
      const drunk = sim.spawnPerson(s, 5, 0, 'drunk');
      const dog = sim.spawnPerson(s, 5, 0, 'dog');
      Object.assign(drunk, { state: 'waiting', x: 320, replan: 10 });
      Object.assign(dog, { state: 'waiting', x: 325, replan: 10 });
      s.seed = seed;
      advance(s, 0.05);
      if (expected === 'vomit') assert.ok(s.incidents.some((i) => i.type === 'mess' && i.foul));
      if (expected === 'push') assert.ok(dog.mood < 100);
      if (expected === 'fight') {
        assert.ok(!s.people.includes(dog));
        assert.ok(s.incidents.some((i) => i.type === 'injury' && i.victim.includes(dog.name)));
      }
    }
  } finally {
    config.PERSON_KINDS.drunk.troubleRate = originalRate;
  }
});

test('drunks can pee or vomit in a cabin and janitors can clean it', () => {
  const originalRate = config.PERSON_KINDS.drunk.troubleRate;
  config.PERSON_KINDS.drunk.troubleRate = 100;
  try {
    for (const [seed, mess] of [[1, 'vomit'], [2, 'pee']]) {
      const s = sim.createState(seed);
      const drunk = sim.spawnPerson(s, 5, 0, 'drunk');
      const cab = s.elevators[0];
      Object.assign(cab, { pos: 5, broken: true, riders: [drunk.id] });
      Object.assign(drunk, { state: 'riding', floor: 5, x: sim.doorX(cab.idx) });
      s.seed = seed;
      advance(s, 0.05);
      assert.equal(cab.soiled, mess);
      const janitor = s.crew.find((c) => c.role === 'janitor');
      Object.assign(janitor, { floor: 5, x: sim.doorX(cab.idx), item: { type: 'mop', uses: 1 } });
      assert.equal(sim.applyItem(s, janitor, { elev: cab.id }), true);
      assert.equal(cab.soiled, null);
    }
  } finally {
    config.PERSON_KINDS.drunk.troubleRate = originalRate;
  }
});

test('drunks keep wandering after arriving and remain removable after saving', () => {
  const s = sim.createState(8);
  const drunk = sim.spawnPerson(s, 5, 0, 'drunk');
  Object.assign(drunk, { state: 'walkOut', floor: 0, dest: 0, x: 10, tx: 10 });
  advance(s, 0.05);
  assert.ok(s.people.includes(drunk));
  assert.notEqual(drunk.dest, drunk.floor);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.ok(loaded.incidents.some((i) => i.type === 'drunk' && i.person === drunk.id));
  assert.equal(sim.callService(loaded, 'police').ok, true);
});

test('drunk incident tracks its passenger for police pursuit', () => {
  const s = sim.createState(9);
  const drunk = sim.spawnPerson(s, 5, 0, 'drunk');
  Object.assign(drunk, { floor: 12, x: 340, state: 'waiting', replan: 10 });
  advance(s, 0.05);
  const incident = s.incidents.find((i) => i.type === 'drunk');
  assert.equal(incident.floor, drunk.floor);
  assert.equal(incident.x, drunk.x);
});
