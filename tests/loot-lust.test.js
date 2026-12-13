const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

function setup() {
  const s = sim.createState(44);
  s.money = 10000;
  s.crew.slice(1).forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  const manager = s.crew[0];
  Object.assign(manager, { state: 'idle', floor: 4, x: 200, goal: null, task: null });
  s.furniture.filter((item) => item.kind === 'present').forEach((item) => { item.stolen = true; });
  return { s, manager };
}

test('Loot Lust is cheap manager-only training, persists, and does not duplicate purchases', () => {
  const { s, manager } = setup();
  assert.equal(sim.buyUpgrade(s, 'lootLust', s.crew[1].id).ok, false);
  const money = s.money;
  assert.equal(sim.buyUpgrade(s, 'lootLust', manager.id).ok, true);
  assert.equal(s.money, money - sim.improvementPrice(s, config.UPGRADES.lootLust.price) + 200);
  assert.equal(s.achievements.unlocked['upgrade:lootLust'], true);
  assert.equal(sim.buyUpgrade(s, 'lootLust', manager.id).ok, false);
  assert.equal(sim.deserialize(sim.serialize(s)).crew[0].lootLust, true);
});

test('a trained idle manager collects nearby tips and presents without overriding manual orders', () => {
  const { s, manager } = setup();
  const tip = { id: s.nextId++, floor: 4, x: 245, money: 20, age: 0 };
  const gift = { id: s.nextId++, floor: 4, x: 300, money: 40 };
  s.cashTips.push(tip);
  s.reindeerGifts.push(gift);
  advance(s, 0.05);
  assert.equal(manager.goal, null);
  assert.equal(sim.buyUpgrade(s, 'lootLust', manager.id).ok, true);
  assert.equal(sim.commandCrew(s, manager.id, 4, 150), true);
  advance(s, 0.05);
  assert.equal(manager.goal.x, 150);
  advance(s, 10);
  assert.equal(s.cashTips.length, 0);
  assert.equal(s.reindeerGifts.length, 0);
});

test('Loot Lust ignores an expired tip and seeks an unopened tree present', () => {
  const { s, manager } = setup();
  const gift = s.furniture.find((item) => item.kind === 'present' && item.floor === 2);
  gift.stolen = false;
  s.cashTips.push({ id: s.nextId++, floor: 4, x: 220, money: 20, age: config.TUNING.tipSeconds - 0.01 });
  assert.equal(sim.buyUpgrade(s, 'lootLust', manager.id).ok, true);
  advance(s, 0.05);
  assert.equal(s.cashTips.length, 0);
  assert.equal(manager.goal.intent.type, 'openTreeGift');
});

test('Loot Lust collects celebrity bags and keeps its automatic order after saving', () => {
  const { s, manager } = setup();
  const bag = { id: s.nextId++, floor: 4, x: 240, age: 0 };
  s.celebrityBags.push(bag);
  assert.equal(sim.buyUpgrade(s, 'lootLust', manager.id).ok, true);
  advance(s, 0.05);
  assert.equal(manager.goal.intent.type, 'collectCelebrityBag');
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 4);
  advance(loaded, 4);
  assert.equal(s.celebrityBags.length, 0);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

test('Loot Lust abandons vanished loot but respects awaiting orders', () => {
  const { s, manager } = setup();
  const tip = { id: s.nextId++, floor: 4, x: 300, money: 20, age: 0 };
  s.cashTips.push(tip);
  assert.equal(sim.buyUpgrade(s, 'lootLust', manager.id).ok, true);
  manager.awaitingOrders = true;
  advance(s, 0.05);
  assert.equal(manager.goal, null);
  manager.awaitingOrders = false;
  advance(s, 0.05);
  assert.equal(manager.goal.intent.type, 'collectTip');
  s.cashTips.splice(0, 1);
  advance(s, 0.05);
  assert.equal(manager.goal, null);
});

test('new manual orders interrupt looting and automatic recovery takes priority', () => {
  const { s, manager } = setup();
  s.cashTips.push({ id: s.nextId++, floor: 4, x: 300, money: 20, age: 0 });
  assert.equal(sim.buyUpgrade(s, 'lootLust', manager.id).ok, true);
  advance(s, 0.05);
  assert.equal(manager.goal.intent.type, 'collectTip');
  assert.equal(sim.commandCrew(s, manager.id, 4, 150), true);
  advance(s, 0.05);
  assert.equal(manager.goal.x, 150);
  s.upgrades.autoRecovery = true;
  manager.stamina = 20;
  advance(s, 0.05);
  assert.ok(manager.autoRecovery);
  assert.notEqual(manager.goal?.intent?.type, 'collectTip');
});

test('Loot Lust can be switched off and on without affecting manual collection or training', () => {
  const { s, manager } = setup();
  const tip = { id: s.nextId++, floor: 4, x: 300, money: 20, age: 0 };
  s.cashTips.push(tip);
  assert.equal(sim.setLootLust(s, manager.id, true).ok, false);
  assert.equal(sim.buyUpgrade(s, 'lootLust', manager.id).ok, true);
  advance(s, 0.05);
  assert.equal(manager.goal.intent.lootLust, true);
  assert.equal(sim.setLootLust(s, manager.id, false).ok, true);
  assert.equal(manager.goal, null);
  assert.equal(manager.lootLust, true);
  advance(s, 1);
  assert.equal(manager.goal, null);
  assert.equal(sim.performAction(s, manager.id, { intent: { type: 'collectTip', id: tip.id } }), true);
  assert.equal(sim.setLootLust(s, manager.id, true).ok, true);
  assert.equal(sim.setLootLust(s, manager.id, false).ok, true);
  assert.equal(manager.goal.intent.type, 'collectTip');
  advance(s, 5);
  assert.equal(s.cashTips.length, 0);
  s.cashTips.push({ id: s.nextId++, floor: 4, x: 350, money: 20, age: 0 });
  assert.equal(sim.setLootLust(s, manager.id, true).ok, true);
  advance(s, 0.05);
  assert.equal(manager.goal.intent.lootLust, true);
});

test('Loot Lust setting persists, migrates old saves as enabled and rejects invalid values', () => {
  const { s, manager } = setup();
  sim.buyUpgrade(s, 'lootLust', manager.id);
  assert.equal(sim.setLootLust(s, manager.id, false).ok, true);
  const saved = JSON.parse(sim.serialize(s));
  assert.equal(sim.deserialize(JSON.stringify(saved)).crew[0].lootLustOn, false);
  delete saved.crew[0].lootLustOn;
  const old = sim.deserialize(JSON.stringify(saved));
  old.cashTips.push({ id: old.nextId++, floor: 4, x: 300, money: 20, age: 0 });
  advance(old, 0.05);
  assert.equal(old.crew[0].goal.intent.type, 'collectTip');
  saved.crew[0].lootLustOn = 'yes';
  assert.throws(() => sim.deserialize(JSON.stringify(saved)), /Invalid/);
});

test('disabling Loot Lust cancels automatic work queued for recovery, not recovery itself', () => {
  const { s, manager } = setup();
  s.cashTips.push({ id: s.nextId++, floor: 4, x: 300, money: 20, age: 0 });
  sim.buyUpgrade(s, 'lootLust', manager.id);
  advance(s, 0.05);
  s.upgrades.autoRecovery = true;
  manager.stamina = 20;
  advance(s, 0.05);
  assert.equal(manager.autoRecovery.resume.intent.lootLust, true);
  const recovery = manager.autoRecovery;
  assert.equal(sim.setLootLust(s, manager.id, false).ok, true);
  assert.equal(manager.autoRecovery, recovery);
  assert.equal(recovery.resume, null);
});

test('loot resumed after recovery remains an automatic order that can be stopped', () => {
  const { s, manager } = setup();
  s.cashTips.push({ id: s.nextId++, floor: 4, x: 300, money: 20, age: 0 });
  sim.buyUpgrade(s, 'lootLust', manager.id);
  advance(s, 0.05);
  s.upgrades.autoRecovery = true;
  manager.stamina = 20;
  advance(s, 0.05);
  const seat = config.REST_CHAIRS[0];
  manager.autoRecovery.stage = 'chair';
  Object.assign(manager, { state: 'seated', floor: seat.floor, x: seat.x, seat, goal: null, stamina: 90 });
  advance(s, 0.05);
  assert.equal(manager.goal.intent.lootLust, true);
  assert.equal(sim.setLootLust(s, manager.id, false).ok, true);
  assert.equal(manager.goal, null);
});

test('turning off Loot Lust while on stairs ends travel at the next floor', () => {
  const { s, manager } = setup();
  sim.buyUpgrade(s, 'lootLust', manager.id);
  s.cashTips.push({ id: s.nextId++, floor: 8, x: 250, money: 20, age: 0 });
  advance(s, 0.05);
  Object.assign(manager, { state: 'stairs', x: config.STAIRS_X + 8, stairsT: 0 });
  const floor = manager.floor;
  assert.equal(sim.setLootLust(s, manager.id, false).ok, true);
  assert.equal(manager.goal.intent.type, 'finishTransit');
  advance(s, config.TUNING.stairsSecondsPerFloor + 1);
  assert.equal(manager.floor, floor + 1);
  assert.equal(s.cashTips.length, 1);
});

test('turning off Loot Lust while riding finishes the lift journey without collecting', () => {
  const { s, manager } = setup();
  sim.buyUpgrade(s, 'lootLust', manager.id);
  s.cashTips.push({ id: s.nextId++, floor: 8, x: 250, money: 20, age: 0 });
  for (let i = 0; i < 300 && manager.state !== 'riding'; i++) advance(s, 0.05);
  assert.equal(manager.state, 'riding');
  assert.equal(sim.setLootLust(s, manager.id, false).ok, true);
  assert.equal(manager.state, 'riding');
  assert.equal(manager.goal.intent, null);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  advance(s, 10);
  assert.notEqual(manager.state, 'riding');
  assert.equal(s.cashTips.length, 1);
});
