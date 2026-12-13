const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim } = globalThis.KOE;

test('manager and janitor catch animals after one second of contact for species-specific XP', () => {
  for (const role of ['manager', 'janitor']) {
    const s = sim.createState(710);
    s.elevators.filter((e) => !e.service).forEach((e) => Object.assign(e, { oos: true, stops: [], phase: 'idle' }));
    const worker = s.crew.find((c) => c.role === role);
    Object.assign(worker, { floor: 5, x: 200 });

    for (const [kind, x, xp] of [['dog', 215, 3], ['chicken', 185, 7]]) {
      const animal = sim.spawnPerson(s, 5, 0, kind);
      Object.assign(animal, { floor: 5, x, state: 'waiting', patience: 100 });
      const actions = sim.crewActions(s, worker.id, 5, x);
      const catchAction = actions.find((action) => action.intent && action.intent.type === 'catchAnimal');
      assert.ok(catchAction);
      assert.ok(catchAction.label.endsWith('(+' + xp + ' XP)'));
      const before = worker.xp;
      assert.equal(sim.performAction(s, worker.id, catchAction), true);
      animal.x = worker.x < 260 ? worker.x + 60 : worker.x - 60;
      sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
      assert.equal(worker.goal.x, animal.x);
      for (let i = 0; i < 150 && worker.state !== 'idle'; i++) sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
      assert.ok(s.people.includes(animal));
      worker.goal.intent.progress = 0;
      sim.advance(s, 0.95, { noPeople: true, noIncidents: true });
      assert.ok(s.people.includes(animal));
      assert.equal(s.events.filter((event) => event.kind === 'animalCaught').length, kind === 'dog' ? 0 : 1);
      const { floor, x: catchX, face } = animal;
      sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
      assert.ok(!s.people.includes(animal), kind + ' should be caught');
      assert.equal(worker.goal, null);
      assert.equal(worker.task, null);
      assert.equal(worker.state, 'idle');
      assert.deepEqual(s.events.filter((event) => event.kind === 'animalCaught').at(-1),
        { kind: 'animalCaught', text: null, animal: kind, ...(kind === 'dog' ? { breed: animal.breed } : {}), floor, x: catchX, face });
      assert.equal(worker.xp, before + xp);
      assert.ok(s.events.some((event) => event.text && event.text.includes('earned ' + xp + ' XP')));
    }
  }
});

test('cat work emits one catch effect at the resolved cat location', () => {
  for (const [initial, remaining] of [[40, 0], [100, 50]]) {
    const s = sim.createState(719);
    const c = s.crew.find((person) => person.role === 'janitor');
    Object.assign(c, { floor: 5, x: 200 });
    const cat = sim.addIncident(s, 'cat', 5, 200);
    s.shp = initial;
    Object.assign(cat, { home: 200, phase: 0 });
    c.follow = cat.id;
    cat.progress = globalThis.KOE.config.INCIDENTS.cat.work - 0.05;
    sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
    assert.ok(!s.incidents.includes(cat));
    assert.deepEqual(s.events.filter((event) => event.kind === 'animalCaught'),
      [{ kind: 'animalCaught', text: null, animal: 'cat', floor: cat.floor, x: cat.x, face: 1 }]);
    assert.equal(c.task, null);
    assert.equal(c.follow, null);
    assert.equal(s.shp, remaining);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('lost-cat catches give more joy and charge SUPER exactly once, including during SUPER', () => {
  for (const [boost, reward] of [[0, 500], [10, 2000]]) {
    const s = sim.createState(719);
    const c = s.crew.find((person) => person.role === 'janitor');
    Object.assign(c, { floor: 5, x: 200 });
    const cat = sim.addIncident(s, 'cat', 5, 200, { home: 200, phase: 0 });
    Object.assign(s, { shp: 100, superBar: 0, superBoostT: boost });
    c.follow = cat.id;
    cat.progress = globalThis.KOE.config.INCIDENTS.cat.work - 0.05;
    const joy = s.joyTotal;
    sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
    assert.equal(s.joyTotal - joy, reward);
    assert.equal(s.superBar, 25);
    assert.equal(s.shp, 50);
    sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
    assert.equal(s.joyTotal - joy, reward);
    assert.equal(s.superBar, 25);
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
  sim.advance(s, 0.4, { noPeople: true, noIncidents: true });
  assert.ok(c.goal.intent.progress > 0);
  s = sim.deserialize(sim.serialize(s));
  const restored = s.crew.find((person) => person.id === c.id);
  assert.ok(restored.goal.intent.progress > 0);
  assert.equal(sim.commandCrew(s, restored.id, 5, 300), true);
  assert.equal(restored.task, null);
  sim.advance(s, 4, { noPeople: true, noIncidents: true });
  assert.ok(s.people.some((p) => p.id === dog.id));
  assert.equal(restored.xp, 0);
});

test('completed catches remain released in saves and allow a new manual order', () => {
  for (const role of ['manager', 'janitor']) {
    let s = sim.createState(720);
    const c = s.crew.find((person) => person.role === role);
    Object.assign(c, { floor: 5, x: 320 });
    const dog = sim.spawnPerson(s, 5, 0, 'dog');
    Object.assign(dog, { floor: 5, x: 320, state: 'waiting', patience: 100, replan: 1000 });
    sim.performAction(s, c.id, sim.crewActions(s, c.id, 5, 320).find((a) => a.intent && a.intent.type === 'catchAnimal'));
    sim.advance(s, 1, { noPeople: true, noIncidents: true });
    assert.ok(!s.people.includes(dog));
    assert.equal(c.task, null);
    s = sim.deserialize(sim.serialize(s));
    const restored = s.crew.find((person) => person.id === c.id);
    assert.equal(restored.task, null);
    assert.equal(sim.commandCrew(s, restored.id, 5, 360), true);
    sim.advance(s, 2, { noPeople: true, noIncidents: true });
    assert.equal(restored.state, 'idle');
    assert.equal(restored.x, 360);
  }
});

test('loading clears stale catch tasks but preserves an active catch', () => {
  const s = sim.createState(722);
  const [manager, janitor] = s.crew;
  const dog = sim.spawnPerson(s, 0, 5, 'dog');
  Object.assign(dog, { x: 320, state: 'waiting', patience: 100, replan: 1000 });
  Object.assign(manager, { state: 'idle', task: 'catch:999', goal: null });
  Object.assign(janitor, { floor: 0, x: dog.x });
  sim.performAction(s, janitor.id, sim.crewActions(s, janitor.id, dog.floor, dog.x).find((a) => a.intent && a.intent.type === 'catchAnimal'));
  sim.advance(s, 0.1, { noPeople: true, noIncidents: true });
  manager.task = 'catch:999';
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.crew[0].task, null);
  assert.equal(restored.crew[1].task, 'catch:' + dog.id);
  assert.equal(restored.crew[1].goal.intent.person, dog.id);
});

test('Animal Watch can assign the next animal immediately after a catch', () => {
  const s = sim.createState(721);
  s.upgrades.cctv = true;
  s.upgrades.animalWatch = true;
  const c = s.crew.find((person) => person.role === 'janitor');
  Object.assign(c, { floor: 5, x: 320 });
  sim.setAnimalWatch(s, c.id, true);
  const dog = sim.spawnPerson(s, 5, 0, 'dog');
  const chicken = sim.spawnPerson(s, 5, 0, 'chicken');
  Object.assign(dog, { floor: 5, x: 320, state: 'waiting', patience: 100, replan: 1000 });
  Object.assign(chicken, { floor: 5, x: 350, state: 'waiting', patience: 100, replan: 1000 });
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  sim.advance(s, 1, { noPeople: true, noIncidents: true });
  assert.ok(!s.people.includes(dog));
  assert.equal(c.task, null);
  assert.equal(c.goal.intent.person, chicken.id);
  for (let i = 0; i < 100 && s.people.includes(chicken); i++) sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.ok(!s.people.includes(chicken));
  assert.equal(c.task, null);
  assert.equal(c.goal, null);
  assert.equal(c.xp, 10);
});

test('one worker catching an animal clears other workers assignments without interrupting stairs', () => {
  const s = sim.createState(723);
  const [manager, janitor] = s.crew;
  Object.assign(manager, { floor: 5, x: 320 });
  const dog = sim.spawnPerson(s, 5, 0, 'dog');
  Object.assign(dog, { floor: 5, x: 320, state: 'waiting', patience: 100, replan: 1000 });
  sim.performAction(s, manager.id, sim.crewActions(s, manager.id, 5, 320).find((a) => a.intent && a.intent.type === 'catchAnimal'));
  Object.assign(janitor, { floor: 3, x: 8, state: 'stairs', stairsT: 1,
    goal: { floor: 5, x: 320, intent: { type: 'catchAnimal', person: dog.id, progress: 0 } } });
  sim.advance(s, 1, { noPeople: true, noIncidents: true });
  assert.ok(!s.people.includes(dog));
  assert.equal(janitor.floor, 3);
  assert.equal(janitor.goal.intent.type, 'finishTransit');
  sim.advance(s, 2, { noPeople: true, noIncidents: true });
  assert.equal(janitor.floor, 4);
  assert.equal(janitor.state, 'idle');
  assert.equal(janitor.goal, null);
});

test('one continuous second of contact is required even for experienced crew', () => {
  const s = sim.createState(714);
  const c = s.crew.find((person) => person.role === 'janitor');
  Object.assign(c, { floor: 5, x: 200, level: 3, xp: 80 });
  const dog = sim.spawnPerson(s, 5, 0, 'dog');
  Object.assign(dog, { floor: 5, x: 200, state: 'waiting', patience: 100, replan: 1000 });
  sim.performAction(s, c.id, sim.crewActions(s, c.id, 5, 200).find((a) => a.intent && a.intent.type === 'catchAnimal'));
  sim.advance(s, 0.8, { noPeople: true, noIncidents: true });
  assert.ok(s.people.includes(dog));
  dog.x = 300;
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(c.goal.intent.progress, 0);
  dog.x = c.x;
  sim.advance(s, 0.95, { noPeople: true, noIncidents: true });
  assert.ok(s.people.includes(dog));
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.ok(!s.people.includes(dog));
  assert.equal(c.xp, 83);
});

test('Animal Watch requires CCTV and is opt-in per janitor with save migration', () => {
  let s = sim.createState(715);
  const c = s.crew.find((person) => person.role === 'janitor');
  s.money = 10000;
  assert.match(sim.buyUpgrade(s, 'animalWatch').msg, /CCTV/);
  assert.equal(sim.setAnimalWatch(s, c.id, true).ok, false);
  assert.equal(sim.buyUpgrade(s, 'cctv').ok, true);
  assert.equal(sim.setAnimalWatch(s, c.id, true).ok, false);
  assert.equal(sim.buyUpgrade(s, 'animalWatch').ok, true);
  assert.equal(sim.setAnimalWatch(s, s.crew[0].id, true).ok, false);
  assert.equal(sim.setAnimalWatch(s, c.id, true).ok, true);
  s = sim.deserialize(sim.serialize(s));
  assert.equal(s.crew.find((person) => person.id === c.id).animalWatch, true);
  const old = JSON.parse(sim.serialize(s));
  old.crew.forEach((person) => { delete person.animalWatch; });
  assert.ok(sim.deserialize(JSON.stringify(old)).crew.every((person) => !person.animalWatch));
});

test('Animal Watch assigns available animals once, honors manual work and can be stopped', () => {
  let s = sim.createState(716);
  s.money = 10000;
  sim.buyUpgrade(s, 'cctv');
  sim.buyUpgrade(s, 'animalWatch');
  sim.hire(s, 'janitor');
  const [first, second] = s.crew.filter((c) => c.role === 'janitor');
  Object.assign(first, { floor: 5, x: 200 });
  Object.assign(second, { floor: 5, x: 200 });
  sim.setAnimalWatch(s, first.id, true);
  sim.setAnimalWatch(s, second.id, true);
  const dog = sim.spawnPerson(s, 5, 0, 'dog');
  Object.assign(dog, { floor: 5, x: 200, state: 'waiting', patience: 100, replan: 1000 });
  sim.commandCrew(s, first.id, 5, 340);
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(first.goal.intent, null);
  assert.equal(second.goal.intent.person, dog.id);
  s = sim.deserialize(sim.serialize(s));
  const restoredSecond = s.crew.find((c) => c.id === second.id);
  assert.equal(sim.setAnimalWatch(s, restoredSecond.id, false).ok, true);
  assert.notEqual(restoredSecond.goal && restoredSecond.goal.intent && restoredSecond.goal.intent.type, 'catchAnimal');
  sim.advance(s, 0.1, { noPeople: true, noIncidents: true });
  assert.ok(s.people.some((p) => p.id === dog.id));
});

test('Animal Watch scans the tower and resumes after its target leaves', () => {
  const s = sim.createState(717);
  s.upgrades.cctv = true;
  s.upgrades.animalWatch = true;
  const c = s.crew.find((person) => person.role === 'janitor');
  Object.assign(c, { floor: 4, x: 200 });
  sim.setAnimalWatch(s, c.id, true);
  const chicken = sim.spawnPerson(s, 5, 0, 'chicken');
  Object.assign(chicken, { floor: 5, x: 200, state: 'waiting', patience: 100, replan: 1000 });
  const riding = sim.spawnPerson(s, 4, 0, 'dog');
  Object.assign(riding, { floor: 4, x: 200, state: 'riding' });
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(c.goal.intent.person, chicken.id);
  s.people.splice(s.people.indexOf(chicken), 1);
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(c.goal, null);
  Object.assign(riding, { state: 'waiting', patience: 100, replan: 1000 });
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(c.goal.intent.person, riding.id);
  for (let i = 0; i < 300 && s.people.includes(riding); i++) sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.ok(!s.people.includes(riding));
  assert.equal(c.xp, 3);
});

test('Animal Watch avoids duplicate assignments, completes saved catches and respects incident work', () => {
  let s = sim.createState(718);
  s.upgrades.cctv = true;
  s.upgrades.animalWatch = true;
  s.money = 10000;
  sim.hire(s, 'janitor');
  const [first, second] = s.crew.filter((c) => c.role === 'janitor');
  for (const c of [first, second]) {
    Object.assign(c, { floor: 5, x: 200 });
    sim.setAnimalWatch(s, c.id, true);
  }
  const chicken = sim.spawnPerson(s, 5, 0, 'chicken');
  Object.assign(chicken, { floor: 5, x: 200, state: 'waiting', patience: 100, replan: 1000 });
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(first.goal.intent.person, chicken.id);
  assert.equal(second.goal, null);
  const incident = sim.addIncident(s, 'mess', 5, 200);
  sim.commandCrew(s, second.id, 5, 200, { type: 'incident', id: incident.id });
  sim.advance(s, 0.4, { noPeople: true, noIncidents: true });
  assert.ok(incident.progress > 0);
  s = sim.deserialize(sim.serialize(s));
  const restored = s.crew.find((c) => c.id === first.id);
  sim.advance(s, 0.6, { noPeople: true, noIncidents: true });
  assert.ok(!s.people.some((p) => p.id === chicken.id));
  assert.equal(restored.xp, 7);
  assert.ok(s.incidents.find((inc) => inc.id === incident.id).progress > incident.progress);
});
