const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config, locale } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };
const advance = (s, dt) => sim.advance(s, dt, opts);
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

function setup() {
  const s = sim.createState(44);
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: config.STAFF_HIDEOUT_FLOOR, x: config.STAFF_HIDEOUT_X }));
  const tech = s.crew.find((c) => c.role === 'technician');
  Object.assign(tech, { state: 'idle', floor: config.ENGINE_PANEL.floor, x: config.ENGINE_PANEL.x });
  return { s, tech };
}

test('engine modifications gate the technician panel and override purchase', () => {
  const { s, tech } = setup();
  const panelActions = (c) => sim.crewActions(s, c.id, -1, config.ENGINE_PANEL.x).filter((a) => a.intent?.type === 'enginePanel');
  assert.equal(panelActions(tech).length, 0);
  assert.equal(sim.buyUpgrade(s, 'engineOverride1').ok, false);
  assert.ok(sim.buyUpgrade(s, 'engineRoom').ok);
  const manager = s.crew[0];
  manager.state = 'idle';
  assert.equal(panelActions(manager).length, 0);
  assert.equal(panelActions(tech).length, 1);
  assert.equal(sim.setEngineOverride(s, tech.id, true).ok, false);
  assert.ok(sim.buyUpgrade(s, 'engineOverride1').ok);
  assert.equal(s.engineOverrideActive, false);
  assert.equal(sim.setEngineOverride(s, manager.id, true).ok, false);
  tech.x += 50;
  assert.equal(sim.setEngineOverride(s, tech.id, true).ok, false);
  tech.x = config.ENGINE_PANEL.x;
  assert.ok(sim.setEngineOverride(s, tech.id, true).ok);
  assert.equal(s.engineOverrideActive, true);
  assert.ok(sim.setEngineOverride(s, tech.id, false).ok);
  assert.equal(s.engineOverrideActive, false);
});

test('panel action sends a technician to B1 and opens on arrival', () => {
  const { s, tech } = setup();
  s.upgrades.engineRoom = true;
  Object.assign(tech, { floor: 0, x: 30 });
  const action = sim.crewActions(s, tech.id, -1, config.ENGINE_PANEL.x).find((a) => a.intent?.type === 'enginePanel');
  assert.ok(sim.performAction(s, tech.id, action));
  for (let t = 0; t < 90 && !s.events.some((e) => e.kind === 'enginePanel'); t++) advance(s, 1);
  assert.ok(s.events.some((e) => e.kind === 'enginePanel' && e.crew === tech.id));
  assert.equal(tech.floor, -1);
  assert.equal(tech.x, config.ENGINE_PANEL.x);
});

test('faults include broken empty cabs and trapped occupants, and clear after repair', () => {
  const { s } = setup();
  const [empty, occupied] = s.elevators;
  sim.breakdown(s, empty, 3.2);
  const person = sim.spawnPerson(s, 5, 0, 'regular');
  occupied.riders.push(person.id);
  Object.assign(person, { state: 'riding', elev: occupied.id });
  sim.breakdown(s, occupied, 5.2);
  assert.deepEqual(sim.engineFaults(s).map((e) => e.id), [empty.id, occupied.id]);
  assert.equal(occupied.riders.length, 1);
  empty.broken = false;
  assert.deepEqual(sim.engineFaults(s).map((e) => e.id), [occupied.id]);
  occupied.broken = false;
  assert.deepEqual(sim.engineFaults(s).map((e) => e.id), [occupied.id]);
  s.incidents = s.incidents.filter((i) => i.type !== 'trapped');
  assert.equal(sim.engineFaults(s).length, 0);
});

test('override changes normal and possessed elevator speed by exactly 15%', () => {
  for (const possessed of [false, true]) {
    const { s } = setup();
    Object.assign(s.upgrades, { engineRoom: true, engineOverride1: true });
    const cab = s.elevators[0];
    Object.assign(cab, { pos: 5.2, phase: 'moving', dir: 1, stops: [10], possessed });
    if (possessed) Object.assign(cab, { possTarget: 10, possWait: 0 });
    const active = sim.deserialize(sim.serialize(s));
    active.engineOverrideActive = true;
    advance(s, 0.1);
    advance(active, 0.1);
    close(active.elevators[0].pos - 5.2, (cab.pos - 5.2) * 1.15);
  }
});

test('override increases motor, cable, braking and door wear per operation by 15%', () => {
  const { s } = setup();
  Object.assign(s.upgrades, { engineRoom: true, engineOverride1: true, lube: true });
  const cab = s.elevators[0];
  Object.assign(cab, { pos: 5.99, phase: 'moving', dir: 1, stops: [6], reinforcement: 2 });
  config.PARTS.forEach((p) => { cab.parts[p] = 100; });
  const active = sim.deserialize(sim.serialize(s));
  active.engineOverrideActive = true;
  const baselineChance = config.TUNING.baseBreakChance;
  config.TUNING.baseBreakChance = 0;
  try {
    advance(s, 0.05);
    advance(active, 0.05);
    for (const part of ['motor', 'cable', 'brakes']) {
      close(100 - active.elevators[0].parts[part], (100 - cab.parts[part]) * 1.15);
    }
    advance(s, config.TUNING.doorTime + 0.1);
    advance(active, config.TUNING.doorTime + 0.1);
    close(100 - active.elevators[0].parts.doors, (100 - cab.parts.doors) * 1.15);
  } finally {
    config.TUNING.baseBreakChance = baselineChance;
  }
});

test('override and technician journey persist through saves and old saves default to off', () => {
  const { s, tech } = setup();
  Object.assign(s.upgrades, { engineRoom: true, engineOverride1: true });
  assert.ok(sim.setEngineOverride(s, tech.id, true).ok);
  const old = JSON.parse(sim.serialize(s));
  delete old.engineOverrideActive;
  assert.equal(sim.deserialize(JSON.stringify(old)).engineOverrideActive, false);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.engineOverrideActive, true);
  advance(s, 1);
  advance(loaded, 1);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  const invalid = JSON.parse(sim.serialize(s));
  delete invalid.upgrades.engineOverride1;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
});

test('engine-room messages are available in Polish', () => {
  locale.setLanguage('pl');
  assert.match(locale.t('Enable engine override (+15% speed and wear)'), /Włącz.*15%/);
  assert.match(locale.t('Elevator A · stuck · occupants: 2'), /A.*zablokowana.*2/);
  locale.setLanguage('en');
});
