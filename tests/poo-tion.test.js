const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;

const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

function buyPotion(s) {
  assert.equal(sim.buyUpgrade(s, 'canteenConnection').ok, true);
  assert.equal(sim.buyUpgrade(s, 'pooPotion').ok, true);
}

function seatActor(s, actor, seat = 318) {
  actor.x = seat;
  actor.canteenSeat = { order: s.nextId++, seat, side: 'right' };
}

function setup(type = 'blobfish') {
  const s = sim.createState(780);
  s.upgrades.shower10 = true;
  s.showers.push({ floor: 10, dirt: {} });
  s.money = 100000;
  s.shp = 1000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 2, x: config.CANTEEN.x, goal: null, task: null });
  const harasser = sim.addIncident(s, type, 2, config.CANTEEN.x,
    { routine: 'eating', routineT: 12 });
  seatActor(s, harasser);
  return { s, manager, harasser };
}

test('Poo-tion is a separate cheap improvement requiring the canteen connection', () => {
  const { s, manager, harasser } = setup();
  assert.equal(sim.buyUpgrade(s, 'pooPotion').ok, false);
  assert.equal(sim.buyUpgrade(s, 'canteenConnection').ok, true);
  assert.equal(sim.crewActions(s, manager.id, 2, harasser.x)
    .some((action) => action.intent?.type === 'pooPotion'), false);
  assert.equal(sim.performAction(s, manager.id, { intent: { type: 'pooPotion', id: harasser.id } }), false);
  assert.ok(config.UPGRADES.pooPotion.price < config.UPGRADES.canteenConnection.price);
  const newer = sim.deserialize(sim.serialize(s));
  assert.equal(!!newer.upgrades.pooPotion, false);
  const legacy = JSON.parse(sim.serialize(s));
  delete legacy.pooPotionShopVersion;
  assert.equal(sim.deserialize(JSON.stringify(legacy)).upgrades.pooPotion, true);
  assert.equal(sim.buyUpgrade(s, 'pooPotion').ok, true);
});

test('Poo-tion requires a completed shower, not just a purchased project', () => {
  const { s, manager, harasser } = setup();
  s.showers = [];
  delete s.upgrades.shower10;
  buyPotion(s);
  let action = sim.crewContextActions(s, harasser.floor, harasser.x, manager.id)
    .find((item) => item.intent?.type === 'pooPotion' && item.intent.id === harasser.id);
  assert.equal(action.useful, false);
  assert.match(action.label, /install a shower first/);
  assert.equal(sim.performAction(s, manager.id, { intent: { type: 'pooPotion', id: harasser.id } }), false);
  assert.equal(sim.buyUpgrade(s, 'shower10').ok, true);
  action = sim.crewContextActions(s, harasser.floor, harasser.x, manager.id)
    .find((item) => item.intent?.type === 'pooPotion' && item.intent.id === harasser.id);
  assert.equal(action.useful, false);
  advance(s, config.CONSTRUCTION.arrival + config.CONSTRUCTION.setup + config.CONSTRUCTION.work + 0.2);
  harasser.routine = 'eating';
  harasser.routineT = 12;
  seatActor(s, harasser);
  assert.equal(sim.crewActions(s, manager.id, harasser.floor, harasser.x)
    .some((action) => action.intent?.type === 'pooPotion'), true);
});

test('eating Porkhead has a prominent Poo-tion action in the diner context menu', () => {
  const { s, manager, harasser } = setup('porkhead');
  buyPotion(s);
  const actions = sim.crewContextActions(s, harasser.floor, harasser.x, null);
  assert.equal(actions[0].intent?.type, 'pooPotion');
  assert.equal(actions[0].intent.id, harasser.id);
  assert.equal(actions[0].crewId, manager.id);
  assert.equal(actions[0].useful, true);
  assert.equal(sim.performAction(s, actions[0].crewId, actions[0]), true);
});

function activate(s, manager, harasser) {
  const action = sim.crewActions(s, manager.id, harasser.floor, harasser.x)
    .find((item) => item.intent?.type === 'pooPotion' && item.intent.id === harasser.id);
  assert.ok(action);
  return sim.performAction(s, manager.id, action);
}

function seedForBurst(burst) {
  for (let seed = 0; seed < 10000; seed++) {
    if ((sim._rnd({ seed }) < 0.25) === burst) return seed;
  }
  throw new Error('No matching seed');
}

test('Poo-tion targets only an eating harasser and preserves its route', () => {
  for (const type of ['blobfish', 'dick', 'porkhead']) {
    const { s, manager, harasser } = setup(type);
    assert.equal(sim.crewActions(s, manager.id, 2, config.CANTEEN.x)
      .some((action) => action.intent?.type === 'pooPotion'), false);
    buyPotion(s);
    harasser.routine = 'done';
    assert.equal(sim.crewActions(s, manager.id, 2, config.CANTEEN.x)
      .some((action) => action.intent?.type === 'pooPotion'), false);
    harasser.routine = 'eating';
    const joy = s.joyTotal;
    s.seed = seedForBurst(false);
    assert.equal(activate(s, manager, harasser), true);
    assert.equal(s.joyTotal, joy + 250);
    assert.equal(s.stats.joyDay, 250);
    assert.equal(harasser.pooPotion.phase, 'toilet');
    assert.equal(harasser.pooPotionBurstT, config.TUNING.pooPotionBurstSeconds);
    assert.equal(harasser.bodilyKind, 'poo');
    assert.equal(harasser.routine, 'done');
    const restored = sim.deserialize(sim.serialize(s));
    assert.deepEqual(restored.incidents.find((item) => item.id === harasser.id).pooPotion, harasser.pooPotion);
    assert.equal(restored.incidents.find((item) => item.id === harasser.id).pooPotionBurstT,
      config.TUNING.pooPotionBurstSeconds);
    advance(restored, config.TUNING.pooPotionBurstSeconds + 0.1);
    assert.equal(restored.incidents.find((item) => item.id === harasser.id).pooPotionBurstT, undefined);
    for (let i = 0; i < 700 && harasser.pooPotion.phase !== 'shake'; i++) advance(s, 0.1);
    assert.equal(harasser.pooPotion.phase, 'shake');
    const savedShake = sim.deserialize(sim.serialize(s));
    advance(s, 3.05);
    advance(savedShake, 3.05);
    assert.equal(harasser.pooPotion.phase, 'fall');
    assert.equal(sim.serialize(savedShake), sim.serialize(s));
    assert.ok(s.incidents.some((item) => item.type === 'mess' && item.kind === 'dirty toilet' &&
      item.floor === harasser.floor && item.dirt.poo > 0));
    for (let i = 0; i < 1000 && s.incidents.includes(harasser); i++) advance(s, 0.1);
    assert.equal(s.incidents.includes(harasser), false);
  }
});

test('a busy nearest WC sends the harasser to the nearest bin and soils Porkhead already inside', () => {
  const { s, manager, harasser } = setup('porkhead');
  buyPotion(s);
  const toilet = config.TOILETS.find((spot) => spot.floor === 0);
  sim.addIncident(s, 'toiletjam', toilet.floor, toilet.x);
  const bin = s.bins.find((item) => item.floor === 2);
  Object.assign(bin, { fill: 1, porkBag: true });
  const joy = s.joyTotal;
  s.seed = seedForBurst(false);
  assert.equal(activate(s, manager, harasser), true);
  assert.equal(s.joyTotal, joy + 250);
  assert.equal(harasser.pooPotion.phase, 'bin');
  for (let i = 0; i < 100 && harasser.pooPotion.phase !== 'flee'; i++) advance(s, 0.1);
  assert.equal(harasser.pooPotion.phase, 'flee');
  assert.equal(bin.porkPooed, true);
  assert.equal(s.joyTotal, joy + 750);
  assert.equal(s.stats.joyDay, 750);
  assert.ok(bin.stinkT > 29.8);
  assert.equal(bin.dirty, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('bursting leaves poo skidmarks and disgusts nearby visitors', () => {
  const { s, manager, harasser } = setup();
  buyPotion(s);
  const passer = sim.spawnPerson(s, 2, 0, 'regular');
  Object.assign(passer, { floor: 2, x: config.CANTEEN.x + 8, state: 'waiting', replan: 100, patience: 100 });
  s.seed = seedForBurst(true);
  assert.equal(activate(s, manager, harasser), true);
  const mood = passer.mood;
  advance(s, 0.05);
  assert.ok(passer.disgustedT > 0);
  assert.ok(passer.mood < mood);
  assert.ok(s.incidents.some((item) => item.kind === 'poo burst'));
  advance(s, 1.3);
  assert.ok(s.incidents.some((item) => item.kind === 'poo skidmarks'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('ordinary diners can be Poo-tioned only while eating and head to the installed shower', () => {
  const { s, manager } = setup();
  buyPotion(s);
  const p = sim.spawnPerson(s, 2, 8, 'regular');
  Object.assign(p, { floor: 2, x: config.CANTEEN.x, state: 'walkOut' });
  assert.equal(sim.visitCanteen(s, p), true);
  assert.equal(sim.crewActions(s, manager.id, 2, p.x)
    .some((action) => action.intent?.type === 'pooPotion' && action.intent.id === p.id), false);
  advance(s, 0.1);
  assert.equal(p.dining.phase, 'eating');
  for (let i = 0; i < 100 && (p.canteenSeat?.seat == null || p.x !== p.canteenSeat.seat); i++) advance(s, 0.1);
  assert.equal(p.x, p.canteenSeat.seat);
  const before = s.joyTotal;
  assert.equal(activate(s, manager, p), true);
  assert.equal(s.joyTotal, before + 250);
  assert.equal(p.stains.poo, true);
  assert.equal(p.pooPotionBurstT, config.TUNING.pooPotionBurstSeconds);
  assert.equal(p.dining.phase, 'shower');
  assert.equal(p.dining.shower, 10);
  assert.equal(p.dining.returnDest, 8);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.equal(sim.crewActions(s, manager.id, 2, p.x)
    .some((action) => action.intent?.type === 'pooPotion' && action.intent.id === p.id), false);
});

test('Poo-tioned crew wait for repair and wash before returning to work', () => {
  const { s, manager } = setup();
  buyPotion(s);
  const worker = s.crew.find((c) => c.role === 'janitor');
  Object.assign(worker, { state: 'meal', floor: 2, x: config.CANTEEN.x, goal: null, task: null,
    mealRemaining: 10, hp: 40, hurt: 100 });
  seatActor(s, worker, 336);
  assert.equal(activate(s, manager, worker), true);
  assert.equal(worker.mealDay, 0);
  assert.equal(worker.hp, 40);
  assert.equal(worker.showerVisit.phase, 'travel');
  assert.equal(worker.stains.poo, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const jam = sim.addIncident(s, 'showerjam', 10, config.SHOWER.x);
  for (let i = 0; i < 2500 && worker.showerVisit?.phase !== 'queue'; i++) advance(s, 0.1);
  assert.equal(worker.showerVisit?.phase, 'queue');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  advance(s, 2);
  assert.equal(worker.stains.poo, true);
  s.incidents.splice(s.incidents.indexOf(jam), 1);
  for (let i = 0; i < 500 && worker.showerVisit; i++) advance(s, 0.1);
  assert.equal(worker.showerVisit, undefined);
  assert.equal(worker.stains, undefined);
  assert.equal(s.showers[0].dirt.poo, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Poo-tioned crew share the visitor queue and resume after an interrupted wash', () => {
  const { s, manager } = setup();
  buyPotion(s);
  const worker = s.crew.find((c) => c.role === 'janitor');
  Object.assign(worker, { state: 'meal', floor: 2, x: config.CANTEEN.x, goal: null, task: null, mealRemaining: 10 });
  seatActor(s, worker, 336);
  assert.equal(activate(s, manager, worker), true);
  const visitor = sim.spawnPerson(s, 10, 8, 'regular');
  Object.assign(visitor, { floor: 10, x: config.SHOWER.x - 12, state: 'walkOut', stains: { poo: true } });
  for (let i = 0; i < 80 && visitor.dining?.phase !== 'showering'; i++) advance(s, 0.1);
  assert.equal(visitor.dining?.phase, 'showering');
  Object.assign(worker, { floor: 10, x: config.SHOWER.x - 12, state: 'idle', goal: null });
  Object.assign(worker.showerVisit, { phase: 'queue', order: s.nextId++, timer: 0 });
  advance(s, 1);
  assert.equal(worker.showerVisit.phase, 'queue');
  assert.equal(worker.stains.poo, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 250 && worker.showerVisit?.phase !== 'washing'; i++) advance(s, 0.1);
  assert.equal(worker.showerVisit?.phase, 'washing');
  assert.equal(visitor.stains, undefined);
  assert.equal(sim.commandCrew(s, worker.id, 10, 360), true);
  assert.equal(worker.showerVisit, undefined);
  assert.equal(worker.stains.poo, true);
  for (let i = 0; i < 400 && (worker.stains || worker.showerVisit); i++) advance(s, 0.1);
  assert.equal(worker.stains, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('aliens randomly dine seated, can be Poo-tioned and use the shared shower', () => {
  const { s, manager } = setup();
  buyPotion(s);
  s.day = 2;
  s.minutes = 180;
  s.porkArrivalDay = 2;
  sim.step(s, 0, { noPeople: true });
  const alien = s.invasion.aliens[0];
  s.invasion.phase = 'roam';
  Object.assign(alien, { mode: 'wander', state: 'active', floor: 2, x: config.CANTEEN.x,
    alienMeal: { phase: 'waiting', nextDue: 0, timer: 0, x: config.CANTEEN.x } });
  for (let i = 0; i < 300 && alien.alienMeal.phase !== 'eating'; i++) advance(s, 0.1);
  assert.equal(alien.alienMeal.phase, 'eating');
  assert.ok(alien.alienMeal.timer >= 5 && alien.alienMeal.timer <= 20);
  for (let i = 0; i < 100 && (alien.canteenSeat?.seat == null || alien.x !== alien.canteenSeat.seat); i++) advance(s, 0.1);
  assert.equal(alien.x, alien.canteenSeat.seat);
  assert.ok(alien.alienMeal.timer > 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.equal(activate(s, manager, alien), true);
  assert.equal(alien.stains.poo, true);
  assert.equal(alien.pooPotionBurstT, config.TUNING.pooPotionBurstSeconds);
  assert.equal(alien.showerVisit.phase, 'travel');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 3000 && alien.showerVisit; i++) advance(s, 0.1);
  assert.equal(alien.showerVisit, undefined);
  assert.equal(alien.stains, undefined);
  assert.equal(s.showers[0].dirt.poo, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('canteen meal durations vary between 15 and 60 game minutes', () => {
  const durations = new Set();
  for (let seed = 1; seed <= 30; seed++) {
    const s = sim.createState(seed);
    s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
    const diner = sim.spawnPerson(s, 2, 8, 'regular');
    Object.assign(diner, { floor: 2, x: config.CANTEEN.x, state: 'walkOut' });
    assert.equal(sim.visitCanteen(s, diner), true);
    advance(s, 0.05);
    assert.equal(diner.dining.phase, 'eating');
    const minutes = diner.dining.timer * config.TUNING.gameMinutesPerSecond;
    assert.ok(minutes >= 15 && minutes <= 60, 'duration ' + minutes);
    durations.add(minutes);
  }
  assert.ok(durations.size > 1);
});

test('Santa eats on schedule and Poo-tion sends him to the WC without leaving', () => {
  const { s, manager } = setup();
  s.incidents = s.incidents.filter((inc) => inc.type !== 'blobfish');
  const santa = sim.addIncident(s, 'santa', 2, config.CANTEEN.x);
  buyPotion(s);
  advance(s, 0.05);
  santa.santaMeal.nextRandom = 100000;
  s.minutes = santa.santaMeal.nextDue - 0.3;
  advance(s, 0.05);
  assert.equal(santa.santaMeal.phase, 'waiting');
  advance(s, 0.1);
  for (let i = 0; i < 250 && santa.santaMeal.phase !== 'eating'; i++) advance(s, 0.1);
  assert.equal(santa.santaMeal.phase, 'eating');
  for (let i = 0; i < 100 && (santa.canteenSeat?.seat == null || santa.x !== santa.canteenSeat.seat); i++) advance(s, 0.1);
  assert.equal(santa.x, santa.canteenSeat.seat);
  const before = s.joyTotal;
  s.seed = seedForBurst(false);
  assert.equal(activate(s, manager, santa), true);
  assert.equal(s.joyTotal, before + 250);
  assert.equal(santa.pooPotion.phase, 'toilet');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 1000 && santa.pooPotion?.phase !== 'shake'; i++) advance(s, 0.1);
  assert.equal(santa.pooPotion.phase, 'shake');
  const saved = sim.deserialize(sim.serialize(s));
  advance(s, 3.05);
  advance(saved, 3.05);
  assert.equal(santa.pooPotion.phase, 'fall');
  assert.equal(s.joyTotal, before + 1250);
  assert.equal(sim.serialize(saved), sim.serialize(s));
  advance(s, 1.3);
  assert.equal(santa.pooPotion, undefined);
  assert.ok(s.incidents.includes(santa));
  assert.ok(santa.stains.poo);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Santa waits or chooses another WC rather than using a bin', () => {
  const { s, manager } = setup();
  s.incidents = s.incidents.filter((inc) => inc.type !== 'blobfish');
  const santa = sim.addIncident(s, 'santa', 2, config.CANTEEN.x);
  buyPotion(s);
  advance(s, 0.05);
  Object.assign(santa.santaMeal, { phase: 'eating', timer: 10 });
  seatActor(s, santa);
  for (const toilet of config.TOILETS) sim.addIncident(s, 'toiletjam', toilet.floor, toilet.x);
  assert.equal(activate(s, manager, santa), true);
  advance(s, 20);
  assert.equal(santa.pooPotion.phase, 'toilet');
  assert.ok(s.incidents.includes(santa));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Santa can take an extra random meal and preserves the decision across saves', () => {
  const { s } = setup();
  s.incidents = s.incidents.filter((inc) => inc.type !== 'blobfish');
  const santa = sim.addIncident(s, 'santa', 2, config.CANTEEN.x);
  advance(s, 0.05);
  let seed = 0;
  while (sim._rnd({ seed }) >= 0.15) seed++;
  Object.assign(santa.santaMeal, { seed, nextRandom: s.minutes + 0.1, nextDue: s.minutes + 180 });
  const saved = sim.deserialize(sim.serialize(s));
  advance(s, 0.1);
  advance(saved, 0.1);
  assert.notEqual(santa.santaMeal.phase, 'waiting');
  assert.equal(sim.serialize(saved), sim.serialize(s));
});
