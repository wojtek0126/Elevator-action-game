const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;

test('context actions offer eligible staff independently of the selected worker', () => {
  const s = sim.createState(44);
  const manager = s.crew.find((c) => c.role === 'manager');
  const janitor = s.crew.find((c) => c.role === 'janitor');
  const medic = s.crew.find((c) => c.role === 'medic');
  const dog = sim.spawnPerson(s, 5, 0, 'dog');
  Object.assign(dog, { floor: 5, x: 300, state: 'waiting' });
  let actions = sim.crewContextActions(s, 5, 300, medic.id);
  const catches = actions.filter((a) => a.intent?.type === 'catchAnimal' && a.intent.person === dog.id);
  assert.deepEqual(catches.map((a) => a.crewId).sort(), [manager.id, janitor.id].sort());
  assert.equal(sim.performAction(s, janitor.id, catches.find((a) => a.crewId === janitor.id)), true);
  assert.equal(janitor.goal.intent.person, dog.id);
  janitor.exhausted = true;
  actions = sim.crewContextActions(s, 5, 300, medic.id);
  assert.ok(!actions.some((a) => a.crewId === janitor.id));
});

test('context actions route restocking to the explicitly chosen free worker', () => {
  const s = sim.createState(45);
  const manager = s.crew.find((c) => c.role === 'manager');
  const janitor = s.crew.find((c) => c.role === 'janitor');
  const d = s.dispensers[0];
  d.stock.coffee = 0;
  const actions = sim.crewContextActions(s, d.floor, d.x, janitor.id);
  const restock = actions.filter((a) => a.restockKind === 'dispenser' && a.restockIndex === 0);
  assert.deepEqual(restock.map((a) => a.crewId).sort(), [manager.id, janitor.id].sort());
  assert.equal(sim.dispatchRestock(s, 'dispenser', 0, manager.id).crew, manager.id);
  assert.equal(manager.goal.intent.type, 'restockDispenser');
  assert.equal(janitor.goal, null);
  assert.ok(!sim.crewContextActions(s, d.floor, d.x, janitor.id).some((a) => a.restockKind === 'dispenser'));
});

test('context actions expose item and specialist actions at their targets without unrelated personal actions', () => {
  const s = sim.createState(46);
  const manager = s.crew.find((c) => c.role === 'manager');
  const janitor = s.crew.find((c) => c.role === 'janitor');
  const medic = s.crew.find((c) => c.role === 'medic');
  janitor.item = { type: 'mop', uses: 3 };
  medic.item = { type: 'coffee', uses: 1 };
  const mess = sim.addIncident(s, 'mess', 5, 300, { kind: 'vomit' });
  const actions = sim.crewContextActions(s, 5, 300, manager.id);
  assert.ok(actions.some((a) => a.crewId === janitor.id && a.intent?.type === 'incident' && a.intent.id === mess.id));
  assert.ok(actions.some((a) => a.crewId === janitor.id && a.intent?.type === 'use' && a.intent.inc === mess.id));
  assert.ok(!actions.some((a) => a.crewId === medic.id && a.drink));
  const own = sim.crewContextActions(s, medic.floor, medic.x, manager.id, medic.id);
  assert.ok(own.some((a) => a.crewId === medic.id && a.drink));
  assert.deepEqual(sim.crewContextActions({ ...s, dayEnded: true }, 5, 300, manager.id), []);
});
