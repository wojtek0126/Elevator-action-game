const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim } = globalThis.KOE;

test('manager catches dogs and chickens for exactly one XP each', () => {
  const s = sim.createState(710);
  s.elevators.filter((e) => !e.service).forEach((e) => Object.assign(e, { oos: true, stops: [], phase: 'idle' }));
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { floor: 5, x: 200 });

  for (const [kind, x] of [['dog', 215], ['chicken', 185]]) {
    const animal = sim.spawnPerson(s, 5, 0, kind);
    Object.assign(animal, { floor: 5, x, state: 'waiting', patience: 100 });
    const actions = sim.crewActions(s, manager.id, 5, x);
    const catchAction = actions.find((action) => action.intent && action.intent.type === 'catchAnimal');
    assert.ok(catchAction);
    assert.match(catchAction.label, /\(\+1 XP\)$/);
    const before = manager.xp;
    assert.equal(sim.performAction(s, manager.id, catchAction), true);
    animal.x += 40;
    sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
    assert.equal(manager.goal.x, animal.x);
    for (let i = 0; i < 50 && s.people.includes(animal); i++) sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
    assert.ok(!s.people.includes(animal), kind + ' should be caught');
    assert.equal(manager.xp, before + 1);
    assert.ok(s.events.some((event) => event.text.includes('earned 1 XP')));
  }
});

test('only the manager is offered the animal catch action', () => {
  const s = sim.createState(711);
  s.elevators.filter((e) => !e.service).forEach((e) => Object.assign(e, { oos: true, stops: [], phase: 'idle' }));
  const dog = sim.spawnPerson(s, 2, 0, 'dog');
  Object.assign(dog, { floor: 2, x: 210, state: 'waiting' });
  const manager = s.crew.find((c) => c.role === 'manager');
  const janitor = s.crew.find((c) => c.role === 'janitor');
  assert.ok(sim.crewActions(s, manager.id, dog.floor, dog.x).some((action) => action.intent && action.intent.type === 'catchAnimal'));
  assert.ok(!sim.crewActions(s, janitor.id, dog.floor, dog.x).some((action) => action.intent && action.intent.type === 'catchAnimal'));
  assert.equal(sim.performAction(s, janitor.id, { intent: { type: 'catchAnimal', person: dog.id } }), false);
  assert.ok(s.people.includes(dog));
});
