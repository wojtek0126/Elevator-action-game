const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

test('automatic fire systems require sprinklers and activate once at the first non-server fire', () => {
  const s = sim.createState(2111);
  s.money = 100000;
  assert.equal(sim.buyUpgrade(s, 'autoFireSystems').ok, false);
  assert.ok(sim.buyUpgrade(s, 'fireSystems').ok);
  assert.ok(sim.buyUpgrade(s, 'autoFireSystems').ok);
  sim.addIncident(s, 'fire', 3, 320);
  advance(s, 0.1);
  assert.equal(s.sprinklerDay, 0);
  sim.addIncident(s, 'fire', 4, 320);
  advance(s, 0.1);
  assert.equal(s.sprinklerDay, s.day);
  assert.ok(s.incidents.some((inc) => inc.type === 'fire' && inc.floor === 3));
  assert.ok(!s.incidents.some((inc) => inc.type === 'fire' && inc.floor === 4));
  sim.addIncident(s, 'fire', 5, 320);
  advance(s, 0.1);
  assert.ok(s.incidents.some((inc) => inc.type === 'fire' && inc.floor === 5));
});

test('better dispensers extend capacity but do not grant free stock and preserve it in saves', () => {
  const s = sim.createState(2112);
  s.money = 100000;
  const d = s.dispensers[0];
  d.stock.coffee = 0;
  assert.ok(sim.buyUpgrade(s, 'betterDispensers').ok);
  assert.equal(d.stock.coffee, 0);
  assert.equal(d.stock.food, 1);
  sim.restock(s);
  assert.equal(d.stock.coffee, 2);
  assert.equal(d.stock.extinguisher, 0);
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.dispensers[0].stock.coffee, 2);
  assert.equal(C.ITEMS.coffee.stock, 1);
});

test('passive stamina restoration works for available staff and cannot undo trapped-cabin damage', () => {
  const s = sim.createState(2113);
  s.money = 100000;
  s.crew.forEach((c) => { c.state = 'hidden'; c.stamina = 50; });
  assert.ok(sim.buyUpgrade(s, 'passiveStamina').ok);
  advance(s, 10);
  const expected = 50 + 5 * 10 * C.TUNING.gameMinutesPerSecond / 60;
  assert.ok(Math.abs(s.crew[0].stamina - expected) < 1e-6);
  const trapped = s.crew[1];
  Object.assign(trapped, { state: 'riding', liftId: 'S', stamina: 50 });
  const lift = s.elevators.find((e) => e.id === 'S');
  lift.broken = true;
  lift.riders.push(trapped.id);
  advance(s, 1);
  assert.ok(trapped.stamina <= 49.01);
});

test('coffee machines restore stamina, enforce cooldown and resume repair after saving', () => {
  const s = sim.createState(2114);
  const c = s.crew[0];
  const machine = s.coffeeMachines[0];
  Object.assign(c, { state: 'idle', floor: machine.floor, x: machine.x, stamina: 30 });
  const action = sim.crewActions(s, c.id, machine.floor, machine.x).find((a) => a.intent?.type === 'coffeeMachine');
  assert.ok(action);
  assert.ok(sim.performAction(s, c.id, action));
  advance(s, 0.1);
  assert.ok(c.stamina >= 49);
  assert.ok(machine.cooldown > 9);
  assert.equal(sim.crewActions(s, c.id, machine.floor, machine.x).find((a) => a.intent?.type === 'coffeeMachine').useful, false);

  machine.broken = true;
  machine.service = { phase: 'arriving', progress: 5 };
  const loaded = sim.deserialize(sim.serialize(s));
  advance(loaded, 21);
  assert.equal(loaded.coffeeMachines[0].broken, false);
  assert.equal(loaded.coffeeMachines[0].service, null);
  const old = JSON.parse(sim.serialize(s));
  delete old.coffeeMachines;
  assert.equal(sim.deserialize(JSON.stringify(old)).coffeeMachines.length, 4);
});

test('SUPER charger builds the meter even after cooldown and love events also charge it', () => {
  const s = sim.createState(2115);
  s.money = 100000;
  assert.ok(sim.buyUpgrade(s, 'superCharger').ok);
  advance(s, 25);
  assert.ok(s.superBar > 25);
  const before = s.superBar;
  assert.ok(sim.spawnLovers(s));
  assert.equal(s.superBar, before + 10);
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.superBar, s.superBar);
});

test('SUPER replenishes staff and expires after 60 simulation seconds, surviving saves', () => {
  const s = sim.createState(2116);
  s.crew.forEach((c) => { Object.assign(c, { stamina: 10, state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }); });
  sim.superEvent(s, 'investor');
  assert.equal(s.superBoostT, 60);
  assert.ok(s.crew.every((c) => c.stamina === sim.crewMax(c)));
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.superBoostT, 60);
  advance(loaded, 30);
  assert.ok(Math.abs(loaded.superBoostT - 30) < 1e-6);
  advance(loaded, 30.1);
  assert.equal(loaded.superBoostT, 0);
});

test('rapid consecutive SHP drains SUPER faster than isolated SHP', () => {
  const s = sim.createState(2117);
  s.superBar = 80;
  sim.shitHappens(s, 10, 'first');
  assert.equal(s.superBar, 75);
  sim.shitHappens(s, 10, 'second');
  assert.equal(s.superBar, 65);
  advance(s, 5.1);
  sim.shitHappens(s, 10, 'later');
  assert.equal(s.superBar, 60);
});
