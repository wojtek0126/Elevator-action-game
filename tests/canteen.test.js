const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/render.js');
const { sim, config, render } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

function setup(seed = 70) {
  const s = sim.createState(seed);
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  return s;
}

function diner(s, kind = 'regular', destination = 8) {
  const p = sim.spawnPerson(s, 2, destination, kind);
  assert.equal(sim.visitCanteen(s, p), true);
  Object.assign(p, { x: config.CANTEEN.x, state: 'dining' });
  Object.assign(p.dining, { phase: 'eating', timer: config.CANTEEN.mealSeconds });
  return p;
}

function until(s, predicate, limit = 180) {
  for (let seconds = 0; seconds < limit && !predicate(); seconds += 0.1) advance(s, 0.1);
  assert.equal(s.over, null);
  assert.ok(predicate(), 'expected the visitor to finish the current activity');
}

function seedForSlip(succeeds, extraRolls = 0) {
  for (let seed = 0; seed < 10000; seed++) {
    const state = { seed };
    for (let i = 0; i < extraRolls; i++) sim._rnd(state);
    if ((sim._rnd(state) < 0.1) === succeeds) return seed;
  }
  throw new Error('No matching seed');
}

test('Scorecarder enters once in shift 1, eats, uses the toilet and leaves', () => {
  let s = sim.createState(72, { scorecarder: true });
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  let p = s.people.find((person) => person.scorecarder);
  assert.ok(p);
  assert.equal(p.name, 'Scorecarder');
  assert.equal(p.hp, 45);
  assert.equal(p.floor, 0);
  assert.equal(p.x, 6);
  assert.equal(p.dining.phase, 'canteen');
  sim.step(s, 0, { noIncidents: true });
  assert.equal(s.people.filter((person) => person.scorecarder).length, 1);
  s = sim.deserialize(sim.serialize(s));
  p = s.people.find((person) => person.scorecarder);
  until(s, () => p.dining?.phase === 'eating', 300);
  assert.equal(p.floor, config.CANTEEN.floor);
  until(s, () => p.dining?.phase === 'using', 300);
  assert.ok(config.TOILETS.some((toilet) => toilet.floor === p.floor));
  s = sim.deserialize(sim.serialize(s));
  p = s.people.find((person) => person.scorecarder);
  until(s, () => !s.people.includes(p), 300);
  sim.step(s, 0, { noIncidents: true });
  assert.equal(s.people.filter((person) => person.scorecarder).length, 0);
});

test('old saves introduce Scorecarder only on the first shift', () => {
  for (const day of [1, 2]) {
    const old = setup(73);
    old.day = day;
    delete old.scorecarderSpawned;
    const restored = sim.deserialize(sim.serialize(old));
    sim.step(restored, 0, { noIncidents: true });
    assert.equal(restored.people.filter((p) => p.scorecarder).length, day === 1 ? 1 : 0);
  }
});

test('only the manager can reliably knock out Scorecarder and he resumes his meal', () => {
  let s = setup(74);
  sim.step(s, 0, { noIncidents: true });
  let p = s.people.find((person) => person.scorecarder);
  until(s, () => p.dining?.phase === 'eating' && p.canteenSeat?.seat === p.x, 300);
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: p.floor, x: p.x, stamina: 100, goal: null });
  const action = sim.crewActions(s, manager.id, p.floor, p.x).find((a) => a.intent?.type === 'knockoutPerson');
  assert.ok(action);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: p.floor, x: p.x });
  assert.equal(sim.performAction(s, janitor.id, action), false);
  assert.equal(sim.performAction(s, manager.id, action), true);
  s = sim.deserialize(sim.serialize(s));
  p = s.people.find((person) => person.scorecarder);
  until(s, () => p.state === 'knockedOut', 10);
  assert.equal(p.knockoutCause, 'manager');
  assert.ok(Math.abs(s.crew.find((c) => c.id === manager.id).stamina - 75) < 0.1);
  assert.equal(p.hp, 45);
  s = sim.deserialize(sim.serialize(s));
  p = s.people.find((person) => person.scorecarder);
  until(s, () => p.state !== 'knockedOut', 35);
  assert.equal(p.dining.phase, 'eating');
});

test('staff carry an unconscious Scorecarder to the shaft for exactly 50 joy', () => {
  let s = setup(75);
  sim.step(s, 0, { noIncidents: true });
  let p = s.people.find((person) => person.scorecarder);
  let manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 0, x: 15, stamina: 100, goal: null });
  Object.assign(p, { x: 15 });
  const knockout = sim.crewActions(s, manager.id, 0, p.x).find((a) => a.intent?.type === 'knockoutPerson');
  assert.equal(sim.performAction(s, manager.id, knockout), true);
  until(s, () => p.state === 'knockedOut', 10);
  const shaftX = sim.doorX(config.ELEVATORS.findIndex((e) => e.service));
  Object.assign(p, { floor: 28, x: shaftX });
  Object.assign(manager, { floor: 28, x: shaftX, state: 'idle', goal: null });
  const drop = sim.crewActions(s, manager.id, p.floor, p.x).find((a) => a.intent?.type === 'scorecarderShaft');
  assert.ok(drop);
  assert.equal(sim.performAction(s, manager.id, drop), true);
  until(s, () => p.scorecarderCarrier === manager.id, 10);
  assert.equal(sim.commandCrew(s, manager.id, manager.floor, manager.x + 12), true);
  advance(s, 0.1);
  assert.equal(p.scorecarderCarrier, undefined);
  const retry = sim.crewActions(s, manager.id, p.floor, p.x).find((a) => a.intent?.type === 'scorecarderShaft');
  assert.equal(sim.performAction(s, manager.id, retry), true);
  until(s, () => p.scorecarderCarrier === manager.id, 10);
  s = sim.deserialize(sim.serialize(s));
  p = s.people.find((person) => person.scorecarder);
  manager = s.crew.find((c) => c.id === manager.id);
  until(s, () => !!p.scorecarderShaft, 300);
  assert.ok(s.events.some((event) => event.scorecarderFallFocus === p.id));
  s = sim.deserialize(sim.serialize(s));
  p = s.people.find((person) => person.scorecarder);
  const joy = s.joyTotal;
  until(s, () => !s.people.includes(p), 6);
  assert.equal(s.joyTotal, joy + 50);
  assert.ok(s.events.some((event) => event.scorecarderFallLanded === p.id && event.floor === config.MIN_FLOOR));
  const blood = s.events.filter((event) => event.kind === 'blood' && event.floor === config.MIN_FLOOR && event.x === shaftX);
  assert.equal(blood.length, 2);
  assert.deepEqual(blood.map((event) => event.dir), [-1, 1]);
  assert.ok(blood.every((event) => event.big));
  assert.equal(blood[0].impact, true);
  assert.ok(s.incidents.some((inc) => inc.type === 'corpse' && inc.victim === 'Scorecarder' &&
    inc.floor === config.MIN_FLOOR && inc.shaftDropper === manager.id));
  advance(s, 0.1);
  assert.equal(s.events.filter((event) => event.kind === 'blood' && event.floor === config.MIN_FLOOR && event.x === shaftX).length, 2);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Scorecarder Poo-tion follows Santa’s WC sequence with a 500 joy finale', () => {
  let s = setup(76);
  sim.step(s, 0, { noIncidents: true });
  let p = s.people.find((person) => person.scorecarder);
  until(s, () => p.dining?.phase === 'eating' && p.canteenSeat?.seat === p.x, 300);
  Object.assign(s.upgrades, { canteenConnection: true, pooPotion: true, shower10: true });
  s.showers.push({ floor: 10, dirt: {} });
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: p.floor, x: p.x, goal: null });
  const potion = sim.crewActions(s, manager.id, p.floor, p.x).find((a) => a.intent?.type === 'pooPotion' && a.intent.id === p.id);
  assert.ok(potion);
  assert.equal(sim.performAction(s, manager.id, potion), true);
  assert.equal(p.scorecarderPotion.phase, 'toilet');
  s = sim.deserialize(sim.serialize(s));
  p = s.people.find((person) => person.scorecarder);
  until(s, () => p.dining?.phase === 'using', 300);
  assert.ok(p.dining.timer <= 3);
  p.dining.timer = 0.01;
  const joy = s.joyTotal;
  advance(s, 0.05);
  assert.equal(p.scorecarderPotion.phase, 'fall');
  assert.equal(s.joyTotal, joy + 500);
  assert.ok(s.incidents.some((inc) => inc.kind === 'poo burst' && inc.floor === p.floor));
  s = sim.deserialize(sim.serialize(s));
  p = s.people.find((person) => person.scorecarder);
  advance(s, 1.3);
  assert.equal(p.scorecarderPotion, undefined);
  assert.equal(p.dining.phase, 'leaving');
});

test('Poo-tioned Scorecarder waits for a WC instead of using a bin', () => {
  const s = setup(77);
  sim.step(s, 0, { noIncidents: true });
  const p = s.people.find((person) => person.scorecarder);
  until(s, () => p.dining?.phase === 'eating' && p.canteenSeat?.seat === p.x, 300);
  Object.assign(s.upgrades, { canteenConnection: true, pooPotion: true, shower10: true });
  s.showers.push({ floor: 10, dirt: {} });
  for (const toilet of config.TOILETS) sim.addIncident(s, 'toiletjam', toilet.floor, toilet.x);
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: p.floor, x: p.x, goal: null });
  const potion = sim.crewActions(s, manager.id, p.floor, p.x).find((a) => a.intent?.type === 'pooPotion' && a.intent.id === p.id);
  assert.equal(sim.performAction(s, manager.id, potion), true);
  Object.assign(p, { floor: 0, x: config.TOILETS[0].x - 12, dest: 0, state: 'dining' });
  Object.assign(p.dining, { phase: 'queue', toilet: 0, timer: 0, queueOrder: s.nextId++ });
  advance(s, 10);
  assert.equal(p.dining.phase, 'queue');
  assert.equal(p.scorecarderPotion.phase, 'toilet');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('canteen diners use both sides, queue in order and resume when a seat is freed', () => {
  const s = setup(72);
  const manager = s.crew[0];
  Object.assign(manager, { state: 'idle', floor: 0, x: 60 });
  Object.assign(s.upgrades, { canteenConnection: true, pooPotion: true, shower10: true });
  s.showers.push({ floor: 10, dirt: {} });
  const visitors = Array.from({ length: config.CANTEEN.seats.length + 2 }, () => {
    const p = sim.spawnPerson(s, 2, 8, 'regular');
    Object.assign(p, { floor: 2, x: config.CANTEEN.x, state: 'walkOut' });
    assert.equal(sim.visitCanteen(s, p), true);
    return p;
  });
  sim.step(s, 0, { noPeople: true, noIncidents: true });
  visitors.forEach((p) => { p.dining.timer = 20; });
  until(s, () => visitors.filter((p) => p.canteenSeat?.seat != null && p.x === p.canteenSeat.seat).length === config.CANTEEN.seats.length, 20);
  const seated = visitors.filter((p) => p.canteenSeat.seat !== null);
  const queued = visitors.filter((p) => p.canteenSeat.seat === null)
    .sort((a, b) => a.canteenSeat.order - b.canteenSeat.order);
  assert.equal(queued.length, 2);
  assert.equal(new Set(seated.map((p) => p.x)).size, seated.length);
  assert.ok(seated.some((p) => p.x < config.SHAFT_X0));
  assert.ok(seated.some((p) => p.x > config.SHAFT_X0));
  const queueTimers = queued.map((p) => p.dining.timer);
  assert.ok(!sim.crewActions(s, manager.id, 2, queued[0].x)
    .some((action) => action.intent?.type === 'pooPotion' && action.intent.id === queued[0].id));
  advance(s, 1);
  assert.deepEqual(queued.map((p) => p.dining.timer), queueTimers);
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(sim.serialize(restored), sim.serialize(s));
  advance(s, 0.5);
  advance(restored, 0.5);
  assert.equal(sim.serialize(restored), sim.serialize(s));
  const releasedSeat = seated[0].canteenSeat.seat;
  seated.forEach((p) => { p.dining.timer = 20; });
  seated[0].dining.timer = 0.05;
  advance(s, 0.1);
  assert.equal(queued[1].canteenSeat.seat, null);
  until(s, () => queued[0].canteenSeat.seat === releasedSeat && queued[0].x === releasedSeat, 20);
  assert.ok(queued[0].dining.timer < queueTimers[0]);
  assert.ok(sim.crewActions(s, manager.id, 2, queued[0].x)
    .some((action) => action.intent?.type === 'pooPotion' && action.intent.id === queued[0].id));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('crew, visitors, Porkhead, Santa, the bum and aliens share canteen seats', () => {
  const s = setup(73);
  s.day = 2;
  s.minutes = 180;
  s.porkArrivalDay = 2;
  sim.step(s, 0, { noPeople: true });
  s.invasion.phase = 'roam';
  const alien = s.invasion.aliens[0];
  Object.assign(alien, { mode: 'wander', state: 'active', floor: 2, x: config.CANTEEN.x,
    alienMeal: { phase: 'eating', nextDue: 9999, timer: 20, x: config.CANTEEN.x } });
  const visitor = diner(s);
  const worker = s.crew[0];
  Object.assign(worker, { state: 'meal', floor: 2, x: config.CANTEEN.x, mealRemaining: 20, goal: null, task: null });
  const pork = sim.addIncident(s, 'porkhead', 2, config.CANTEEN.x, { routine: 'eating', routineT: 20 });
  const santa = sim.addIncident(s, 'santa', 2, config.CANTEEN.x);
  santa.santaMeal = { phase: 'eating', nextDue: 9999, nextRandom: 9999, timer: 20,
    floor: 2, x: config.CANTEEN.x, seed: 1 };
  s.upgrades.shower10 = true;
  s.showers.push({ floor: 10, dirt: {} });
  const bum = sim.addIncident(s, 'bum', 2, config.CANTEEN.x, { hopT: 6 });
  bum.bumShower = { phase: 'eating', floor: 10, timer: 20, queueOrder: null, pooed: false };
  const diners = [visitor, worker, pork, santa, bum, alien];
  until(s, () => diners.every((a) => a.canteenSeat?.seat != null && a.x === a.canteenSeat.seat), 20);
  assert.equal(new Set(diners.map((a) => a.x)).size, diners.length);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  alien.mode = 'flee';
  advance(s, 0.1);
  assert.equal(alien.canteenSeat, undefined);
  assert.equal(alien.alienMeal.phase, 'waiting');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('legacy meals gain seat requests and invalid duplicate reservations are rejected', () => {
  const s = setup(74);
  const first = diner(s);
  const second = diner(s);
  const legacy = JSON.parse(sim.serialize(s));
  delete legacy.canteenSeatingVersion;
  const restored = sim.deserialize(JSON.stringify(legacy));
  const diners = restored.people.filter((p) => [first.id, second.id].includes(p.id));
  assert.ok(diners.every((p) => p.canteenSeat && p.canteenSeat.seat === null));
  advance(restored, 0.1);
  const invalid = JSON.parse(sim.serialize(restored));
  const [a, b] = invalid.people.filter((p) => [first.id, second.id].includes(p.id));
  b.canteenSeat.seat = a.canteenSeat.seat;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid or incompatible/);
});

test('the expanded canteen draws extra tables on the right', () => {
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    renderer.draw(setup(), 0, 0);
    for (const x of [404, 440]) {
      assert.ok(rectangles.some((r) => r.x === x && r.y === render.floorTop(2) + 15 &&
        r.width === 22 && r.color === '#b18152'));
    }
  } finally {
    globalThis.document = previous;
  }
});

test('bodily-fluid messes roll 10% once per contact for ordinary and special NPCs', () => {
  for (const kind of ['dog poo', 'dog pee puddle', 'Santa vomit', 'reindeer droppings', 'poo skidmarks']) {
    for (const succeeds of [true, false]) {
      const s = setup(180);
      const p = sim.spawnPerson(s, 4, 0, 'regular');
      Object.assign(p, { floor: 4, x: 250, state: 'waiting', replan: 100, patience: 100 });
      const mess = sim.addIncident(s, 'mess', 4, 250, { kind });
      const santaFluid = /^Santa (pee|vomit)$/.test(kind);
      s.seed = seedForSlip(succeeds, santaFluid ? 1 : 0);
      const shp = s.shp;
      advance(s, 0.05);
      assert.equal(!!p.slipAnim, succeeds, kind);
      assert.equal(s.shp, shp + (succeeds ? 3 : 0));
      assert.deepEqual(p.slipContacts, ['m:' + mess.id]);
      const loaded = sim.deserialize(sim.serialize(s));
      s.seed = loaded.seed = seedForSlip(true);
      const after = s.shp;
      advance(s, 0.05);
      advance(loaded, 0.05);
      assert.equal(sim.serialize(s), sim.serialize(loaded));
      assert.equal(s.shp, after, 'no repeated rolls while standing in one mess');
      p.x = 200;
      advance(s, 0.05);
      assert.equal(p.slipContacts, undefined);
      p.x = 250;
      s.seed = seedForSlip(true, santaFluid ? 1 : 0);
      advance(s, 0.05);
      assert.equal(s.shp, after + 3, 're-entry is a new contact');
    }
  }
  const s = setup(181);
  const santa = sim.addIncident(s, 'santa', 4, 200);
  Object.assign(santa, { antic: 'pee', anticT: 3 });
  sim.addIncident(s, 'mess', 4, 200, { kind: 'vomit', foul: true });
  s.seed = seedForSlip(true);
  const shp = s.shp;
  advance(s, 0.05);
  assert.equal(santa.slipAnim, 1);
  assert.equal(s.shp, shp + 3);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('passengers roll once on a soiled elevator and can roll again after it is cleaned', () => {
  const s = setup(182);
  const p = sim.spawnPerson(s, 0, 4, 'regular');
  const e = s.elevators[0];
  e.soiled = 'pee';
  e.riders.push(p.id);
  Object.assign(p, { state: 'riding', elev: e.id, leg: 4 });
  s.seed = seedForSlip(true);
  const shp = s.shp;
  advance(s, 0.05);
  assert.equal(p.slipAnim, 1);
  assert.equal(s.shp, shp + 3);
  assert.deepEqual(p.slipContacts, ['cab:' + e.id]);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  s.seed = seedForSlip(true);
  advance(s, 0.05);
  assert.equal(s.shp, shp + 3);
  e.soiled = null;
  advance(s, 0.05);
  assert.equal(p.slipContacts, undefined);
  e.soiled = 'vomit';
  s.seed = seedForSlip(true);
  advance(s, 0.05);
  assert.equal(s.shp, shp + 6);
});

test('pee and vomit leave persistent separate stains on NPCs, animals and individual children', () => {
  const s = setup(190);
  const visitor = sim.spawnPerson(s, 4, 0, 'regular');
  const dog = sim.spawnPerson(s, 4, 0, 'dog');
  Object.assign(visitor, { floor: 4, x: 200, state: 'waiting', replan: 100, patience: 100 });
  Object.assign(dog, { floor: 4, x: 240, state: 'waiting', replan: 100, patience: 100 });
  const cat = sim.addIncident(s, 'cat', 4, 280, { home: 280, phase: 0 });
  const santa = sim.addIncident(s, 'santa', 4, 320, { antic: 'pee', anticT: 3 });
  const ghost = sim.addIncident(s, 'ghost', 5, 280, { tier: 1 });
  const children = { floor: 4, x: 90, remaining: 20, shpT: 0, state: 'crying', stairsT: 0, stairsDir: 0 };
  s.cryingChildren.push(children);
  for (const x of [200, 240, 280, 320, 98]) sim.addIncident(s, 'mess', 4, x, { kind: 'dog pee puddle' });
  sim.addIncident(s, 'mess', 5, 280, { kind: 'panic vomit' });
  sim.addIncident(s, 'mess', 4, 200, { kind: 'panic vomit', foul: true });
  const otherFloor = sim.spawnPerson(s, 5, 0, 'regular');
  Object.assign(otherFloor, { floor: 5, x: 200, state: 'waiting', replan: 100, patience: 100 });
  advance(s, 0.05);
  assert.deepEqual(visitor.stains, { pee: true, vomit: true });
  for (const target of [dog, cat, santa]) assert.deepEqual(target.stains, { pee: true });
  assert.deepEqual(ghost.stains, { vomit: true });
  assert.deepEqual(children.childStains, [{ pee: true }, null]);
  assert.equal(otherFloor.stains, undefined);
  s.incidents = s.incidents.filter((inc) => inc.type !== 'mess');
  visitor.x = 150;
  advance(s, 1);
  assert.deepEqual(visitor.stains, { pee: true, vomit: true });
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.people.find((p) => p.id === visitor.id).stains, visitor.stains);
  assert.deepEqual(loaded.cryingChildren[0].childStains, children.childStains);
  const invalid = JSON.parse(sim.serialize(s));
  invalid.people.find((p) => p.id === visitor.id).stains.vomit = false;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid or incompatible/);
});

test('Santa puddles have a one-in-ten stain chance per contact and preserve that contact across saves', () => {
  for (const succeeds of [true, false]) {
    const s = setup(196);
    const p = sim.spawnPerson(s, 4, 8, 'regular');
    Object.assign(p, { floor: 4, x: 250, state: 'waiting', replan: 100, patience: 100 });
    const puddle = sim.addIncident(s, 'mess', 4, 250, { kind: 'Santa vomit', foul: true });
    s.seed = seedForSlip(succeeds);
    advance(s, 0.05);
    assert.equal(!!p.stains, succeeds);
    assert.deepEqual(p.stainContacts, ['m:' + puddle.id]);
    const loaded = sim.deserialize(sim.serialize(s));
    s.seed = loaded.seed = seedForSlip(true);
    advance(s, 0.05);
    advance(loaded, 0.05);
    assert.equal(sim.serialize(loaded), sim.serialize(s));
    if (!succeeds) assert.equal(p.stains, undefined, 'standing in the same puddle does not reroll');
  }
});

test('stained human NPCs queue for the nearest working WC and wash off only after using it', () => {
  const s = setup(197);
  const p = sim.spawnPerson(s, 4, 8, 'ceo');
  const toilet = config.TOILETS.find((spot) => spot.floor === 4);
  Object.assign(p, { floor: 4, x: toilet.x });
  const occupants = Array.from({ length: config.WC.capacity }, () => {
    const visitor = sim.spawnPerson(s, toilet.floor, 8, 'regular');
    Object.assign(visitor, {
      floor: toilet.floor,
      dest: toilet.floor,
      x: toilet.x,
      state: 'dining',
      dining: { phase: 'using', returnDest: 8, toilet: toilet.floor, cab: null, timer: 15,
        sick: false, messT: 0, vomitNext: true, triedToilets: [] },
    });
    return visitor;
  });
  Object.assign(p, { floor: 4, x: toilet.x - 50, state: 'waiting', replan: 100, patience: 100 });
  sim.addIncident(s, 'mess', p.floor, p.x, { kind: 'vomit', foul: true });
  advance(s, 0.05);
  assert.deepEqual(p.stains, { vomit: true });
  assert.equal(p.dining?.washing, true);
  assert.equal(p.dining.toilet, toilet.floor);
  for (let i = 0; i < 50 && p.dining.phase !== 'queue'; i++) advance(s, 0.05);
  assert.equal(p.dining.phase, 'queue');
  assert.equal(sim.toiletOccupancy(s, toilet.floor), config.WC.capacity);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.people.find((person) => person.id === p.id).dining.washing, true);
  occupants[0].state = 'waiting';
  until(s, () => p.dining.phase === 'using', 3);
  assert.equal(p.dining.phase, 'using');
  assert.equal(sim.toiletOccupancy(s, toilet.floor), config.WC.capacity);
  for (let i = 0; i < 400 && p.stains; i++) advance(s, 0.05);
  assert.equal(p.stains, undefined);
  assert.equal(p.dining, null);
});

test('stains track visible dirty-toilet fluids and soiled cab occupants without affecting other messes', () => {
  const s = setup(191);
  const p = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(p, { floor: 4, x: 200, state: 'waiting', replan: 100, patience: 100 });
  sim.addIncident(s, 'mess', 4, 200, { kind: 'dog poo' });
  advance(s, 0.05);
  assert.equal(p.stains, undefined);
  const toilet = sim.addIncident(s, 'mess', 4, config.TOILETS.find((t) => t.floor === 4).x,
    { kind: 'dirty toilet', foul: true, dirt: { poo: 100, pee: 49, vomit: 50 } });
  p.x = toilet.x;
  advance(s, 0.05);
  assert.deepEqual(p.stains, { vomit: true });
  toilet.dirt.pee = 50;
  advance(s, 0.05);
  assert.deepEqual(p.stains, { vomit: true, pee: true });

  const cab = s.elevators[0];
  const dog = sim.spawnPerson(s, 0, 4, 'dog');
  Object.assign(dog, { state: 'riding', floor: 0, elev: cab.id, leg: 4 });
  Object.assign(cab, { pos: 0, riders: [dog.id], soiled: 'pee' });
  advance(s, 0.05);
  assert.deepEqual(dog.stains, { pee: true });
  cab.soiled = 'vomit';
  advance(s, 0.05);
  assert.deepEqual(dog.stains, { pee: true, vomit: true });
  cab.soiled = null;
  advance(s, 0.05);
  assert.deepEqual(dog.stains, { pee: true, vomit: true });
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('visitors leave a dirty WC after use without immediately queueing to wash again', () => {
  for (const washing of [false, true]) {
    const s = setup(197);
    const toilet = config.TOILETS.find((spot) => spot.floor === 4);
    sim.addIncident(s, 'mess', toilet.floor, toilet.x,
      { kind: 'dirty toilet', foul: true, dirt: { poo: 0, pee: 100, vomit: 100 } });
    const p = diner(s);
    Object.assign(p, { floor: toilet.floor, dest: toilet.floor, x: toilet.x,
      stains: { pee: true, vomit: true }, state: 'dining' });
    Object.assign(p.dining, { phase: 'using', toilet: toilet.floor, timer: 0.05, washing });
    if (!washing) delete p.dining.washing;
    advance(s, 0.05);
    assert.equal(p.dining, null, 'completed WC use must not start another wash trip');
    assert.equal(p.stains, undefined);
    const loaded = sim.deserialize(sim.serialize(s));
    const savedVisitor = loaded.people.find((person) => person.id === p.id);
    for (let i = 0; i < 30; i++) {
      advance(s, 0.05);
      advance(loaded, 0.05);
      assert.equal(p.dining, null, 'visitor must keep walking away instead of rejoining');
      assert.equal(savedVisitor.dining, null, 'saving must not restart the wash loop');
    }
    assert.ok(Math.abs(p.x - toilet.x) > 8);
    assert.equal(p.toiletExit, undefined, 'doorstep protection ends once the visitor has left');
    sim.addIncident(s, 'mess', p.floor, p.x, { kind: 'vomit', foul: true });
    advance(s, 0.05);
    assert.equal(p.dining?.washing, true, 'a new mess after departure still requires washing');
  }
});

test('staff resume work after a WC visit instead of returning to its queue', () => {
  const s = setup(197);
  const member = s.staff.find((person) => person.profession !== 'receptionist');
  const toilet = config.TOILETS.find((spot) => spot.floor === 4);
  const p = diner(s);
  Object.assign(p, { floor: toilet.floor, dest: toilet.floor, x: toilet.x,
    staffId: member.id, staffActivity: 'work', staffTargetX: member.workX,
    staffTripFrom: toilet.floor, staffBreaks: [], state: 'dining' });
  Object.assign(p.dining, { phase: 'using', toilet: toilet.floor, timer: 0.05, returnDest: member.workFloor });
  sim.addIncident(s, 'mess', toilet.floor, toilet.x,
    { kind: 'dirty toilet', foul: true, dirt: { poo: 0, pee: 100, vomit: 100 } });
  advance(s, 0.05);
  assert.equal(p.dining, null);
  assert.equal(p.dest, member.workFloor);
  until(s, () => p.state === 'visitorSpot', 180);
  assert.equal(p.floor, member.workFloor);
  assert.equal(p.staffActivity, 'work');
  assert.equal(p.dining, null);
});

test('special NPCs riding a soiled cabin keep their marks after disembarking', () => {
  const s = setup(194);
  Object.assign(s, { shp: 1000, poisoningMilestone: 2, danielMilestone: 1 });
  const cab = s.elevators[0];
  const npc = sim.addIncident(s, 'dick', 0, sim.doorX(cab.idx), { routine: 'done' });
  npc.lift = { id: cab.id, leg: 5, phase: 'riding', wait: 0 };
  Object.assign(cab, { pos: 0, phase: 'idle', stops: [5], riders: [npc.id], soiled: 'vomit' });
  advance(s, 0.05);
  assert.deepEqual(npc.stains, { vomit: true });
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 1000 && npc.lift; i++) advance(s, 0.05);
  assert.equal(npc.lift, undefined);
  assert.deepEqual(npc.stains, { vomit: true });
});

test('fast NPCs collect stains while crossing a puddle between simulation steps', () => {
  const speed = config.TUNING.walkSpeed;
  try {
    config.TUNING.walkSpeed = 1000;
    const s = setup(193);
    const p = sim.spawnPerson(s, 4, 0, 'regular');
    Object.assign(p, { floor: 4, x: 100, tx: 300, state: 'walkIn' });
    sim.addIncident(s, 'mess', 4, 125, { kind: 'vomit' });
    advance(s, 0.05);
    assert.ok(p.x > 133);
    assert.deepEqual(p.stains, { vomit: true });
  } finally {
    config.TUNING.walkSpeed = speed;
  }
});

test('stains render on visitors, animals, special NPCs, children and cabin riders', () => {
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const s = setup(192);
    const visitor = sim.spawnPerson(s, 4, 0, 'regular');
    const dog = sim.spawnPerson(s, 4, 0, 'dog');
    Object.assign(visitor, { x: 180, stains: { pee: true, vomit: true } });
    Object.assign(dog, { x: 220, stains: { pee: true, vomit: true } });
    const santa = sim.addIncident(s, 'santa', 4, 300);
    santa.stains = { pee: true, vomit: true };
    s.cryingChildren.push({ floor: 4, x: 350, remaining: 20, shpT: 0, state: 'crying',
      stairsT: 0, stairsDir: 0, childStains: [{ pee: true, vomit: true }, null] });
    const rider = sim.spawnPerson(s, 0, 4, 'regular');
    Object.assign(rider, { state: 'riding', elev: 'A', leg: 4, stains: { pee: true, vomit: true } });
    Object.assign(s.elevators[0], { riders: [rider.id], doorT: 1 });
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    renderer.draw(s, 0, 0);
    const y = render.feetY(4);
    for (const [x, animal, child] of [[180, false, false], [220, true, false], [300, false, false], [350, false, true]]) {
      assert.ok(rectangles.some((r) => r.color === '#fdd835' && r.x === x - 2 && r.y === y - (animal || child ? 2 : 3)));
      assert.ok(rectangles.some((r) => r.color === '#91a34e' && r.x === x - 1 && r.y === y - (animal ? 4 : child ? 6 : 7)));
    }
    const hx = config.SHAFT_X0 + 6;
    const hy = config.ROOF_H + (config.FLOORS - 1) * config.FLOOR_H + 10;
    assert.ok(rectangles.some((r) => r.color === '#fdd835' && r.x === hx && r.y === hy + 6));
    assert.ok(rectangles.some((r) => r.color === '#91a34e' && r.x === hx && r.y === hy + 4));
  } finally {
    globalThis.document = previous;
  }
});

test('slipping visibly tilts ordinary visitors, special NPCs and children', () => {
  const previous = globalThis.document;
  const angles = [];
  function context() {
    return new Proxy({
      rotate(angle) { angles.push(angle); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const s = setup(183);
    const visitor = sim.spawnPerson(s, 4, 0, 'regular');
    visitor.slipAnim = 0.5;
    const santa = sim.addIncident(s, 'santa', 4, 260);
    santa.slipAnim = 0.5;
    s.cryingChildren.push({ floor: 4, x: 300, remaining: 20, shpT: 0,
      state: 'crying', stairsT: 0, stairsDir: 0, slipAnim: 0.5 });
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const before = sim.serialize(s);
    renderer.draw(s, 0, 0);
    assert.ok(angles.filter((angle) => Math.abs(angle + 0.9) < 1e-6).length >= 4);
    assert.equal(sim.serialize(s), before);
    assert.doesNotThrow(() => sim.deserialize(before));
  } finally {
    globalThis.document = previous;
  }
});

test('dirty toilets can spawn randomly on clean WC floors and use normal cleanup rules', () => {
  const seconds = config.TUNING.dirtyToiletAccidentSeconds;
  config.TUNING.dirtyToiletAccidentSeconds = 0.001;
  try {
    let s;
    for (let seed = 0; seed < 100; seed++) {
      const candidate = setup(seed);
      candidate.minutes = 60;
      candidate.holidayRollDay = candidate.day;
      sim.advance(candidate, 0.05, { noPeople: true });
      if (candidate.incidents.some((inc) => inc.kind === 'dirty toilet')) {
        s = candidate;
        break;
      }
    }
    assert.ok(s, 'random incident spawning can produce a dirty toilet without visitors');
    const first = s.incidents.find((inc) => inc.kind === 'dirty toilet');
    assert.ok(config.TOILETS.some((toilet) => toilet.floor === first.floor && toilet.x === first.x));
    assert.ok(Object.values(first.dirt).some((amount) => amount > 50));
    assert.equal(first.foul, true);
    assert.ok(s.events.some((event) => event.text === 'The WC is dirty. Send a janitor to clean it!'));
    for (let i = 1; i < config.TOILETS.length; i++) assert.ok(sim.spawnRandomIncident(s, 'dirtyToilet'));
    assert.equal(sim.spawnRandomIncident(s, 'dirtyToilet'), null);
    assert.equal(new Set(s.incidents.filter((inc) => inc.kind === 'dirty toilet').map((inc) => inc.floor)).size, config.TOILETS.length);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    const janitor = s.crew.find((c) => c.role === 'janitor');
    Object.assign(janitor, { state: 'idle', floor: first.floor, x: first.x });
    advance(s, config.INCIDENTS.mess.work + 0.1);
    assert.ok(!s.incidents.includes(first));
    assert.equal(sim.spawnRandomIncident(s, 'dirtyToilet').floor, first.floor);
  } finally {
    config.TUNING.dirtyToiletAccidentSeconds = seconds;
  }
});

test('WC use can leave persistent dirt, upsetting visitors and causing vomit until a janitor cleans it', () => {
  const { dirtyChance, vomitChance, skidChance } = config.WC;
  const jamChance = config.CANTEEN.jamChance;
  config.WC.dirtyChance = 1;
  config.WC.vomitChance = 1;
  config.WC.skidChance = 0;
  config.CANTEEN.jamChance = 0;
  try {
    const s = setup(171);
    const toilet = config.TOILETS.find((spot) => spot.floor === 4);
    const useWc = () => {
      const p = diner(s);
      Object.assign(p, { floor: toilet.floor, x: toilet.x, state: 'dining', mood: 100 });
      Object.assign(p.dining, { phase: 'using', toilet: toilet.floor, timer: 0.05, triedToilets: [toilet.floor] });
      return p;
    };
    const first = useWc();
    advance(s, 0.05);
    const mess = s.incidents.find((inc) => inc.kind === 'dirty toilet');
    assert.ok(mess);
    assert.equal(first.mood, 100);
    assert.equal(mess.floor, toilet.floor);
    const loaded = sim.deserialize(sim.serialize(s));
    assert.ok(loaded.incidents.some((inc) => inc.kind === 'dirty toilet'));
    const second = useWc();
    const shp = s.shp;
    advance(s, 0.05);
    assert.equal(second.mood, 75);
    assert.equal(s.shp, shp + 6); // dirty WC reaction and the new vomit mess
    assert.ok(second.vomitT > 0);
    assert.ok(s.incidents.some((inc) => inc.kind === 'dirty WC vomit'));
    assert.equal(s.incidents.filter((inc) => inc.kind === 'dirty toilet').length, 1);
    const janitor = s.crew.find((c) => c.role === 'janitor');
    Object.assign(janitor, { state: 'idle', floor: toilet.floor, x: toilet.x });
    config.WC.dirtyChance = 0;
    advance(s, config.INCIDENTS.mess.work + 0.1);
    assert.ok(!s.incidents.includes(mess));
    const third = useWc();
    advance(s, 0.05);
    assert.equal(third.mood, 100);
    assert.ok(!s.incidents.some((inc) => inc.kind === 'dirty toilet'));
  } finally {
    config.WC.dirtyChance = dirtyChance;
    config.WC.vomitChance = vomitChance;
    config.WC.skidChance = skidChance;
    config.CANTEEN.jamChance = jamChance;
  }
});

test('dirty WC visitors can leave a moving trail of cleanable skidmarks, preserved across saves', () => {
  const { dirtyChance, vomitChance, skidChance } = config.WC;
  const jamChance = config.CANTEEN.jamChance;
  config.WC.dirtyChance = 0;
  config.WC.vomitChance = 0;
  config.WC.skidChance = 1;
  config.CANTEEN.jamChance = 0;
  try {
    const s = setup(172);
    const toilet = config.TOILETS.find((spot) => spot.floor === 4);
    sim.addIncident(s, 'mess', toilet.floor, toilet.x,
      { kind: 'dirty toilet', foul: true, dirt: { poo: 70, pee: 0, vomit: 0 } });
    const p = diner(s);
    Object.assign(p, { floor: toilet.floor, x: toilet.x, state: 'dining' });
    Object.assign(p.dining, { phase: 'using', toilet: toilet.floor, timer: 0.05, triedToilets: [toilet.floor] });
    advance(s, 0.05);
    assert.equal(p.skidT, 8);
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, 3);
    advance(loaded, 3);
    assert.equal(sim.serialize(s), sim.serialize(loaded));
    const marks = s.incidents.filter((inc) => inc.kind === 'poo skidmarks');
    assert.ok(marks.length >= 2);
    assert.ok(Math.abs(marks[0].x - marks[1].x) >= 12);
    assert.ok(marks.every((mark) => sim.canHelp(s.crew.find((c) => c.role === 'janitor'), mark) === false));
    const janitor = s.crew.find((c) => c.role === 'janitor');
    janitor.state = 'idle';
    assert.equal(sim.canHelp(janitor, marks[0]), true);
  } finally {
    Object.assign(config.WC, { dirtyChance, vomitChance, skidChance });
    config.CANTEEN.jamChance = jamChance;
  }
});

test('WC dirt renders poo above 50%, and pee and vomit at 50%, independently', () => {
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const s = setup();
    const toilet = config.TOILETS.find((spot) => spot.floor === 4);
    const mess = sim.addIncident(s, 'mess', toilet.floor, toilet.x,
      { kind: 'dirty toilet', foul: true, dirt: { poo: 50, pee: 49, vomit: 49 } });
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const y = render.feetY(toilet.floor);
    const has = (color) => rectangles.some((r) => r.color === color && Math.abs(r.x - toilet.x) <= 8 && r.y >= y - 10 && r.y <= y);
    renderer.draw(s, 0, 0);
    assert.equal(has('#795239'), false);
    assert.equal(has('#fdd835'), false);
    assert.equal(has('#91a34e'), false);
    Object.assign(mess.dirt, { poo: 51, pee: 50, vomit: 50 });
    rectangles.length = 0;
    renderer.draw(s, 0, 0);
    assert.equal(has('#795239'), true);
    assert.equal(has('#fdd835'), true);
    assert.equal(has('#91a34e'), true);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    mess.dirt.pee = 101;
    assert.throws(() => sim.deserialize(sim.serialize(s)));
  } finally {
    globalThis.document = previous;
  }
});

test('passersby remain visible in front of occupied WC doors while visitors inside stay hidden', () => {
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    for (const toilet of config.TOILETS) {
      const s = setup();
      const occupant = diner(s);
      Object.assign(occupant, { floor: toilet.floor, x: toilet.x, state: 'dining', kind: 'staff' });
      Object.assign(occupant.dining, { phase: 'using', toilet: toilet.floor });
      const passer = sim.spawnPerson(s, toilet.floor, 8, 'staff');
      Object.assign(passer, { floor: toilet.floor, x: toilet.x, state: 'walkIn' });
      rectangles.length = 0;
      renderer.draw(s, 0, 0);
      const y = render.feetY(toilet.floor);
      const door = rectangles.findIndex((r) => r.color === '#405d64' && r.x === toilet.x - 7 &&
        r.y === y - 15 && r.width === 15 && r.height === 15);
      const passerBody = rectangles.findIndex((r) => r.color === '#1f5fa8' && r.x === toilet.x - 1 &&
        r.y === y - 7 && r.width === 3 && r.height === 4);
      assert.ok(door >= 0 && passerBody > door, 'passer is drawn in front on floor ' + toilet.floor);
      s.people = [occupant];
      rectangles.length = 0;
      renderer.draw(s, 0, 0);
      assert.ok(!rectangles.some((r) => r.color === '#1f5fa8' && r.x === toilet.x - 1 &&
        r.y === y - 7 && r.width === 3 && r.height === 4), 'occupant remains hidden');
    }
  } finally {
    globalThis.document = previous;
  }
});

test('REST and WC doors retain their details when the WC is occupied', () => {
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const s = setup();
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const toilet = config.TOILETS.find((spot) => spot.floor === 4);
    const y = render.floorTop(toilet.floor);
    const findLast = (color, x, top) => rectangles.findLastIndex((r) => r.color === color && r.x === x && r.y === top);
    const draw = () => {
      rectangles.length = 0;
      const before = sim.serialize(s);
      renderer.draw(s, 0, 0);
      assert.equal(sim.serialize(s), before);
    };
    draw();
    assert.ok(findLast('#90b9a2', config.STAFF_QUARTERS_X - 2, render.floorTop(0) + 10) >= 0);
    assert.ok(findLast('#2b464e', toilet.x - 5, y + 9) > findLast('#405d64', toilet.x - 7, y + 7));
    assert.ok(findLast('#91bd87', toilet.x - 4, y + 10) >= 0);
    Object.assign(s.crew[0], { state: 'toilet', floor: toilet.floor, x: toilet.x });
    draw();
    assert.ok(findLast('#2b464e', toilet.x - 5, y + 9) > findLast('#405d64', toilet.x - 7, y + 7));
    assert.ok(findLast('#1e3940', toilet.x - 3, y + 17) > findLast('#405d64', toilet.x - 7, y + 7));
    assert.ok(findLast('#e46c58', toilet.x - 4, y + 10) > findLast('#405d64', toilet.x - 7, y + 7));
  } finally {
    globalThis.document = previous;
  }
});

test('ordinary visitors eat, use a toilet, then complete their original trip without double rewards', () => {
  const jamChance = config.CANTEEN.jamChance;
  config.CANTEEN.jamChance = 0;
  try {
    const s = setup();
    const p = sim.spawnPerson(s, 0, 8, 'regular');
    assert.equal(sim.visitCanteen(s, p), true);
    assert.equal(p.dest, 2);
    until(s, () => p.dining?.phase === 'eating');
    assert.equal(s.stats.delivered, 0);
    until(s, () => p.dining?.phase === 'using');
    assert.ok(config.TOILETS.some((spot) => spot.floor === p.floor));
    assert.equal(s.stats.delivered, 0);
    until(s, () => p.dining === null);
    assert.equal(p.dest, 8);
    until(s, () => !s.people.includes(p));
    assert.equal(s.stats.delivered, 1);
  } finally {
    config.CANTEEN.jamChance = jamChance;
  }
});

test('canteen visits exclude animals, special visitors, lovers and passengers already riding', () => {
  const s = setup();
  for (const kind of ['dog', 'chicken', 'ceo', 'bigot', 'drunk', 'drugvisitor']) {
    const p = sim.spawnPerson(s, 0, 5, kind);
    assert.equal(sim.visitCanteen(s, p), false, kind);
    assert.equal(p.dining, undefined);
  }
  const p = sim.spawnPerson(s, 0, 5, 'regular');
  p.state = 'riding';
  assert.equal(sim.visitCanteen(s, p), false);
  p.state = 'walkIn';
  s.lovers = { ids: [p.id] };
  assert.equal(sim.visitCanteen(s, p), false);
});

test('natural passenger detours follow meal windows without diverting special kinds', () => {
  const chance = config.CANTEEN.visitChance;
  try {
    for (const hour of [9, 10, 11, 13, 17, 20]) {
      config.CANTEEN.visitChance = 1;
      const s = setup(80);
      s.minutes = (hour - config.TUNING.shiftStartHour) * 60;
      s.spawnAcc = 25;
      sim.advance(s, 0.05, { noIncidents: true });
      const ambient = s.people.filter((p) => !p.staffId && !p.scorecarder);
      const ordinary = ambient.filter((p) => ['regular', 'staff', 'claustro'].includes(p.kind));
      assert.ok(ordinary.length > 0);
      assert.ok(ordinary.every((p) => [10, 13, 17, 20].includes(hour) ? !!p.dining :
        !p.dining || p.floor === 2 || p.dining.returnDest === 2));
      assert.ok(ambient.filter((p) => !ordinary.includes(p)).every((p) => !p.dining));
    }
  } finally {
    config.CANTEEN.visitChance = chance;
  }
});

test('full diners select toilets along their onward route, making all four facilities useful', () => {
  for (const [destination, floor] of [[0, 0], [8, 4], [19, 17], [29, 22]]) {
    const s = setup();
    const p = diner(s, 'regular', destination);
    until(s, () => p.canteenSeat?.seat != null && p.x === p.canteenSeat.seat, 10);
    p.dining.timer = 0;
    advance(s, 0.05);
    assert.equal(p.dining.toilet, floor);
    assert.equal(p.dest, floor);
  }
});

test('toilets admit three visitors for 15 seconds and can jam after use on every configured floor', () => {
  const chance = config.CANTEEN.jamChance;
  config.CANTEEN.jamChance = 1;
  try {
    for (const toilet of config.TOILETS) {
      const s = setup();
      const visitors = Array.from({ length: 4 }, () => diner(s));
      for (const p of visitors) {
        Object.assign(p, { floor: toilet.floor, dest: toilet.floor, x: toilet.x });
        Object.assign(p.dining, { phase: 'queue', toilet: toilet.floor });
      }
      advance(s, 0.05);
      assert.equal(sim.toiletOccupancy(s, toilet.floor), 3);
      const waiting = visitors.find((p) => p.dining.phase === 'queue');
      const admitted = visitors.filter((p) => p.dining.phase === 'using');
      assert.deepEqual(waiting.dining.triedToilets, [toilet.floor]);
      assert.equal(waiting.dining.toilet, toilet.floor);
      advance(s, 14.95);
      assert.ok(admitted.every((p) => p.dining?.phase === 'using'));
      advance(s, 0.1);
      assert.equal(s.incidents.filter((inc) => inc.type === 'toiletjam').length, 1);
      assert.ok(s.incidents.some((inc) => inc.type === 'toiletjam' && inc.floor === toilet.floor));
      assert.ok(admitted.every((p) => p.dining === null || p.dining.washing));
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
  } finally {
    config.CANTEEN.jamChance = chance;
  }
});

test('a visitor tries two distinct blocked WCs before seeking an elevator', () => {
  const s = setup();
  sim.addIncident(s, 'toiletjam', 4, 354);
  sim.addIncident(s, 'toiletjam', 0, 354);
  const p = diner(s);
  Object.assign(p, { floor: 4, dest: 4, x: 354 });
  Object.assign(p.dining, { phase: 'queue', toilet: 4 });
  advance(s, 0.05);
  assert.equal(p.dining.phase, 'toilet');
  assert.equal(p.dining.toilet, 0);
  assert.deepEqual(p.dining.triedToilets, [4]);
  until(s, () => p.floor === 0);
  until(s, () => p.dining.phase === 'cab', 10);
  assert.equal(p.dining.phase, 'cab');
  assert.deepEqual(p.dining.triedToilets, [4, 0]);
  assert.match(s.events.at(-1).text, /both WCs/);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('visitors visibly queue in arrival order for a full WC and retain their places after saving', () => {
  const s = setup();
  const toilet = config.TOILETS.find((spot) => spot.floor === 4);
  const occupants = Array.from({ length: config.WC.capacity }, () => {
    const p = diner(s);
    Object.assign(p, { floor: 4, dest: 4, x: toilet.x });
    Object.assign(p.dining, { phase: 'using', toilet: 4, timer: 30 });
    return p;
  });
  const waiting = [];
  for (let i = 0; i < 3; i++) {
    const p = diner(s, 'staff');
    Object.assign(p, { floor: 4, dest: 4, x: 300, state: 'walkOut' });
    Object.assign(p.dining, { phase: 'toilet', toilet: 4 });
    until(s, () => p.dining.phase === 'queue', 5);
    waiting.push(p);
  }
  advance(s, 2);
  assert.deepEqual(waiting.map((p) => p.x), [342, 330, 318]);
  assert.ok(waiting.every((p) => p.dining.phase === 'queue'));
  assert.equal(sim.toiletOccupancy(s, 4), config.WC.capacity);
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    renderer.draw(s, 0, 0);
    for (const p of waiting) {
      assert.ok(rectangles.some((r) => r.color === '#1f5fa8' && r.x === p.x - 1 &&
        r.y === render.feetY(4) - 7 && r.width === 3 && r.height === 4));
    }
  } finally {
    globalThis.document = previous;
  }
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.people.filter((p) => waiting.some((w) => w.id === p.id))
    .map((p) => p.dining.queueOrder), waiting.map((p) => p.dining.queueOrder));
  s.people.reverse();
  for (const state of [s, loaded]) {
    const queue = waiting.map((p) => state.people.find((person) => person.id === p.id));
    for (let i = 0; i < queue.length; i++) {
      state.people.find((p) => p.id === occupants[i].id).state = 'waiting';
      until(state, () => queue[i].dining.phase === 'using', 5);
      assert.ok(queue.slice(i + 1).every((p) => p.dining.phase === 'queue'));
      assert.equal(sim.toiletOccupancy(state, 4), config.WC.capacity);
    }
  }
});

function toiletCrowd(s, floor, count) {
  for (let i = 0; i < config.WC.capacity; i++) {
    const p = diner(s);
    Object.assign(p, { floor, dest: floor, x: 354 });
    Object.assign(p.dining, { phase: 'using', toilet: floor, timer: 30 });
  }
  return Array.from({ length: count }, (_, i) => {
    const p = diner(s);
    Object.assign(p, { floor, dest: floor, x: 354 - (i + 1) * 12 });
    Object.assign(p.dining, { phase: 'queue', toilet: floor, queueOrder: s.nextId++ });
    return p;
  });
}

function arriveAtToilet(s, floor, queueLength) {
  const p = diner(s);
  Object.assign(p, { floor, dest: floor, x: 354 - (queueLength + 1) * 12, state: 'walkOut' });
  Object.assign(p.dining, { phase: 'toilet', toilet: floor });
  return p;
}

test('newcomers seek shorter working WC queues only after more than six are waiting', () => {
  for (const count of [6, 7]) {
    const s = setup();
    toiletCrowd(s, 4, count);
    const p = arriveAtToilet(s, 4, count);
    advance(s, 0.05);
    if (count === 6) {
      assert.equal(p.dining.phase, 'queue');
      assert.equal(p.dining.toilet, 4);
    } else {
      assert.equal(p.dining.phase, 'toilet');
      assert.equal(p.dining.toilet, 0);
    }
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
  const s = setup();
  toiletCrowd(s, 4, 7);
  sim.addIncident(s, 'toiletjam', 0, 354);
  const p = arriveAtToilet(s, 4, 7);
  advance(s, 0.05);
  assert.equal(p.dining.toilet, 17);
});

test('when all WC queues are overcrowded newcomers join the shortest, including the current queue', () => {
  for (const shorterAtCurrent of [false, true]) {
    const s = setup();
    toiletCrowd(s, 4, shorterAtCurrent ? 7 : 9);
    toiletCrowd(s, 0, shorterAtCurrent ? 8 : 7);
    toiletCrowd(s, 17, 9);
    toiletCrowd(s, 22, 10);
    const p = arriveAtToilet(s, 4, shorterAtCurrent ? 7 : 9);
    advance(s, 0.05);
    assert.equal(p.dining.toilet, shorterAtCurrent ? 4 : 0);
    assert.equal(p.dining.phase, shorterAtCurrent ? 'queue' : 'toilet');
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('a visitor sent from a long WC queue does not get redirected back to a previously tried queue', () => {
  const s = setup();
  toiletCrowd(s, 4, 9);
  toiletCrowd(s, 0, 8);
  toiletCrowd(s, 17, 10);
  toiletCrowd(s, 22, 11);
  const p = arriveAtToilet(s, 4, 9);
  const untilFloor = (floor, visited) => until(s, () => p.dining.toilet === floor &&
    p.dining.queueVisited?.includes(visited), 40);

  advance(s, 0.05);
  untilFloor(0, 4);
  assert.deepEqual(p.dining.queueVisited, [4]);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.people.find((person) => person.id === p.id).dining.queueVisited, [4]);

  s.people.filter((person) => person.floor === 4 && person.dining?.phase === 'queue').slice(0, 4).forEach((person) => {
    person.dining.phase = 'using';
    person.dining.timer = 30;
    delete person.dining.queueOrder;
  });
  s.people.filter((person) => person.floor === 17 && person.dining?.phase === 'queue').slice(0, 3).forEach((person) => {
    person.dining.phase = 'using';
    person.dining.timer = 30;
    delete person.dining.queueOrder;
  });
  untilFloor(17, 0);
  assert.deepEqual(p.dining.queueVisited, [4, 0]);
});

test('toilet queue brawls roll once on arrival above 3000 SHP and either person can be knocked out', () => {
  const s = setup();
  const [waiting] = toiletCrowd(s, 4, 1);
  const newcomer = arriveAtToilet(s, 4, 1);
  Object.assign(s, { shp: 3001, poisoningMilestone: 5,
    danielMilestone: Math.floor(3001 / config.TUNING.danielMilestone) });
  const base = structuredClone(s);
  let brawls = 0;
  const losers = new Map();
  let savedBrawl;
  for (let seed = 0; seed < 1000; seed++) {
    const state = structuredClone(base);
    state.seed = seed;
    advance(state, 0.05);
    const knocked = state.people.filter((p) => p.knockoutCause === 'toiletBrawl');
    if (!knocked.length) continue;
    brawls++;
    assert.equal(knocked.length, 1);
    assert.ok([waiting.id, newcomer.id].includes(knocked[0].id));
    losers.set(knocked[0].id, (losers.get(knocked[0].id) || 0) + 1);
    assert.ok(state.events.some((event) => event.kind === 'scuffle'));
    const loaded = sim.deserialize(sim.serialize(state));
    if (!savedBrawl) savedBrawl = structuredClone(loaded);
    const victim = loaded.people.find((p) => p.id === knocked[0].id);
    victim.knockoutT = 0.05;
    advance(loaded, 0.1);
    assert.notEqual(victim.state, 'knockedOut');
    assert.equal(victim.dining.phase, 'queue');
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(loaded)));
  }
  assert.ok(brawls >= 30 && brawls <= 70, '5% chance should produce roughly 50 brawls in 1000 arrivals');
  assert.equal(losers.size, 2);
  assert.ok(losers.get(waiting.id) / brawls > 0.3 && losers.get(waiting.id) / brawls < 0.7,
    'each participant should lose roughly half of brawls');
  const victim = savedBrawl.people.find((p) => p.knockoutCause === 'toiletBrawl');
  const carrier = savedBrawl.crew[0];
  savedBrawl.upgrades.bodySnatch = true;
  Object.assign(carrier, { state: 'idle', floor: victim.floor, x: victim.x });
  assert.equal(sim.startBodySnatch(savedBrawl, carrier.id, 'person', victim.id, 5, 250).ok, true);
  until(savedBrawl, () => victim.floor === 5, 20);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(savedBrawl)));
  victim.knockoutT = 0.05;
  advance(savedBrawl, 0.1);
  assert.notEqual(victim.state, 'knockedOut');
  until(savedBrawl, () => victim.floor === 4 && victim.state === 'dining', 60);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(savedBrawl)));
  const low = structuredClone(base);
  low.shp = 3000;
  for (let seed = 0; seed < 100; seed++) {
    const state = structuredClone(low);
    state.seed = seed;
    advance(state, 0.05);
    assert.ok(!state.people.some((p) => p.knockoutCause === 'toiletBrawl'));
  }
  const state = structuredClone(base);
  state.seed = 123;
  advance(state, 0.05);
  const initial = state.events.filter((event) => /toilet queue brawl/.test(event.text || '')).length;
  advance(state, 5);
  assert.equal(state.events.filter((event) => /toilet queue brawl/.test(event.text || '')).length, initial);
});

test('all staff roles can complete a 15-second WC break for exactly 15 stamina, capped at their maximum', () => {
  for (const role of ['manager', 'janitor', 'technician', 'medic', 'security']) {
    const s = setup();
    Object.assign(s, { day: 3, money: 10000 });
    Object.assign(s.upgrades, { cctv: true, securityBooth: true });
    const c = role === 'security' ? sim.hire(s, role).crew : s.crew.find((person) => person.role === role);
    Object.assign(c, { state: 'idle', floor: 4, x: 354, stamina: 40, patrol: false });
    const action = sim.crewActions(s, c.id, 4, 354).find((option) => option.intent?.type === 'toilet');
    assert.ok(action.useful);
    assert.equal(sim.performAction(s, c.id, action), true);
    advance(s, 0.05);
    assert.equal(c.state, 'toilet');
    const stamina = c.stamina;
    advance(s, 14.95);
    assert.equal(c.state, 'toilet');
    assert.equal(c.stamina, stamina);
    advance(s, 0.05);
    assert.equal(c.state, 'idle');
    assert.equal(c.stamina, stamina + 15);
    c.stamina = sim.crewMax(c) - 1;
    assert.equal(sim.visitToilet(s, c.id, 4).ok, true);
    advance(s, 0.05);
    advance(s, 15);
    assert.equal(c.stamina, sim.crewMax(c));
  }
});

test('staff and visitors share three WC spaces and admission is checked again after travel', () => {
  const s = setup();
  const c = s.crew[0];
  const other = s.crew[1];
  Object.assign(c, { state: 'idle', floor: 4, x: 354 });
  Object.assign(other, { state: 'idle', floor: 4, x: 354 });
  sim.visitToilet(s, c.id, 4);
  advance(s, 0.05);
  for (let i = 0; i < 3; i++) {
    const p = diner(s);
    Object.assign(p, { floor: 4, dest: 4, x: 354 });
    Object.assign(p.dining, { phase: 'queue', toilet: 4 });
  }
  advance(s, 0.05);
  assert.equal(sim.toiletOccupancy(s, 4), 3);
  assert.equal(sim.visitToilet(s, other.id, 4).ok, false);
  assert.equal(s.people.filter((p) => p.dining.phase === 'queue').length, 1);
  sim.commandCrew(s, c.id, 4, 330);
  assert.equal(sim.toiletOccupancy(s, 4), 2);
  assert.equal(sim.visitToilet(s, other.id, 4).ok, true);
  const late = diner(s);
  Object.assign(late, { floor: 4, dest: 4, x: 354 });
  Object.assign(late.dining, { phase: 'queue', toilet: 4 });
  // The travelling staff member has not entered yet; the visitor takes the last space.
  other.x = 320;
  advance(s, 0.05);
  until(s, () => other.goal === null, 5);
  assert.equal(sim.toiletOccupancy(s, 4), 3);
  assert.equal(other.state, 'idle');
  assert.equal(other.wcRemaining, 0);
  assert.ok(s.events.some((event) => /could not enter the WC/.test(event.text)));
});

test('staff sit for 15 to 60 game minutes to restore full HP, with one completed meal per shift', () => {
  const s = setup();
  const c = s.crew[0];
  const other = s.crew[1];
  Object.assign(c, { level: 2, xp: config.TUNING.crewXpThresholds[1] });
  for (const person of [c, other]) Object.assign(person, { state: 'idle', floor: 2, x: 320, hp: 10, hurt: 100 });
  const action = sim.crewActions(s, c.id, 2, 320).find((option) => option.intent?.type === 'meal');
  assert.ok(action.useful);
  assert.equal(sim.performAction(s, c.id, action), true);
  advance(s, 0.05);
  assert.equal(c.state, 'meal');
  assert.equal(sim.visitCrewCanteen(s, c.id).ok, false);
  until(s, () => c.canteenSeat?.seat !== null && c.x === c.canteenSeat?.seat, 10);
  const remaining = c.mealRemaining;
  assert.ok(remaining >= 5 && remaining <= 20);
  advance(s, remaining - 0.05);
  assert.equal(c.state, 'meal');
  assert.equal(c.hp, 10);
  assert.equal(c.mealDay, 0);
  advance(s, 0.1);
  assert.equal(c.state, 'idle');
  assert.equal(c.hp, sim.crewMax(c));
  assert.equal(c.mealDay, s.day);
  assert.equal(sim.visitCrewCanteen(s, c.id).ok, false);
  assert.equal(sim.performAction(s, c.id, action), false);
  assert.equal(sim.visitCrewCanteen(s, other.id).ok, true);
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(sim.visitCrewCanteen(restored, c.id).ok, false);
  sim.nextDay(restored);
  assert.equal(sim.visitCrewCanteen(restored, c.id).ok, true);
});

test('new orders and unsafe facilities interrupt staff breaks without rewarding or consuming a meal', () => {
  for (const facility of ['toilet', 'meal']) {
    for (const interruption of ['order', 'fire']) {
      const s = setup();
      const c = s.crew[0];
      Object.assign(c, { state: 'idle', floor: facility === 'toilet' ? 4 : 2,
        x: facility === 'toilet' ? 354 : 320, stamina: 40, hp: 10, hurt: 100 });
      assert.equal((facility === 'toilet' ? sim.visitToilet(s, c.id) : sim.visitCrewCanteen(s, c.id)).ok, true);
      advance(s, 0.05);
      advance(s, 5);
      const stamina = c.stamina;
      if (interruption === 'order') sim.commandCrew(s, c.id, c.floor, 280);
      else sim.addIncident(s, 'fire', c.floor, 50);
      advance(s, 0.05);
      assert.notEqual(c.state, facility);
      assert.equal(c.wcRemaining, 0);
      assert.equal(c.mealRemaining, 0);
      assert.equal(c.mealDay, 0);
      assert.equal(c.hp, 10);
      assert.ok(c.stamina <= stamina);
    }
  }
});

test('staff break timers survive saves, pause between shifts, and older saves gain unused breaks', () => {
  const s = setup();
  const [wc, meal] = s.crew;
  Object.assign(wc, { state: 'idle', floor: 4, x: 354, stamina: 40 });
  Object.assign(meal, { state: 'idle', floor: 2, x: 320, hp: 10, hurt: 100 });
  sim.visitToilet(s, wc.id);
  sim.visitCrewCanteen(s, meal.id);
  advance(s, 0.05);
  advance(s, 7);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 6);
  advance(loaded, 6);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  advance(loaded, 7);
  assert.equal(loaded.crew[0].state, 'idle');
  assert.equal(loaded.crew[1].hp, sim.crewMax(loaded.crew[1]));
  s.dayEnded = true;
  const timers = [wc.wcRemaining, meal.mealRemaining];
  advance(s, 30);
  assert.deepEqual([wc.wcRemaining, meal.mealRemaining], timers);
  const legacy = JSON.parse(sim.serialize(setup()));
  const p = diner(legacy);
  delete p.dining.triedToilets;
  legacy.crew.forEach((c) => { delete c.wcRemaining; delete c.mealRemaining; delete c.mealDay; });
  const migrated = sim.deserialize(JSON.stringify(legacy));
  assert.ok(migrated.crew.every((c) => c.wcRemaining === 0 && c.mealRemaining === 0 && c.mealDay === 0));
  assert.deepEqual(migrated.people[0].dining.triedToilets, []);
});

test('unavailable staff cannot start breaks and invalid break saves are rejected', () => {
  const s = setup();
  const c = s.crew[0];
  for (const state of ['dead', 'hidden', 'down', 'hospital', 'sleeping']) {
    c.state = state;
    assert.equal(sim.visitToilet(s, c.id).ok, false);
    assert.equal(sim.visitCrewCanteen(s, c.id).ok, false);
  }
  Object.assign(c, { state: 'idle', floor: 4, x: 354 });
  sim.visitToilet(s, c.id);
  advance(s, 0.05);
  for (const update of [
    (save) => { save.crew[0].wcRemaining = 16; },
    (save) => { save.crew[0].wcRemaining = 0; },
    (save) => { save.crew[0].floor = 5; },
    (save) => { save.crew[0].mealDay = save.day + 1; },
    (save) => { save.crew[0].mealRemaining = -1; },
    (save) => { save.crew[0].state = 'meal'; save.crew[0].mealRemaining = 20; },
    (save) => {
      save.crew.forEach((person) => Object.assign(person, {
        state: 'toilet', floor: 4, x: 354, wcRemaining: 15,
      }));
    },
  ]) {
    const save = JSON.parse(sim.serialize(s));
    update(save);
    assert.throws(() => sim.deserialize(JSON.stringify(save)), /Invalid/);
  }
});

test('janitors can repair toilet jams through incident actions, clearing assignments and earning XP', () => {
  const s = setup();
  const toilet = config.TOILETS.find((spot) => spot.floor === 17);
  const jam = sim.addIncident(s, 'toiletjam', toilet.floor, toilet.x);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: toilet.floor, x: toilet.x });
  assert.equal(sim.canHelp(janitor, jam), true);
  const action = sim.crewActions(s, janitor.id, toilet.floor, toilet.x)
    .find((option) => option.intent?.id === jam.id);
  assert.ok(action);
  assert.equal(sim.performAction(s, janitor.id, action), true);
  until(s, () => !s.incidents.includes(jam), 10);
  assert.equal(janitor.xp, 10);
  assert.equal(janitor.task, null);
  assert.equal(janitor.follow, null);
  assert.equal(janitor.goal, null);
  const p = diner(s);
  Object.assign(p, { floor: 17, dest: 17, x: toilet.x });
  Object.assign(p.dining, { phase: 'queue', toilet: 17 });
  advance(s, 0.05);
  assert.equal(p.dining.phase, 'using');
});

test('janitors continue from a completed toilet jam to its remaining dirt before queued work', () => {
  const s = setup();
  const toilet = config.TOILETS.find((spot) => spot.floor === 17);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: toilet.floor, x: toilet.x,
    multitasking: 1, multitaskingOn: true, goalQueue: [] });
  const jam = sim.addIncident(s, 'toiletjam', toilet.floor, toilet.x);
  jam.progress = 5;
  const mess = sim.addIncident(s, 'mess', toilet.floor, toilet.x,
    { kind: 'dirty toilet', foul: true, dirt: { poo: 60, pee: 0, vomit: 0 } });
  const action = sim.crewActions(s, janitor.id, toilet.floor, toilet.x)
    .find((option) => option.intent?.id === jam.id);
  assert.equal(sim.queueCrewAction(s, janitor.id, action).ok, true);
  assert.equal(sim.queueCrewAction(s, janitor.id, { floor: 4, x: 200, intent: null }).ok, true);
  until(s, () => !s.incidents.includes(jam), 4);
  assert.ok(s.incidents.includes(mess));
  assert.equal(janitor.goal?.intent?.id ?? janitor.follow, mess.id);
  assert.equal(janitor.goalQueue.length, 1);
  until(s, () => !s.incidents.includes(mess), 8);
  until(s, () => janitor.goal?.floor === 4, 3);
});

test('blocked-toilet visitors enter nearby passenger or service cabs, soil them and alight', () => {
  const found = new Set();
  for (const service of [false, true]) {
    for (let seed = 1; seed <= 12; seed += 1) {
      const s = setup(seed);
      const p = diner(s);
      const cab = s.elevators.find((e) => e.service === service || (!service && !e.service));
      s.elevators.forEach((e) => Object.assign(e, { oos: e !== cab, stops: [], riders: [] }));
      Object.assign(cab, { pos: 4, phase: 'open', doorT: 1, timer: 10 });
      Object.assign(p, { floor: 4, dest: 4, x: sim.doorX(cab.idx) });
      Object.assign(p.dining, { phase: 'queue', toilet: 4, triedToilets: [0] });
      sim.addIncident(s, 'toiletjam', 4, 354);
      advance(s, 0.1);
      assert.ok(cab.riders.includes(p.id));
      assert.equal(p.state, 'riding');
      assert.ok(['pee', 'poo'].includes(cab.soiled));
      assert.equal(p.bodilyKind, cab.soiled);
      assert.ok(p.bodilyT > 0);
      found.add(cab.soiled);
      assert.ok(cab.dirt >= 30);
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
      until(s, () => !cab.riders.includes(p.id) &&
        (p.dining === null || p.dining.washing && p.dining.returnDest === 8), 50);
      assert.ok(!cab.riders.includes(p.id));
      assert.equal(p.dining?.returnDest ?? p.dest, 8);
    }
  }
  assert.deepEqual([...found].sort(), ['pee', 'poo']);
});

test('full, unavailable or fire-locked cabs never admit desperate visitors or overflow capacity', () => {
  for (const condition of ['full', 'oos', 'manualStop', 'blackout', 'fire']) {
    const s = setup();
    const p = diner(s);
    Object.assign(p, { floor: 4, dest: 4, x: 200 });
    Object.assign(p.dining, { phase: 'cab', toilet: 4, timer: 0 });
    for (const e of s.elevators) {
      Object.assign(e, { pos: 4, phase: 'open', doorT: 1, timer: 10 });
      if (condition === 'oos') e.oos = true;
      if (condition === 'manualStop') {
        e.manualStop = true;
        const c = s.crew[0];
        Object.assign(c, { state: 'riding', liftTarget: null });
        e.riders = [c.id];
      }
      if (condition === 'full') {
        e.riders = Array.from({ length: 6 }, () => {
          const passenger = sim.spawnPerson(s, 4, 8, 'regular');
          Object.assign(passenger, { state: 'riding', leg: 8 });
          return passenger.id;
        });
      }
    }
    if (condition === 'blackout') s.blackout = 30;
    if (condition === 'fire') {
      sim.startFire(s, 'server', 3, 60);
      sim.startFire(s, 'server', 13, 60);
    }
    advance(s, 0.1);
    assert.ok(s.elevators.every((e) => !e.riders.includes(p.id) && e.riders.length <= 6), condition);
  }
});

test('poisoning rolls once at 2500 SHP, with both deterministic outcomes', () => {
  for (const [seed, poisoned] of [[7, true], [1, false]]) {
    const s = setup();
    const a = diner(s);
    const b = diner(s, 'staff');
    const offsite = sim.spawnPerson(s, 8, 0, 'regular');
    const animal = sim.spawnPerson(s, 2, 0, 'dog');
    const special = sim.spawnPerson(s, 2, 0, 'ceo');
    special.x = config.CANTEEN.x + 6;
    s.shp = 2499;
    advance(s, 0.05);
    assert.equal(s.poisoningMilestone, 0);
    s.shp = 2500;
    s.seed = seed;
    advance(s, 0.05);
    assert.equal(s.poisoningMilestone, 5);
    assert.equal(a.dining.sick, poisoned);
    assert.equal(b.dining.sick, poisoned);
    assert.equal(offsite.dining, undefined);
    assert.equal(animal.dining, undefined);
    assert.equal(!!special.dining?.washing, poisoned);
    const reports = () => s.events.filter((event) => /^Canteen (inspection|food poisoning) at /.test(event.text));
    assert.equal(reports().length, 1);
    advance(s, 0.1);
    assert.equal(reports().length, 1);
    s.shp = 5000;
    advance(s, 0.05);
    assert.equal(s.poisoningMilestone, 5);
    assert.equal(reports().length, 1, 'later milestones do not repeat the roll');
  }
});

test('poisoned diners visit toilets and leave the building while leaving both kinds of mess', () => {
  const jamChance = config.CANTEEN.jamChance;
  config.CANTEEN.jamChance = 0;
  try {
    const s = setup();
    const p = diner(s);
    s.seed = 7;
    s.shp = 2500;
    advance(s, 0.05);
    assert.equal(p.dining.phase, 'toilet');
    assert.equal(p.dining.sick, true);
    until(s, () => p.dining.phase === 'using');
    assert.ok(config.TOILETS.some((spot) => spot.floor === p.floor));
    until(s, () => p.dining.phase === 'leaving');
    until(s, () => !s.people.includes(p));
    assert.ok(s.incidents.some((inc) => inc.type === 'mess' && inc.kind === 'canteen vomit' && inc.foul));
    assert.ok(s.incidents.some((inc) => inc.type === 'mess' && inc.kind === 'canteen poo' && inc.foul));
    assert.equal(s.stats.delivered, 0, 'a sick evacuation does not award a happy completed trip');
  } finally {
    config.CANTEEN.jamChance = jamChance;
  }
});

test('pee and poo animations show on floors and in lifts, survive saves and expire', () => {
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const s = setup();
    const p = diner(s);
    Object.assign(p.dining, { sick: true, phase: 'toilet', toilet: 0, messT: 0, vomitNext: false });
    Object.assign(p, { floor: 4, x: 230, state: 'waiting', face: 1 });
    advance(s, 0.05);
    assert.equal(p.bodilyKind, 'poo');
    assert.equal(p.bodilyT, config.TUNING.bodilyAnimationSeconds);
    const loaded = sim.deserialize(sim.serialize(s));
    const malformed = JSON.parse(sim.serialize(s));
    malformed.people.find((person) => person.id === p.id).bodilyKind = 'invalid';
    assert.throws(() => sim.deserialize(JSON.stringify(malformed)));
    p.dining.sick = false;
    loaded.people.find((person) => person.id === p.id).dining.sick = false;
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    for (const [kind, color] of [['pee', '#fdd835'], ['poo', '#6d4c41']]) {
      p.bodilyKind = kind;
      rectangles.length = 0;
      renderer.draw(s, 0, 0);
      const y = render.feetY(p.floor);
      assert.equal(rectangles.filter((r) => r.color === color && r.width === 2 && r.height === 2 &&
        r.x >= p.x + 3 && r.x <= p.x + 5 && r.y >= y - 5 && r.y <= y - 1).length, 3);
      const cab = s.elevators[0];
      const state = p.state;
      cab.riders.push(p.id);
      p.state = 'riding';
      rectangles.length = 0;
      renderer.draw(s, 0, 0);
      assert.ok(rectangles.some((r) => r.color === color && r.width === 1 && r.height === 2));
      cab.riders.pop();
      p.state = state;
    }
    p.bodilyKind = 'poo';
    advance(s, config.TUNING.bodilyAnimationSeconds);
    advance(loaded, config.TUNING.bodilyAnimationSeconds);
    assert.equal(sim.serialize(loaded), sim.serialize(s));
    assert.equal(p.bodilyT, undefined);
    assert.equal(p.bodilyKind, undefined);
  } finally {
    globalThis.document = previous;
  }
});

test('vomiting is animated on the floor and in elevators, and stops when the timer expires', () => {
  const previous = globalThis.document;
  const rectangles = [];
  const scales = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      scale(x, y) { scales.push([x, y]); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const s = setup();
    const p = diner(s);
    p.dining.sick = true;
    Object.assign(p.dining, { phase: 'toilet', toilet: 0, messT: 0 });
    Object.assign(p, { floor: 4, x: 230, state: 'waiting' });
    advance(s, 0.05);
    assert.equal(p.vomitT, config.TUNING.vomitAnimationSeconds);
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const drops = (t) => {
      rectangles.length = 0;
      const before = sim.serialize(s);
      renderer.draw(s, t, 0);
      assert.equal(sim.serialize(s), before);
      return rectangles.filter((r) => r.color === '#91a34e');
    };
    const y = render.feetY(p.floor);
    const floorDrops = (t) => drops(t).filter((r) => r.x >= p.x + 3 && r.x <= p.x + 8 &&
      r.y >= y - 9 && r.y <= y - 3 && r.width === 1 && r.height === 1);
    p.face = 1;
    assert.equal(floorDrops(0).length, 6);
    assert.ok(scales.some(([x, y]) => x === 1 && y === 0.8), 'vomiting visitors visibly bend');
    assert.notDeepEqual(floorDrops(0), floorDrops(0.15));
    const cab = s.elevators[0];
    Object.assign(cab, { pos: 4, riders: [p.id] });
    p.state = 'riding';
    const cabDrops = (t) => drops(t).filter((r) => r.width === 1 && r.height === 2 &&
      r.x >= sim.doorX(cab.idx) - 8 && r.x <= sim.doorX(cab.idx) + 8);
    assert.equal(cabDrops(0).length, 1);
    assert.notDeepEqual(cabDrops(0), cabDrops(0.1));
    p.dining = null;
    advance(s, 0.8);
    assert.equal(p.vomitT, undefined);
    assert.equal(cabDrops(0).length, 0);
  } finally {
    globalThis.document = previous;
  }
});

test('vomiting animation timers survive saves and reject invalid values', () => {
  const s = setup();
  const p = sim.spawnPerson(s, 4, 8, 'regular');
  Object.assign(p, { floor: 4, x: 230, state: 'waiting', replan: 10, vomitT: 0.5 });
  let loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.people.find((person) => person.id === p.id).vomitT, 0.5);
  advance(loaded, 0.3);
  assert.ok(loaded.people.find((person) => person.id === p.id).vomitT > 0);
  advance(loaded, 0.2);
  assert.equal(loaded.people.find((person) => person.id === p.id).vomitT, undefined);
  for (const invalid of [-1, 0, 0.9, '0.5']) {
    const data = JSON.parse(sim.serialize(s));
    data.people.find((person) => person.id === p.id).vomitT = invalid;
    assert.throws(() => sim.deserialize(JSON.stringify(data)));
  }
  delete p.vomitT;
  loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.people.find((person) => person.id === p.id).vomitT, undefined);
});

test('vomiting visitors, animals and troublemakers show smaller animated streams than Santa', () => {
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    let transform = { x: 0, y: 0, sx: 1, sy: 1 };
    const stack = [];
    return new Proxy({
      save() { stack.push({ ...transform }); },
      restore() { transform = stack.pop(); },
      translate(x, y) { transform.x += x * transform.sx; transform.y += y * transform.sy; },
      scale(x, y) { transform.sx *= x; transform.sy *= y; },
      fillRect(x, y, width, height) {
        rectangles.push({ x: transform.x + x * transform.sx, y: transform.y + y * transform.sy,
          width: width * transform.sx, height: height * transform.sy, color: this.fillStyle });
      },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const s = setup();
    const santa = sim.addIncident(s, 'santa', 4, 50, { antic: 'vomit', anticT: 3 });
    const visitor = sim.spawnPerson(s, 4, 0, 'regular');
    const dog = sim.spawnPerson(s, 4, 0, 'dog');
    Object.assign(visitor, { x: 150, face: 1, vomitT: 0.8 });
    Object.assign(dog, { x: 225, face: 1, vomitT: 0.8 });
    const disruptor = sim.addIncident(s, 'disruptor', 4, 300, { bodilyT: 1, bodilyKind: 'vomit', face: 1 });
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const streams = (t) => {
      rectangles.length = 0;
      const before = sim.serialize(s);
      renderer.draw(s, t, 0);
      assert.equal(sim.serialize(s), before);
      const y = render.feetY(4);
      return rectangles.filter((r) => r.color === '#91a34e' && r.y >= y - 20 && r.y <= y + 1);
    };
    const first = streams(0);
    const at = (list, x) => list.filter((r) => r.x >= x + 3 && r.x <= x + 12);
    const santaDrops = at(first, santa.x);
    assert.equal(santaDrops.length, 8);
    for (const actor of [visitor, dog, disruptor]) {
      const drops = at(first, actor.x);
      assert.equal(drops.length, 6);
      assert.ok(drops.every((drop) => drop.width < santaDrops[0].width && drop.height < santaDrops[0].height));
      assert.notDeepEqual(at(streams(0.15), actor.x), drops);
    }
  } finally {
    globalThis.document = previous;
  }
});

test('canteen journeys use stairs rather than ending the game when every passenger lift is unavailable', () => {
  const s = setup();
  const p = diner(s);
  p.dining.sick = true;
  Object.assign(p.dining, { phase: 'toilet', toilet: 0 });
  Object.assign(p, { state: 'waiting', dest: 0, elev: null, patience: 39 });
  s.elevators.forEach((e) => { e.oos = true; });
  until(s, () => p.dining.phase === 'using');
  assert.equal(p.floor, 0);
  until(s, () => !s.people.includes(p));
});

test('poisoned visitors still leave after a blocked toilet and unavailable elevator fallback', () => {
  const s = setup();
  const p = diner(s);
  sim.addIncident(s, 'toiletjam', 0, 354);
  sim.addIncident(s, 'toiletjam', 4, 354);
  p.dining.sick = true;
  Object.assign(p.dining, { phase: 'queue', toilet: 0, triedToilets: [4] });
  Object.assign(p, { floor: 0, dest: 0, x: 354 });
  s.elevators.forEach((e) => { e.oos = true; });
  advance(s, 0.05);
  assert.equal(p.dining.phase, 'cab');
  until(s, () => p.dining.phase === 'leaving', 30);
  assert.ok(s.events.some((event) => /corridor accident/.test(event.text)));
  until(s, () => !s.people.includes(p));
});

test('canteen saves preserve itineraries and consumed rolls, and old saves do not replay past milestones', () => {
  const s = setup();
  diner(s);
  s.shp = 2500;
  s.seed = 7;
  advance(s, 0.05);
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.poisoningMilestone, 5);
  assert.deepEqual(restored.people[0].dining, s.people[0].dining);
  advance(s, 3);
  advance(restored, 3);
  assert.equal(sim.serialize(restored), sim.serialize(s));

  const legacy = JSON.parse(sim.serialize(sim.createState(4)));
  delete legacy.poisoningMilestone;
  legacy.shp = 1740;
  const migrated = sim.deserialize(JSON.stringify(legacy));
  assert.equal(migrated.poisoningMilestone, 3);
  advance(migrated, 0.05);
  assert.equal(migrated.events.some((event) => /Canteen (inspection|food poisoning)/.test(event.text)), false);
});

test('invalid dining phases, toilet locations, timers and poisoning counters are rejected on load', () => {
  const s = setup();
  diner(s);
  for (const update of [
    (save) => { save.people[0].dining.phase = 'unknown'; },
    (save) => { save.people[0].dining.toilet = 9; },
    (save) => { save.people[0].dining.timer = -1; },
    (save) => { save.people[0].dining.messT = 'soon'; },
    (save) => { save.people[0].dining.triedToilets = [4, 4]; },
    (save) => { save.people[0].dining.triedToilets = [4, 17, 22]; },
    (save) => { save.people[0].dining.triedToilets = [9]; },
    (save) => { save.people[0].dining.queueOrder = 1; },
    (save) => { save.people[0].toiletExit = { floor: 9, x: 354 }; },
    (save) => { save.people[0].toiletExit = { floor: 4, x: 200 }; },
    (save) => { save.people[0].dining.phase = 'using'; save.people[0].dining.toilet = 4; },
    (save) => { save.people[0].kind = 'dog'; },
    (save) => { save.poisoningMilestone = 1; },
  ]) {
    const save = JSON.parse(sim.serialize(s));
    update(save);
    assert.throws(() => sim.deserialize(JSON.stringify(save)), /Invalid/);
  }
});
