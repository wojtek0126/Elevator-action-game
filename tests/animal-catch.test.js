const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim } = globalThis.KOE;

test('manager and janitor catch dogs and chickens after working for one XP each', () => {
  for (const role of ['manager', 'janitor']) {
    const s = sim.createState(710);
    s.elevators.filter((e) => !e.service).forEach((e) => Object.assign(e, { oos: true, stops: [], phase: 'idle' }));
    const worker = s.crew.find((c) => c.role === role);
    Object.assign(worker, { floor: 5, x: 200 });

    for (const [kind, x] of [['dog', 215], ['chicken', 185]]) {
      const animal = sim.spawnPerson(s, 5, 0, kind);
      Object.assign(animal, { floor: 5, x, state: 'waiting', patience: 100 });
      const actions = sim.crewActions(s, worker.id, 5, x);
      const catchAction = actions.find((action) => action.intent && action.intent.type === 'catchAnimal');
      assert.ok(catchAction);
      assert.match(catchAction.label, /\(\+1 XP\)$/);
      const before = worker.xp;
      assert.equal(sim.performAction(s, worker.id, catchAction), true);
      animal.x = worker.x < 260 ? worker.x + 60 : worker.x - 60;
      sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
      assert.equal(worker.goal.x, animal.x);
      for (let i = 0; i < 150 && worker.state !== 'idle'; i++) sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
      assert.ok(s.people.includes(animal));
      sim.advance(s, 1, { noPeople: true, noIncidents: true });
      assert.ok(s.people.includes(animal));
      for (let i = 0; i < 150 && s.people.includes(animal); i++) sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
      assert.ok(!s.people.includes(animal), kind + ' should be caught');
      assert.equal(worker.xp, before + 1);
      assert.ok(s.events.some((event) => event.text && event.text.includes('earned 1 XP')));
    }
  }
});

test('only the manager and janitor are offered animal catch actions', () => {
  const s = sim.createState(711);
  s.elevators.filter((e) => !e.service).forEach((e) => Object.assign(e, { oos: true, stops: [], phase: 'idle' }));
  const dog = sim.spawnPerson(s, 2, 0, 'dog');
  Object.assign(dog, { floor: 2, x: 210, state: 'waiting' });
  const manager = s.crew.find((c) => c.role === 'manager');
  const janitor = s.crew.find((c) => c.role === 'janitor');
  const medic = s.crew.find((c) => c.role === 'medic');
  assert.ok(sim.crewActions(s, manager.id, dog.floor, dog.x).some((action) => action.intent && action.intent.type === 'catchAnimal'));
  assert.ok(sim.crewActions(s, janitor.id, dog.floor, dog.x).some((action) => action.intent && action.intent.type === 'catchAnimal'));
  assert.ok(!sim.crewActions(s, medic.id, dog.floor, dog.x).some((action) => action.intent && action.intent.type === 'catchAnimal'));
  assert.equal(sim.performAction(s, medic.id, { intent: { type: 'catchAnimal', person: dog.id } }), false);
  assert.ok(s.people.includes(dog));
});

test('a janitor follows a cross-floor animal by stairs without cleaning during the catch', () => {
  const s = sim.createState(713);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  const dog = sim.spawnPerson(s, 5, 0, 'dog');
  Object.assign(janitor, { floor: 2, x: 200 });
  Object.assign(dog, { floor: 5, x: 200, state: 'waiting', patience: 100, replan: 1000 });
  sim.addIncident(s, 'fire', 12, 320);
  const action = sim.crewActions(s, janitor.id, 5, dog.x).find((a) => a.intent && a.intent.type === 'catchAnimal');
  assert.equal(sim.performAction(s, janitor.id, action), true);
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(janitor.via, 'stairs');
  for (let i = 0; i < 800 && janitor.floor !== 5; i++) sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(janitor.floor, 5);
  const e = s.elevators[0];
  Object.assign(e, { pos: 5, phase: 'idle', stops: [], riders: [], dirt: 0.01 });
  Object.assign(janitor, { x: 124, state: 'idle' });
  dog.x = janitor.x;
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.ok(janitor.goal.intent.progress > 0);
  assert.equal(e.dirt, 0.01);
  assert.equal(janitor.xp, 0);
});

test('catching pauses while an animal rides, survives saving and stops when cancelled', () => {
  let s = sim.createState(712);
  const c = s.crew.find((person) => person.role === 'janitor');
  const dog = sim.spawnPerson(s, 5, 0, 'dog');
  Object.assign(c, { floor: 5, x: 200 });
  Object.assign(dog, { floor: 5, x: 200, state: 'riding' });
  const e = s.elevators[5];
  Object.assign(e, { pos: 5, phase: 'idle', manualStop: true, riders: [dog.id, s.crew[0].id] });
  Object.assign(s.crew[0], { floor: 5, state: 'riding', liftId: e.id });
  const action = sim.crewActions(s, c.id, 5, 200).find((a) => a.intent && a.intent.type === 'catchAnimal');
  assert.equal(sim.performAction(s, c.id, action), true);
  sim.advance(s, 1, { noPeople: true, noIncidents: true });
  assert.equal(c.goal.intent.progress, 0);
  assert.ok(e.riders.includes(dog.id));
  e.riders = e.riders.filter((id) => id !== dog.id);
  Object.assign(dog, { state: 'waiting', x: c.x, floor: c.floor, patience: 100 });
  s.elevators.forEach((lift) => { lift.oos = true; });
  sim.advance(s, 1, { noPeople: true, noIncidents: true });
  assert.ok(c.goal.intent.progress > 0);
  s = sim.deserialize(sim.serialize(s));
  const restored = s.crew.find((person) => person.id === c.id);
  assert.ok(restored.goal.intent.progress > 0);
  assert.equal(sim.commandCrew(s, restored.id, 5, 300), true);
  sim.advance(s, 4, { noPeople: true, noIncidents: true });
  assert.ok(s.people.some((p) => p.id === dog.id));
  assert.equal(restored.xp, 0);
});
