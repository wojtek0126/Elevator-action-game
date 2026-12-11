const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim } = globalThis.KOE;

test('Management Intelligence unlocks on shift two and survives saving', () => {
  const s = sim.createState(84);
  assert.equal(sim.buyUpgrade(s, 'managementIntelligence').ok, false);
  s.day = 2;
  assert.equal(sim.buyUpgrade(s, 'managementIntelligence').ok, true);
  assert.equal(s.achievements.unlocked['upgrade:managementIntelligence'], true);
  assert.equal(sim.deserialize(sim.serialize(s)).upgrades.managementIntelligence, true);
});

test('incident assignments include eligible workers and the nearest worker can be chosen', () => {
  const s = sim.createState(85);
  const manager = s.crew.find((c) => c.role === 'manager');
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(manager, { floor: 4, x: 30 });
  Object.assign(janitor, { floor: 4, x: 290 });
  const cat = sim.addIncident(s, 'cat', 4, 300);
  let choices = sim.incidentAssignments(s, cat.id);
  assert.deepEqual(choices.map((a) => a.crewId).sort(), [manager.id, janitor.id].sort());
  assert.equal(sim.dispatchIncident(s, cat.id).crew, janitor.id);
  assert.equal(janitor.goal.intent.id, cat.id);
  assert.equal(sim.dispatchIncident(s, cat.id, manager.id, 'incident').crew, manager.id);
  assert.equal(manager.goal.intent.id, cat.id);
  janitor.exhausted = true;
  choices = sim.incidentAssignments(s, cat.id);
  assert.ok(!choices.some((a) => a.crewId === janitor.id));
  assert.equal(sim.dispatchIncident(s, cat.id, janitor.id, 'incident').ok, false);
  s.incidents.splice(s.incidents.indexOf(cat), 1);
  assert.equal(sim.dispatchIncident(s, cat.id, manager.id, 'incident').ok, false);
});

test('incident assignments include available equipment actions and reject assigned responders', () => {
  const s = sim.createState(86);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  const manager = s.crew.find((c) => c.role === 'manager');
  manager.item = { type: 'mop', uses: 3 };
  const mess = sim.addIncident(s, 'mess', 5, 300, { kind: 'vomit' });
  const choices = sim.incidentAssignments(s, mess.id);
  assert.ok(choices.some((a) => a.crewId === manager.id && a.intent.type === 'use'));
  assert.ok(choices.some((a) => a.crewId === janitor.id && a.intent.type === 'incident'));
  assert.equal(sim.dispatchIncident(s, mess.id, manager.id, 'use').crew, manager.id);
  assert.equal(manager.goal.intent.inc, mess.id);
  mess.responder = 99;
  assert.deepEqual(sim.incidentAssignments(s, mess.id), []);
});
