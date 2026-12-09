const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });
const breakChance = config.TUNING.baseBreakChance;
test.beforeEach(() => { config.TUNING.baseBreakChance = 0; });
test.afterEach(() => { config.TUNING.baseBreakChance = breakChance; });

function setup(seed = 902) {
  const s = sim.createState(seed);
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  return s;
}

function until(s, predicate, limit = 180) {
  for (let t = 0; t < limit && !predicate(); t += 0.05) advance(s, 0.05);
  assert.equal(s.over, null);
  assert.ok(predicate(), 'responder should complete the journey: ' + JSON.stringify(s.responders));
}

function loadAndCompare(s, seconds) {
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, seconds);
  advance(loaded, seconds);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
}

test('external services leave their vehicles, reach their targets and return to the car park', () => {
  for (const [kind, type] of [['ambulance', 'injury'], ['rescue', 'trapped'], ['exorcist', 'ghost'],
    ['coroner', 'corpse'], ['ghostbusters', 'ghost'], ['firebrigade', 'fire'], ['buildingrepair', 'roofdamage']]) {
    const s = setup();
    if (kind === 'buildingrepair') s.day = 25;
    const e = s.elevators.find((lift) => lift.service);
    s.elevators.forEach((lift) => { lift.oos = lift !== e; });
    const floor = kind === 'buildingrepair' ? 29 : 9;
    const data = type === 'injury' ? { severity: 'serious', stabilized: true } :
      type === 'corpse' ? { crewVictim: s.crew[1].id, victim: s.crew[1].name } :
      type === 'trapped' ? { elev: s.elevators[0].id } : {};
    if (type === 'corpse') Object.assign(s.crew[1], { floor, x: 300, state: 'dead', hp: 0 });
    if (type === 'trapped') Object.assign(s.elevators[0], { broken: true, pos: floor });
    if (type === 'ghost') data.tier = 1;
    const inc = sim.addIncident(s, type, floor, 300, data);
    if (type === 'roofdamage') {
      s.roofScars = [{ kind: 'missile', x: 300 }];
      s.elevators.forEach((lift) => config.PARTS.forEach((part) => { lift.parts[part] = 90; }));
    }
    assert.equal(sim.callService(s, kind).ok, true, kind);
    const r = s.responders[0];
    r.t = 0;
    advance(s, 0.05);
    assert.equal(r.floor, -2, kind);
    advance(s, 0.05);
    if (kind !== 'firebrigade') assert.notEqual(r.state, 'riding', kind);
    assert.equal(r.work, 0);
    assert.ok(s.incidents.includes(inc));
    if (kind === 'firebrigade') {
      until(s, () => r.state === 'stairs');
      assert.equal(r.liftId, null, 'firefighters use stairs during a fire');
    } else {
      until(s, () => r.state === 'riding');
      assert.ok(e.riders.includes(r.id), kind);
      assert.equal(sim.getAgent(s, r.id), r);
      assert.ok(e.stops.includes(r.liftTarget));
      loadAndCompare(s, 0.5);
    }
    until(s, () => kind === 'buildingrepair' ? r.work === 4 : !s.incidents.includes(inc));
    if (!['ambulance', 'coroner'].includes(kind)) assert.equal(r.floor, floor, kind);
    if (kind === 'buildingrepair') {
      assert.ok(s.incidents.includes(inc), 'roof work still completes at shift end');
      s.minutes = config.TUNING.shiftMinutes - 0.01;
      advance(s, 0.05);
      assert.equal(s.roofScars.length, 0);
    } else {
      if (kind === 'firebrigade') {
        s.incidents = s.incidents.filter((other) => other.type !== 'fire');
        s.fireLockdown = false;
      }
      if (s.responders.includes(r)) until(s, () => !s.responders.includes(r));
      assert.equal(r.floor, -2);
      assert.equal(r.x, [32, 68, 308, 346][r.id % 4]);
      assert.ok(!s.elevators.some((lift) => lift.riders.includes(r.id)));
    }
  }
});

test('responders use normal stair timing and fall back when a chosen elevator becomes unavailable', () => {
  const s = setup();
  const ghost = sim.addIncident(s, 'ghost', 8, 320);
  sim.callService(s, 'exorcist');
  const r = s.responders[0];
  r.t = 0;
  until(s, () => r.state === 'waitLift');
  const e = s.elevators.find((lift) => lift.id === r.liftId);
  e.oos = true;
  advance(s, 0.05);
  assert.equal(r.via, 'stairs');
  until(s, () => r.state === 'stairs');
  const floor = r.floor;
  advance(s, config.TUNING.stairsSecondsPerFloor - 0.1);
  assert.equal(r.floor, floor);
  advance(s, 0.1);
  assert.equal(r.floor, floor + 1);
  assert.ok(s.incidents.includes(ghost));
  loadAndCompare(s, 1);
});

test('a trapped police escort stays together through rescue and resumes its exit journey', () => {
  const s = setup();
  s.day = 20;
  const person = sim.spawnPerson(s, 4, 0, 'drunk');
  Object.assign(person, { state: 'sitting', floor: 4, x: 300 });
  const inc = s.incidents.find((other) => other.type === 'drunk');
  Object.assign(inc, { floor: 4, x: 300 });
  sim.callService(s, 'police');
  const officer = s.responders[0];
  Object.assign(officer, { phase: 'work', floor: 4, x: 300 });
  advance(s, 3.05);
  until(s, () => officer.state === 'riding');
  const cab = s.elevators.find((e) => e.riders.includes(officer.id));
  sim.breakdown(s, cab, 3.4);
  loadAndCompare(s, 1);
  assert.equal(officer.state, 'riding');
  assert.equal(person.state, 'riding');
  assert.equal(sim.callService(s, 'rescue').ok, true);
  until(s, () => !s.responders.includes(officer));
  assert.ok(!s.people.includes(person));
  assert.ok(!cab.riders.length);
  assert.ok(s.incidents.some((other) => other.type === 'malfunction' && other.elev === cab.id));
});

test('cancelled responders finish their current ride before travelling to the exit', () => {
  const s = setup();
  const ghost = sim.addIncident(s, 'ghost', 15, 320);
  sim.callService(s, 'exorcist');
  const r = s.responders[0];
  r.t = 0;
  until(s, () => r.state === 'riding');
  const floor = r.floor;
  sim.superEvent(s, 'angel');
  assert.ok(!s.incidents.includes(ghost));
  advance(s, 0.05);
  assert.equal(r.phase, 'leaving');
  assert.equal(r.state, 'riding');
  assert.ok(Math.abs(r.floor - floor) <= 1);
  loadAndCompare(s, 1);
  until(s, () => !s.responders.includes(r));
  assert.equal(r.floor, -2);
  assert.equal(r.x, [32, 68, 308, 346][r.id % 4]);
});

test('police catch drunks and scumbags for three seconds then escort them, stopping their mischief', () => {
  for (const type of ['drunk', 'scumbag']) {
    const s = setup();
    s.day = 20;
    let person;
    const inc = type === 'drunk' ? (() => {
      person = sim.spawnPerson(s, 4, 0, 'drunk');
      Object.assign(person, { floor: 4, x: 300, state: 'sitting' });
      return s.incidents.find((other) => other.type === 'drunk');
    })() : sim.addIncident(s, type, 4, 300, { targetX: 360, targetFloor: 4, messT: 34 });
    Object.assign(inc, { floor: 4, x: 300 });
    sim.callService(s, 'police');
    const r = s.responders[0];
    Object.assign(r, { phase: 'work', floor: 4, x: 300 });
    advance(s, 2.95);
    assert.equal(r.phase, 'work');
    assert.equal(inc.escortedBy, undefined);
    assert.ok(s.incidents.includes(inc));
    const age = inc.age;
    advance(s, 0.05);
    assert.equal(r.phase, 'escort');
    assert.equal(inc.escortedBy, r.id);
    assert.equal(sim.canHelp(s.crew[0], inc), false);
    const prisoner = person || inc;
    assert.equal(prisoner.state, 'escorted');
    const shp = s.shp;
    advance(s, 1);
    assert.equal(inc.age, age);
    assert.equal(s.shp, shp);
    assert.equal(prisoner.floor, r.floor);
    assert.equal(prisoner.x, r.x + 8);
    loadAndCompare(s, 1);
    until(s, () => r.state === 'riding');
    const e = s.elevators.find((lift) => lift.riders.includes(r.id));
    assert.ok(e.riders.includes(prisoner.id), 'the detainee takes a separate seat');
    assert.ok(e.riders.length <= config.TUNING.elevatorCapacity);
    loadAndCompare(s, 1);
    until(s, () => !s.responders.includes(r));
    assert.equal(r.floor, -2);
    assert.equal(r.x, [32, 68, 308, 346][r.id % 4]);
    assert.ok(!s.incidents.includes(inc));
    if (person) assert.ok(!s.people.includes(person));
    assert.ok(s.elevators.every((lift) => !lift.riders.includes(prisoner.id)));
    assert.ok(s.events.some((event) => event.text?.includes('escorted to the police car')));
  }
});

test('an officer and detainee cannot board a cab with only one free seat', () => {
  const s = setup();
  s.day = 20;
  const e = s.elevators.find((lift) => lift.service);
  s.elevators.forEach((lift) => { lift.oos = lift !== e; });
  const inc = sim.addIncident(s, 'scumbag', 4, sim.doorX(e.idx));
  sim.callService(s, 'police');
  const r = s.responders[0];
  Object.assign(r, { phase: 'work', floor: 4, x: inc.x });
  advance(s, 3.05);
  assert.equal(r.phase, 'escort');
  Object.assign(e, { pos: 4, phase: 'open', doorT: 1, timer: 0 });
  for (let i = 0; i < config.TUNING.elevatorCapacity - 1; i++) {
    const p = sim.spawnPerson(s, 4, 0, 'regular');
    Object.assign(p, { floor: 4, x: sim.doorX(e.idx), state: 'riding', leg: 0 });
    e.riders.push(p.id);
  }
  Object.assign(r, { state: 'waitLift', liftId: e.id, liftTarget: 0, goal: { floor: 0, x: 6 } });
  advance(s, 0.05);
  assert.equal(r.state, 'waitLift');
  assert.ok(!e.riders.includes(r.id));
  assert.ok(!e.riders.includes(inc.id));
  assert.equal(e.riders.length, config.TUNING.elevatorCapacity - 1);
});

test('police chase moving targets without teleporting and cannot seize passengers inside a cab', () => {
  const s = setup();
  const person = sim.spawnPerson(s, 5, 0, 'drunk');
  const e = s.elevators[0];
  Object.assign(person, { state: 'riding', floor: 5, x: sim.doorX(e.idx) });
  Object.assign(e, { pos: 5, broken: true, riders: [person.id] });
  const inc = s.incidents.find((other) => other.type === 'drunk');
  Object.assign(inc, { floor: 5, x: person.x });
  sim.callService(s, 'police');
  const r = s.responders[0];
  Object.assign(r, { phase: 'work', floor: 5, x: person.x });
  advance(s, 4);
  assert.equal(inc.escortedBy, undefined);
  assert.equal(r.work, 0);
  e.riders = [];
  Object.assign(person, { state: 'sitting', x: 320 });
  const x = r.x;
  advance(s, 0.05);
  assert.ok(Math.abs(r.x - x) <= config.TUNING.walkSpeed * 1.2 * 0.05 + 1e-7);
  assert.equal(r.work, 0);
  until(s, () => r.phase === 'escort', 30);
});

test('legacy responder saves migrate; invalid travel and escort state is rejected', () => {
  const s = setup();
  sim.addIncident(s, 'ghost', 10, 300);
  sim.callService(s, 'exorcist');
  const save = JSON.parse(sim.serialize(s));
  const legacy = save.responders[0];
  for (const key of ['state', 'goal', 'liftId', 'liftTarget', 'stairsT', 'stairsDir', 'waitT']) delete legacy[key];
  legacy.phase = 'climb';
  const migrated = sim.deserialize(JSON.stringify(save));
  assert.equal(migrated.responders[0].phase, 'travel');
  assert.equal(migrated.responders[0].state, 'idle');
  for (const change of [
    (r) => { r.phase = 'teleport'; }, (r) => { r.stairsT = -1; }, (r) => { r.work = -1; },
    (r) => { r.phase = 'escort'; }, (r) => { r.state = 'riding'; },
    (r) => { r.goal = { floor: 40, x: 20 }; }, (r) => { r.liftId = 'missing'; },
  ]) {
    const invalid = JSON.parse(sim.serialize(migrated));
    change(invalid.responders[0]);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid/);
  }
});
