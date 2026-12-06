const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim, config } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

test('staff lose stamina slowly and consume coffee and food once', () => {
  const s = sim.createState(42);
  const c = s.crew[0];
  advance(s, 20);
  assert.ok(Math.abs(c.stamina - 95) < 1e-8);
  Object.assign(c, { floor: 0, x: config.DISPENSER_X, state: 'idle', stamina: 30 });
  assert.equal(sim.buyItem(s, c.id, 0, 'coffee').ok, true);
  assert.ok(sim.crewActions(s, c.id, 0, c.x).some((a) => a.drink));
  assert.equal(sim.performAction(s, c.id, { drink: true }), true);
  assert.equal(c.stamina, 65);
  assert.equal(c.buff, 45);
  assert.equal(c.item, null);
  s.dispensers[0].cooldown = 0;
  assert.equal(sim.buyItem(s, c.id, 0, 'food').ok, true);
  assert.ok(sim.crewActions(s, c.id, 0, c.x).some((a) => a.eat));
  assert.equal(sim.performAction(s, c.id, { eat: true }), true);
  assert.equal(c.stamina, 100);
  assert.equal(c.item, null);
});

test('exhausted crew abandon work and walk to a staff-room door before sleeping', () => {
  const s = sim.createState(11);
  const c = s.crew.find((person) => person.role === 'technician');
  const cab = s.elevators[0];
  Object.assign(c, { floor: 5, x: sim.doorX(cab.idx), stamina: 0.001 });
  assert.equal(sim.performAction(s, c.id, { floor: 5, x: c.x, intent: { type: 'maint', elev: cab.id } }), true);
  assert.equal(cab.oos, true);
  advance(s, 0.05);
  assert.equal(c.exhausted, true);
  assert.equal(cab.oos, false);
  assert.equal(c.goal.floor, 1);
  assert.equal(c.goal.intent.type, 'sleep');
  assert.equal(sim.commandCrew(s, c.id, 8, 100, null), false);
  assert.deepEqual(sim.crewActions(s, c.id, 8, 100), []);
  assert.equal(sim.performAction(s, c.id, { phone: 'police' }), false);
  s.elevators.find((e) => e.service).broken = true;
  for (let i = 0; i < 2000 && c.state !== 'sleeping'; i++) advance(s, 0.05);
  assert.equal(c.state, 'sleeping');
  assert.equal(c.floor, 1);
  assert.ok(config.LEFT_DOORS.concat(config.RIGHT_DOORS).includes(c.x));
  assert.equal(c.sleepRemaining, 240);
  assert.equal(sim.canHelp(c, { type: 'malfunction' }), false);
});

test('sleep lasts four game hours, pauses between shifts, and survives save and load', () => {
  const s = sim.createState(12);
  const c = s.crew[0];
  const door = config.LEFT_DOORS.concat(config.RIGHT_DOORS)[c.id % 6];
  Object.assign(c, { floor: 1, x: door, stamina: 0.001 });
  advance(s, 0.05);
  assert.equal(c.state, 'sleeping');
  s.minutes = config.TUNING.shiftMinutes - 30;
  advance(s, 10);
  assert.equal(s.dayEnded, true);
  const remaining = c.sleepRemaining;
  advance(s, 20);
  assert.equal(c.sleepRemaining, remaining);
  const loaded = sim.deserialize(sim.serialize(s));
  sim.nextDay(s);
  sim.nextDay(loaded);
  advance(s, 69.95);
  advance(loaded, 69.95);
  assert.equal(c.state, 'sleeping');
  assert.deepEqual(JSON.parse(sim.serialize(loaded)), JSON.parse(sim.serialize(s)));
  advance(s, 0.05);
  assert.equal(c.state, 'idle');
  assert.equal(c.stamina, 100);
  assert.equal(c.exhausted, false);
});

test('exhaustion reroutes an employee already riding the service elevator', () => {
  const s = sim.createState(13);
  const c = s.crew[0];
  const lift = s.elevators.find((e) => e.service);
  Object.assign(c, { floor: 8, x: sim.doorX(lift.idx), state: 'riding', liftTarget: 12, stamina: 0.001 });
  Object.assign(lift, { pos: 8, phase: 'idle', stops: [12], riders: [c.id] });
  advance(s, 0.05);
  assert.equal(c.state, 'riding');
  assert.equal(c.liftTarget, 1);
  assert.ok(lift.riders.includes(c.id));
  for (let i = 0; i < 2500 && c.state !== 'sleeping'; i++) advance(s, 0.05);
  assert.equal(c.state, 'sleeping');
  assert.equal(c.floor, 1);
  assert.ok(!lift.riders.includes(c.id));
});

test('exhaustion on stairs survives saving and resumes the journey after treatment', () => {
  const s = sim.createState(17);
  const c = s.crew[0];
  Object.assign(c, { floor: 4, x: sim.STAIRS_CX, state: 'stairs', stairsT: 0, stamina: 0.001, goal: { floor: 9, x: 100, intent: null } });
  advance(s, 0.05);
  const loaded = sim.deserialize(sim.serialize(s));
  const restored = loaded.crew[0];
  assert.equal(restored.state, 'stairs');
  assert.equal(restored.goal.floor, 1);
  restored.hp = 0;
  advance(loaded, 0.05);
  assert.equal(restored.state, 'down');
  assert.equal(restored.exhausted, false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(loaded)));
  const injury = loaded.incidents.find((i) => i.crewVictim === restored.id);
  injury.severity = 'medium';
  const medic = loaded.crew.find((person) => person.role === 'medic');
  Object.assign(medic, { floor: injury.floor, x: injury.x, item: { type: 'medkit', uses: 1 } });
  assert.equal(sim.applyItem(loaded, medic, { inc: injury.id }), true);
  advance(loaded, 0.05);
  assert.equal(restored.exhausted, true);
  assert.equal(restored.goal.floor, 1);
});

test('staff floor is excluded from generated passenger trips', () => {
  assert.equal(config.FLOOR_TYPES[1], 'staff');
  for (let hour = 0; hour < 24; hour++) {
    const s = sim.createState(100 + hour);
    s.minutes = ((hour - config.TUNING.shiftStartHour + 24) % 24) * 60;
    s.spawnAcc = 100;
    sim.step(s, 0.05, { noIncidents: true });
    assert.ok(s.people.length > 0);
    assert.ok(s.people.every((p) => p.floor !== 1 && p.dest !== 1));
  }
  const s = sim.createState(99);
  s.elevators.forEach((e) => { if (!e.service) e.oos = true; });
  Object.assign(s.elevators[0], { oos: false, floors: [0, 1, 2] });
  Object.assign(s.elevators[1], { oos: false, floors: [1, 2, 3] });
  for (let i = 0; i < 50; i++) assert.equal(sim.planRoute(s, 0, 3).leg, 2);
});

test('legacy saves migrate stamina and food; malformed new fields are rejected', () => {
  const old = sim.createState(14);
  old.version = 1;
  old.crew.forEach((c) => { delete c.stamina; delete c.exhausted; delete c.sleepRemaining; });
  old.dispensers.forEach((d) => { delete d.stock.food; });
  const loaded = sim.deserialize(JSON.stringify(old));
  assert.ok(loaded.crew.every((c) => c.stamina === 100 && !c.exhausted && c.sleepRemaining === 0));
  assert.ok(loaded.dispensers.every((d) => d.stock.food === config.ITEMS.food.stock));
  for (const mutate of [
    (c) => { delete c.stamina; },
    (c) => { c.stamina = -1; },
    (c) => { c.exhausted = 'yes'; },
    (c) => { c.sleepRemaining = 20; },
    (c) => { c.state = 'sleeping'; },
  ]) {
    const s = sim.createState(14);
    mutate(s.crew[0]);
    assert.throws(() => sim.deserialize(JSON.stringify(s)), /Invalid or incompatible save file/);
  }
});
