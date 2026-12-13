const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config, locale } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };
const advance = (s, dt) => sim.advance(s, dt, opts);

function setup() {
  const s = sim.createState(2701);
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  const ghost = sim.addIncident(s, 'ghost', 8, 320, { tier: 1 });
  s.nextId += (4 - s.nextId % 4) % 4;
  assert.ok(sim.callService(s, 'ghostbusters').ok);
  const car = s.responders[0];
  car.t = 4;
  return { s, ghost, car };
}

function hit(s, car, victim) {
  const end = sim.responderCarX({ id: car.id, phase: 'arriving', t: 3.5 });
  const start = sim.responderCarX(car);
  Object.assign(victim, { state: 'idle', floor: -2, x: (start + end) / 2 });
  assert.ok(Math.abs(start - victim.x) > 15 && Math.abs(end - victim.x) > 15);
  sim.step(s, 0.5, opts);
  const injury = s.incidents.find((inc) => inc.carAccident && inc.crewVictim === victim.id);
  assert.ok(injury);
  return injury;
}

test('Survival Instinct trains one selected worker and blocks manual and automatic B2 jobs', () => {
  const s = sim.createState(2702);
  const worker = s.crew[1];
  const colleague = s.crew[2];
  const inc = sim.addIncident(s, 'mess', -2, 320, { kind: 'litter' });
  s.money = 1000;
  assert.equal(sim.buyUpgrade(s, 'survivalInstinct').ok, false);
  assert.equal(s.money, 1000);
  assert.equal(sim.buyUpgrade(s, 'survivalInstinct', worker.id).ok, true);
  assert.equal(s.money, 850);
  assert.equal(worker.survivalInstinct, true);
  assert.equal(colleague.survivalInstinct, undefined);
  assert.equal(sim.buyUpgrade(s, 'survivalInstinct', worker.id).ok, false);
  assert.equal(s.money, 850);
  assert.equal(sim.canHelp(worker, inc), false);
  assert.equal(sim.moveCrewTo(s, worker.id, -2, 320), false);
  assert.equal(sim.commandCrew(s, worker.id, -2, 320, { type: 'incident', id: inc.id }), false);
  assert.equal(sim.moveCrewTo(s, worker.id, -1, 320), true);
  s.upgrades.floorCare = true;
  assert.equal(sim.setFloorCare(s, worker.id, -2).ok, false);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.crew.find((c) => c.id === worker.id).survivalInstinct, true);
  assert.equal(sim.moveCrewTo(loaded, worker.id, -2, 320), false);
});

test('Survival Instinct redirects an existing B2 assignment without teleporting staff', () => {
  const s = sim.createState(2703);
  s.money = 1000;
  const worker = s.crew[1];
  assert.equal(sim.moveCrewTo(s, worker.id, -2, 320), true);
  const floor = worker.floor;
  assert.equal(sim.buyUpgrade(s, 'survivalInstinct', worker.id).ok, true);
  assert.equal(worker.floor, floor);
  assert.equal(worker.goal.floor, 0);
  assert.equal(sim.moveCrewTo(s, worker.id, -2, 320), false);
});

test('Car Respect trains only managers and holds front-facing cars until the manager leaves B2', () => {
  const { s, car } = setup();
  const manager = s.crew[0];
  assert.equal(sim.buyUpgrade(s, 'managerCarRespect1', s.crew[1].id).ok, false);
  assert.equal(sim.buyUpgrade(s, 'managerCarRespect2', manager.id).ok, false);
  assert.equal(sim.buyUpgrade(s, 'managerCarRespect1', manager.id).ok, true);
  Object.assign(manager, { state: 'idle', floor: -2, x: 200, face: 1 });
  const x = sim.responderCarX(car);
  sim.step(s, 0.5, opts);
  assert.equal(car.t, 4);
  assert.equal(sim.responderCarX(car), x);
  assert.equal(car.trafficHold, manager.id);
  manager.face = -1;
  sim.step(s, 0.5, opts);
  assert.equal(car.t, 4);
  assert.equal(sim.deserialize(sim.serialize(s)).responders[0].trafficHold, manager.id);
  manager.floor = -1;
  sim.step(s, 0.5, opts);
  assert.equal(car.t, 3.5);
  assert.equal(car.trafficHold, undefined);
});

test('Car Respect Tier 2 also blocks cars from behind', () => {
  const { s, car } = setup();
  const manager = s.crew[0];
  assert.equal(sim.buyUpgrade(s, 'managerCarRespect1', manager.id).ok, true);
  Object.assign(manager, { state: 'idle', floor: -2, x: 200, face: -1 });
  sim.step(s, 0.5, opts);
  assert.equal(car.t, 3.5);
  assert.equal(sim.buyUpgrade(s, 'managerCarRespect2', manager.id).ok, true);
  sim.step(s, 0.5, opts);
  assert.equal(car.t, 3.5);
  assert.equal(sim.carWaiting(s, car), true);
  assert.equal(sim.deserialize(sim.serialize(s)).crew[0].carRespect, 2);
});

test('moving cars sweep across staff, create one timed injury and survive saving', () => {
  const { s, car } = setup();
  const victim = s.crew[1];
  const inc = hit(s, car, victim);
  assert.equal(victim.state, 'down');
  assert.equal(victim.hp, 0);
  assert.equal(inc.timer, 90);
  assert.equal(car.vehicleHits.includes(victim.id), true);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.equal(s.incidents.filter((i) => i.crewVictim === victim.id).length, 1);
});

test('parked cars and staff inside elevators or on stairs do not cause collisions', () => {
  for (const state of ['riding', 'stairs']) {
    const { s, car } = setup();
    const victim = s.crew[1];
    Object.assign(victim, { floor: -2, x: sim.responderCarX(car) - 25, state });
    if (state === 'riding') {
      victim.liftId = 'S';
      s.elevators.find((e) => e.id === 'S').riders.push(victim.id);
    } else {
      Object.assign(victim, { goal: { floor: -1, x: 10 }, stairsDir: 1, stairsT: 0 });
    }
    advance(s, 0.05);
    assert.ok(!s.incidents.some((inc) => inc.carAccident));
  }
  const { s, car } = setup();
  const victim = s.crew[1];
  Object.assign(car, { phase: 'work', floor: 8, x: 320 });
  Object.assign(victim, { state: 'idle', floor: -2, x: sim.responderCarX(car) });
  advance(s, 1);
  assert.equal(victim.state, 'idle');
});

test('departing vehicles can hit staff and the deadline kills staff or ends the game for the manager', () => {
  for (const role of ['janitor', 'manager']) {
    const { s, car } = setup();
    const victim = s.crew.find((c) => c.role === role);
    Object.assign(car, { phase: 'departing', t: 2, state: 'idle', floor: -2 });
    const start = sim.responderCarX(car);
    const end = sim.responderCarX({ id: car.id, phase: 'departing', t: 1.5 });
    Object.assign(victim, { state: 'idle', floor: -2, x: (start + end) / 2 });
    sim.step(s, 0.5, opts);
    const inc = s.incidents.find((i) => i.carAccident);
    assert.ok(inc);
    advance(s, 89.9);
    assert.equal(victim.state, 'down');
    advance(s, 0.2);
    assert.equal(victim.state, 'dead');
    assert.equal(inc.type, 'corpse');
    assert.equal(!!s.over, role === 'manager');
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('medics and ambulances directly revive car accident victims', () => {
  for (const method of ['medic', 'ambulance']) {
    const { s, car } = setup();
    const victim = s.crew.find((c) => c.role === 'janitor');
    const inc = hit(s, car, victim);
    if (method === 'medic') {
      const medic = s.crew.find((c) => c.role === 'medic');
      Object.assign(medic, { state: 'idle', floor: -2, x: victim.x });
      advance(s, 5.1);
    } else {
      assert.ok(sim.callService(s, 'ambulance').ok);
      const paramedic = s.responders.find((r) => r.kind === 'ambulance');
      Object.assign(paramedic, { phase: 'work', floor: -2, x: victim.x });
      advance(s, 2.1);
    }
    assert.equal(victim.state, 'idle');
    assert.ok(victim.hp > 0);
    assert.ok(!s.incidents.includes(inc));
  }
});

test('advanced kits require an upgrade, are single-use and do not replace ordinary first aid', () => {
  const { s, car } = setup();
  const victim = s.crew.find((c) => c.role === 'janitor');
  const inc = hit(s, car, victim);
  const worker = s.crew.find((c) => c.role === 'technician');
  const dispenser = s.dispensers[0];
  Object.assign(worker, { state: 'idle', floor: dispenser.floor, x: dispenser.x, level: 3, xp: 80 });
  assert.equal(sim.canHelp(worker, inc), false);
  assert.equal(sim.buyItem(s, worker.id, 0, 'advancedMedkit').ok, false);
  assert.ok(sim.buyUpgrade(s, 'advancedMedkits').ok);
  assert.ok(sim.buyItem(s, worker.id, 0, 'advancedMedkit').ok);
  assert.equal(dispenser.stock.advancedMedkit, 0);
  Object.assign(worker, { floor: -2, x: victim.x });
  const ordinary = sim.addIncident(s, 'injury', -2, victim.x, { severity: 'medium', victim: 'Patient' });
  assert.equal(sim.applyItem(s, worker, { inc: ordinary.id }), false);
  assert.equal(worker.item.type, 'advancedMedkit');
  assert.equal(sim.applyItem(s, worker, { inc: inc.id }), true);
  assert.equal(worker.item, null);
  assert.equal(victim.state, 'idle');
  assert.ok(!s.incidents.includes(inc));
  assert.ok(s.incidents.includes(ordinary));
  advance(s, 0.05);
  assert.equal(victim.state, 'idle');
});

test('a carried advanced kit can be used through the crew action menu', () => {
  const { s, car } = setup();
  const victim = s.crew[1];
  const inc = hit(s, car, victim);
  Object.assign(car, { phase: 'work', floor: 8, x: 320 });
  const worker = s.crew.find((c) => c.role === 'technician');
  Object.assign(worker, { state: 'idle', floor: -2, x: victim.x, item: { type: 'advancedMedkit', uses: 1 } });
  const action = sim.crewActions(s, worker.id, -2, victim.x).find((a) => a.intent && a.intent.type === 'use' && a.intent.inc === inc.id);
  assert.ok(action);
  assert.equal(sim.performAction(s, worker.id, action), true);
  advance(s, 0.1);
  assert.equal(victim.state, 'idle');
  assert.equal(worker.item, null);
});

test('advanced kits revive downed staff with non-car injuries, even when serious or stabilized', () => {
  for (const [severity, stabilized] of [['medium', false], ['serious', false], ['serious', true]]) {
    const s = sim.createState(2702);
    const worker = s.crew.find((c) => c.role === 'technician');
    const victim = s.crew.find((c) => c.role === 'janitor');
    Object.assign(worker, { state: 'idle', floor: 9, x: 340, item: { type: 'advancedMedkit', uses: 1 } });
    Object.assign(victim, { state: 'down', floor: 9, x: 340, hp: 0 });
    const inc = sim.addIncident(s, 'injury', 9, 340, { severity, stabilized, victim: victim.name, crewVictim: victim.id });
    const action = sim.crewActions(s, worker.id, 9, 340).find((a) => a.intent?.type === 'use' && a.intent.inc === inc.id);
    assert.ok(action);
    assert.equal(sim.performAction(s, worker.id, action), true);
    advance(s, 0.1);
    assert.equal(victim.state, 'idle');
    assert.ok(victim.hp >= 70 && victim.hp < 71);
    assert.equal(worker.item, null);
    assert.ok(!s.incidents.includes(inc));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('advanced kits cannot be spent on tenants or staff who are no longer down', () => {
  const s = sim.createState(2703);
  const worker = s.crew.find((c) => c.role === 'technician');
  const victim = s.crew.find((c) => c.role === 'janitor');
  Object.assign(worker, { state: 'idle', floor: 9, x: 340, item: { type: 'advancedMedkit', uses: 1 } });
  Object.assign(victim, { state: 'idle', floor: 9, x: 340, hp: 50 });
  const staffInjury = sim.addIncident(s, 'injury', 9, 340, { severity: 'medium', victim: victim.name, crewVictim: victim.id });
  const tenantInjury = sim.addIncident(s, 'injury', 9, 340, { severity: 'medium', victim: 'Tenant' });
  for (const inc of [staffInjury, tenantInjury]) {
    assert.ok(!sim.crewActions(s, worker.id, 9, 340).some((a) => a.intent?.type === 'use' && a.intent.inc === inc.id));
    assert.equal(sim.applyItem(s, worker, { inc: inc.id }), false);
    assert.equal(worker.item.type, 'advancedMedkit');
  }
});

test('first aid cannot stabilize a car accident and old dispenser saves migrate deterministically', () => {
  const { s, car } = setup();
  const victim = s.crew[1];
  const inc = hit(s, car, victim);
  const worker = s.crew[2];
  Object.assign(worker, { state: 'idle', floor: -2, x: victim.x, item: { type: 'medkit', uses: 1 } });
  assert.equal(sim.applyItem(s, worker, { inc: inc.id }), false);
  assert.equal(inc.stabilized, false);
  const old = JSON.parse(sim.serialize(s));
  old.dispensers.forEach((d) => delete d.stock.advancedMedkit);
  const loaded = sim.deserialize(JSON.stringify(old));
  assert.equal(loaded.seed, old.seed);
  assert.ok(loaded.dispensers.every((d) => d.stock.advancedMedkit === config.ITEMS.advancedMedkit.stock));
});

test('injury deadlines and depleted kits carry over to the next shift', () => {
  const { s, car } = setup();
  const victim = s.crew[1];
  const inc = hit(s, car, victim);
  s.dispensers[0].stock.advancedMedkit = 0;
  s.minutes = config.TUNING.shiftMinutes - 0.001;
  advance(s, 0.05);
  assert.equal(s.dayEnded, true);
  const timer = inc.timer;
  sim.nextDay(s);
  assert.equal(s.dispensers[0].stock.advancedMedkit, 0);
  assert.equal(inc.timer, timer);
  advance(s, 1);
  assert.ok(inc.timer < timer);
  assert.equal(victim.state, 'down');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('car accident and advanced kit labels translate to Polish', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('Advanced Medikit'), 'Zaawansowana apteczka');
  assert.notEqual(locale.t(config.UPGRADES.advancedMedkits.desc), config.UPGRADES.advancedMedkits.desc);
  assert.notEqual(locale.t(config.ITEMS.advancedMedkit.desc), config.ITEMS.advancedMedkit.desc);
  assert.equal(locale.t('WATCH CARS'), 'UWAGA AUTA');
  assert.match(locale.t('Janusz was hit by a car in the car park. Revive within 90 seconds.'), /Janusz.*parkingu.*90 sekund/);
  assert.match(locale.t('Pre-dead · needs revival'), /Stan krytyczny.*reanimacji/);
  locale.setLanguage('en');
});
