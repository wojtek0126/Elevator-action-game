const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function hide(s, c) {
  Object.assign(c, { floor: config.STAFF_HIDEOUT_FLOOR, x: config.STAFF_HIDEOUT_X });
  assert.equal(sim.performAction(s, c.id, { intent: { type: 'hide' } }), true);
  advance(s, 0.05);
  assert.equal(c.state, 'hidden');
}

test('manager recall training releases all hidden staff for 20 stamina and survives saving', () => {
  const s = sim.createState(20);
  s.money = 10000;
  const [manager, a, b, other] = s.crew;
  hide(s, a);
  hide(s, b);
  assert.equal(sim.recallCrew(s, manager.id).ok, false);
  assert.equal(sim.buyUpgrade(s, 'recallCrew', a.id).ok, false);
  assert.equal(sim.buyUpgrade(s, 'recallCrew', manager.id).ok, true);
  assert.equal(sim.buyUpgrade(s, 'recallCrew', manager.id).ok, false);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.crew[0].recallCrew, true);
  manager.stamina = 19;
  assert.equal(sim.recallCrew(s, manager.id).ok, false);
  assert.equal(a.state, 'hidden');
  manager.stamina = 20;
  const oldState = other.state;
  assert.equal(sim.recallCrew(s, manager.id).ok, true);
  assert.equal(manager.stamina, 0);
  assert.equal(a.state, 'idle');
  assert.equal(b.state, 'idle');
  assert.equal(other.state, oldState);
  manager.stamina = 20;
  assert.equal(sim.recallCrew(s, manager.id).ok, false);
  assert.equal(manager.stamina, 20);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('recall requires an available trained manager and an active shift', () => {
  const s = sim.createState(21);
  s.money = 10000;
  const [manager, worker] = s.crew;
  hide(s, worker);
  assert.equal(sim.buyUpgrade(s, 'recallCrew', manager.id).ok, true);
  const stamina = manager.stamina;
  for (const prop of ['dayEnded', 'won', 'over']) {
    s[prop] = true;
    assert.equal(sim.recallCrew(s, manager.id).ok, false, prop);
    s[prop] = false;
  }
  manager.state = 'down';
  assert.equal(sim.recallCrew(s, manager.id).ok, false);
  assert.equal(worker.state, 'hidden');
  assert.equal(manager.stamina, stamina);
});

test('all staff stay hidden and unavailable past four hours until explicitly released', () => {
  const s = sim.createState(1);
  for (const c of s.crew) {
    Object.assign(c, { hp: 60, stamina: 70, item: { type: 'medkit', uses: 1 } });
    hide(s, c);
  }
  const before = s.crew.map((c) => ({ hp: c.hp, stamina: c.stamina }));
  advance(s, 100);
  s.crew.forEach((c, i) => {
    assert.equal(c.state, 'hidden');
    assert.equal(c.hp, before[i].hp);
    assert.equal(c.stamina, before[i].stamina);
    assert.equal(sim.commandCrew(s, c.id, 0, 200), false);
    assert.deepEqual(sim.crewActions(s, c.id, 1, config.STAFF_HIDEOUT_X), []);
    assert.equal(sim.performAction(s, c.id, { selfHeal: true }), false);
    assert.equal(sim.canHelp(c, { type: 'mess' }), false);
    assert.equal(c.item.type, 'medkit');
  });
  assert.equal(sim.performAction(s, s.crew[0].id, { resume: true }), true);
  assert.equal(s.crew[0].state, 'idle');
  assert.equal(sim.commandCrew(s, s.crew[0].id, 5, 320), true);
  assert.equal(sim.performAction(s, s.crew[0].id, { resume: true }), false);
  assert.ok(s.crew.slice(1).every((c) => c.state === 'hidden'));
});

test('moveCrewTo sends several staff to a spot and skips unavailable ones', () => {
  const s = sim.createState(1);
  const [a, b] = s.crew;
  b.state = 'dead';
  assert.equal(sim.moveCrewTo(s, a.id, 5, 300), true);
  assert.equal(a.goal.floor, 5);
  assert.equal(a.goal.x, 300);
  assert.equal(sim.moveCrewTo(s, b.id, 5, 300), false);
  assert.equal(sim.moveCrewTo(s, 'nobody', 5, 300), false);
});

test('crew walk to the hideout and release an abandoned maintenance reservation', () => {
  const s = sim.createState(2);
  const c = s.crew.find((person) => person.role === 'technician');
  const e = s.elevators[0];
  Object.assign(c, { floor: 1, x: 100, task: 'maint:' + e.id });
  Object.assign(e, { held: true, oos: true, autoReturn: 'maint' });
  assert.equal(sim.performAction(s, c.id, { intent: { type: 'hide' } }), true);
  assert.notEqual(c.state, 'hidden');
  assert.equal(c.x, 100);
  assert.equal(c.goal.floor, config.STAFF_HIDEOUT_FLOOR);
  assert.equal(e.oos, false);
  assert.equal(e.autoReturn, false);
  advance(s, 2);
  assert.equal(e.held, false);
  assert.equal(c.state, 'hidden');
  assert.equal(c.x, config.STAFF_HIDEOUT_X);
});

test('hidden staff are protected from accidents, ghosts, shadows and outside healing', () => {
  const s = sim.createState(3);
  const c = s.crew[0];
  c.hp = 50;
  hide(s, c);
  const hp = c.hp;
  const ghost = sim.addIncident(s, 'ghost', 1, c.x);
  sim.addIncident(s, 'shadow', 1, c.x);
  assert.equal(sim.staffAccident(s, c), false);
  const medic = s.crew.find((worker) => worker.role === 'medic');
  Object.assign(medic, { floor: 1, x: c.x + 5, item: { type: 'medkit', uses: 1 } });
  assert.equal(sim.applyItem(s, medic, { crew: c.id }), false);
  advance(s, 5);
  assert.equal(c.hp, hp);
  assert.equal(c.terrified, 0);
  assert.ok(!ghost.seenCrew.includes(c.id));
});

test('hideout upgrades unlock after levels 6 and 12 and restore stamina and health at their measured rates', () => {
  const s = sim.createState(4);
  s.money = 10000;
  const c = s.crew[0];
  Object.assign(c, { hp: 40, stamina: 40 });
  hide(s, c);
  const hp = c.hp;
  const stamina = c.stamina;
  s.day = 6;
  const money = s.money;
  assert.equal(sim.buyUpgrade(s, 'refreshments').ok, false);
  assert.equal(s.money, money);
  s.day = 7;
  const price = sim.improvementPrice(s, config.UPGRADES.refreshments.price);
  assert.equal(sim.buyUpgrade(s, 'refreshments').ok, true);
  assert.equal(s.money, money - price + 200);
  advance(s, 20);
  assert.ok(Math.abs(c.stamina - stamina - 10) < 1e-8);
  assert.equal(c.hp, hp);
  s.day = 12;
  assert.equal(sim.buyUpgrade(s, 'recovery').ok, false);
  s.day = 13;
  assert.equal(sim.buyUpgrade(s, 'recovery').ok, true);
  advance(s, 20);
  assert.ok(Math.abs(c.hp - hp - 6) < 1e-8);
  assert.ok(Math.abs(c.stamina - stamina - 20) < 1e-8);
  Object.assign(c, { hp: 99, stamina: 99 });
  advance(s, 20);
  assert.equal(c.hp, 100);
  assert.equal(c.stamina, 100);
});

test('hidden crew and recovery upgrades survive shifts and saves, and pause between shifts', () => {
  const s = sim.createState(5);
  s.day = 13;
  Object.assign(s.upgrades, { refreshments: true, recovery: true });
  const c = s.crew[0];
  Object.assign(c, { hp: 40, stamina: 40 });
  hide(s, c);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 20);
  advance(loaded, 20);
  assert.deepEqual(JSON.parse(sim.serialize(s)), JSON.parse(sim.serialize(loaded)));
  const before = { hp: c.hp, stamina: c.stamina };
  s.dayEnded = true;
  advance(s, 40);
  assert.deepEqual({ hp: c.hp, stamina: c.stamina }, before);
  sim.nextDay(s);
  assert.equal(c.state, 'hidden');
  assert.equal(c.floor, 1);
  advance(s, 20);
  assert.ok(c.hp > before.hp);
  const malformed = JSON.parse(sim.serialize(s));
  malformed.crew[0].floor = 0;
  assert.throws(() => sim.deserialize(JSON.stringify(malformed)), /Invalid or incompatible/);
});

test('improved hideout stacks its measured recovery with both existing hideout upgrades', () => {
  const s = sim.createState(6);
  s.day = 10;
  s.money = 10000;
  Object.assign(s.upgrades, { refreshments: true, recovery: true });
  const c = s.crew[0];
  Object.assign(c, { hp: 40, stamina: 40 });
  hide(s, c);
  const cost = sim.improvementPrice(s, config.UPGRADES.hideoutUpgrade.price);
  const before = s.money;
  assert.equal(sim.buyUpgrade(s, 'hideoutUpgrade').ok, true);
  assert.equal(s.money, before - cost + 200);
  assert.equal(s.achievements.unlocked['upgrade:hideoutUpgrade'], true);
  advance(s, 20);
  assert.ok(Math.abs(c.stamina - 60) < 0.02);
  assert.ok(Math.abs(c.hp - 52) < 0.1);
  Object.assign(c, { hp: 99, stamina: 99 });
  advance(s, 20);
  assert.equal(c.hp, 100);
  assert.equal(c.stamina, 100);
});
