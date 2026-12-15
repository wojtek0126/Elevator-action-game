const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;

const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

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
  return { s, manager, harasser };
}

test('Poo-tion requires a completed shower, not just a purchased project', () => {
  const { s, manager, harasser } = setup();
  s.showers = [];
  delete s.upgrades.shower10;
  assert.equal(sim.buyUpgrade(s, 'canteenConnection').ok, true);
  assert.equal(sim.crewActions(s, manager.id, 2, config.CANTEEN.x)
    .some((action) => action.intent?.type === 'pooPotion'), false);
  assert.equal(sim.performAction(s, manager.id, { intent: { type: 'pooPotion', id: harasser.id } }), false);
  assert.equal(sim.buyUpgrade(s, 'shower10').ok, true);
  assert.equal(sim.crewActions(s, manager.id, 2, config.CANTEEN.x)
    .some((action) => action.intent?.type === 'pooPotion'), false);
  advance(s, config.CONSTRUCTION.arrival + config.CONSTRUCTION.setup + config.CONSTRUCTION.work + 0.2);
  harasser.routine = 'eating';
  harasser.routineT = 12;
  assert.equal(sim.crewActions(s, manager.id, harasser.floor, harasser.x)
    .some((action) => action.intent?.type === 'pooPotion'), true);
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

test('Canteen Connection unlocks Poo-tion only for an eating harasser and preserves its route', () => {
  for (const type of ['blobfish', 'dick', 'porkhead']) {
    const { s, manager, harasser } = setup(type);
    assert.equal(sim.crewActions(s, manager.id, 2, config.CANTEEN.x)
      .some((action) => action.intent?.type === 'pooPotion'), false);
    assert.equal(sim.buyUpgrade(s, 'canteenConnection').ok, true);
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
    assert.equal(harasser.routine, 'done');
    const restored = sim.deserialize(sim.serialize(s));
    assert.deepEqual(restored.incidents.find((item) => item.id === harasser.id).pooPotion, harasser.pooPotion);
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
  assert.equal(sim.buyUpgrade(s, 'canteenConnection').ok, true);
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
  assert.equal(sim.buyUpgrade(s, 'canteenConnection').ok, true);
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
  assert.equal(sim.buyUpgrade(s, 'canteenConnection').ok, true);
  const p = sim.spawnPerson(s, 2, 8, 'regular');
  Object.assign(p, { floor: 2, x: config.CANTEEN.x, state: 'walkOut' });
  assert.equal(sim.visitCanteen(s, p), true);
  assert.equal(sim.crewActions(s, manager.id, 2, p.x)
    .some((action) => action.intent?.type === 'pooPotion' && action.intent.id === p.id), false);
  advance(s, 0.1);
  assert.equal(p.dining.phase, 'eating');
  const before = s.joyTotal;
  assert.equal(activate(s, manager, p), true);
  assert.equal(s.joyTotal, before + 250);
  assert.equal(p.stains.poo, true);
  assert.equal(p.dining.phase, 'shower');
  assert.equal(p.dining.shower, 10);
  assert.equal(p.dining.returnDest, 8);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.equal(sim.crewActions(s, manager.id, 2, p.x)
    .some((action) => action.intent?.type === 'pooPotion' && action.intent.id === p.id), false);
});

test('Santa eats on schedule and Poo-tion sends him to the WC without leaving', () => {
  const { s, manager } = setup();
  s.incidents = s.incidents.filter((inc) => inc.type !== 'blobfish');
  const santa = sim.addIncident(s, 'santa', 2, config.CANTEEN.x);
  assert.equal(sim.buyUpgrade(s, 'canteenConnection').ok, true);
  advance(s, 0.05);
  santa.santaMeal.nextRandom = 100000;
  s.minutes = santa.santaMeal.nextDue - 0.3;
  advance(s, 0.05);
  assert.equal(santa.santaMeal.phase, 'waiting');
  advance(s, 0.1);
  for (let i = 0; i < 250 && santa.santaMeal.phase !== 'eating'; i++) advance(s, 0.1);
  assert.equal(santa.santaMeal.phase, 'eating');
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
  assert.equal(sim.buyUpgrade(s, 'canteenConnection').ok, true);
  advance(s, 0.05);
  Object.assign(santa.santaMeal, { phase: 'eating', timer: 10 });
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
