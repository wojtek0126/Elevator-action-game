const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config, locale } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };
const tick = (s, dt) => sim.advance(s, dt, opts);

function setup(data = {}) {
  const s = sim.createState(44);
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: 78 }));
  const pork = sim.addIncident(s, 'porkhead', 5, 200, { routine: 'done', ...data });
  return { s, pork };
}

test('Porkhead arrives alone through the left entrance without triggering the office pair', () => {
  const s = sim.createState(3);
  s.day = 2;
  const pork = sim.spawnRandomIncident(s, 'porkhead');
  assert.equal(pork.floor, 0);
  assert.equal(pork.x, 10);
  assert.equal(pork.hp, 50);
  assert.equal(s.harassersSpawned, false);
  assert.equal(sim.spawnRandomIncident(s, 'porkhead'), null);
  tick(s, 1);
  assert.ok(pork.x > 10);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Porkhead inspects each bodily mess once and inspection survives saves and removal', () => {
  for (const kind of ['vomit', 'panic pee', 'canteen poo']) {
    const { s, pork } = setup();
    const mess = sim.addIncident(s, 'mess', 5, 205, { kind });
    tick(s, 0.05);
    assert.equal(pork.porkInspect.id, mess.id);
    const loaded = sim.deserialize(sim.serialize(s));
    tick(s, 5);
    tick(loaded, 5);
    assert.equal(sim.serialize(loaded), sim.serialize(s));
    assert.equal(pork.porkInspect, undefined);
    assert.equal(pork.porkLastMess, mess.id);
    assert.ok(s.events.some((event) => /^Porkhead: (vegan|non vegan)$/.test(event.text || '')));
    tick(s, 0.05);
    assert.equal(pork.porkInspect, undefined);
  }
  const { s, pork } = setup();
  const mess = sim.addIncident(s, 'mess', 5, 200, { kind: 'vomit' });
  tick(s, 0.05);
  s.incidents.splice(s.incidents.indexOf(mess), 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  tick(s, 0.05);
  assert.equal(pork.porkInspect, undefined);
});

test('inspection uses both verdicts and malformed saves are rejected', () => {
  const verdicts = new Set();
  for (let seed = 1; seed <= 80; seed++) {
    const { s, pork } = setup();
    sim.addIncident(s, 'mess', 5, 200, { kind: 'poo' });
    s.seed = seed * 100000;
    tick(s, 0.05);
    verdicts.add(pork.porkInspect.vegan);
  }
  assert.deepEqual(verdicts, new Set([true, false]));
  const { s, pork } = setup();
  pork.porkInspect = { id: 1, remaining: 5, vegan: 'yes' };
  assert.throws(() => sim.deserialize(sim.serialize(s)));
});

test('all staff roles can knock out Porkhead without level requirements', () => {
  for (const role of ['manager', 'janitor', 'technician', 'medic', 'security']) {
    const { s, pork } = setup();
    if (role === 'security') {
      s.day = 3;
      s.upgrades.cctv = true;
      s.upgrades.securityBooth = true;
      s.money = 100000;
      assert.ok(sim.hire(s, 'security').ok);
    }
    const worker = s.crew.find((c) => c.role === role);
    Object.assign(worker, { state: 'idle', floor: 5, x: 200, stamina: 100 });
    const action = sim.crewActions(s, worker.id, 5, 200).find((a) => a.intent?.type === 'knockout' && a.intent.id === pork.id);
    assert.ok(action, role);
    assert.ok(sim.performAction(s, worker.id, action), role);
    tick(s, 0.1);
    assert.ok(pork.knockoutT > 29, role);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('harassed visitors sometimes slap Porkhead into a ragdoll knockout', () => {
  let slap;
  for (let seed = 1; seed < 100 && !slap; seed++) {
    const { s, pork } = setup({ harassT: 4.99 });
    const p = sim.spawnPerson(s, 5, 0, 'regular');
    Object.assign(p, { floor: 5, x: 205, state: 'waiting' });
    s.seed = seed * 99991;
    tick(s, 0.05);
    if (pork.knockoutCause === 'victim') slap = { s, pork };
  }
  assert.ok(slap);
  assert.ok(slap.pork.blastRagT > 0);
  assert.ok(slap.s.events.some((event) => event.kind === 'slap'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(slap.s)));
});

test('Porkhead takes routes to the canteen, coffee machines and toilets', () => {
  for (const [routine, expected] of [['coffee', 'drinking'], ['canteen', 'eating'], ['toilet', 'using']]) {
    const { s, pork } = setup({ routine });
    const destination = routine === 'coffee' ? config.COFFEE_MACHINES[0] :
      routine === 'canteen' ? config.CANTEEN : config.TOILETS[0];
    Object.assign(pork, { floor: destination.floor, x: destination.x });
    tick(s, 0.05);
    assert.equal(pork.routine, expected, routine);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('staff drag knocked-out Porkhead into a bin and the normal rubbish route collects him', () => {
  const { s, pork } = setup({ knockoutT: 30, knockoutCause: 'victim' });
  const worker = s.crew.find((c) => c.role === 'technician');
  Object.assign(worker, { state: 'idle', floor: 5, x: 200 });
  const action = sim.crewActions(s, worker.id, 5, 200).find((a) => a.intent?.type === 'porkBin');
  assert.ok(action);
  assert.ok(sim.performAction(s, worker.id, action));
  tick(s, 0.1);
  assert.equal(pork.porkCarrier, worker.id);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 100 && s.incidents.includes(pork); i++) tick(s, 1);
  assert.ok(!s.incidents.includes(pork));
  const bin = s.bins.find((b) => b.floor === 5);
  assert.equal(bin.porkBag, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: 5, x: config.BIN_X });
  const empty = sim.crewActions(s, janitor.id, 5, config.BIN_X).find((a) => a.intent?.type === 'litter' && a.intent.action === 'empty');
  assert.ok(sim.performAction(s, janitor.id, empty));
  for (let i = 0; i < 15 && !janitor.porkBag; i++) tick(s, 1);
  assert.equal(janitor.porkBag, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 200 && !s.events.some((event) => event.text === 'The rubbish collector collected Porkhead.'); i++) tick(s, 1);
  assert.ok(s.events.some((event) => event.text === 'The rubbish collector collected Porkhead.'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('interrupting a drag drops Porkhead without losing him', () => {
  const { s, pork } = setup({ knockoutT: 30, knockoutCause: 'victim' });
  const worker = s.crew[0];
  Object.assign(worker, { state: 'idle', floor: 5, x: 200 });
  assert.ok(sim.performAction(s, worker.id, { intent: { type: 'porkBin', id: pork.id } }));
  tick(s, 0.1);
  assert.equal(pork.porkCarrier, worker.id);
  assert.ok(sim.commandCrew(s, worker.id, 5, 190, null));
  tick(s, 0.1);
  assert.equal(pork.porkCarrier, undefined);
  assert.ok(s.incidents.includes(pork));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('a Porkhead bag delivered during pickup waits for the next rubbish truck', () => {
  const { s } = setup();
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: -1, x: config.LITTER_LIFT_X, litterLoad: 1, porkBag: true });
  Object.assign(s.waste, { phase: 'collecting', progress: 0, bags: 1 });
  assert.ok(sim.commandCrew(s, janitor.id, -1, config.LITTER_LIFT_X,
    { type: 'litter', action: 'deliver', stage: 'travel', progress: 0 }));
  tick(s, 0.1);
  assert.equal(s.waste.porkQueued, 1);
  let loaded = sim.deserialize(sim.serialize(s));
  tick(loaded, 8);
  assert.equal(loaded.events.some((event) => event.text === 'The rubbish collector collected Porkhead.'), false);
  loaded = sim.deserialize(sim.serialize(loaded));
  tick(loaded, 20);
  assert.ok(loaded.events.some((event) => event.text === 'The rubbish collector collected Porkhead.'));
});

test('Porkhead is localized', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('Porkhead'), 'Czywege');
  assert.equal(locale.t('non vegan'), 'niewegańskie');
  locale.setLanguage('en');
});
