const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function setup() {
  const s = sim.createState(211);
  const e = s.elevators[5];
  const a = s.crew[1], b = s.crew[2];
  for (const c of [a, b]) Object.assign(c, { state: 'riding', liftId: e.id, liftTarget: 29, hp: 40, stamina: 40,
    goal: { floor: 29, x: 340, intent: null } });
  Object.assign(e, { pos: 5.5, phase: 'moving', dir: 1, stops: [29], riders: [a.id, b.id], doorT: 0 });
  return { s, e, a, b };
}
function seedNear(min, max) {
  for (let seed = 0; seed < 100000; seed++) {
    const r = sim._rnd({ seed });
    if (r >= min && r < max) return seed;
  }
  throw new Error('Unable to find test seed');
}

test('manager can call elevator cleaning service and dispatch the elevator cleaning crew', () => {
  const s = sim.createState(213);
  s.money = 100000;
  s.day = 18;
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', hp: sim.crewMax(manager), exhausted: false });
  s.elevators.forEach((e, index) => {
    if (index < 2) Object.assign(e, { dirt: 25 + index, soiled: null, riders: [], broken: false, possessed: false, falling: false, oos: false, autoReturn: null });
  });

  assert.equal(sim.callElevatorService(s, manager.id).ok, false);
  s.upgrades.elevatorService = true;
  assert.equal(sim.callElevatorService(s, manager.id).ok, true);
  assert.equal(s.responders.some((r) => r.kind === 'elevatorCleaning'), true);
  assert.equal(sim.callElevatorService(s, manager.id).ok, false);
  s.elevators.forEach((e) => { e.dirt = 20; e.soiled = null; });
  s.upgrades.elevatorServiceCrew = true;
  s.elevatorServiceCrewCallDay = 0;
  s.responders = s.responders.filter((r) => r.kind !== 'elevatorCleaning');
  assert.equal(sim.callElevatorServiceCrew(s, manager.id).ok, true);
  assert.ok(s.responders.some((r) => r.kind === 'elevatorCleaningCrew'));
});

test('building-wide emergency stop freezes every available elevator and release resumes queued travel', () => {
  const s = sim.createState(212);
  s.elevators.forEach((e, index) => {
    Object.assign(e, { pos: index % 2 ? 5.5 : 5, phase: index % 2 ? 'moving' : 'idle', dir: 1, stops: [7], riders: [], doorT: 0 });
  });
  assert.equal(sim.stopAllElevators(s).ok, true);
  s.elevators.forEach((e) => {
    assert.equal(e.manualStop, true);
    assert.equal(e.buildingStop, true);
  });
  advance(s, 2);
  s.elevators.forEach((e) => {
    assert.equal(e.manualStop, true);
    assert.equal(e.buildingStop, true);
  });
  assert.equal(sim.releaseAllElevators(s).ok, true);
  s.elevators.forEach((e) => {
    assert.equal(e.manualStop, false);
    assert.equal(e.buildingStop, false);
  });
  assert.equal(sim.releaseAllElevators(s).ok, false);
});

test('emergency stop freezes between floors; controls reject opening doors there and resume without teleporting', () => {
  const { s, e } = setup();
  assert.equal(sim.controlOccupiedElevator(s, 5, 'stop').ok, true);
  assert.equal(e.pos, 5.5);
  assert.equal(sim.controlOccupiedElevator(s, 5, 'open').ok, false);
  assert.equal(sim.controlOccupiedElevator(s, 5, 'stop').ok, false);
  advance(s, 2);
  assert.equal(e.pos, 5.5);
  assert.equal(sim.controlOccupiedElevator(s, 5, 'floor', 7).ok, true);
  advance(s, 0.05);
  assert.ok(e.pos > 5.5 && e.pos < 7);
  advance(s, 1);
  assert.equal(e.pos, 7);
  assert.ok(['open', 'opening', 'closing'].includes(e.phase));
});

test('opposite-gender pair rolls 25% exactly once per emergency stop and restores both instantly for 30 seconds', () => {
  for (const [seed, success] of [[seedNear(0.2499, 0.25), true], [seedNear(0.25, 0.2501), false]]) {
    const { s, e, a, b } = setup();
    Object.assign(a, { level: 4, xp: C.TUNING.crewXpThresholds[3] });
    s.seed = seed;
    assert.equal(sim.controlOccupiedElevator(s, 5, 'stop').ok, true);
    assert.equal(e.loveT, success ? 30 : 0);
    if (success) {
      assert.equal(a.hp, sim.crewMax(a));
      assert.equal(a.stamina, sim.crewMax(a));
      assert.equal(b.hp, sim.crewMax(b));
      assert.equal(b.stamina, sim.crewMax(b));
    }
    const rng = s.seed;
    assert.equal(sim.controlOccupiedElevator(s, 5, 'stop').ok, false);
    assert.equal(s.seed, rng);
    const saved = sim.deserialize(sim.serialize(s));
    assert.equal(saved.elevators[5].manualStop, true);
    assert.equal(saved.elevators[5].loveT, e.loveT);
    advance(saved, 30);
    assert.equal(saved.elevators[5].loveT, 0);
    assert.equal(saved.elevators[5].pos, 5.5);
  }
});

test('same genders, floor-level stops and unoccupied cabins cannot trigger emergency love', () => {
  for (const mode of ['same', 'floor', 'empty']) {
    const { s, e, a, b } = setup();
    if (mode === 'same') b.gender = a.gender;
    if (mode === 'floor') e.pos = 5;
    if (mode === 'empty') e.riders = [];
    s.seed = seedNear(0, 0.01);
    const rng = s.seed;
    assert.equal(sim.controlOccupiedElevator(s, 5, 'stop').ok, mode !== 'empty');
    assert.equal(s.seed, rng);
    assert.equal(e.loveT, 0);
  }
});

test('passengers and pets leave an open emergency-stopped elevator and replan without boarding again', () => {
  const { s, e, a, b } = setup();
  const passengers = ['regular', 'dog'].map((kind) => {
    const p = sim.spawnPerson(s, 0, 10, kind);
    Object.assign(p, { state: 'riding', floor: 5, elev: e.id, leg: 10, lastElev: e.id });
    return p;
  });
  const waiting = sim.spawnPerson(s, 5, 10, 'regular');
  Object.assign(waiting, { state: 'waiting', floor: 5, x: sim.doorX(e.idx), elev: e.id, leg: 10, replan: 100 });
  Object.assign(e, { pos: 5, phase: 'idle', doorT: 0, riders: [a.id, b.id, ...passengers.map((p) => p.id)] });
  assert.equal(sim.controlOccupiedElevator(s, e.idx, 'stop').ok, true);
  advance(s, 1);
  assert.ok(passengers.every((p) => e.riders.includes(p.id)), 'closed doors must retain riders');
  assert.equal(sim.controlOccupiedElevator(s, e.idx, 'open').ok, true);
  for (let t = 0; t < 10 && passengers.some((p) => e.riders.includes(p.id)); t += 0.05) advance(s, 0.05);
  assert.ok(passengers.every((p) => !e.riders.includes(p.id)));
  assert.ok(passengers.every((p) => p.floor === 5 && p.dest === 10));
  assert.ok(passengers.every((p) => p.avoidedElev === e.id));
  assert.ok(!e.riders.includes(waiting.id), 'waiting passengers must not board a stopped elevator');
  assert.ok(e.riders.includes(a.id) && e.riders.includes(b.id), 'controlled staff remain aboard');
  assert.equal(e.pos, 5);
  assert.equal(e.phase, 'open');
  const saved = sim.deserialize(sim.serialize(s));
  advance(s, 2);
  advance(saved, 2);
  assert.equal(sim.serialize(saved), sim.serialize(s));
  assert.ok(passengers.every((p) => !e.riders.includes(p.id)));
});

test('building-wide emergency stop lets passengers exit at open doors even without staff aboard', () => {
  const s = sim.createState(214);
  const e = s.elevators[5];
  const p = sim.spawnPerson(s, 0, 10, 'regular');
  Object.assign(p, { state: 'riding', floor: 5, elev: e.id, leg: 10, lastElev: e.id });
  Object.assign(e, { pos: 5, phase: 'open', doorT: 1, riders: [p.id] });
  assert.equal(sim.stopAllElevators(s).ok, true);
  advance(s, 0.05);
  assert.ok(!e.riders.includes(p.id));
  assert.equal(e.pos, 5);
  assert.equal(e.manualStop, true);
});

test('an alien exits an open stopped cabin while controlled staff stay aboard', () => {
  const s = sim.createState(215);
  s.day = 2;
  s.minutes = 180;
  s.porkArrivalDay = 2;
  sim.step(s, 0, { noPeople: true });
  const alien = s.invasion.aliens[0];
  const e = s.elevators[5];
  const crew = s.crew[1];
  Object.assign(crew, { state: 'riding', liftId: e.id, liftTarget: null });
  Object.assign(alien, { state: 'active', floor: 5, lift: { id: e.id, leg: 10, phase: 'riding', wait: 0 } });
  Object.assign(e, { pos: 5, phase: 'open', doorT: 1, manualStop: true, riders: [crew.id, alien.id] });
  advance(s, 0.05);
  assert.ok(!e.riders.includes(alien.id));
  assert.equal(alien.lift, undefined);
  assert.equal(alien.floor, 5);
  assert.ok(alien.liftCool > 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('dogs exiting a stopped service elevator can replan and be saved', () => {
  const s = sim.createState(216);
  const e = s.elevators.find((lift) => lift.service);
  const crew = s.crew[1];
  const dog = sim.spawnPerson(s, 0, 10, 'dog');
  Object.assign(crew, { state: 'riding', liftId: e.id, liftTarget: null });
  Object.assign(dog, { state: 'riding', floor: 5, elev: e.id, leg: 10, serviceRide: true, lastElev: e.id });
  Object.assign(e, { pos: 5, phase: 'open', doorT: 1, manualStop: true, riders: [crew.id, dog.id] });
  advance(s, 0.05);
  assert.ok(!e.riders.includes(dog.id));
  assert.equal(dog.serviceRide, false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('staff and Star Patrol can remove people, pets and aliens from a stopped elevator', () => {
  const s = sim.createState(49);
  const e = s.elevators.find((lift) => lift.service);
  const staff = s.crew[1];
  Object.assign(staff, { state: 'riding', liftId: e.id, hp: 40, stamina: 40 });
  const person = sim.spawnPerson(s, 5, 0, 'regular');
  const pet = sim.spawnPerson(s, 5, 0, 'dog');
  Object.assign(person, { state: 'riding', floor: 5, x: 200 });
  Object.assign(pet, { state: 'riding', floor: 5, x: 220 });
  Object.assign(e, { pos: 5, phase: 'idle', manualStop: true, riders: [staff.id, person.id, pet.id] });

  assert.equal(sim.controlOccupiedElevator(s, s.elevators.indexOf(e), 'remove', undefined, person.id).ok, true);
  assert.equal(e.riders.includes(person.id), false);
  assert.equal(person.state, 'waiting');
  assert.equal(person.floor, 5);
  assert.equal(sim.removeElevatorRider(s, s.elevators.indexOf(e), pet.id).ok, true);
  assert.equal(e.riders.includes(pet.id), false);
  assert.equal(pet.state, 'waiting');

  s.invasion = { phase: 'roam', patrol: { phase: 'hunt', members: [] }, aliens: [], police: { officers: [] } };
  const patrol = { id: 'patrol-remove-test', name: 'Patrol Tester', state: 'active', hp: 40, stamina: 40 };
  s.invasion.patrol.members.push(patrol);
  Object.assign(patrol, { state: 'active', hp: 40, stamina: 40, lift: { id: e.id, leg: 5, phase: 'riding' } });
  e.riders = [patrol.id];
  const alien = { id: 'alien-remove-test', name: 'Test Alien', type: 'doodlosaur', state: 'active', floor: 5, x: 200 };
  s.invasion.aliens.push(alien);
  Object.assign(alien, { state: 'active', floor: 5, x: 200, lift: { id: e.id, leg: 5, phase: 'riding' } });
  e.riders.push(alien.id);
  assert.equal(sim.patrolCommand(s, patrol.id, { type: 'removeElevatorRider', target: alien.id }).ok, true);
  assert.equal(e.riders.includes(alien.id), false);
  assert.equal(alien.lift, undefined);
  assert.equal(alien.state, 'active');

  assert.equal(sim.controlOccupiedElevator(s, s.elevators.indexOf(e), 'fixStop').ok, true);
  assert.equal(e.manualStop, false);
});

test('door operations hold at served floors and cabin control cannot override fire lockdown or a fault', () => {
  const { s, e } = setup();
  e.pos = 5;
  e.phase = 'idle';
  assert.equal(sim.controlOccupiedElevator(s, 5, 'open').ok, true);
  advance(s, 1);
  assert.equal(e.phase, 'open');
  advance(s, 2);
  assert.equal(e.phase, 'open');
  assert.equal(sim.controlOccupiedElevator(s, 5, 'close').ok, true);
  advance(s, 1);
  assert.equal(e.phase, 'idle');
  assert.equal(e.doorT, 0);
  s.fireLockdown = true;
  assert.equal(sim.controlOccupiedElevator(s, 5, 'floor', 10).ok, false);
  s.fireLockdown = false;
  e.broken = true;
  assert.equal(sim.controlOccupiedElevator(s, 5, 'open').ok, false);
  e.broken = false;
  assert.equal(sim.controlOccupiedElevator(s, 5, 'floor', 10).ok, true);
});

test('occupied service elevator can select floors and release an emergency stop without jumping', () => {
  const { s, a, b } = setup();
  const e = s.elevators.find((lift) => lift.service);
  s.elevators[5].riders = [];
  Object.assign(e, { pos: 5.5, phase: 'moving', dir: 1, stops: [10], riders: [a.id, b.id], doorT: 0 });
  a.liftId = b.liftId = e.id;
  assert.equal(sim.controlOccupiedElevator(s, e.idx, 'stop').ok, true);
  assert.equal(sim.controlOccupiedElevator(s, e.idx, 'release').ok, true);
  advance(s, 0.05);
  assert.ok(e.pos > 5.5 && e.pos < 6);
  assert.equal(sim.controlOccupiedElevator(s, e.idx, 'floor', 12).ok, true);
  assert.ok(e.stops.includes(12));
  assert.equal(sim.controlOccupiedElevator(s, e.idx, 'release').ok, false);
  assert.equal(sim.controlOccupiedElevator(s, e.idx, 'stop').ok, true);
  e.stops = [];
  const before = e.pos;
  assert.equal(sim.controlOccupiedElevator(s, e.idx, 'release').ok, true);
  assert.ok(e.stops.includes(6));
  assert.equal(e.pos, before);
  e.broken = true;
  assert.equal(sim.controlOccupiedElevator(s, e.idx, 'release').ok, false);
});

test('crew-only breakdowns require rescue, drain crew, and retain survivors until evacuation', () => {
  const s = sim.createState(44);
  const e = s.elevators.find((lift) => lift.service);
  const c = s.crew[1];
  Object.assign(c, { state: 'riding', liftId: e.id, liftTarget: null, hp: 10, stamina: 20 });
  e.riders = [c.id];
  sim.breakdown(s, e, 5.4);
  assert.ok(s.incidents.some((inc) => inc.type === 'trapped' && inc.elev === e.id));
  assert.match(sim.dispatchElevatorTechnician(s, e.idx).msg, /rescue team/);
  advance(s, 2);
  assert.ok(Math.abs(c.hp - 9) < 1e-8);
  assert.ok(Math.abs(c.stamina - 18) < 1e-8);
  Object.assign(c, { hp: 0.01, stamina: 0.01 });
  s.seed = seedNear(0.1, 0.2);
  advance(s, 0.05);
  assert.equal(c.state, 'riding');
  assert.equal(sim.callService(s, 'rescue').ok, true);
  s.elevators.forEach((lift) => { lift.oos = true; });
  for (let i = 0; i < 5000 && e.riders.includes(c.id); i++) advance(s, 0.05);
  assert.ok(!e.riders.includes(c.id));
  advance(s, 0.05);
  assert.equal(c.state, 'down');
  assert.ok(s.incidents.some((inc) => inc.type === 'injury' && inc.crewVictim === c.id));
  assert.ok(s.incidents.some((inc) => inc.type === 'malfunction' && inc.elev === e.id));
});

test('occupied service elevators can break naturally, and rescue evacuates every crew member and tenant', () => {
  const s = sim.createState(47);
  const e = s.elevators.find((lift) => lift.service);
  const crew = s.crew.slice(1, 3);
  for (const c of crew) Object.assign(c, { state: 'riding', liftId: e.id, liftTarget: null });
  const tenant = sim.spawnPerson(s, 5, 10, 'regular');
  tenant.state = 'riding';
  Object.assign(e, { pos: 5.9, dir: 1, phase: 'moving', stops: [10], riders: [...crew.map((c) => c.id), tenant.id] });
  const original = C.TUNING.baseBreakChance;
  try {
    C.TUNING.baseBreakChance = 100;
    advance(s, 0.2);
  } finally {
    C.TUNING.baseBreakChance = original;
  }
  assert.equal(e.broken, true);
  assert.equal(tenant.state, 'trapped');
  assert.equal(sim.callService(s, 'rescue').ok, true);
  for (let i = 0; i < 2000 && e.riders.length; i++) advance(s, 0.05);
  assert.equal(e.riders.length, 0);
  assert.ok(crew.every((c) => c.state !== 'riding' && c.liftId === null));
  assert.notEqual(tenant.state, 'trapped');
});

test('older saves with crew in a malfunctioning cabin become rescuable', () => {
  const s = sim.createState(48);
  const e = s.elevators.find((lift) => lift.service);
  const c = s.crew[1];
  Object.assign(c, { state: 'riding', liftId: e.id });
  e.riders = [c.id];
  sim.breakdown(s, e, 5.4);
  s.incidents.find((inc) => inc.elev === e.id).type = 'malfunction';
  delete c.trappedHeartAttackRolled;
  const restored = sim.deserialize(sim.serialize(s));
  assert.ok(restored.incidents.some((inc) => inc.type === 'trapped' && inc.elev === e.id));
  assert.equal(sim.callService(restored, 'rescue').ok, true);
});

test('heart attack rolls once at the 10% boundary and persists until rescue', () => {
  for (const [seed, death] of [[seedNear(0.0999, 0.1), true], [seedNear(0.1, 0.1001), false]]) {
    let s = sim.createState(45);
    let e = s.elevators.find((lift) => lift.service);
    let c = s.crew[1];
    Object.assign(c, { state: 'riding', liftId: e.id, liftTarget: null, hp: 0.01, stamina: 0.01 });
    e.riders = [c.id];
    sim.breakdown(s, e, 5.4);
    s.seed = seed;
    advance(s, 0.05);
    assert.equal(c.state, death ? 'dead' : 'riding');
    assert.equal(c.hp, 0);
    assert.equal(c.stamina, 0);
    assert.ok(e.riders.includes(c.id));
    assert.equal(c.trappedHeartAttackRolled, true);
    if (!death) {
      assert.deepEqual(sim.crewActions(s, c.id, 5, sim.doorX(e.idx)), []);
      assert.equal(sim.performAction(s, c.id, { eat: true }), false);
      assert.equal(sim.commandCrew(s, c.id, 0, 100), false);
    }
    s = sim.deserialize(sim.serialize(s));
    e = s.elevators.find((lift) => lift.service);
    c = s.crew[1];
    const afterRoll = s.seed;
    advance(s, 1);
    assert.equal(s.seed, afterRoll);
    assert.equal(sim.callService(s, 'rescue').ok, true);
    for (let i = 0; i < 2000 && e.riders.includes(c.id); i++) advance(s, 0.05);
    assert.ok(!e.riders.includes(c.id));
    advance(s, 0.05);
    assert.equal(c.state, death ? 'dead' : 'down');
    assert.equal(c.trappedHeartAttackRolled, false);
    assert.ok(s.incidents.some((inc) => inc.type === (death ? 'corpse' : 'injury') && inc.crewVictim === c.id));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('a trapped manager dying of a heart attack ends the game', () => {
  const s = sim.createState(46);
  const e = s.elevators.find((lift) => lift.service);
  const c = s.crew.find((person) => person.role === 'manager');
  Object.assign(c, { state: 'riding', liftId: e.id, hp: 0, stamina: 0 });
  e.riders = [c.id];
  sim.breakdown(s, e, 5.4);
  s.seed = seedNear(0, 0.1);
  advance(s, 0.05);
  assert.equal(c.state, 'dead');
  assert.ok(s.over);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});
