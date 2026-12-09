const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config, locale } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function setup() {
  const s = sim.createState(99);
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  const worker = s.crew[0];
  Object.assign(worker, { state: 'idle', floor: -1, x: config.STAFF_STORE.x });
  return { s, worker };
}

function until(s, predicate, limit = 600) {
  for (let t = 0; t < limit && !predicate(); t++) advance(s, 1);
  assert.ok(predicate(), 'restocking route should complete');
}

test('dispensers start with one of every vending item, and depleted stock stays depleted across shifts', () => {
  const { s } = setup();
  for (const d of s.dispensers) for (const [key, item] of Object.entries(config.ITEMS)) {
    assert.equal(d.stock[key], item.cabinet ? 0 : 1);
  }
  s.dispensers[0].stock.coffee = 0;
  sim.nextDay(s);
  assert.equal(s.dispensers[0].stock.coffee, 0);
  assert.equal(s.dispensers[1].stock.coffee, 1);
});

test('single dispenser restocking collects supplies from B1 and fills only that machine without charging', () => {
  const { s, worker } = setup();
  const [first, second] = s.dispensers;
  first.stock.coffee = 0;
  first.stock.medkit = 0;
  second.stock.coffee = 0;
  worker.item = { type: 'coffee', uses: 1 };
  const action = sim.crewActions(s, worker.id, first.floor, first.x).find((a) => a.restockDispenser === 0);
  assert.ok(action);
  const money = s.money;
  assert.equal(sim.performAction(s, worker.id, action), true);
  assert.equal(worker.goal.floor, config.STAFF_STORE.floor);
  assert.equal(worker.goal.intent.stage, 'collect');
  assert.equal(first.stock.coffee, 0);
  until(s, () => !worker.goal);
  assert.equal(first.stock.coffee, 1);
  assert.equal(first.stock.medkit, 1);
  assert.equal(second.stock.coffee, 0);
  assert.equal(s.money, money);
  assert.equal(worker.item.type, 'coffee');
});

test('all-dispenser route checks each machine in order and continues after saving and loading', () => {
  const { s, worker } = setup();
  s.dispensers.forEach((d) => { d.stock.coffee = 0; });
  assert.ok(sim.restockDispensers(s, worker.id).ok);
  until(s, () => worker.goal?.intent?.stage === 'deliver' && worker.goal.intent.current >= 1);
  assert.equal(s.dispensers[0].stock.coffee, 1);
  assert.equal(s.dispensers[1].stock.coffee, 0);
  const loaded = sim.deserialize(sim.serialize(s));
  const loadedWorker = loaded.crew.find((c) => c.id === worker.id);
  advance(s, 2);
  advance(loaded, 2);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  until(loaded, () => !loadedWorker.goal);
  assert.ok(loaded.dispensers.every((d) => d.stock.coffee === 1));
});

test('new orders cancel restocking without teleporting or filling machines', () => {
  const { s, worker } = setup();
  s.dispensers[0].stock.coffee = 0;
  assert.ok(sim.restockDispensers(s, worker.id, 0).ok);
  advance(s, 0.1);
  assert.equal(worker.goal.intent.stage, 'deliver');
  assert.ok(sim.commandCrew(s, worker.id, -1, config.STAFF_STORE.x, null));
  until(s, () => !worker.goal);
  assert.equal(s.dispensers[0].stock.coffee, 0);
});

test('legacy dispenser stock is capped without refilling sold-out items or advancing the RNG', () => {
  const { s } = setup();
  const old = JSON.parse(sim.serialize(s));
  old.dispensers[0].stock.coffee = 3;
  old.dispensers[0].stock.food = 0;
  const restored = sim.deserialize(JSON.stringify(old));
  assert.equal(restored.dispensers[0].stock.coffee, 1);
  assert.equal(restored.dispensers[0].stock.food, 0);
  assert.equal(restored.seed, old.seed);
});

test('purchased stock stays sold out until staff arrive, without bypassing dispenser cooldown', () => {
  const { s, worker } = setup();
  const d = s.dispensers[0];
  Object.assign(worker, { floor: d.floor, x: d.x });
  assert.ok(sim.buyItem(s, worker.id, 0, 'coffee').ok);
  assert.equal(d.stock.coffee, 0);
  assert.ok(sim.restockDispensers(s, worker.id, 0).ok);
  until(s, () => !worker.goal);
  assert.equal(d.stock.coffee, 1);
  assert.equal(worker.item.type, 'coffee');
  worker.item = null;
  d.cooldown = 1;
  assert.equal(sim.buyItem(s, worker.id, 0, 'coffee').ok, false);
  d.cooldown = 0;
  assert.ok(sim.buyItem(s, worker.id, 0, 'coffee').ok);
  assert.equal(d.stock.coffee, 0);
});

test('restocking journeys pause across shifts and resume with the same destination', () => {
  const { s, worker } = setup();
  s.dispensers[0].stock.coffee = 0;
  assert.ok(sim.restockDispensers(s, worker.id, 0).ok);
  advance(s, 0.1);
  s.minutes = config.TUNING.shiftMinutes - 0.001;
  advance(s, 0.05);
  assert.equal(s.dayEnded, true);
  const before = JSON.stringify(worker.goal);
  sim.nextDay(s);
  assert.equal(JSON.stringify(worker.goal), before);
  until(s, () => !worker.goal);
  assert.equal(s.dispensers[0].stock.coffee, 1);
});

test('unavailable staff and invalid dispenser orders are rejected', () => {
  const { s, worker } = setup();
  assert.equal(sim.restockDispensers(s, worker.id, 100).ok, false);
  worker.state = 'down';
  worker.hp = 0;
  assert.equal(sim.restockDispensers(s, worker.id).ok, false);
  assert.equal(worker.goal, null);
});

test('restocking UI labels translate into Polish', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('RESTOCK ALL DISPENSERS'), 'UZUPEŁNIJ WSZYSTKIE AUTOMATY');
  assert.match(locale.t('Janusz checked and restocked the dispenser on floor 5.'), /Janusz.*uzupełnia automat.*5/);
  locale.setLanguage('en');
});
