const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

test('all crew roles can sit without an upgrade and recover a measured 10 stamina per game hour net', () => {
  for (const role of ['manager', 'janitor', 'medic', 'technician']) {
    const s = sim.createState(80);
    const c = s.crew.find((person) => person.role === role);
    Object.assign(c, { floor: 5, x: 88, stamina: 40 });
    assert.equal(sim.sitCrew(s, c.id).ok, true);
    advance(s, 0.05);
    assert.equal(c.state, 'seated');
    const before = c.stamina;
    advance(s, 60 / config.TUNING.gameMinutesPerSecond);
    assert.ok(Math.abs(c.stamina - before - 10) < 1e-8);
    assert.equal(c.state, 'seated');
    const loaded = sim.deserialize(sim.serialize(s));
    const seated = loaded.crew.find((person) => person.id === c.id);
    assert.equal(seated.state, 'seated');
    advance(loaded, 160);
    assert.equal(seated.stamina, sim.crewMax(seated));
    assert.equal(sim.sitCrew(loaded, seated.id).ok, true);
    assert.equal(seated.seat, null);
    advance(loaded, 0.05);
    assert.equal(seated.state, 'idle');
  }
});

test('chairs reserve space during travel, reject occupied context actions and yield to new orders or danger', () => {
  const s = sim.createState(81);
  const m = s.crew[0];
  Object.assign(m, { floor: 5, x: 100 });
  assert.equal(sim.sitCrew(s, m.id).ok, true);
  const medic = s.crew.find((c) => c.role === 'medic');
  Object.assign(medic, { floor: 5, x: 100 });
  const action = sim.crewActions(s, medic.id, 5, 88).find((a) => a.intent && a.intent.type === 'sit');
  assert.equal(action.useful, false);
  assert.equal(sim.performAction(s, medic.id, action), false);
  advance(s, 1);
  assert.equal(m.state, 'seated');
  sim.commandCrew(s, m.id, 5, 120);
  assert.equal(m.seat, null);
  assert.equal(m.state, 'walk');
  advance(s, 2);
  sim.sitCrew(s, m.id);
  advance(s, 2);
  sim.addIncident(s, 'fire', 5, 320);
  advance(s, 0.05);
  assert.equal(m.state, 'idle');
  assert.equal(m.seat, null);
});

test('chair recovery pauses between shifts and unavailable staff cannot sit', () => {
  const s = sim.createState(82);
  const m = s.crew[0];
  Object.assign(m, { floor: 0, x: 88, stamina: 50 });
  sim.sitCrew(s, m.id);
  advance(s, 0.05);
  const stamina = m.stamina;
  s.dayEnded = true;
  advance(s, 60);
  assert.equal(m.stamina, stamina);
  s.dayEnded = false;
  for (const state of ['down', 'dead', 'hidden', 'hospital', 'sleeping']) {
    m.state = state;
    assert.equal(sim.sitCrew(s, m.id).ok, false);
  }
});
