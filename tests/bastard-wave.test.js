const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

require('../js/config.js');
require('../js/sim.js');

const { sim, config: C } = globalThis.KOE;

function arrive(seed = 731) {
  const state = sim.createState(seed);
  state.day = C.BASTARD_WAVE.day;
  state.minutes = C.BASTARD_WAVE.arrivalMinute - 1;
  sim.step(state, 0.5, { noPeople: true });
  return state;
}

test('the shift-21 starter save starts with $30,000 and schedules the correct wave', () => {
  const file = path.join(__dirname, '../saves/king-of-elevators-shift-21-30000.json');
  const state = sim.deserialize(fs.readFileSync(file, 'utf8'));
  assert.equal(state.day, 21);
  assert.equal(state.minutes, 0);
  assert.equal(state.money, 30000);
  assert.equal(state.bastardWave.phase, 'complete');
  assert.equal(state.bastardWave.day, 13);
  assert.equal(state.slimeyLastDay, 14);
  state.minutes = C.BASTARD_WAVE.secondArrivalMinute;
  sim.step(state, 0, { noPeople: true });
  assert.equal(state.incidents.filter((inc) => inc.type === 'bastard').length, 6);
  assert.equal(state.incidents.filter((inc) => inc.type === 'slimey').length, 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
});

test('the $50,000 starter saves load at the requested shifts with appropriate encounters', () => {
  for (const [day, slimeyLastDay, previousWaveDay, previousWaveNum] of [
    [21, 14, 13, 1], [33, 28, 21, 2], [34, 28, 33, 3], [36, 35, 35, 5],
  ]) {
    const file = path.join(__dirname, `../saves/king-of-elevators-shift-${day}-50000.json`);
    const state = sim.deserialize(fs.readFileSync(file, 'utf8'));
    assert.equal(state.day, day);
    assert.equal(state.minutes, 0);
    assert.equal(state.money, 50000);
    assert.equal(state.slimeyLastDay, slimeyLastDay);
    assert.equal(state.bastardWave.phase, 'complete');
    assert.equal(state.bastardWave.day, previousWaveDay);
    assert.equal(state.bastardWave.num, previousWaveNum);
    sim.step(state, 0, { noPeople: true });
    assert.equal(state.incidents.filter((inc) => inc.type === 'slimey').length, 0);
    state.minutes = day === 21 ? C.BASTARD_WAVE.secondArrivalMinute : C.BASTARD_WAVE.arrivalMinute;
    sim.step(state, 0, { noPeople: true });
    const bastards = state.incidents.filter((inc) => inc.type === 'bastard');
    assert.equal(bastards.length, day === 21 || day === 33 ? 6 : 0);
    if (day === 33) assert.equal(bastards.at(-1).bastard.name, 'Dietrich Voss');
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
  }
});

test('Marcus-unlocked starter saves retain $50,000 and let the manager call him', () => {
  for (const day of [21, 33, 34, 36]) {
    const file = path.join(__dirname, `../saves/king-of-elevators-shift-${day}-50000-marcus.json`);
    const state = sim.deserialize(fs.readFileSync(file, 'utf8'));
    assert.equal(state.day, day);
    assert.equal(state.money, 50000);
    assert.equal(state.valeUnlocked, true);
    const manager = state.crew.find((member) => member.role === 'manager');
    assert.equal(sim.callMarcusVale(state, manager.id).ok, true);
    assert.equal(state.money, 49000);
    assert.equal(state.vale.name, 'Marcus Vale');
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
  }
});

test('seven named Bastards arrive at 07:00 with the configured weapons and rappel dialogue', () => {
  const state = arrive();
  const bastards = state.incidents.filter((inc) => inc.type === 'bastard');
  assert.equal(state.bastardWave.phase, 'rappel');
  assert.deepEqual(bastards.map((inc) => inc.bastard.name), C.BASTARD_WAVE.members.map((member) => member.name));
  assert.equal(bastards.filter((inc) => inc.bastard.weapon === 'pistol').length, 5);
  assert.equal(bastards.filter((inc) => inc.bastard.weapon === 'shotgun').length, 2);
  assert.deepEqual(bastards.map((inc) => inc.hp), [200, 200, 200, 200, 200, 250, 250]);
  assert.equal(state.events.some((event) => /Where is Voss\?/.test(event.text)), true);
  assert.deepEqual(sim.deserialize(sim.serialize(state)).bastardWave, state.bastardWave);
});

test('shift 21 spawns four blue shotgun and two red machine-gun Bastards once', () => {
  let state = sim.createState(730);
  state.day = 21;
  state.minutes = C.BASTARD_WAVE.secondArrivalMinute;
  sim.step(state, 0, { noPeople: true });
  const bastards = state.incidents.filter((inc) => inc.type === 'bastard');
  assert.equal(bastards.length, 6);
  assert.deepEqual(bastards.map((inc) => inc.hp), [250, 250, 250, 250, 300, 300]);
  assert.deepEqual(bastards.map((inc) => inc.bastard.weapon),
    ['shotgun', 'shotgun', 'shotgun', 'shotgun', 'machinegun', 'machinegun']);
  state = sim.deserialize(sim.serialize(state));
  sim.step(state, 0, { noPeople: true });
  assert.equal(state.incidents.filter((inc) => inc.type === 'bastard').length, 6);
});

test('a shift-21 Bastard produces a tier-two Slimey-style ghost after being killed', () => {
  let state = sim.createState(735);
  state.day = 21;
  state.minutes = C.BASTARD_WAVE.secondArrivalMinute;
  state.upgrades.starPatrol = true;
  state.money = 100000;
  sim.step(state, 0, { noPeople: true });
  assert.equal(sim.callStarPatrol(state, state.crew[0].id).ok, true);
  const captain = state.invasion.patrol.members[0];
  state.invasion.patrol.phase = 'hunt';
  Object.assign(captain, { floor: 29, x: 200 });
  const target = state.incidents.find((inc) => inc.type === 'bastard');
  Object.assign(target, { floor: 29, x: 210, hp: 1 });
  Object.assign(target.bastard, { phase: 'floorWait', shotT: 3, waitT: 60, roamX: 210 });
  state.bastardWave.phase = 'active';
  assert.ok(sim.patrolCommand(state, captain.id, { type: 'npcShoot', kind: 'incident', target: target.id }).ok);
  for (let i = 0; i < 200 && state.incidents.includes(target); i++) {
    sim.advance(state, 0.1, { noPeople: true, noIncidents: true });
  }
  assert.ok(!state.incidents.includes(target));
  const casualty = state.casualties.find((entry) => entry.actorId === target.id);
  assert.equal(casualty.identity, 'bastard2');
  assert.equal(casualty.tier, 2);
  state = sim.deserialize(sim.serialize(state));
  state.minutes = 18 * 60;
  sim.shitHappens(state, 1000, 'test');
  sim.step(state, 0.05, { noPeople: true });
  const ghost = state.incidents.find((inc) => inc.id === state.casualties.find((entry) => entry.actorId === target.id).ghostId);
  assert.ok(ghost?.slimeyGooGhost);
  assert.equal(ghost.attackKind, 'slimeyGoo');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
});

test('a shift-21 machine-gunner fires five 5-HP shots per second with Patrol accuracy', () => {
  const state = sim.createState(735);
  state.day = 21;
  state.minutes = C.BASTARD_WAVE.secondArrivalMinute;
  sim.step(state, 0, { noPeople: true });
  const gunner = state.incidents.find((inc) => inc.bastard?.weapon === 'machinegun');
  state.incidents = [gunner];
  state.people = [];
  state.crew.forEach((c) => { c.state = 'hidden'; });
  const victim = state.crew[0];
  Object.assign(victim, { state: 'idle', floor: -1, x: 200, hp: 10000 });
  Object.assign(gunner, { floor: -1, x: 210 });
  Object.assign(gunner.bastard, { phase: 'roam', shotT: 0, roamT: 8, roamX: 210 });
  state.bastardWave.phase = 'active';
  state.events = [];
  const previous = C.BASTARD_WAVE.machinegun.hitChance;
  try {
    C.BASTARD_WAVE.machinegun.hitChance = 1;
    for (let i = 0; i < 200; i++) {
      Object.assign(victim, { state: 'idle', floor: -1, x: 200 });
      sim.step(state, 0.05, { noPeople: true, noIncidents: true });
    }
  } finally { C.BASTARD_WAVE.machinegun.hitChance = previous; }
  const shots = state.events.filter((event) => event.sfx === 'gunfire').length;
  assert.ok(shots >= 49 && shots <= 51);
  assert.equal(10000 - victim.hp, shots * C.TUNING.patrolDamage);
  assert.equal(previous, C.TUNING.patrolHitChance);
});

test('shotgun slugs travel before dealing damage and survive saves and shooter removal', () => {
  let state = sim.createState(735);
  state.day = 21;
  state.minutes = C.BASTARD_WAVE.secondArrivalMinute;
  sim.step(state, 0, { noPeople: true });
  const gunner = state.incidents.find((inc) => inc.bastard?.weapon === 'shotgun');
  state.incidents = [gunner];
  state.people = [];
  state.crew.forEach((c) => { c.floor = 0; });
  const victim = state.crew[0];
  Object.assign(victim, { state: 'idle', floor: -1, x: 200, hp: 100 });
  Object.assign(gunner, { floor: -1, x: 240 });
  Object.assign(gunner.bastard, { phase: 'roam', shotT: 0, roamT: 8, roamX: 240 });
  state.bastardWave.phase = 'active';
  const previous = C.BASTARD_WAVE.shotgun.hitChance;
  try {
    C.BASTARD_WAVE.shotgun.hitChance = 1;
    sim.step(state, 0.05, { noPeople: true, noIncidents: true });
  } finally { C.BASTARD_WAVE.shotgun.hitChance = previous; }
  assert.equal(state.bastardShots.length, 1);
  assert.equal(victim.hp, 100);
  const missingTarget = sim.deserialize(sim.serialize(state));
  missingTarget.crew.shift();
  assert.doesNotThrow(() => sim.advance(missingTarget, 0.2, { noPeople: true, noIncidents: true }));
  assert.equal(missingTarget.bastardShots.length, 0);
  const malformed = JSON.parse(sim.serialize(state));
  malformed.bastardShots[0].remaining = -1;
  assert.throws(() => sim.deserialize(JSON.stringify(malformed)), /Invalid or incompatible save/);
  state = sim.deserialize(sim.serialize(state));
  state.incidents = [];
  sim.advance(state, 0.2, { noPeople: true, noIncidents: true });
  assert.equal(state.crew[0].hp, 100 - C.BASTARD_WAVE.shotgun.damage);
  assert.equal(state.bastardShots.length, 0);
  sim.advance(state, 0.2, { noPeople: true, noIncidents: true });
  assert.equal(state.crew[0].hp, 100 - C.BASTARD_WAVE.shotgun.damage);
});

test('shotgun slugs miss targets that move away before impact', () => {
  const state = sim.createState(735);
  state.day = 21;
  state.minutes = C.BASTARD_WAVE.secondArrivalMinute;
  sim.step(state, 0, { noPeople: true });
  const gunner = state.incidents.find((inc) => inc.bastard?.weapon === 'shotgun');
  state.incidents = [gunner];
  state.crew.forEach((c) => { c.floor = 0; });
  const victim = state.crew[0];
  Object.assign(victim, { state: 'idle', floor: -1, x: 200, hp: 100 });
  Object.assign(gunner, { floor: -1, x: 240 });
  Object.assign(gunner.bastard, { phase: 'roam', shotT: 0, roamT: 8, roamX: 240 });
  state.bastardWave.phase = 'active';
  const previous = C.BASTARD_WAVE.shotgun.hitChance;
  try {
    C.BASTARD_WAVE.shotgun.hitChance = 1;
    sim.step(state, 0.05, { noPeople: true, noIncidents: true });
  } finally { C.BASTARD_WAVE.shotgun.hitChance = previous; }
  assert.equal(state.bastardShots.length, 1);
  victim.floor = 0;
  sim.advance(state, 0.2, { noPeople: true, noIncidents: true });
  assert.equal(victim.hp, 100);
  assert.equal(state.bastardShots.length, 0);
});

test('missed shotgun slugs travel without injuring their target', () => {
  const state = sim.createState(735);
  state.day = 21;
  state.minutes = C.BASTARD_WAVE.secondArrivalMinute;
  sim.step(state, 0, { noPeople: true });
  const gunner = state.incidents.find((inc) => inc.bastard?.weapon === 'shotgun');
  state.incidents = [gunner];
  state.crew.forEach((c) => { c.floor = 0; });
  const victim = state.crew[0];
  Object.assign(victim, { state: 'idle', floor: -1, x: 200, hp: 100 });
  Object.assign(gunner, { floor: -1, x: 240 });
  Object.assign(gunner.bastard, { phase: 'roam', shotT: 0, roamT: 8, roamX: 240 });
  state.bastardWave.phase = 'active';
  const previous = C.BASTARD_WAVE.shotgun.hitChance;
  try {
    C.BASTARD_WAVE.shotgun.hitChance = 0;
    sim.step(state, 0.05, { noPeople: true, noIncidents: true });
  } finally { C.BASTARD_WAVE.shotgun.hitChance = previous; }
  assert.equal(state.bastardShots[0].hit, false);
  assert.notEqual(state.bastardShots[0].x, victim.x);
  sim.advance(state, 0.2, { noPeople: true, noIncidents: true });
  assert.equal(victim.hp, 100);
  assert.equal(state.bastardShots.length, 0);
});

test('Marcus grenades target Bastards and damage those in the blast across saves', () => {
  const state = arrive(736);
  state.valeUnlocked = true;
  state.money = 10000;
  assert.ok(sim.buyUpgrade(state, 'valeGrenades').ok);
  assert.ok(sim.callMarcusVale(state, state.crew[0].id).ok);
  const bastards = state.incidents.filter((inc) => inc.type === 'bastard');
  const [target, nearby, distant] = bastards;
  Object.assign(target, { floor: 4, x: 200, hp: 25 });
  Object.assign(nearby, { floor: 4, x: 230 });
  Object.assign(distant, { floor: 4, x: 231 });
  Object.assign(state.vale, { floor: 4, x: 160, fireT: 100 });
  assert.ok(sim.throwValeGrenade(state, 'incident', target.id).ok);
  const restored = sim.deserialize(sim.serialize(state));
  state.valeGrenades[0].remaining = restored.valeGrenades[0].remaining = 1e-8;
  sim.step(state, 0, { noPeople: true, noIncidents: true });
  sim.step(restored, 0, { noPeople: true, noIncidents: true });
  assert.ok(!state.incidents.some((inc) => inc.id === target.id));
  assert.equal(nearby.hp, 175);
  assert.equal(distant.hp, 200);
  assert.ok(state.casualties.some((entry) => entry.actorId === target.id && entry.cause.includes('Marcus Vale')));
  assert.equal(sim.serialize(restored), sim.serialize(state));
});

test('a toilet-blown Bastard fires one third as often with half accuracy until clean', () => {
  let state = sim.createState(735);
  state.day = 21;
  state.minutes = C.BASTARD_WAVE.secondArrivalMinute;
  sim.step(state, 0, { noPeople: true });
  let gunner = state.incidents.find((inc) => inc.bastard?.weapon === 'machinegun');
  gunner.bastard.toiletBlown = true;
  gunner.stains = { poo: true };
  state = sim.deserialize(sim.serialize(state));
  gunner = state.incidents.find((inc) => inc.bastard?.weapon === 'machinegun');
  state.incidents = [gunner];
  state.people = [];
  state.crew.forEach((c) => { c.state = 'hidden'; });
  const victim = state.crew[0];
  Object.assign(victim, { state: 'idle', floor: -1, x: 200, hp: 10000 });
  Object.assign(gunner, { floor: -1, x: 210 });
  Object.assign(gunner.bastard, { phase: 'roam', shotT: 0, roamT: 8, roamX: 210 });
  state.bastardWave.phase = 'active';
  state.events = [];
  const previous = C.BASTARD_WAVE.machinegun.hitChance;
  try {
    C.BASTARD_WAVE.machinegun.hitChance = 1;
    for (let i = 0; i < 600; i++) {
      Object.assign(victim, { state: 'idle', floor: -1, x: 200 });
      sim.step(state, 0.05, { noPeople: true, noIncidents: true });
    }
  } finally { C.BASTARD_WAVE.machinegun.hitChance = previous; }
  const shots = state.events.filter((event) => event.sfx === 'gunfire').length;
  const hits = (10000 - victim.hp) / C.TUNING.patrolDamage;
  assert.ok(shots >= 49 && shots <= 51);
  assert.ok(hits >= 15 && hits <= 35);
  delete gunner.stains.poo;
  sim.step(state, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(gunner.bastard.toiletBlown, undefined);
});

test('a toilet-blown Bastard seeks his colleagues and they exchange fire across saves', () => {
  let state = arrive(737);
  state.bastardWave.phase = 'active';
  const [soiled, colleague] = state.incidents.filter((inc) => inc.type === 'bastard');
  state.incidents = [soiled, colleague];
  state.people = [];
  state.crew.forEach((crew) => Object.assign(crew, {
    state: 'hidden', floor: C.STAFF_HIDEOUT_FLOOR, x: C.STAFF_HIDEOUT_X,
  }));
  Object.assign(soiled, { floor: 4, x: sim.STAIRS_CX, stains: { poo: true } });
  Object.assign(soiled.bastard, { phase: 'roam', toiletBlown: true, shotT: 0 });
  Object.assign(colleague, { floor: 5, x: sim.STAIRS_CX + 30 });
  Object.assign(colleague.bastard, { phase: 'floorWait', waitT: 60, roamT: 8,
    roamX: colleague.x, shotT: 0 });
  sim.advance(state, 1, { noPeople: true, noIncidents: true });
  assert.ok(soiled.bastard.friendlyStairsT > 0);
  assert.equal(soiled.bastard.friendlyStairsDir, 1);
  const invalid = JSON.parse(sim.serialize(state));
  invalid.incidents.find((inc) => inc.id === soiled.id).bastard.friendlyStairsDir = 2;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  state = sim.deserialize(sim.serialize(state));
  const loadedSoiled = state.incidents.find((inc) => inc.id === soiled.id);
  const loadedColleague = state.incidents.find((inc) => inc.id === colleague.id);
  const previous = C.BASTARD_WAVE.pistol.hitChance;
  try {
    C.BASTARD_WAVE.pistol.hitChance = 1;
    sim.advance(state, 12, { noPeople: true, noIncidents: true });
  } finally { C.BASTARD_WAVE.pistol.hitChance = previous; }
  assert.equal(loadedSoiled.floor, 5);
  assert.ok(loadedSoiled.hp < 200);
  assert.ok(loadedColleague.hp < 200);
  assert.equal(loadedSoiled.bastard.friendlyAlert, true);
  assert.ok(state.events.some((event) => event.text === 'Shit lives! Kill it!'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
});

test('a Bastard killed by friendly fire cannot shoot after being removed', () => {
  const state = arrive(738);
  state.bastardWave.phase = 'active';
  const [colleague, soiled] = state.incidents.filter((inc) => inc.type === 'bastard');
  state.incidents = [colleague, soiled];
  state.people = [];
  state.crew.forEach((crew) => { crew.state = 'hidden'; });
  Object.assign(colleague, { floor: 4, x: 200 });
  Object.assign(colleague.bastard, { phase: 'roam', shotT: 0 });
  Object.assign(soiled, { floor: 4, x: 210, hp: 1, stains: { poo: true } });
  Object.assign(soiled.bastard, { phase: 'roam', shotT: 0, toiletBlown: true });
  state.events = [];
  const previous = C.BASTARD_WAVE.pistol.hitChance;
  try {
    C.BASTARD_WAVE.pistol.hitChance = 1;
    sim.step(state, 0.05, { noPeople: true, noIncidents: true });
  } finally { C.BASTARD_WAVE.pistol.hitChance = previous; }
  assert.ok(!state.incidents.includes(soiled));
  assert.equal(state.events.filter((event) => event.sfx === 'gunfire').length, 1);
  assert.ok(state.casualties.some((entry) => entry.actorId === soiled.id));
});

test('Bastards hold the roof for three minutes, descend and use a WC in groups of one or two', () => {
  const state = arrive(732);
  sim.advance(state, C.BASTARD_WAVE.rappelSeconds + 0.2, { noPeople: true, noIncidents: true });
  const bastards = state.incidents.filter((inc) => inc.type === 'bastard');
  assert.ok(bastards.every((inc) => inc.bastard.phase === 'floorWait'));
  assert.ok(bastards.every((inc) => inc.bastard.waitT > 59 && inc.bastard.waitT <= 60));

  const spot = C.TOILETS[0];
  for (const bastard of bastards) {
    bastard.floor = spot.floor;
    bastard.x = spot.x;
    bastard.bastard.roamX = spot.x;
    bastard.bastard.waitT = 60;
  }
  state.bastardWave.toiletT = 0;
  sim.step(state, 0.05, { noPeople: true, noIncidents: true });
  const group = bastards.filter((inc) => inc.bastard.toilet);
  assert.ok(group.length >= 1 && group.length <= 2);
  assert.ok(group.every((inc) => inc.bastard.toilet.floor === spot.floor));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
});

test('a headshot kills an NPC and records the fatal headshot', () => {
  const state = arrive(733);
  sim.advance(state, C.BASTARD_WAVE.rappelSeconds + 0.2, { noPeople: true, noIncidents: true });
  state.crew = [];
  state.people = [];
  const person = sim.spawnPerson(state, 1, 0, 'regular');
  Object.assign(person, { floor: 29, x: 138, state: 'waiting', terror: undefined, dining: null });
  const bastard = state.incidents.find((inc) => inc.type === 'bastard');
  Object.assign(bastard, { floor: 29, x: 130, face: 1 });
  Object.assign(bastard.bastard, { phase: 'floorWait', shotT: 0, waitT: 60, roamX: 130 });

  const oldHitChance = C.BASTARD_WAVE.pistol.hitChance;
  const oldHeadshotChance = C.BASTARD_WAVE.headshotChance;
  try {
    C.BASTARD_WAVE.pistol.hitChance = 1;
    C.BASTARD_WAVE.headshotChance = 1;
    sim.step(state, 0.05, { noPeople: true, noIncidents: true });
  } finally {
    C.BASTARD_WAVE.pistol.hitChance = oldHitChance;
    C.BASTARD_WAVE.headshotChance = oldHeadshotChance;
  }
  assert.equal(state.people.includes(person), false);
  assert.ok(state.casualties.some((casualty) => casualty.cause.includes('Headshot') && casualty.name === person.name));
  assert.ok(state.incidents.some((inc) => inc.type === 'corpse' && inc.victim === person.name));
});

test('called police exchange fire with and damage a Bastard', () => {
  const state = arrive(736);
  const bastard = state.incidents.find((inc) => inc.type === 'bastard');
  state.incidents = [bastard];
  state.people = [];
  state.crew = [];
  state.bastardWave.phase = 'active';
  Object.assign(bastard, { floor: 29, x: 150 });
  Object.assign(bastard.bastard, { phase: 'roam', shotT: 5, roamT: 8, roamX: 150 });
  state.money = 100000;
  assert.equal(sim.callService(state, 'police').ok, true);
  const officer = state.responders.find((responder) => responder.kind === 'police');
  Object.assign(officer, { phase: 'work', floor: 29, x: 160, gunT: 0, inc: bastard.id });

  sim.advance(state, 20, { noPeople: true, noIncidents: true });
  assert.ok(!state.incidents.includes(bastard) || bastard.hp < C.BASTARD_WAVE.pistol.hp);
});

test('Star Patrol can be called for a Bastard-only encounter without existing alien state', () => {
  const state = arrive(734);
  state.upgrades.starPatrol = true;
  state.money = 100000;
  const manager = state.crew.find((member) => member.role === 'manager');
  const result = sim.callStarPatrol(state, manager.id);
  assert.equal(result.ok, true);
  assert.ok(state.invasion.patrol);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
});

test('Star Patrol defeats Bastards and the wave achievement waits for the last one', () => {
  const state = arrive(737);
  state.upgrades.starPatrol = true;
  state.money = 100000;
  assert.equal(sim.callStarPatrol(state, state.crew[0].id).ok, true);
  const patrol = state.invasion.patrol;
  patrol.phase = 'hunt';
  const captain = patrol.members[0];
  Object.assign(captain, { floor: 29, x: 200 });
  state.bastardWave.phase = 'active';
  const bastards = state.incidents.filter((inc) => inc.type === 'bastard');
  for (const bastard of bastards) {
    Object.assign(bastard, { floor: 29, x: 210, hp: 1 });
    Object.assign(bastard.bastard, { phase: 'floorWait', shotT: 3, waitT: 60, roamX: 210 });
  }
  const shoot = (target) => {
    assert.equal(sim.patrolCommand(state, captain.id, { type: 'npcShoot', kind: 'incident', target: target.id }).ok, true);
    for (let i = 0; i < 200 && state.incidents.includes(target); i++) {
      sim.advance(state, 0.1, { noPeople: true, noIncidents: true });
    }
    assert.ok(!state.incidents.includes(target));
  };
  shoot(bastards[0]);
  assert.ok(!state.achievements.unlocked['event:bastardDefeat']);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
  for (const bastard of bastards.slice(1)) shoot(bastard);
  assert.equal(state.achievements.unlocked['event:bastardDefeat'], true);
  assert.ok(state.casualties.some((casualty) => casualty.name === bastards[0].bastard.name));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
});

test('an active Bastard encounter keeps the shift open until the wave is resolved', () => {
  const state = arrive(735);
  state.minutes = C.TUNING.shiftMinutes - 0.01;
  state.bastardWave.phase = 'active';
  state.incidents.filter((inc) => inc.type === 'bastard').forEach((inc) => {
    inc.bastard.phase = 'floorWait';
    inc.bastard.waitT = 60;
  });
  sim.advance(state, 0.01, { noPeople: true, noIncidents: true });
  assert.equal(state.minutes, C.TUNING.shiftMinutes);
  assert.equal(state.dayEnded, false);
  assert.equal(state.bastardWave.overtime, true);

  state.incidents = state.incidents.filter((inc) => inc.type !== 'bastard');
  sim.step(state, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(state.dayEnded, true);
  assert.equal(state.bastardWave.phase, 'complete');
});
