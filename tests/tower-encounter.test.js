const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };
const advance = (s, dt) => sim.advance(s, dt, quiet);

function encounter(existingOutage = false) {
  const s = sim.createState(761);
  s.day = 5;
  s.holidayRollDay = 5;
  s.minutes = 180 * config.TUNING.gameMinutesPerSecond - 0.3;
  if (existingOutage) sim.addIncident(s, 'lightsout', -1, 0, { fullBlackout: false });
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(s.towerEncounter, null);
  sim.advance(s, 0.05, { noPeople: true });
  assert.ok(s.towerEncounter);
  return s;
}

test('shift five encounter begins at three simulation minutes and forces a repairable full blackout', () => {
  for (const existing of [false, true]) {
    const s = encounter(existing);
    const outages = s.incidents.filter((inc) => inc.type === 'lightsout');
    assert.equal(outages.length, 1);
    assert.equal(outages[0].fullBlackout, true);
    assert.equal(sim.powerOut(s), true);
    assert.equal(outages[0].floor, config.ENGINE_PANEL.floor);
    assert.deepEqual(s.incidents.filter((inc) => inc.type.startsWith('tower')).map((inc) => inc.floor), [23, 23]);
    advance(s, 1);
    assert.equal(s.incidents.filter((inc) => inc.type.startsWith('tower')).length, 2);
  }
});

test('a technician can repair the scripted blackout without interrupting the encounter', () => {
  const s = encounter(true);
  const outage = s.incidents.find((inc) => inc.type === 'lightsout');
  const tech = s.crew.find((c) => c.role === 'technician');
  Object.assign(tech, { floor: outage.floor, x: outage.x, state: 'idle' });
  const action = sim.crewActions(s, tech.id, outage.floor, outage.x)
    .find((item) => item.intent?.type === 'incident' && item.intent.id === outage.id);
  assert.ok(action);
  assert.equal(sim.performAction(s, tech.id, action), true);
  for (let i = 0; i < 400 && s.incidents.includes(outage); i++) advance(s, 0.05);
  assert.ok(!s.incidents.includes(outage));
  assert.equal(sim.powerOut(s), false);
  assert.ok(s.towerEncounter);
});

test('chase, ten-second fight, falling scream and corpse survive saves and coroner pickup', () => {
  let s = encounter();
  advance(s, 32);
  assert.ok(s.towerEncounter.elapsed >= 31.99 && s.towerEncounter.elapsed <= 32.01);
  const villainId = s.towerEncounter.saboteur;
  assert.equal(s.incidents.find((inc) => inc.id === villainId).floor, 29);
  const loaded = sim.deserialize(sim.serialize(s));
  const invalid = JSON.parse(sim.serialize(s));
  invalid.towerEncounter.saboteur = 999999;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid or incompatible/);
  advance(s, 9.9);
  advance(loaded, 9.9);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.equal(s.incidents.find((inc) => inc.id === villainId).floor, 29);
  advance(s, 0.2);
  assert.ok(s.events.some((event) => event.towerFallFocus === villainId && event.text.includes('AAAAA')));
  const high = s.incidents.find((inc) => inc.id === villainId).floor;
  advance(s, 5);
  assert.ok(s.incidents.find((inc) => inc.id === villainId).floor < high);
  s = sim.deserialize(sim.serialize(s));
  advance(s, 5);
  const corpse = s.incidents.find((inc) => inc.id === villainId);
  assert.equal(corpse.type, 'corpse');
  assert.equal(corpse.floor, -2);
  assert.equal(corpse.x, sim.doorX(config.ELEVATORS.findIndex((e) => e.service)));
  assert.equal(corpse.sceneVictim, true);
  assert.equal(s.towerEncounter, null);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const crewIds = s.crew.map((c) => c.id);
  s.money = 10000;
  assert.equal(sim.callService(s, 'coroner').ok, true);
  const coroner = s.responders.find((r) => r.kind === 'coroner');
  Object.assign(coroner, { phase: 'work', floor: -2, x: corpse.x, work: 0 });
  advance(s, 4.1);
  assert.equal(coroner.phase, 'escort');
  Object.assign(coroner, { floor: -2, x: [32, 68, 308, 346][coroner.id % 4], state: 'idle', goal: null });
  advance(s, 0.05);
  assert.ok(!s.incidents.some((inc) => inc.id === villainId));
  assert.deepEqual(s.crew.map((c) => c.id), crewIds);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('older saves after the trigger do not start a retroactive encounter', () => {
  const s = sim.createState(762);
  s.day = 5;
  s.minutes = 600;
  const old = JSON.parse(sim.serialize(s));
  delete old.towerEncounter;
  delete old.towerEncounterTriggered;
  const loaded = sim.deserialize(JSON.stringify(old));
  sim.advance(loaded, 1, { noPeople: true });
  assert.equal(loaded.towerEncounter, null);
  assert.equal(loaded.towerEncounterTriggered, true);
});
