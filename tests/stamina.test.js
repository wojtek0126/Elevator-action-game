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
  assert.ok(s.crew.every((worker) => Math.abs(worker.stamina - 95) < 1e-8));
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
  assert.equal(c.goal.floor, config.STAFF_QUARTERS_FLOOR);
  assert.equal(c.goal.x, config.STAFF_QUARTERS_X);
  assert.equal(c.goal.intent.type, 'sleep');
  assert.equal(sim.commandCrew(s, c.id, 8, 100, null), false);
  assert.deepEqual(sim.crewActions(s, c.id, 8, 100), []);
  assert.equal(sim.performAction(s, c.id, { phone: 'police' }), false);
  s.elevators.find((e) => e.service).broken = true;
  for (let i = 0; i < 2000 && c.state !== 'sleeping'; i++) advance(s, 0.05);
  assert.equal(c.state, 'sleeping');
  assert.equal(c.floor, config.STAFF_QUARTERS_FLOOR);
  assert.equal(c.x, config.STAFF_QUARTERS_X);
  assert.equal(c.sleepRemaining, 240);
  assert.equal(sim.canHelp(c, { type: 'malfunction' }), false);
});

test('sleep lasts four game hours, pauses between shifts, and survives save and load', () => {
  const s = sim.createState(12);
  const c = s.crew[0];
  Object.assign(c, { floor: config.STAFF_QUARTERS_FLOOR, x: config.STAFF_QUARTERS_X, stamina: 0.001 });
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

test('staff may voluntarily rest at any stamina level with the same recovery rate as exhaustion', () => {
  for (const stamina of [50, 100]) {
    const s = sim.createState(44);
    const c = s.crew[0];
    Object.assign(c, { floor: 0, x: config.STAFF_QUARTERS_X, stamina });
    const action = sim.crewActions(s, c.id, 0, config.STAFF_QUARTERS_X).find((option) => option.intent && option.intent.type === 'sleep');
    assert.ok(action);
    assert.equal(sim.performAction(s, c.id, action), true);
    advance(s, 0.05);
    assert.equal(c.state, 'sleeping');
    const start = c.stamina;
    assert.equal(c.sleepRemaining, 240);
    assert.equal(sim.commandCrew(s, c.id, 4, 100, null), false);
    assert.equal(sim.performAction(s, c.id, { phone: 'police' }), false);
    assert.deepEqual(sim.crewActions(s, c.id, 0, config.STAFF_QUARTERS_X), []);
    advance(s, 20);
    assert.ok(Math.abs(c.stamina - Math.min(100, start + 25)) < 1e-8);
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, 59.95);
    advance(loaded, 59.95);
    assert.equal(c.state, 'sleeping');
    assert.deepEqual(JSON.parse(sim.serialize(s)), JSON.parse(sim.serialize(loaded)));
    advance(s, 0.05);
    assert.equal(c.state, 'idle');
    assert.equal(c.stamina, 100);
    assert.equal(c.exhausted, false);
  }
});

test('rest room equipment accelerates sleeping and restores health at the advertised rates', () => {
  const s = sim.createState(46);
  s.day = 8;
  s.money = 10000;
  const c = s.crew[0];
  Object.assign(c, { floor: 0, x: config.STAFF_QUARTERS_X, hp: 40, stamina: 40 });
  const cost = sim.improvementPrice(s, config.UPGRADES.restEquipment.price);
  const before = s.money;
  assert.equal(sim.buyUpgrade(s, 'restEquipment').ok, true);
  assert.equal(s.money, before - cost + 200);
  assert.equal(s.achievements.unlocked['upgrade:restEquipment'], true);
  const action = sim.crewActions(s, c.id, 0, config.STAFF_QUARTERS_X)
    .find((option) => option.intent?.type === 'sleep');
  assert.ok(action);
  assert.equal(sim.performAction(s, c.id, action), true);
  advance(s, 0.05);
  assert.equal(c.state, 'sleeping');
  advance(s, 20);
  assert.ok(Math.abs(c.sleepRemaining - 150) < 0.02);
  assert.ok(Math.abs(c.stamina - 77.5) < 0.02);
  assert.ok(Math.abs(c.hp - 52) < 0.1);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 4);
  advance(loaded, 4);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

test('automatic recovery buys coffee, keeps carried equipment, rests to 75% and resumes an order after saving', () => {
  const s = sim.createState(47);
  s.day = 2;
  s.money = 10000;
  assert.equal(sim.buyUpgrade(s, 'autoRecovery').ok, true);
  const c = s.crew[0];
  Object.assign(c, { floor: 0, x: config.DISPENSER_X, stamina: 24, item: { type: 'mop', uses: 1 } });
  assert.equal(sim.commandCrew(s, c.id, 0, 250, null), true);
  advance(s, 0.1);
  assert.ok(c.autoRecovery);
  const loaded = sim.deserialize(sim.serialize(s));
  for (let i = 0; i < 2500 && loaded.crew[0].autoRecovery; i++) advance(loaded, 0.05);
  const restored = loaded.crew[0];
  assert.equal(restored.autoRecovery, undefined);
  assert.ok(restored.stamina >= sim.crewMax(restored) * 0.75 - 0.1);
  assert.deepEqual(restored.item, { type: 'mop', uses: 1 });
  assert.equal(restored.goal?.x, 250);
});

test('each Inspiration tier is independently usable once per shift and persists', () => {
  const s = sim.createState(48);
  s.day = 21;
  s.money = 100000;
  for (let tier = 1; tier <= 4; tier++) assert.equal(sim.buyUpgrade(s, 'inspiration' + tier).ok, true);
  const c = s.crew[0];
  Object.assign(c, { hp: 40, stamina: 30, terrified: 5, donutT: 50 });
  assert.equal(sim.useInspiration(s, 'inspiration1').ok, true);
  assert.equal(c.stamina, sim.crewMax(c));
  assert.equal(c.hp, 40);
  assert.equal(sim.useInspiration(s, 'inspiration1').ok, false);
  assert.equal(sim.useInspiration(s, 'inspiration2').ok, true);
  assert.equal(c.hp, sim.crewMax(c));
  Object.assign(c, { hp: 30, stamina: 30 });
  assert.equal(sim.useInspiration(s, 'inspiration3').ok, true);
  assert.equal(c.hp, sim.crewMax(c));
  assert.equal(c.stamina, sim.crewMax(c));
  assert.equal(sim.useInspiration(s, 'inspiration4').ok, true);
  assert.equal(c.terrified, 0);
  assert.equal(c.donutT, 0);
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(sim.useInspiration(restored, 'inspiration4').ok, false);
});

test('Divine Reset requires a staff member at the switch and preserves completed one-time events', () => {
  const s = sim.createState(49);
  s.money = 3333;
  s.joyTotal = 40000;
  s.shp = 6000;
  s.poisoningMilestone = 5;
  s.danielMilestone = 2;
  s.harassersSpawned = true;
  s.dogInvasionSpawned = true;
  s.birdInvasionSpawned = true;
  s.achievements.unlocked['event:divineReset'] = true;
  s.achievements.unlocked['upgrade:divineReset'] = true;
  const c = s.crew.find((worker) => worker.role === 'janitor');
  Object.assign(c, { floor: 0, x: 150 });
  const action = sim.crewActions(s, c.id, config.DIVINE_SWITCH.floor, config.DIVINE_SWITCH.x)
    .find((option) => option.intent?.type === 'divineReset');
  assert.ok(action?.useful);
  s.money = 3332;
  assert.equal(sim.performAction(s, c.id, action), false);
  s.money = 3333;
  assert.equal(sim.performAction(s, c.id, action), true);
  assert.equal(s.shp, 6000);
  for (let i = 0; i < 2500 && s.shp !== 0; i++) advance(s, 0.05);
  assert.equal(s.shp, 0);
  assert.equal(s.joyTotal, 40000);
  assert.equal(s.money, 0);
  assert.equal(s.divineResetDay, s.day);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.birdInvasionSpawned, true);
  assert.equal(loaded.dogInvasionSpawned, true);
  assert.equal(loaded.poisoningMilestone, 5);
  loaded.money = 3333;
  assert.equal(sim.performAction(loaded, c.id, action), false);
  loaded.day++;
  loaded.shp = 10;
  assert.equal(sim.performAction(loaded, c.id, action), true);
  advance(loaded, 0.1);
  assert.equal(loaded.shp, 0);
  assert.equal(loaded.money, 0);
});

test('Divine Reset rechecks the price on arrival without consuming the shift', () => {
  const s = sim.createState(50);
  const c = s.crew.find((worker) => worker.role === 'janitor');
  Object.assign(c, { floor: 0, x: 150 });
  s.money = 3333;
  s.shp = 100;
  const action = sim.crewActions(s, c.id, -1, config.DIVINE_SWITCH.x)
    .find((option) => option.intent?.type === 'divineReset');
  assert.equal(sim.performAction(s, c.id, action), true);
  s.money = 0;
  for (let i = 0; i < 2500 && c.goal; i++) advance(s, 0.05);
  assert.equal(s.divineResetDay, 0);
  assert.equal(s.shp, 100);
  assert.ok(s.events.some((event) => event.text?.includes('requires $3,333')));
});

test('voluntary rest cancels a maintenance job and can be redirected before arrival', () => {
  const s = sim.createState(45);
  const c = s.crew.find((person) => person.role === 'technician');
  const cab = s.elevators[0];
  assert.equal(sim.performAction(s, c.id, { floor: 5, x: sim.doorX(cab.idx), intent: { type: 'maint', elev: cab.id } }), true);
  assert.equal(cab.oos, true);
  assert.equal(sim.performAction(s, c.id, { intent: { type: 'sleep' } }), true);
  assert.equal(cab.oos, false);
  assert.equal(c.goal.floor, config.STAFF_QUARTERS_FLOOR);
  assert.equal(c.goal.x, config.STAFF_QUARTERS_X);
  assert.equal(sim.commandCrew(s, c.id, 3, 150, null), true);
  assert.equal(c.goal.floor, 3);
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
  assert.equal(c.liftTarget, config.STAFF_QUARTERS_FLOOR);
  assert.ok(lift.riders.includes(c.id));
  for (let i = 0; i < 2500 && c.state !== 'sleeping'; i++) advance(s, 0.05);
  assert.equal(c.state, 'sleeping');
  assert.equal(c.floor, config.STAFF_QUARTERS_FLOOR);
  assert.equal(c.x, config.STAFF_QUARTERS_X);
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
  assert.equal(restored.goal.floor, config.STAFF_QUARTERS_FLOOR);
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
  assert.equal(restored.goal.floor, config.STAFF_QUARTERS_FLOOR);
});

test('all staff including new hires restore stamina with dispenser coffee', () => {
  const s = sim.createState(20);
  assert.equal(sim.hire(s, 'janitor').ok, true);
  for (const c of s.crew) {
    Object.assign(c, { floor: 0, x: config.DISPENSER_X, stamina: 25 });
    s.dispensers[0].cooldown = 0;
    s.dispensers[0].stock.coffee = 1;
    assert.equal(sim.buyItem(s, c.id, 0, 'coffee').ok, true);
    assert.equal(sim.performAction(s, c.id, { drink: true }), true);
    assert.equal(c.stamina, 60);
    assert.equal(c.item, null);
  }
});

test('previous saves move sleepers to lobby quarters without losing rest time', () => {
  const s = sim.createState(16);
  const c = s.crew[0];
  s.version = 2;
  Object.assign(c, { floor: 1, x: config.LEFT_DOORS[0], state: 'sleeping', exhausted: true, stamina: 50, sleepRemaining: 120, goal: null });
  const loaded = sim.deserialize(sim.serialize(s));
  const restored = loaded.crew[0];
  assert.equal(loaded.version, 3);
  assert.equal(restored.floor, config.STAFF_QUARTERS_FLOOR);
  assert.equal(restored.x, config.STAFF_QUARTERS_X);
  assert.equal(restored.sleepRemaining, 120);
  advance(loaded, 39.95);
  assert.equal(restored.state, 'sleeping');
  advance(loaded, 0.05);
  assert.equal(restored.state, 'idle');
  assert.equal(restored.stamina, 100);
});

test('previous saves reroute exhausted staff without teleporting them during travel', () => {
  for (const state of ['walk', 'waitLift', 'riding', 'stairs']) {
    const s = sim.createState(18);
    const c = s.crew[0];
    const lift = s.elevators.find((e) => e.service);
    s.version = 2;
    Object.assign(c, { floor: 5, x: state === 'stairs' ? sim.STAIRS_CX : sim.doorX(lift.idx), state, stamina: 0, exhausted: true, goal: { floor: 1, x: config.LEFT_DOORS[0], intent: { type: 'sleep' } }, wx: sim.doorX(lift.idx), liftFloor: 5, liftTarget: 1 });
    if (state === 'riding') Object.assign(lift, { pos: 5, phase: 'idle', stops: [1], riders: [c.id] });
    const loaded = sim.deserialize(sim.serialize(s));
    const restored = loaded.crew[0];
    assert.equal(restored.floor, 5);
    assert.equal(restored.x, c.x);
    assert.equal(restored.goal.floor, config.STAFF_QUARTERS_FLOOR);
    assert.equal(restored.goal.x, config.STAFF_QUARTERS_X);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(loaded)));
    for (let i = 0; i < 2500 && restored.state !== 'sleeping'; i++) advance(loaded, 0.05);
    assert.equal(restored.state, 'sleeping', state);
    assert.equal(restored.floor, config.STAFF_QUARTERS_FLOOR);
    assert.equal(restored.x, config.STAFF_QUARTERS_X);
  }
});

test('staff floor is excluded from generated passenger trips and transfers', () => {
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
  assert.equal(sim.planRoute(s, 0, 3).leg, 2);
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
