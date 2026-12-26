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

test('dispenser visitors wait for a selection even when automatic jobs and queued orders are available', () => {
  const { s, worker } = setup();
  const dispenser = s.dispensers[0];
  Object.assign(worker, { floor: dispenser.floor, x: dispenser.x - 20, patrol: true, multitasking: 1, multitaskingOn: true });
  Object.assign(s.upgrades, { patrol: true, autoRecovery: true });
  worker.stamina = 20;
  worker.bugExpert = 1;
  sim.addIncident(s, 'roaches', dispenser.floor, dispenser.x + 80);
  assert.equal(sim.performAction(s, worker.id, { floor: dispenser.floor, x: dispenser.x, intent: { type: 'dispenser', index: 0 } }), true);
  worker.goalQueue.push({ floor: 2, x: 200, intent: null });
  sim.advance(s, 1, { noPeople: true, noIncidents: true });
  sim.advance(s, 2, { noPeople: true, noIncidents: true });
  assert.equal(worker.goal?.intent?.type, 'dispenserWait');
  assert.equal(worker.state, 'idle');
  assert.equal(worker.x, dispenser.x);
  assert.ok(s.events.some((event) => event.kind === 'vending' && event.crew === worker.id));
  assert.equal(sim.deserialize(sim.serialize(s)).crew.find((c) => c.id === worker.id).goal, null);
  assert.equal(sim.buyItem(s, worker.id, 0, 'coffee').ok, true);
  assert.equal(worker.item.type, 'coffee');
  assert.equal(sim.releaseDispenser(s, worker.id, 0), true);
  assert.equal(sim.releaseDispenser(s, worker.id, 0), false);
  sim.advance(s, 0.1, { noPeople: true, noIncidents: true });
  assert.notEqual(worker.goal?.intent?.type, 'dispenserWait');
});

test('a new order overrides dispenser waiting and dismissing the old menu does not cancel it', () => {
  const { s, worker } = setup();
  const d = s.dispensers[0];
  Object.assign(worker, { floor: d.floor, x: d.x, state: 'idle' });
  assert.equal(sim.performAction(s, worker.id, { floor: d.floor, x: d.x, intent: { type: 'dispenser', index: 0 } }), true);
  sim.advance(s, 0.2, { noPeople: true, noIncidents: true });
  assert.equal(worker.goal?.intent?.type, 'dispenserWait');
  assert.equal(sim.moveCrewTo(s, worker.id, 3, 200), true);
  assert.equal(sim.releaseDispenser(s, worker.id, 0), false);
  assert.equal(worker.goal.floor, 3);
});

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
  const action = sim.crewActions(s, worker.id, first.floor, first.x).find((a) => a.restockKind === 'dispenser' && a.restockIndex === 0);
  assert.ok(action);
  const money = s.money;
  const xp = worker.xp;
  assert.equal(sim.performAction(s, worker.id, action), true);
  assert.equal(worker.goal.floor, config.STAFF_STORE.floor);
  assert.equal(worker.goal.intent.stage, 'collect');
  assert.equal(first.stock.coffee, 0);
  until(s, () => worker.goal?.intent?.stage === 'deliver');
  assert.equal(worker.goal.intent.stage, 'deliver');
  until(s, () => !worker.goal);
  assert.equal(first.stock.coffee, 1);
  assert.equal(first.stock.medkit, 1);
  assert.equal(second.stock.coffee, 0);
  assert.equal(s.money, money);
  assert.equal(worker.item.type, 'coffee');
  assert.equal(worker.xp, xp + 7);
});

test('a dispenser repair dispatch targets its fault without interrupting busy technicians', () => {
  const { s } = setup();
  const [first, second] = s.dispensers;
  const technician = s.crew.find((c) => c.role === 'technician');
  Object.assign(technician, { state: 'idle', floor: second.floor, x: second.x, hp: 100, stamina: 100, goal: null, task: null,
    level: 3, xp: config.TUNING.crewXpThresholds[2], vendingTraining: true });
  assert.equal(sim.dispatchDispenserTechnician(s, 1).ok, false);
  first.broken = true;
  second.broken = true;
  sim.addIncident(s, 'dispenserfault', first.floor, first.x, { dispenser: 0 });
  const fault = sim.addIncident(s, 'dispenserfault', second.floor, second.x, { dispenser: 1 });
  technician.goal = { floor: 3, x: 100, intent: null };
  assert.equal(sim.dispatchDispenserTechnician(s, 1).ok, false);
  assert.equal(technician.goal.floor, 3);
  technician.goal = null;
  assert.equal(sim.dispatchDispenserTechnician(s, 1).ok, true);
  assert.equal(technician.goal.intent.id, fault.id);
  assert.equal(sim.dispatchDispenserTechnician(s, 1).ok, false);
  until(s, () => !second.broken);
  assert.equal(first.broken, true);
  assert.equal(sim.dispatchDispenserTechnician(s, 1).ok, false);
  assert.equal(sim.dispatchDispenserTechnician(s, 999).ok, false);
});

test('dispenser repair requires individual training and level 3, including automatic nearby work', () => {
  const { s, worker } = setup();
  const technician = s.crew.find((c) => c.role === 'technician');
  const dispenser = s.dispensers[0];
  dispenser.broken = true;
  const fault = sim.addIncident(s, 'dispenserfault', dispenser.floor, dispenser.x, { dispenser: 0 });
  Object.assign(technician, { state: 'idle', floor: dispenser.floor, x: dispenser.x, hp: 100, stamina: 100, goal: null, task: null });
  assert.equal(sim.buyUpgrade(s, 'vendingTraining', worker.id).ok, false);
  assert.equal(sim.canHelp(technician, fault), false);
  assert.equal(sim.performAction(s, technician.id, { floor: dispenser.floor, x: dispenser.x,
    intent: { type: 'incident', id: fault.id } }), false);
  technician.level = 3;
  assert.equal(sim.canHelp(technician, fault), false);
  technician.level = 1;
  s.achievements.unlocked['upgrade:vendingTraining'] = true;
  const before = s.money;
  const cost = sim.improvementPrice(s, 150);
  assert.equal(sim.buyUpgrade(s, 'vendingTraining', technician.id).ok, true);
  assert.equal(s.money, before - cost);
  assert.equal(sim.buyUpgrade(s, 'vendingTraining', technician.id).ok, false);
  assert.equal(sim.canHelp(technician, fault), false);
  advance(s, 10);
  assert.equal(dispenser.broken, true);
  assert.equal(sim.dispatchDispenserTechnician(s, 0).ok, false);
  Object.assign(technician, { level: 3, xp: config.TUNING.crewXpThresholds[2] });
  assert.equal(sim.canHelp(technician, fault), true);
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.crew.find((c) => c.id === technician.id).vendingTraining, true);
  assert.equal(sim.dispatchDispenserTechnician(s, 0).ok, true);
  assert.equal(sim.callService(s, 'vendingrepair', undefined, fault.id).ok, false);
  until(s, () => !dispenser.broken);
});

test('paid vending repair targets one machine, charges once, and survives saving', () => {
  let { s } = setup();
  const [first, second] = s.dispensers;
  first.broken = true;
  second.broken = true;
  const firstFault = sim.addIncident(s, 'dispenserfault', first.floor, first.x, { dispenser: 0 });
  const secondFault = sim.addIncident(s, 'dispenserfault', second.floor, second.x, { dispenser: 1 });
  s.achievements.unlocked['service:vendingrepair'] = true;
  const cost = sim.servicePrice(s, 'vendingrepair');
  const before = s.money;
  s.money = cost - 1;
  assert.equal(sim.callService(s, 'vendingrepair', undefined, secondFault.id).ok, false);
  assert.equal(secondFault.responder, null);
  s.money = before;
  assert.equal(sim.callService(s, 'vendingrepair').ok, false);
  assert.equal(sim.callService(s, 'vendingrepair', undefined, secondFault.id).ok, true);
  assert.equal(s.money, before - cost);
  assert.equal(sim.callService(s, 'vendingrepair', undefined, secondFault.id).ok, false);
  assert.equal(s.money, before - cost);
  assert.equal(firstFault.responder, null);
  assert.ok(secondFault.responder);
  s = sim.deserialize(sim.serialize(s));
  until(s, () => !s.dispensers[1].broken);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.equal(s.dispensers[0].broken, true);
  assert.equal(s.money, before - cost);
  assert.equal(sim.callService(s, 'vendingrepair', undefined, firstFault.id).ok, true);
  assert.equal(s.money, before - cost * 2);
});

test('a manager can call paid repair for the dispenser selected on the tower', () => {
  const { s, worker } = setup();
  const [first, second] = s.dispensers;
  first.broken = true;
  second.broken = true;
  const firstFault = sim.addIncident(s, 'dispenserfault', first.floor, first.x, { dispenser: 0 });
  const secondFault = sim.addIncident(s, 'dispenserfault', second.floor, second.x, { dispenser: 1 });
  const action = sim.crewActions(s, worker.id, second.floor, second.x).find((item) => item.phone === 'vendingrepair');
  assert.ok(action);
  assert.equal(action.incidentId, secondFault.id);
  assert.equal(sim.performAction(s, worker.id, action), true);
  assert.equal(firstFault.responder, null);
  assert.ok(secondFault.responder);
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
  assert.equal(loadedWorker.xp, worker.xp);
  advance(s, 2);
  advance(loaded, 2);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  until(loaded, () => !loadedWorker.goal);
  assert.ok(loaded.dispensers.every((d) => d.stock.coffee === 1));
  assert.equal(loadedWorker.xp, 7 * loaded.dispensers.length);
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
  assert.equal(worker.xp, 0);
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
  s.dispensers[0].stock.coffee = 0;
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

test('a free janitor is preferred to the manager and busy workers are not interrupted', () => {
  const { s, worker: manager } = setup();
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: 3, x: 100 });
  s.dispensers[0].stock.coffee = 0;
  const result = sim.dispatchRestock(s, 'dispenser', 0);
  assert.equal(result.crew, janitor.id);
  assert.equal(manager.goal, null);
  s.fireExtinguishers[0].stock = 0;
  assert.equal(sim.dispatchRestock(s, 'extinguisher', 0).crew, manager.id);
  assert.equal(sim.dispatchRestock(s, 'extinguisher', 0).ok, false);
  assert.equal(janitor.goal.intent.type, 'restockDispenser');
});

test('only one route per supply type is permitted, including after saving and across shifts', () => {
  for (const kind of ['dispenser', 'extinguisher']) {
    const { s, worker: manager } = setup();
    const janitor = s.crew.find((c) => c.role === 'janitor');
    Object.assign(janitor, { state: 'idle', floor: -1, x: config.STAFF_STORE.x });
    const locations = kind === 'dispenser' ? s.dispensers : s.fireExtinguishers;
    if (kind === 'dispenser') locations.forEach((d) => { d.stock.coffee = 0; });
    else locations.forEach((d) => { d.stock = 0; });
    assert.equal(sim.dispatchRestock(s, kind, 0).crew, janitor.id);
    const expected = kind === 'dispenser' ? 'A dispenser restocking route is already in progress.' :
      'An extinguisher restocking route is already in progress.';
    assert.deepEqual(sim.dispatchRestock(s, kind, 1), { ok: false, msg: expected });
    assert.deepEqual(sim.dispatchRestock(s, kind), { ok: false, msg: expected });
    assert.equal(manager.goal, null);
    const loaded = sim.deserialize(sim.serialize(s));
    assert.deepEqual(sim.dispatchRestock(loaded, kind, 1), { ok: false, msg: expected });
    sim.nextDay(loaded);
    assert.deepEqual(sim.dispatchRestock(loaded, kind, 1), { ok: false, msg: expected });
    assert.ok(sim.commandCrew(s, janitor.id, -1, config.STAFF_STORE.x, null));
    assert.equal(sim.dispatchRestock(s, kind, 1).crew, manager.id);
  }
});

test('vending service requires its sync upgrade, charges once and refills a machine after five work seconds', () => {
  const { s, worker: manager } = setup();
  const machine = s.dispensers[0];
  machine.stock.coffee = 0;
  Object.assign(manager, { state: 'idle', floor: config.STAFF_STORE.floor, x: config.STAFF_STORE.x });
  assert.equal(sim.callVendingService(s, manager.id).ok, false);
  s.upgrades.vendingSync = true;
  const before = s.money;
  assert.equal(sim.callVendingService(s, manager.id).ok, true);
  assert.equal(s.money, before - sim.servicePrice(s, 'vending') + 100);
  assert.equal(s.achievements.unlocked['service:vending'], true);
  assert.equal(sim.callVendingService(s, manager.id).ok, false);
  const responder = s.responders.find((r) => r.kind === 'vending');
  for (let i = 0; i < 1200 && responder.phase !== 'work'; i++) advance(s, 0.05);
  assert.equal(responder.phase, 'work');
  assert.equal(responder.floor, machine.floor);
  advance(s, 4.9);
  assert.equal(machine.stock.coffee, 0);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 0.05);
  advance(loaded, 0.05);
  assert.equal(machine.stock.coffee, 1);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

test('vending technician fear cancels current work progress but resumes the same machine after recovery', () => {
  const { s, worker: manager } = setup();
  const machine = s.dispensers[0];
  machine.stock.coffee = 0;
  Object.assign(manager, { state: 'idle', floor: config.STAFF_STORE.floor, x: config.STAFF_STORE.x });
  s.upgrades.vendingSync = true;
  assert.equal(sim.callVendingService(s, manager.id).ok, true);
  const responder = s.responders.find((r) => r.kind === 'vending');
  for (let i = 0; i < 1200 && responder.phase !== 'work'; i++) advance(s, 0.05);
  advance(s, 2);
  assert.ok(responder.work >= 1.99);
  responder.terror = { remaining: 1, fleeing: false, destination: responder.x };
  advance(s, 0.5);
  assert.equal(responder.work, 0);
  assert.equal(machine.stock.coffee, 0);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 0.5);
  advance(loaded, 0.5);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  for (let i = 0; i < 120 && responder.work < 4.9; i++) advance(s, 0.05);
  assert.equal(machine.stock.coffee, 0);
  advance(s, 0.1);
  assert.equal(machine.stock.coffee, 1);
});

test('professional cleaning crews sweep their specialties, charge once and survive saves', () => {
  for (const tier of [1, 2, 3]) {
    const { s } = setup();
    s.day = tier === 1 ? 3 : tier === 2 ? 9 : 15;
    s.money = 100000;
    s.shp = 100;
    for (let i = 1; i <= tier; i++) assert.equal(sim.buyUpgrade(s, 'cleaningCrew' + i).ok, true);
    const floorMess = sim.addIncident(s, 'mess', 0, 100, { kind: 'vomit' });
    const toilet = config.TOILETS.find((spot) => spot.floor === 0);
    const toiletMess = sim.addIncident(s, 'mess', 0, toilet.x,
      { kind: 'dirty toilet', foul: true, dirt: { poo: 60, pee: 0, vomit: 0 } });
    const cab = s.elevators[0];
    Object.assign(cab, { pos: 0, phase: 'idle', stops: [], riders: [], dirt: 40, soiled: 'pee' });
    const cost = sim.servicePrice(s, 'cleaning');
    const before = s.money;
    assert.equal(sim.callCleaningCrew(s).ok, true);
    assert.equal(s.money, before - cost + 100);
    assert.equal(s.responders.filter((r) => r.kind === 'cleaning').length, tier);
    assert.equal(sim.callCleaningCrew(s).ok, false);
    const loaded = sim.deserialize(sim.serialize(s));
    for (let i = 0; i < 3000 && (loaded.incidents.some((inc) => inc.id === floorMess.id || inc.id === toiletMess.id) ||
        tier === 3 && loaded.elevators[0].dirt > 0); i++) advance(loaded, 0.05);
    assert.ok(!loaded.incidents.some((inc) => inc.id === floorMess.id || inc.id === toiletMess.id));
    assert.equal(loaded.elevators[0].dirt, tier === 3 ? 0 : 40);
    assert.equal(loaded.divineShpOffset, tier === 3 ? 6 : 3);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(loaded)));
    assert.equal(sim.callCleaningCrew(loaded).ok, false);
  }
});

test('elevator cleaner waits for riders and preserves an in-progress reservation across saves', () => {
  const { s, worker } = setup();
  s.day = 15;
  s.shp = 100;
  Object.assign(s.upgrades, { cleaningCrew1: true, cleaningCrew2: true, cleaningCrew3: true });
  const cab = s.elevators[0];
  Object.assign(cab, { pos: 0, phase: 'idle', stops: [], riders: [worker.id], dirt: 20 });
  Object.assign(worker, { state: 'riding', liftId: cab.id, liftTarget: 1, floor: 0 });
  assert.equal(sim.callCleaningCrew(s).ok, true);
  const cleaner = s.responders.find((r) => r.cleanerRole === 'cab');
  Object.assign(cleaner, { phase: 'travel', floor: 0, x: sim.doorX(cab.idx) });
  advance(s, 0.05);
  assert.equal(cleaner.phase, 'travel');
  assert.equal(cleaner.cleanTarget, null);
  cab.riders = [];
  Object.assign(worker, { state: 'hidden', liftId: null, liftTarget: null, floor: 1, x: config.STAFF_HIDEOUT_X });
  for (let i = 0; i < 200 && cleaner.work < 1; i++) advance(s, 0.05);
  assert.ok(cleaner.work >= 1);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 4);
  advance(loaded, 4);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.equal(cab.dirt, 0);
  assert.equal(cab.oos, false);
  assert.equal(s.divineShpOffset, 3);
});

test('completion releases a restocking slot for another location', () => {
  const { s, worker } = setup();
  s.dispensers[0].stock.coffee = 0;
  s.dispensers[1].stock.coffee = 0;
  assert.ok(sim.dispatchRestock(s, 'dispenser', 0).ok);
  until(s, () => !worker.goal);
  assert.ok(sim.dispatchRestock(s, 'dispenser', 1).ok);
});

test('old saves with duplicate routes retain one worker per type and report cancellations', () => {
  const { s, worker: manager } = setup();
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: -1, x: config.STAFF_STORE.x });
  s.dispensers[0].stock.coffee = 0;
  assert.ok(sim.dispatchRestock(s, 'dispenser', 0).ok);
  assert.ok(sim.commandCrew(s, manager.id, -1, config.STAFF_STORE.x,
    { type: 'restockDispenser', kind: 'dispenser', stage: 'collect', targets: [0], current: 0, progress: 0 }));
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.crew.filter((c) => c.goal?.intent?.type === 'restockDispenser').length, 1);
  assert.ok(loaded.events.some((event) => event.text?.includes('extra restocking routes were cancelled')));
  assert.equal(sim.dispatchRestock(loaded, 'dispenser', 0).ok, false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(loaded)));
});

test('restocking takes five simulation seconds and survives a save while working', () => {
  const { s, worker } = setup();
  const d = s.dispensers[0];
  d.stock.coffee = 0;
  assert.ok(sim.dispatchRestock(s, 'dispenser', 0).ok);
  for (let t = 0; t < 100 && worker.goal.intent.stage !== 'working'; t += 0.05) advance(s, 0.05);
  assert.equal(worker.goal.intent.stage, 'working');
  advance(s, 2);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 2.9);
  advance(loaded, 2.9);
  assert.equal(d.stock.coffee, 0);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  advance(s, 0.1);
  advance(loaded, 0.1);
  assert.equal(d.stock.coffee, 1);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

test('fully stocked dispensers reject orders and full stops are skipped on routes', () => {
  const { s, worker } = setup();
  assert.equal(sim.dispatchRestock(s, 'dispenser', 0).ok, false);
  assert.equal(sim.dispatchRestock(s, 'dispenser').ok, false);
  assert.equal(worker.goal, null);
  s.dispensers[1].stock.food = 0;
  assert.ok(sim.dispatchRestock(s, 'dispenser').ok);
  until(s, () => worker.goal?.intent?.current === 1);
  assert.equal(worker.goal.intent.stage, 'deliver');
  assert.equal(s.dispensers[0].stock.coffee, 1);
  until(s, () => !worker.goal);
  assert.equal(s.dispensers[1].stock.food, 1);
});

test('a machine filled during the job is skipped rather than restocked again', () => {
  const { s, worker } = setup();
  s.dispensers[0].stock.coffee = 0;
  assert.ok(sim.dispatchRestock(s, 'dispenser', 0).ok);
  for (let t = 0; t < 100 && worker.goal.intent.stage !== 'working'; t += 0.05) advance(s, 0.05);
  advance(s, 1);
  s.dispensers[0].stock.coffee = 1;
  advance(s, 0.05);
  assert.equal(worker.goal, null);
  assert.ok(!s.events.some((event) => event.text && event.text.includes('checked and restocked')));
});

test('work pauses between shifts and can be interrupted without filling the machine', () => {
  const { s, worker } = setup();
  const d = s.dispensers[0];
  d.stock.coffee = 0;
  assert.ok(sim.dispatchRestock(s, 'dispenser', 0).ok);
  for (let t = 0; t < 100 && worker.goal.intent.stage !== 'working'; t += 0.05) advance(s, 0.05);
  advance(s, 1);
  s.minutes = config.TUNING.shiftMinutes - 0.001;
  advance(s, 0.05);
  const progress = worker.goal.intent.progress;
  advance(s, 20);
  assert.equal(worker.goal.intent.progress, progress);
  sim.nextDay(s);
  advance(s, 1);
  assert.ok(worker.goal.intent.progress > progress);
  assert.ok(sim.commandCrew(s, worker.id, worker.floor, worker.x, null));
  advance(s, 5);
  assert.equal(d.stock.coffee, 0);
});

test('exhaustion cancels a restocking job before the stock is filled', () => {
  const { s, worker } = setup();
  const d = s.dispensers[0];
  d.stock.coffee = 0;
  assert.ok(sim.dispatchRestock(s, 'dispenser', 0).ok);
  for (let t = 0; t < 100 && worker.goal.intent.stage !== 'working'; t += 0.05) advance(s, 0.05);
  advance(s, 1);
  worker.stamina = 0.00001;
  advance(s, 0.05);
  assert.equal(worker.exhausted, true);
  assert.equal(worker.goal.intent.type, 'sleep');
  assert.equal(d.stock.coffee, 0);
});

test('extinguisher cabinets can be restocked individually or through a timed full route', () => {
  const { s, worker } = setup();
  const [first, second] = s.fireExtinguishers;
  assert.equal(sim.dispatchRestock(s, 'extinguisher', 0).ok, false);
  first.stock = 0;
  second.stock = 0;
  const action = sim.restockActions(s, first.floor, first.x).find((a) => a.restockKind === 'extinguisher');
  assert.ok(action);
  assert.equal(sim.performAction(s, worker.id, action), true);
  until(s, () => worker.goal?.intent?.stage === 'working');
  assert.equal(first.stock, 0);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 5);
  advance(loaded, 5);
  assert.equal(first.stock, 1);
  assert.equal(second.stock, 0);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.ok(sim.dispatchRestock(s, 'extinguisher').ok);
  until(s, () => !worker.goal);
  assert.equal(second.stock, 1);
});

test('old in-progress restocking routes gain defaults and malformed work timers are rejected', () => {
  const { s, worker } = setup();
  s.dispensers[0].stock.coffee = 0;
  assert.ok(sim.dispatchRestock(s, 'dispenser', 0).ok);
  const old = JSON.parse(sim.serialize(s));
  const intent = old.crew.find((c) => c.id === worker.id).goal.intent;
  delete intent.kind;
  delete intent.progress;
  const loaded = sim.deserialize(JSON.stringify(old));
  assert.equal(loaded.crew.find((c) => c.id === worker.id).goal.intent.kind, 'dispenser');
  until(loaded, () => !loaded.crew.find((c) => c.id === worker.id).goal);
  assert.equal(loaded.dispensers[0].stock.coffee, 1);
  intent.kind = 'dispenser';
  intent.progress = -1;
  assert.throws(() => sim.deserialize(JSON.stringify(old)));
});
