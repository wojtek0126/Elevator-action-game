const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;

function setup(day = 10) {
  const s = sim.createState(44);
  s.day = day;
  s.minutes = 180;
  s.porkArrivalDay = day;
  s.holidayRollDay = day;
  s.curiousBusTriggered = true;
  for (const crew of s.crew) Object.assign(crew, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X });
  return s;
}

test('shift 10 rocket arrives once at 09:00, with six saved 200 HP aliens and landing lines', () => {
  const s = setup();
  s.minutes = 179;
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.curvidoodlerWave, null);
  s.minutes = 180;
  sim.step(s, 0, { noPeople: true });
  assert.deepEqual(s.invasion.aliens.map((a) => [a.type, a.hp]),
    Array(6).fill(['curvidoodler', 200]));
  assert.ok(s.events.some((e) => e.towerSceneFocus && /battle rocket/.test(e.text)));
  let restored = sim.deserialize(sim.serialize(s));
  sim.advance(restored, 7.1, { noPeople: true, noIncidents: true });
  restored = sim.deserialize(sim.serialize(restored));
  sim.advance(restored, 4.1, { noPeople: true, noIncidents: true });
  assert.equal(restored.curvidoodlerWave.dialogueStep, 4);
  assert.equal(restored.invasion.aliens.length, 6);
  assert.ok(restored.events.some((e) => e.text === 'Kill everyone and find that bastard'));
  sim.step(restored, 0, { noPeople: true });
  assert.equal(restored.invasion.aliens.length, 6);
  const old = setup(9);
  delete old.curvidoodlerWave;
  assert.equal(sim.deserialize(sim.serialize(old)).curvidoodlerWave, null);
});

test('arrival preserves an existing alien invasion, craft, patrol state and explosives', () => {
  const s = setup(2);
  sim.step(s, 0, { noPeople: true });
  const inv = s.invasion;
  const original = inv.aliens.slice();
  inv.shipKind = 'rapRocket';
  inv.shipT = 2;
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 0, x: 60, hp: 100, stamina: 100 });
  s.upgrades.starPatrol = true;
  s.money = 100000;
  assert.equal(sim.callStarPatrol(s, manager.id).ok, true);
  const patrol = inv.patrol;
  const charge = { id: s.nextId++, type: 'grenade', floor: 4, x: 200,
    remaining: 2, owner: patrol.members[0].id, armed: false, sniffT: 0 };
  inv.explosives.push(charge);
  s.day = 10;
  s.minutes = 180;
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.invasion, inv);
  assert.equal(inv.shipKind, 'rapRocket');
  assert.equal(inv.shipT, 2);
  assert.equal(inv.patrol, patrol);
  assert.equal(inv.explosives[0], charge);
  assert.deepEqual(inv.aliens.slice(0, original.length), original);
  assert.equal(inv.aliens.filter((a) => a.type === 'curvidoodler').length, 6);
  assert.ok(sim.deserialize(sim.serialize(s)));
});

test('arrival does not replace a delayed boss or a simultaneous milestone wave', () => {
  const s = setup();
  s.slimeyTriggered = true;
  const boss = sim.addIncident(s, 'slimey', 4, 200, { mode: 'inspecting', targetX: 340, laserT: 10 });
  s.shp = C.TUNING.alienWaveMilestone;
  const chance = C.TUNING.alienWaveChance;
  C.TUNING.alienWaveChance = 1;
  try { sim.step(s, 0, { noPeople: true }); }
  finally { C.TUNING.alienWaveChance = chance; }
  assert.ok(s.incidents.includes(boss));
  assert.equal(s.invasion.aliens.filter((a) => a.type === 'curvidoodler').length, 6);
  assert.ok(s.invasion.aliens.some((a) => a.type !== 'curvidoodler'));
  assert.ok(sim.deserialize(sim.serialize(s)));
});

test('dialogue waits for a landed speaker and interrupted toilet use is cleared', () => {
  const s = setup();
  sim.step(s, 0, { noPeople: true });
  for (const a of s.invasion.aliens) Object.assign(a, { state: 'ko', koT: 30 });
  sim.advance(s, 12.1, { noPeople: true, noIncidents: true });
  assert.equal(s.curvidoodlerWave.dialogueStep, 0);
  const a = s.invasion.aliens[0];
  Object.assign(a, { state: 'active', mode: 'wander', dropT: 0 });
  sim.step(s, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(s.curvidoodlerWave.dialogueStep, 4);
  const spot = sim.toiletLocations(s)[0];
  Object.assign(a, { state: 'ko', floor: spot.floor, x: spot.x, koT: 10 });
  a.curvidoodler.toilet = { phase: 'using', floor: spot.floor, x: spot.x, remaining: 10 };
  sim.step(s, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(a.curvidoodler.toilet, undefined);
  assert.ok(sim.deserialize(sim.serialize(s)));
});

test('Curvidoodler lasers respect accuracy, damage and door cover', () => {
  const s = setup();
  sim.step(s, 0, { noPeople: true });
  Object.assign(s.curvidoodlerWave, { dialogueStep: 4, elapsed: 12 });
  const [shooter, ...others] = s.invasion.aliens;
  for (const a of others) a.state = 'arrested';
  Object.assign(shooter, { mode: 'wander', dropT: 0, floor: 4, x: 150 });
  shooter.curvidoodler.floorWait = 2 / C.TUNING.gameMinutesPerSecond;
  const target = s.crew[0];
  Object.assign(target, { state: 'idle', floor: 4, x: 170, hp: 100, goal: null, task: null });
  const accuracy = C.TUNING.curvidoodlerAccuracy;
  try {
    C.TUNING.curvidoodlerAccuracy = 0;
    shooter.curvidoodler.shotT = 0;
    sim.step(s, 0.05, { noPeople: true, noIncidents: true });
    assert.equal(target.hp, 100);
    C.TUNING.curvidoodlerAccuracy = 1;
    shooter.curvidoodler.shotT = 0;
    sim.step(s, 0.05, { noPeople: true, noIncidents: true });
    assert.equal(target.hp, 85);
    target.doorCover = { phase: 'covered' };
    shooter.curvidoodler.shotT = 0;
    sim.step(s, 0.05, { noPeople: true, noIncidents: true });
    assert.equal(target.hp, 85);
  } finally { C.TUNING.curvidoodlerAccuracy = accuracy; }
});

test('Curvidoodlers descend using stairs after two in-game minutes per floor', () => {
  const s = setup();
  sim.step(s, 0, { noPeople: true });
  s.curvidoodlerWave.dialogueStep = 4;
  s.curvidoodlerWave.elapsed = 11;
  const a = s.invasion.aliens[0];
  Object.assign(a, { mode: 'wander', dropT: 0, x: 8, floor: 10 });
  a.curvidoodler.floorWait = 2 / C.TUNING.gameMinutesPerSecond;
  sim.advance(s, 0.6, { noPeople: true, noIncidents: true });
  assert.equal(a.floor, 10);
  for (let i = 0; i < 150 && a.floor === 10; i++) sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(a.floor, 9);
  assert.ok(!a.lift);
  assert.ok(sim.deserialize(sim.serialize(s)));
});

test('a toilet blow soils the user and returning comrades attack it', () => {
  const s = setup();
  sim.step(s, 0, { noPeople: true });
  s.curvidoodlerWave.dialogueStep = 4;
  s.curvidoodlerWave.elapsed = 11;
  const [victim, attacker, ...others] = s.invasion.aliens;
  for (const a of others) a.state = 'arrested';
  const spot = sim.toiletLocations(s)[0];
  Object.assign(victim, { mode: 'wander', dropT: 0, floor: spot.floor, x: spot.x });
  victim.curvidoodler.toilet = { phase: 'using', floor: spot.floor, x: spot.x, remaining: 10 };
  assert.ok(sim.deserialize(sim.serialize(s)));
  Object.assign(attacker, { mode: 'wander', dropT: 0, floor: spot.floor, x: spot.x + 20 });
  attacker.curvidoodler.floorWait = 0.5;
  s.toiletValveSequence = { floor: spot.floor, tier: 2, remaining: 0.01 };
  sim.step(s, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(victim.state, 'ko');
  assert.equal(victim.stains.poo, true);
  assert.equal(victim.curvidoodler.toiletBlown, true);
  victim.state = 'active';
  victim.koT = 0;
  victim.blastRagT = 0;
  const hitChance = C.TUNING.curvidoodlerAccuracy;
  C.TUNING.curvidoodlerAccuracy = 1;
  try {
    sim.step(s, 0.05, { noPeople: true, noIncidents: true });
    assert.equal(victim.hp, 185);
    assert.ok(sim.deserialize(sim.serialize(s)));
  } finally { C.TUNING.curvidoodlerAccuracy = hitChance; }
});
