const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');

const { sim, config: C } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });
const until = (s, predicate, limit = 100) => {
  for (let t = 0; t < limit && !predicate(); t += 0.1) advance(s, 0.1);
  assert.ok(predicate(), 'condition did not occur');
};

test('showers are purchased separately and built like extra toilets', () => {
  let s = sim.createState(92);
  s.money = 100000;
  assert.equal(sim.buyUpgrade(s, 'shower10').ok, true);
  assert.equal(s.construction.type, 'shower');
  assert.deepEqual(s.showers, []);
  const money = s.money;
  assert.equal(sim.buyUpgrade(s, 'shower11').ok, false);
  assert.equal(s.money, money);
  advance(s, C.CONSTRUCTION.arrival + C.CONSTRUCTION.setup + 3);
  s = sim.deserialize(sim.serialize(s));
  assert.equal(s.showers.length, 0);
  advance(s, C.CONSTRUCTION.work);
  assert.deepEqual(s.showers, [{ floor: 10, dirt: {} }]);
  assert.equal(sim.buyUpgrade(s, 'shower10').ok, false);
  assert.equal(sim.buyUpgrade(s, 'shower11').ok, true);
  advance(s, C.CONSTRUCTION.arrival + C.CONSTRUCTION.setup + C.CONSTRUCTION.work + 0.1);
  for (const floor of C.SHOWER.floors.slice(2)) {
    assert.equal(sim.buyUpgrade(s, 'shower' + floor).ok, true);
    advance(s, C.CONSTRUCTION.arrival + C.CONSTRUCTION.setup + C.CONSTRUCTION.work + 0.1);
    if (s.dayEnded) {
      sim.nextDay(s);
      advance(s, C.CONSTRUCTION.arrival + C.CONSTRUCTION.setup + C.CONSTRUCTION.work + 0.1);
    }
  }
  assert.deepEqual(s.showers.map((shower) => shower.floor), [10, 11, 12, 14, 15, 23, 24, 25]);
  assert.equal(sim.buyUpgrade(s, 'shower13').ok, false);
  assert.deepEqual(sim.deserialize(sim.serialize(s)).showers, s.showers);
});

test('soiled visitors wait in order for the shower, retain stains and dirty the door', () => {
  const oldChance = C.SHOWER.jamChance;
  C.SHOWER.jamChance = 0;
  try {
    const s = sim.createState(93);
    s.upgrades.shower10 = true;
    s.showers.push({ floor: 10, dirt: {} });
    const visitors = Array.from({ length: 2 }, (_, index) => {
      const p = sim.spawnPerson(s, 10, 8, 'regular');
      Object.assign(p, { floor: 10, x: C.SHOWER.x - 25 - index * 10, state: 'walkOut',
        stains: index ? { poo: true, vomit: true } : { poo: true, pee: true } });
      return p;
    });
    until(s, () => visitors[0].dining?.phase === 'showering');
    until(s, () => visitors[1].dining?.phase === 'showerQueue');
    const mood = visitors[1].mood;
    advance(s, 1);
    assert.ok(visitors[1].stains.poo);
    assert.ok(visitors[1].mood < mood);
    const saved = sim.deserialize(sim.serialize(s));
    assert.equal(saved.people.find((p) => p.id === visitors[1].id).dining.phase, 'showerQueue');
    until(s, () => visitors[0].dining === null);
    assert.equal(visitors[0].stains, undefined);
    assert.deepEqual(s.showers[0].dirt, { poo: true, pee: true });
    until(s, () => visitors[1].dining === null);
    assert.equal(visitors[1].stains, undefined);
    assert.deepEqual(s.showers[0].dirt, { poo: true, pee: true, vomit: true });
    const messes = s.incidents.filter((inc) => inc.kind === 'dirty shower');
    assert.equal(messes.length, 1);
    const janitor = s.crew.find((c) => c.role === 'janitor');
    Object.assign(janitor, { state: 'idle', floor: 10, x: C.SHOWER.x });
    const action = sim.crewActions(s, janitor.id, 10, C.SHOWER.x).find((item) => item.intent?.id === messes[0].id);
    assert.ok(action);
    assert.equal(sim.performAction(s, janitor.id, action), true);
    until(s, () => !s.incidents.includes(messes[0]), 30);
    assert.deepEqual(s.showers[0].dirt, {});
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  } finally {
    C.SHOWER.jamChance = oldChance;
  }
});

test('a stuck shower makes visitors wait until a technician repairs it', () => {
  const s = sim.createState(94);
  s.upgrades.shower10 = true;
  s.showers.push({ floor: 10, dirt: {} });
  const jam = sim.addIncident(s, 'showerjam', 10, C.SHOWER.x);
  const p = sim.spawnPerson(s, 10, 8, 'regular');
  Object.assign(p, { floor: 10, x: 395, state: 'walkOut', stains: { poo: true } });
  until(s, () => p.dining?.phase === 'showerQueue');
  advance(s, 2);
  assert.equal(p.dining.phase, 'showerQueue');
  const tech = s.crew.find((c) => c.role === 'technician');
  Object.assign(tech, { state: 'idle', floor: 10, x: C.SHOWER.x });
  const action = sim.crewActions(s, tech.id, 10, C.SHOWER.x).find((item) => item.intent?.id === jam.id);
  assert.ok(action);
  assert.equal(sim.performAction(s, tech.id, action), true);
  until(s, () => !s.incidents.includes(jam), 15);
  until(s, () => p.dining?.phase === 'showering');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('an interrupted shower occupant releases the cabin for the next person', () => {
  const s = sim.createState(96);
  s.upgrades.shower10 = true;
  s.showers.push({ floor: 10, dirt: {} });
  const visitors = Array.from({ length: 2 }, (_, index) => {
    const p = sim.spawnPerson(s, 10, 8, 'regular');
    Object.assign(p, { floor: 10, x: C.SHOWER.x - 25 - index * 10, state: 'walkOut', stains: { poo: true } });
    return p;
  });
  until(s, () => visitors[0].dining?.phase === 'showering');
  until(s, () => visitors[1].dining?.phase === 'showerQueue');
  visitors[0].state = 'injured';
  const injury = sim.addIncident(s, 'injury', 10, visitors[0].x,
    { severity: 'medium', personVictim: visitors[0].id, victim: visitors[0].name });
  visitors[0].injury = injury.id;
  until(s, () => visitors[1].dining?.phase === 'showering');
  assert.equal(visitors[0].dining.phase, 'shower');
  assert.equal(visitors[0].stains.poo, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('crew can order a recovery shower for health and stamina with a 60-second cooldown', () => {
  const s = sim.createState(97);
  s.upgrades.shower10 = true;
  s.showers.push({ floor: 10, dirt: {} });
  const worker = s.crew.find((c) => c.role === 'janitor');
  Object.assign(worker, { state: 'idle', floor: 10, x: C.SHOWER.x, goal: null,
    hp: 50, stamina: 20, stains: undefined });
  const action = sim.crewActions(s, worker.id, worker.floor, worker.x)
    .find((item) => item.intent?.type === 'staffShower');
  assert.ok(action);
  assert.equal(sim.performAction(s, worker.id, action), true);
  assert.equal(worker.showerCooldownT, C.TUNING.staffShowerCooldown);
  assert.equal(sim.performAction(s, worker.id, action), false);
  until(s, () => !worker.showerVisit, 80);
  assert.ok(worker.hp >= 65 && worker.hp < 66);
  assert.ok(worker.stamina >= 49 && worker.stamina <= 50);
  assert.ok(worker.showerCooldownT > 0 && worker.showerCooldownT < C.TUNING.staffShowerCooldown);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('a Poo-tioned bum eats, visits a shower and brings roaches', () => {
  const s = sim.createState(95);
  s.money = 100000;
  s.upgrades.shower10 = true;
  s.showers.push({ floor: 10, dirt: {} });
  assert.equal(sim.buyUpgrade(s, 'canteenConnection').ok, true);
  assert.equal(sim.buyUpgrade(s, 'pooPotion').ok, true);
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 2, x: C.CANTEEN.x });
  const bum = sim.addIncident(s, 'bum', 2, C.CANTEEN.x, { hopT: 6 });
  until(s, () => bum.bumShower?.phase === 'eating' && bum.canteenSeat?.seat != null && bum.x === bum.canteenSeat.seat);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const action = sim.crewActions(s, manager.id, 2, bum.x)
    .find((item) => item.intent?.type === 'pooPotion' && item.intent.id === bum.id);
  assert.ok(action);
  assert.equal(sim.performAction(s, manager.id, action), true);
  assert.equal(bum.bumShower.pooed, true);
  assert.ok(bum.stains.poo);
  until(s, () => bum.bumShower.phase === 'washing', 200);
  assert.ok(s.incidents.some((inc) => inc.type === 'roaches' && inc.floor === 10 && inc.x === C.SHOWER.x));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  until(s, () => bum.bumShower.phase === 'done');
  assert.equal(s.showers[0].dirt.poo, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});
