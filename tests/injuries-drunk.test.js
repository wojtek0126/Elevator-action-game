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

test('level 3 staff can revive injured colleagues without equipment but cannot replace medics for tenants', () => {
  for (const role of ['manager', 'janitor', 'technician']) {
    const s = sim.createState(20);
    const worker = s.crew.find((c) => c.role === role);
    const victim = s.crew.find((c) => c.role === 'medic');
    Object.assign(worker, { floor: 9, x: 340, level: 2, xp: 30 });
    Object.assign(victim, { floor: 9, x: 340, state: 'down', hp: 0 });
    const inc = sim.addIncident(s, 'injury', 9, 340, { severity: 'medium', victim: victim.name, crewVictim: victim.id });
    assert.equal(sim.canHelp(worker, inc), false);
    advance(s, 6);
    assert.equal(victim.state, 'down');
    Object.assign(worker, { level: 3, xp: 80 });
    assert.equal(sim.canHelp(worker, inc), true);
    assert.ok(sim.crewActions(s, worker.id, 9, 340).some((a) => a.intent && a.intent.id === inc.id && a.useful));
    advance(s, 5);
    assert.equal(victim.state, 'idle');
    assert.ok(victim.hp >= 70 && victim.hp < 72);
    assert.ok(!s.incidents.includes(inc));
    assert.ok(worker.xp > 80);
    const tenant = sim.addIncident(s, 'injury', 9, 340, { severity: 'medium', victim: 'Tenant' });
    assert.equal(sim.canHelp(worker, tenant), false);
  }
});

test('experienced staff stabilize serious crew injuries but still need an ambulance', () => {
  const s = sim.createState(21);
  const worker = s.crew.find((c) => c.role === 'technician');
  const victim = s.crew[0];
  Object.assign(worker, { floor: 9, x: 340, level: 3, xp: 80 });
  Object.assign(victim, { floor: 9, x: 340, state: 'down', hp: 0 });
  const inc = sim.addIncident(s, 'injury', 9, 340, { severity: 'serious', victim: victim.name, crewVictim: victim.id });
  advance(s, 5);
  assert.equal(inc.stabilized, true);
  assert.equal(victim.state, 'down');
  assert.equal(sim.callService(s, 'ambulance').ok, true);
  const ambulance = s.responders.find((r) => r.kind === 'ambulance');
  Object.assign(ambulance, { phase: 'work', floor: 9, x: 340 });
  advance(s, 2.1);
  assert.equal(ambulance.phase, 'escort');
  Object.assign(ambulance, { floor: -2, x: [32, 68, 308, 346][ambulance.id % 4], state: 'idle', goal: null });
  advance(s, 0.05);
  assert.equal(victim.state, 'hospital');
  assert.ok(!s.incidents.includes(inc));
});

test('level 3 janitors treat light tenant injuries but not medium or serious ones', () => {
  const s = sim.createState(22);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { floor: 9, x: 340, level: 2, xp: 30 });
  const light = sim.addIncident(s, 'injury', 9, 340, { severity: 'light', victim: 'Tenant' });
  assert.equal(sim.canHelp(janitor, light), false);
  Object.assign(janitor, { level: 3, xp: 80 });
  assert.equal(sim.canHelp(janitor, light), true);
  for (const severity of ['medium', 'serious']) {
    const inc = sim.addIncident(s, 'injury', 10, 340, { severity, victim: 'Tenant' });
    assert.equal(sim.canHelp(janitor, inc), false);
  }
  advance(s, 5);
  assert.ok(!s.incidents.includes(light));
  assert.equal(janitor.xp, 90);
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
  const ambulance = s.responders[0];
  assert.equal(ambulance.phase, 'escort');
  Object.assign(ambulance, { floor: -2, x: [32, 68, 308, 346][ambulance.id % 4], state: 'idle', goal: null });
  advance(s, 0.05);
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

test('police wait for a trapped drunk to be evacuated before catching and escorting them', () => {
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
  assert.ok(s.people.includes(drunk));
  assert.ok(cab.riders.includes(drunk.id));
  cab.riders = [];
  Object.assign(drunk, { state: 'sitting', floor: 5, x: sim.doorX(cab.idx) });
  advance(s, 3.05);
  assert.equal(s.responders[0].phase, 'escort');
  for (let t = 0; t < 90 && s.people.includes(drunk); t++) advance(s, 1);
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
      if (expected === 'vomit') {
        assert.ok(s.incidents.some((i) => i.type === 'mess' && i.foul));
        assert.equal(drunk.vomitT, config.TUNING.vomitAnimationSeconds);
        assert.equal(sim.deserialize(sim.serialize(s)).people.find((p) => p.id === drunk.id).vomitT, drunk.vomitT);
      } else assert.equal(drunk.vomitT, undefined);
      if (expected === 'push') assert.ok(dog.mood < 100);
      if (expected === 'fight') {
        assert.ok(!s.people.includes(dog));
        assert.ok(s.incidents.some((i) => i.type === 'injury' && i.victim.includes(dog.name)));
        assert.ok(s.events.some((event) => event.kind === 'scuffle' && event.floor === 5 && event.x === 325));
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
      assert.equal(drunk.vomitT, mess === 'vomit' ? config.TUNING.vomitAnimationSeconds : undefined);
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
