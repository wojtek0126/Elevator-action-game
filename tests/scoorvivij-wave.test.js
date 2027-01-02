const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;

function setup(day = 24) {
  const s = sim.createState(24);
  s.day = day;
  s.minutes = 180;
  s.porkArrivalDay = day;
  s.holidayRollDay = day;
  s.curiousBusTriggered = true;
  for (const crew of s.crew) Object.assign(crew, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X });
  return s;
}

test('shift 24 battle rocket lands once with four Curvidoodlers and two 1000 HP Scoorvivijs', () => {
  const s = setup();
  s.minutes = 179;
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.scoorvivijWave, null);
  s.minutes = 180;
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.invasion.aliens.filter((a) => a.type === 'curvidoodler').length, 4);
  const scoorvivijs = s.invasion.aliens.filter((a) => a.type === 'scoorvivij');
  assert.equal(scoorvivijs.length, 2);
  assert.ok(scoorvivijs.every((a) => a.hp === 1000 && a.stairsOnly));
  assert.ok(s.events.some((e) => e.towerSceneFocus && /battle rocket/.test(e.text)));
  assert.equal(sim.deserialize(sim.serialize(s)).scoorvivijWave.elapsed, 0);
  sim.advance(s, 11.1, { noPeople: true, noIncidents: true });
  assert.equal(s.scoorvivijWave.dialogueStep, 2);
  assert.ok(s.events.some((e) => e.text === 'Kill all humans anyway.'));
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.invasion.aliens.filter((a) => a.type === 'scoorvivij').length, 2);
});

test('Scoorvivijs tentacle attacks deal seven damage at two-tile range and never hit cover', () => {
  const s = setup();
  sim.step(s, 0, { noPeople: true });
  const scoor = s.invasion.aliens.find((a) => a.type === 'scoorvivij');
  const visitor = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(scoor, { mode: 'wander', dropT: 0, floor: 4, x: 180 });
  Object.assign(scoor.scoorvivij, { attackT: 0, tentacleT: 0, throwT: 2 });
  Object.assign(visitor, { state: 'waiting', floor: 4, x: 220, hp: 100 });
  const accuracy = C.TUNING.scoorvivijTentacleAccuracy;
  try {
    C.TUNING.scoorvivijTentacleAccuracy = 1;
    sim.step(s, 0.05, { noPeople: true, noIncidents: true });
    assert.equal(visitor.hp, 93);
    visitor.doorCover = { kind: 'wc', floor: 4, x: visitor.x, t: 0 };
    scoor.scoorvivij.tentacleT = 0;
    sim.step(s, 0.05, { noPeople: true, noIncidents: true });
    assert.equal(visitor.hp, 93);
  } finally { C.TUNING.scoorvivijTentacleAccuracy = accuracy; }
});

test('a close Scoorvivij throw deals 30 damage, can knock a visitor out, and survives save/load', () => {
  const s = setup();
  sim.step(s, 0, { noPeople: true });
  const scoor = s.invasion.aliens.find((a) => a.type === 'scoorvivij');
  const visitor = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(scoor, { mode: 'wander', dropT: 0, floor: 4, x: 180 });
  Object.assign(scoor.scoorvivij, { attackT: 0, tentacleT: 0, throwT: 0 });
  Object.assign(visitor, { state: 'waiting', floor: 4, x: 188, hp: 100 });
  const chance = C.TUNING.scoorvivijKnockoutChance;
  try {
    C.TUNING.scoorvivijKnockoutChance = 1;
    sim.step(s, 0.05, { noPeople: true, noIncidents: true });
    assert.equal(visitor.hp, 70);
    assert.equal(visitor.state, 'knockedOut');
    assert.ok(visitor.blastRagT > 0);
    assert.ok(sim.deserialize(sim.serialize(s)));
  } finally { C.TUNING.scoorvivijKnockoutChance = chance; }
});

test('Scoorvivijs pursue by stairs and never board elevators', () => {
  const s = setup();
  sim.step(s, 0, { noPeople: true });
  const scoor = s.invasion.aliens.find((a) => a.type === 'scoorvivij');
  const visitor = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(scoor, { mode: 'wander', dropT: 0, floor: 8, x: 180 });
  Object.assign(scoor.scoorvivij, { attackT: 0, tentacleT: 0, throwT: 0 });
  Object.assign(visitor, { state: 'waiting', floor: 4, x: 260 });
  sim.step(s, 0.5, { noPeople: true, noIncidents: true });
  assert.equal(scoor.lift, undefined);
  assert.ok(!s.elevators.some((e) => e.riders.includes(scoor.id)));
  assert.ok(sim.deserialize(sim.serialize(s)));
});

test('legacy saves migrate the wave marker and invalid Scoorvivij timers are rejected', () => {
  const old = setup(23);
  delete old.scoorvivijWave;
  assert.equal(sim.deserialize(sim.serialize(old)).scoorvivijWave, null);
  const s = setup();
  sim.step(s, 0, { noPeople: true });
  const alien = s.invasion.aliens.find((a) => a.type === 'scoorvivij');
  alien.scoorvivij.attackT = 0.66;
  assert.throws(() => sim.deserialize(sim.serialize(s)), /Invalid or incompatible save/);
});
