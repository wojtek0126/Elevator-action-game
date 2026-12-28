const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };

function setupPatrol(seed = 44) {
  const s = sim.createState(seed);
  s.day = 2;
  s.porkArrivalDay = 2;
  s.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
  s.money = 100000;
  s.upgrades.starPatrol = true;
  sim.step(s, 0, { noPeople: true });
  s.incidents = s.incidents.filter((inc) => !['santa', 'grinch'].includes(inc.type));
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  const patrol = s.invasion.patrol;
  patrol.phase = 'hunt';
  patrol.members.forEach((member) => Object.assign(member, { floor: 4, x: 200 }));
  s.invasion.aliens.forEach((alien) => Object.assign(alien, { state: 'ko', koT: 9999, floor: 8, x: 300 }));
  return { s, captain: patrol.members[0] };
}

test('assassin waves trigger at 08:00 once and preserve each wave roster in saves', () => {
  for (const [day, hp, weaponCounts] of [
    [13, [250, 250, 250, 250, 250, 250, 250], { pistol: 5, shotgun: 2 }],
    [21, [250, 250, 250, 250, 300, 300], { shotgun: 4, machinegun: 2 }],
    [33, [300, 300, 300, 350, 350, 350, 500], { pistol: 3, shotgun: 3, rocket: 1 }],
  ]) {
    const s = sim.createState(103 + day);
    s.day = day;
    s.minutes = 119.9;
    sim.step(s, 0, { noPeople: true });
    assert.equal(s.incidents.filter((inc) => ['bastard', 'voss'].includes(inc.type)).length, 0);
    s.minutes = 120;
    sim.step(s, 0, { noPeople: true });
    const actors = s.incidents.filter((inc) => ['bastard', 'voss'].includes(inc.type));
    assert.equal(actors.length, hp.length);
    assert.deepEqual(actors.map((actor) => actor.hp), hp);
    for (const [weapon, count] of Object.entries(weaponCounts)) {
      assert.equal(actors.filter((actor) => actor.weapon === weapon).length, count);
    }
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    sim.step(s, 0, { noPeople: true });
    assert.equal(s.incidents.filter((inc) => ['bastard', 'voss'].includes(inc.type)).length, hp.length);
  }
});

test('Star Patrol can target and damage a Bastard with its NPC combat order', () => {
  const { s, captain } = setupPatrol();
  const target = sim.addIncident(s, 'bastard', 4, 200, {
    name: 'Black Suit: Renz', wave: 1, weapon: 'pistol', hp: 250, maxHp: 250,
    mode: 'roaming', arrivalT: 0, waitT: 0, targetFloor: 4, stairsT: 0, shotT: 0,
  });
  assert.equal(sim.patrolNpcTarget(s, 'incident', target.id), target);
  assert.ok(sim.patrolCommand(s, captain.id, {
    type: 'npcShoot', kind: 'incident', target: target.id,
  }).ok);
  for (let i = 0; i < 80 && target.hp === 250; i++) sim.advance(s, 0.1, opts);
  assert.ok(target.hp < 250);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('a defeated Bastard leaves a tiered casualty and the resulting state can be saved', () => {
  const { s, captain } = setupPatrol();
  const target = sim.addIncident(s, 'bastard', 4, 200, {
    name: 'Black Suit: Renz', wave: 1, weapon: 'pistol', hp: 1, maxHp: 250,
    mode: 'roaming', arrivalT: 0, waitT: 0, targetFloor: 4, stairsT: 0, shotT: 0,
  });
  assert.ok(sim.patrolCommand(s, captain.id, { type: 'npcShoot', kind: 'incident', target: target.id }).ok);
  for (let i = 0; i < 80 && s.incidents.includes(target); i++) sim.advance(s, 0.1, opts);
  assert.ok(!s.incidents.includes(target));
  assert.equal(s.casualties.find((entry) => entry.actorId === target.id).tier, 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('police responders engage Bastards with revolver damage and serializable attempt state', () => {
  const s = sim.createState(89);
  const target = sim.addIncident(s, 'bastard', 4, 200, {
    name: 'Black Suit: Renz', wave: 1, weapon: 'pistol', hp: 250, maxHp: 250,
    mode: 'roaming', arrivalT: 0, waitT: 0, targetFloor: 4, stairsT: 0, shotT: 0,
  });
  assert.ok(sim.callService(s, 'police').ok);
  const officer = s.responders.find((responder) => responder.kind === 'police' && responder.inc === target.id);
  assert.ok(officer);
  Object.assign(officer, { phase: 'work', floor: target.floor, x: target.x, gunT: 0 });
  target.policeAttempted = true;
  for (let i = 0; i < 50 && target.hp === 250; i++) sim.advance(s, 1, opts);
  assert.ok(target.hp < 250);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('knocked-out Voss survives a save and recovers after 30 seconds', () => {
  let s = sim.createState(84);
  const voss = sim.addIncident(s, 'voss', config.MIN_FLOOR, 200, {
    name: 'Ditrich Voss', wave: 3, weapon: 'rocket', hp: 0, maxHp: 500,
    mode: 'down', arrivalT: 0, waitT: 0, targetFloor: config.MIN_FLOOR,
    stairsT: 0, shotT: 0, knockoutT: 30, knockoutCause: 'voss', vossWakeT: 30,
  });
  s = sim.deserialize(sim.serialize(s));
  sim.advance(s, 30, opts);
  const recovered = s.incidents.find((inc) => inc.id === voss.id);
  assert.equal(recovered.hp, 1);
  assert.notEqual(recovered.mode, 'down');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('an active assassin keeps the shift running until the threat is gone', () => {
  let s = sim.createState(85);
  s.minutes = config.TUNING.shiftMinutes - 0.1;
  const target = sim.addIncident(s, 'bastard', config.MIN_FLOOR, 200, {
    name: 'Black Suit: Renz', wave: 1, weapon: 'pistol', hp: 250, maxHp: 250,
    mode: 'roaming', arrivalT: 0, waitT: 0, targetFloor: config.MIN_FLOOR, stairsT: 0, shotT: 0,
  });

  sim.advance(s, 1, opts);
  assert.equal(s.dayEnded, false);
  assert.equal(s.bastardSaga.overtime, true);
  s = sim.deserialize(sim.serialize(s));
  s.incidents = s.incidents.filter((inc) => inc.id !== target.id);
  sim.advance(s, 0.1, opts);
  assert.equal(s.dayEnded, true);
  assert.equal(s.bastardSaga.overtime, false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('red wave-two machine-gunners use Patrol fire rate, damage and accuracy', () => {
    const s = sim.createState(87);
    const target = sim.spawnPerson(s, 0, 1, 'regular');
    Object.assign(target, { floor: config.MIN_FLOOR, x: 200, state: 'waiting', hp: 10000 });
    const gunner = sim.addIncident(s, 'bastard', config.MIN_FLOOR, 200, {
      name: 'Red Uniform: Koval', wave: 2, weapon: 'machinegun', hp: 300, maxHp: 300,
      mode: 'roaming', arrivalT: 0, waitT: 0, targetFloor: config.MIN_FLOOR, stairsT: 0, shotT: 0,
    });
    s.events = [];
    for (let i = 0; i < 400; i++) {
      Object.assign(target, { floor: config.MIN_FLOOR, x: 200, state: 'waiting' });
      sim.step(s, 0.05, opts);
    }
    const shots = s.events.filter((event) => event.sfx === 'gunfire' && event.floor === gunner.floor);
    assert.ok(shots.length >= 90 && shots.length <= 101, String(shots.length));
    const hits = (10000 - target.hp) / config.TUNING.patrolDamage;
    assert.ok(Number.isInteger(hits));
    assert.ok(hits / shots.length > 0.15 && hits / shots.length < 0.45);
  });

test('wave-two casualties spawn saveable Slimey-style animal ghosts', () => {
    const s = sim.createState(91);
    s.day = 21;
    s.minutes = 1200;
    s.shp = 1000;
    s.casualties.push({
      name: 'Blue Uniform: Orlov', category: 'special', floor: 4, x: 200, cause: 'Shot',
      day: 21, minute: 100, tier: 2, ghost: 'pending', actorId: s.nextId++,
      specialType: 'bastard2', identity: 'bastard2',
    });
    sim.step(s, 0, { noPeople: true });
    const ghost = s.incidents.find((inc) => inc.type === 'ghost' && inc.identity === 'bastard2');
    assert.ok(ghost);
    assert.equal(ghost.slimeyGooGhost, true);
    assert.equal(ghost.attackKind, 'slimeyGoo');
    assert.equal(ghost.tier, 2);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  });
