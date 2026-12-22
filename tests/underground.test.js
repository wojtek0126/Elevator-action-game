const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function setup() {
  const s = sim.createState(2701);
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  return s;
}

function until(s, fn, seconds = 300) {
  for (let t = 0; t < seconds && !fn(); t += 0.05) advance(s, 0.05);
  assert.ok(fn(), 'journey should complete');
}

const chance = config.TUNING.baseBreakChance;
test.beforeEach(() => { config.TUNING.baseBreakChance = 0; });
test.afterEach(() => { config.TUNING.baseBreakChance = chance; });

test('only A, B and S serve both underground floors and old elevator saves migrate', () => {
  const s = setup();
  for (const e of s.elevators) {
    assert.equal(e.floors.includes(-1), ['A', 'B', 'S'].includes(e.id));
    assert.equal(e.floors.includes(-2), ['A', 'B', 'S'].includes(e.id));
  }
  const old = JSON.parse(sim.serialize(s));
  old.elevators.forEach((e) => { e.floors = e.floors.filter((f) => f >= 0); });
  const loaded = sim.deserialize(JSON.stringify(old));
  for (const e of loaded.elevators) assert.deepEqual(e.floors, s.elevators.find((original) => original.id === e.id).floors);
  assert.equal(sim.floorLabel(-1), 'B1');
  assert.equal(sim.floorLabel(-2), 'B2');
});

test('ordinary passengers stay above ground while underground calls wait', () => {
  const s = setup();
  const e = s.elevators[0];
  const passenger = sim.spawnPerson(s, 0, 5, 'regular');
  Object.assign(passenger, { floor: 0, state: 'riding', elev: e.id, leg: 5, dest: 5 });
  Object.assign(e, { pos: 0, dir: -1, phase: 'idle', stops: [-2, 5], riders: [passenger.id] });
  for (let t = 0; t < 90 && e.riders.includes(passenger.id); t += 0.05) {
    advance(s, 0.05);
    assert.ok(e.pos >= 0);
    assert.ok(passenger.floor >= 0);
  }
  assert.ok(!e.riders.includes(passenger.id));
  until(s, () => e.pos === -2);
});

test('ambulance responders choose the quickest nearby customer or service elevator', () => {
  const s = setup();
  const customerLift = s.elevators.find((e) => e.id === 'A');
  const serviceLift = s.elevators.find((e) => e.id === 'S');
  Object.assign(customerLift, { pos: -2, phase: 'idle', stops: [], held: false, manualStop: false });
  Object.assign(serviceLift, { pos: 0, phase: 'idle', stops: [], held: false, manualStop: false });
  assert.equal(sim.planRoute(s, -2, 3, true).elev, 'A');

  const incident = sim.addIncident(s, 'injury', 3, 200, { severity: 'serious', stabilized: true, victim: 'Patient' });
  assert.ok(sim.callService(s, 'ambulance').ok);
  const ambulance = s.responders[0];
  ambulance.t = 0;
  advance(s, 0.1);
  assert.equal(ambulance.phase, 'travel');
  assert.equal(ambulance.liftId, 'A');
  assert.ok(incident.responder);
});

function waitingEmergency(kind, upgrade) {
  const s = setup();
  if (upgrade) assert.equal(sim.buyUpgrade(s, upgrade).ok, true);
  const inc = sim.addIncident(s, kind === 'ambulance' ? 'injury' : 'trapped', 10, 200,
    kind === 'ambulance' ? { severity: 'serious', stabilized: true, victim: 'Patient' } : { elev: 'B' });
  assert.ok(sim.callService(s, kind).ok);
  const r = s.responders[0];
  const e = s.elevators[0];
  Object.assign(e, { pos: 5, phase: 'idle', dir: -1, stops: [2], riders: [] });
  Object.assign(r, { phase: 'travel', floor: 8, x: sim.doorX(e.idx), state: 'waitLift',
    goal: { floor: inc.floor, x: inc.x }, liftId: e.id, liftTarget: 10, waitT: 0 });
  return { s, inc, r, e };
}

test('emergency elevator upgrades independently prioritize only their own called service', () => {
  for (const kind of ['ambulance', 'rescue']) {
    const own = kind === 'ambulance' ? 'medicalLiftPriority' : 'rescueLiftPriority';
    const other = kind === 'ambulance' ? 'rescueLiftPriority' : 'medicalLiftPriority';
    for (const upgrade of [null, other, own]) {
      const { s, e } = waitingEmergency(kind, upgrade);
      advance(s, 0.05);
      assert.equal(e.dir, upgrade === own ? 1 : -1, kind + ' with ' + upgrade);
      assert.ok(e.stops.includes(2));
    }
  }
});

test('rescue priority keeps queued stops during pickup and delivery, even over manager priority', () => {
  const { s, r, e } = waitingEmergency('rescue', 'rescueLiftPriority');
  Object.assign(e, { pos: 7, dir: -1 });
  const manager = s.crew[0];
  assert.ok(sim.buyUpgrade(s, 'managerOverride1').ok);
  Object.assign(manager, { state: 'idle', floor: 1, x: sim.doorX(e.idx) });
  assert.ok(sim.requestManagerOverride(s, manager.id, e.id).ok);
  until(s, () => r.state === 'riding');
  assert.equal(e.pos, 8);
  assert.ok(e.managerOverride);
  assert.ok(e.stops.includes(2));
  until(s, () => r.floor === 10 && r.state !== 'riding');
  assert.ok(e.stops.includes(2));
  until(s, () => manager.state === 'riding');
});

test('cancelled emergency calls stop preempting other elevator requests', () => {
  const { s, inc, r, e } = waitingEmergency('ambulance', 'medicalLiftPriority');
  advance(s, 0.05);
  assert.equal(e.dir, 1);
  s.incidents.splice(s.incidents.indexOf(inc), 1);
  advance(s, 0.1);
  assert.equal(r.phase, 'leaving');
  assert.notEqual(r.state, 'riding');
  until(s, () => e.pos === 2);
});

test('priority responders can wait longer for a distant elevator and resume after loading', () => {
  const speed = config.TUNING.elevatorSpeed;
  config.TUNING.elevatorSpeed = 0.5;
  try {
    const { s, inc, r, e } = waitingEmergency('ambulance', 'medicalLiftPriority');
    Object.assign(e, { pos: 0, dir: 1, stops: [] });
    Object.assign(inc, { floor: 12 });
    Object.assign(r, { floor: 11, goal: { floor: 12, x: inc.x }, liftTarget: 12 });
    advance(s, 13);
    assert.equal(r.state, 'waitLift');
    assert.ok(r.waitT > config.TUNING.responderLiftWaitSeconds);
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, 1);
    advance(loaded, 1);
    assert.equal(sim.serialize(s), sim.serialize(loaded));
    until(s, () => r.state === 'riding', 45);
  } finally {
    config.TUNING.elevatorSpeed = speed;
  }
});

test('ambulance priority reserves two spaces and safely delivers the patient underground', () => {
  const { s, inc, r, e } = waitingEmergency('ambulance', 'medicalLiftPriority');
  Object.assign(e, { pos: 4, dir: 1, stops: [5, 6, 10] });
  const passengers = Array.from({ length: 5 }, (_, i) => {
    const p = sim.spawnPerson(s, 0, i === 0 ? 5 : 6, 'regular');
    Object.assign(p, { floor: 4, state: 'riding', elev: e.id, leg: i === 0 ? 5 : 6, dest: i === 0 ? 5 : 6 });
    e.riders.push(p.id);
    return p;
  });
  Object.assign(inc, { floor: 8, escortedBy: r.id });
  Object.assign(r, { phase: 'escort', goal: { floor: -2, x: 0 }, liftTarget: -2 });
  until(s, () => r.state === 'riding');
  assert.ok(!e.riders.includes(passengers[0].id));
  assert.ok(e.riders.includes(inc.id));
  assert.equal(e.riders.length, 6);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  until(s, () => {
    assert.ok(e.pos >= 0);
    return !e.riders.includes(passengers[1].id);
  });
  until(s, () => r.floor === -2 && r.state !== 'riding');
  assert.ok(e.stops.includes(10));
});

test('staff can be directed to both underground floors and save during their journey', () => {
  const s = setup();
  const manager = s.crew[0];
  Object.assign(manager, { state: 'idle', floor: 0, x: 200 });
  assert.equal(sim.commandCrew(s, manager.id, -1, 80, null), true);
  until(s, () => manager.floor === -1 && manager.state === 'idle');
  assert.equal(sim.commandCrew(s, manager.id, -2, 80, null), true);
  advance(s, 0.1);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  until(s, () => manager.floor === -2 && manager.state === 'idle');
});

test('police arrive at B2, escort their prisoner to their car and preserve the trip through a save', () => {
  const s = setup();
  s.day = 20;
  const inc = sim.addIncident(s, 'scumbag', 6, 300);
  assert.ok(sim.callService(s, 'police').ok);
  const cop = s.responders[0];
  assert.equal(cop.floor, -2);
  cop.t = 0;
  until(s, () => cop.phase === 'escort');
  assert.ok(s.incidents.includes(inc));
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  until(s, () => !s.responders.includes(cop));
  assert.equal(cop.floor, -2);
  assert.ok(!s.incidents.includes(inc));
});

test('ambulance transports a stabilized crew member before completing hospital admission', () => {
  const s = setup();
  const patient = s.crew[1];
  Object.assign(patient, { state: 'down', floor: 3, x: 200, hp: 0 });
  const inc = sim.addIncident(s, 'injury', 3, 200, { severity: 'serious', stabilized: true, crewVictim: patient.id, victim: patient.name });
  assert.ok(sim.callService(s, 'ambulance').ok);
  const medic = s.responders[0];
  Object.assign(medic, { phase: 'work', floor: 3, x: 200 });
  advance(s, 2.05);
  assert.equal(medic.phase, 'escort');
  assert.equal(patient.state, 'down');
  assert.ok(s.incidents.includes(inc));
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  until(s, () => !s.responders.includes(medic));
  assert.equal(medic.floor, -2);
  assert.equal(patient.state, 'hospital');
  assert.ok(!s.incidents.includes(inc));
});

test('a caught ghost is boxed and delivered to the cleanup vehicle before the next ghost', () => {
  const s = setup();
  const ghost = sim.addIncident(s, 'ghost', 3, 200, { tier: 1 });
  assert.ok(sim.callService(s, 'ghostbusters').ok);
  const cleaner = s.responders[0];
  Object.assign(cleaner, { phase: 'work', floor: 3, x: 200 });
  advance(s, 4);
  assert.equal(cleaner.phase, 'box');
  assert.equal(cleaner.boxTier, 1);
  assert.ok(!s.incidents.includes(ghost));
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  until(s, () => !s.responders.includes(cleaner));
  assert.equal(cleaner.floor, -2);
});

test('coroners carry the deceased to their vehicle before removing them', () => {
  const s = setup();
  const victim = s.crew[1];
  Object.assign(victim, { state: 'dead', floor: 2, x: 200, hp: 0 });
  const inc = sim.addIncident(s, 'corpse', 2, 200, { crewVictim: victim.id, victim: victim.name });
  assert.ok(sim.callService(s, 'coroner').ok);
  const coroner = s.responders[0];
  Object.assign(coroner, { phase: 'work', floor: 2, x: 200 });
  advance(s, 4);
  assert.equal(coroner.phase, 'escort');
  assert.ok(s.crew.includes(victim));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  until(s, () => coroner.phase === 'departing');
  assert.equal(coroner.floor, -2);
  assert.ok(!s.crew.includes(victim));
  assert.ok(!s.incidents.includes(inc));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  until(s, () => !s.responders.includes(coroner));
});

test('security captures are held for a free police pickup rather than disappearing', () => {
  const s = setup();
  s.day = 3;
  Object.assign(s.upgrades, { cctv: true, securityBooth: true });
  const guard = sim.hire(s, 'security').crew;
  Object.assign(guard, { floor: 4, x: 54, patrol: false });
  const inc = sim.addIncident(s, 'intruder', 4, 54);
  guard.follow = inc.id;
  const money = s.money;
  advance(s, 4.1);
  assert.equal(inc.detained, true);
  assert.ok(s.incidents.includes(inc));
  assert.equal(s.money, money);
  const cop = s.responders.find((r) => r.id === inc.responder);
  assert.equal(cop.kind, 'police');
  assert.equal(cop.floor, -2);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  until(s, () => !s.responders.includes(cop));
  assert.equal(cop.floor, -2);
  assert.ok(!s.incidents.includes(inc));
});
