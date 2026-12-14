const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config, locale } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function setup() {
  const s = sim.createState(44);
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: config.STAFF_HIDEOUT_FLOOR, x: config.STAFF_HIDEOUT_X }));
  const tech = s.crew.find((c) => c.role === 'technician');
  Object.assign(tech, { state: 'idle', floor: config.TEMPERATURE_PANEL.floor, x: config.TEMPERATURE_PANEL.x });
  return { s, tech, e: s.elevators[0] };
}

test('ordinary failures stop at 13 degrees, while possession forces 6 and recovers after clearing', () => {
  const { s, e } = setup();
  const p = sim.spawnPerson(s, 0, 5, 'regular');
  Object.assign(p, { state: 'riding', elev: e.id });
  e.riders.push(p.id);
  sim.breakdown(s, e, 0);
  e.temperature = 13.01;
  advance(s, 1);
  assert.equal(e.temperature, 13);
  e.broken = false;
  e.riders.length = 0;
  const incident = sim.spawnRandomIncident(s, 'possessed');
  const haunted = s.elevators.find((cab) => cab.id === incident.elev);
  assert.equal(haunted.temperature, 6);
  haunted.abilities = ['temperature', 'cold'];
  advance(s, 1);
  assert.equal(haunted.temperature, 6);
  haunted.possessed = false;
  s.incidents = s.incidents.filter((inc) => inc !== incident);
  advance(s, 1);
  assert.ok(haunted.temperature > 6);
});

test('technician travels to the panel, and purchases and roles gate controls', () => {
  const { s, tech, e } = setup();
  assert.equal(sim.buyUpgrade(s, 'cabinHeaters2').ok, false);
  assert.equal(sim.setTemperatureBoost(s, tech.id, e.id, 'heat').ok, false);
  assert.ok(sim.buyUpgrade(s, 'cabinHeaters').ok);
  assert.equal(sim.setTemperatureBoost(s, tech.id, e.id, 'cool').ok, false);
  assert.equal(sim.setTemperatureBoost(s, s.crew[0].id, e.id, 'heat').ok, false);
  Object.assign(tech, { floor: 0, x: 30 });
  const action = sim.crewActions(s, tech.id, -1, config.TEMPERATURE_PANEL.x).find((a) => a.intent?.type === 'temperaturePanel');
  assert.ok(action);
  assert.ok(sim.performAction(s, tech.id, action));
  const loaded = sim.deserialize(sim.serialize(s));
  for (let t = 0; t < 90 && !loaded.events.some((event) => event.kind === 'temperaturePanel'); t++) advance(loaded, 1);
  assert.ok(loaded.events.some((event) => event.kind === 'temperaturePanel' && event.crew === tech.id));
});

test('boosts last exactly 15 or 30 seconds, can be replaced and obey the normal cooling floor', () => {
  const { s, tech, e } = setup();
  assert.ok(sim.buyUpgrade(s, 'cabinHeaters').ok);
  assert.ok(sim.buyUpgrade(s, 'cabinCooling').ok);
  e.temperature = 20;
  assert.ok(sim.setTemperatureBoost(s, tech.id, e.id, 'heat').ok);
  advance(s, 14.9);
  assert.ok(e.temperatureBoost && e.temperatureBoost.remaining > 0);
  assert.ok(e.temperature > 20);
  advance(s, 0.1);
  assert.equal(e.temperatureBoost, null);
  assert.ok(sim.buyUpgrade(s, 'cabinCooling2').ok);
  assert.ok(sim.setTemperatureBoost(s, tech.id, e.id, 'cool').ok);
  assert.equal(e.temperatureBoost.remaining, 30);
  advance(s, 29.9);
  assert.ok(e.temperatureBoost);
  assert.ok(e.temperature >= 13);
  advance(s, 0.1);
  assert.equal(e.temperatureBoost, null);
  assert.ok(sim.setTemperatureBoost(s, tech.id, e.id, 'cool').ok);
  assert.ok(sim.setTemperatureBoost(s, tech.id, e.id, 'heat').ok);
  assert.equal(e.temperatureBoost.mode, 'heat');
  assert.equal(e.temperatureBoost.remaining, 15);
});

test('cabin cooling does not eliminate fire heating or bypass fire immunity', () => {
  const { s, tech, e } = setup();
  s.upgrades.cabinCooling = true;
  e.pos = 5;
  sim.startFire(s, 'spread', 5, 340);
  assert.ok(sim.setTemperatureBoost(s, tech.id, e.id, 'cool').ok);
  advance(s, 5);
  assert.ok(e.temperature > 21);
  e.abilities = ['fire'];
  advance(s, 1);
  assert.ok(e.temperature < 22);
});

test('possession suppresses active boosts without extending them', () => {
  const { s, tech, e } = setup();
  s.upgrades.cabinHeaters = true;
  assert.ok(sim.setTemperatureBoost(s, tech.id, e.id, 'heat').ok);
  e.possessed = true;
  assert.equal(sim.setTemperatureBoost(s, tech.id, e.id, 'heat').ok, false);
  advance(s, 5);
  assert.equal(e.temperature, 6);
  assert.ok(Math.abs(e.temperatureBoost.remaining - 10) < 1e-8);
  e.possessed = false;
  advance(s, 1);
  assert.ok(e.temperature > 6.5);
});

test('boosts round-trip, old saves migrate, and malformed boosts are rejected', () => {
  const { s, tech, e } = setup();
  s.upgrades.cabinCooling = true;
  assert.ok(sim.setTemperatureBoost(s, tech.id, e.id, 'cool').ok);
  advance(s, 1);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.elevators[0].temperatureBoost, e.temperatureBoost);
  advance(s, 1);
  advance(loaded, 1);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  const old = JSON.parse(sim.serialize(s));
  old.elevators.forEach((cab) => delete cab.temperatureBoost);
  assert.equal(sim.deserialize(JSON.stringify(old)).elevators[0].temperatureBoost, null);
  for (const boost of [{ mode: 'heat', remaining: 5 }, { mode: 'cool', remaining: 16 },
    { mode: 'cool', remaining: 0 }, { mode: 'other', remaining: 5 }, { mode: 'cool', remaining: 5, extra: true }]) {
    const invalid = JSON.parse(sim.serialize(s));
    invalid.elevators[0].temperatureBoost = boost;
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid or incompatible save file/);
  }
});

test('temperature controls have Polish translations', () => {
  locale.setLanguage('pl');
  assert.notEqual(locale.t('Use cabin temperature panel'), 'Use cabin temperature panel');
  assert.notEqual(locale.t(config.UPGRADES.cabinCooling.desc), config.UPGRADES.cabinCooling.desc);
  locale.setLanguage('en');
});
