const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, seconds) => { for (let i = 0; i < seconds * 4; i++) sim.advance(s, 0.25, { noPeople: true, noIncidents: true }); };

function setup(role) {
  const s = sim.createState(77);
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X, goal: null }));
  const c = s.crew.find((person) => person.role === role);
  Object.assign(c, { state: 'idle', floor: 0, x: 60, hp: 100, stamina: 100, goal: null, task: null });
  return { s, c };
}

test('floor care needs the upgrade and a valid active staff member', () => {
  const { s, c } = setup('janitor');
  assert.equal(sim.setFloorCare(s, c.id, 5).ok, false);
  assert.equal(sim.buyUpgrade(s, 'floorCare').ok, true);
  assert.equal(sim.setFloorCare(s, c.id, 99).ok, false);
  assert.equal(sim.setFloorCare(s, c.id, 5).ok, true);
  assert.equal(c.careFloor, 5);
  assert.equal(sim.deserialize(sim.serialize(s)).crew.find((p) => p.id === c.id).careFloor, 5);
  assert.equal(sim.setFloorCare(s, c.id, null).ok, true);
  assert.equal(c.careFloor, null);
});

test('janitors on floor care walk to the floor and clean every mess and jammed toilet there', () => {
  const { s, c } = setup('janitor');
  sim.buyUpgrade(s, 'floorCare');
  const near = sim.addIncident(s, 'mess', 5, 80);
  const far = sim.addIncident(s, 'toiletjam', 5, 260);
  const other = sim.addIncident(s, 'mess', 7, 80);
  sim.setFloorCare(s, c.id, 5);
  advance(s, 240);
  assert.ok(!s.incidents.includes(near), 'mess cleaned');
  assert.ok(!s.incidents.includes(far), 'toilet fixed');
  assert.ok(s.incidents.includes(other), 'other floors are ignored');
  assert.equal(Math.round(c.floor), 5);
});

test('medics on floor care treat injured people on the chosen floor', () => {
  const { s, c } = setup('medic');
  sim.buyUpgrade(s, 'floorCare');
  const injury = sim.addIncident(s, 'injury', 3, 120);
  sim.setFloorCare(s, c.id, 3);
  advance(s, 240);
  assert.ok(!s.incidents.includes(injury) || injury.stabilized || injury.progress > 0);
  assert.equal(Math.round(c.floor), 3);
});
