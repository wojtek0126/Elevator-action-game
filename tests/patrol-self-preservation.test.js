const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };

function setup() {
  const s = sim.createState(44);
  s.day = 2;
  s.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
  s.money = 100000;
  s.upgrades.starPatrol = true;
  sim.step(s, 0, { noPeople: true });
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  const p = s.invasion.patrol;
  p.phase = 'hunt';
  for (const m of p.members) Object.assign(m, { floor: 4, x: 200 });
  for (const a of s.invasion.aliens) Object.assign(a, { state: 'ko', koT: 9999, floor: 8, x: 300 });
  return { s, p, captain: p.members[0] };
}

test('Daniel and an idle Patrol member high-five once per encounter without fighting', () => {
  const { s, p, captain } = setup();
  p.members.slice(1).forEach((m) => { m.floor = 8; });
  const daniel = sim.addIncident(s, 'daniel', 4, 208, { targetFloor: 4, targetX: 208 });
  const hp = captain.hp;
  const stamina = captain.stamina;
  sim.step(s, 0, opts);
  assert.equal(daniel.highFiveT, 0.8);
  assert.equal(captain.highFiveT, 0.8);
  assert.equal(captain.hp, hp);
  assert.equal(captain.stamina, stamina);
  assert.equal(daniel.knockoutT, undefined);
  assert.equal(s.events.filter((event) => event.text?.includes('exchange a high five')).length, 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  sim.step(s, 0, opts);
  assert.equal(s.events.filter((event) => event.text?.includes('exchange a high five')).length, 1);
  captain.x = 260;
  sim.step(s, 0, opts);
  captain.x = 200;
  sim.step(s, 0, opts);
  assert.equal(s.events.filter((event) => event.text?.includes('exchange a high five')).length, 2);
});

test('training is bought per member and survives migration and saves', () => {
  const { s, p, captain } = setup();
  assert.equal(sim.buyUpgrade(s, 'patrolSelfPreservation', captain.id).ok, true);
  assert.equal(sim.buyUpgrade(s, 'patrolSelfPreservation', captain.id).ok, false);
  assert.equal(p.members[1].selfPreservation, false);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.invasion.patrol.members[0].selfPreservation, true);
  assert.equal(loaded.patrolTraining.slim, false);
  const legacy = JSON.parse(sim.serialize(s));
  delete legacy.patrolTraining;
  for (const m of legacy.invasion.patrol.members) delete m.selfPreservation;
  delete legacy.invasion.patrol.retreat;
  assert.equal(sim.deserialize(JSON.stringify(legacy)).invasion.patrol.members[0].selfPreservation, false);
  const invalid = JSON.parse(sim.serialize(s));
  invalid.invasion.patrol.members[0].selfPreservation = 'yes';
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
});

test('targeted trained patrol returns fire and dodges while manual CQC is preserved', () => {
  const { s, p, captain } = setup();
  sim.buyUpgrade(s, 'patrolSelfPreservation', captain.id);
  const alien = s.invasion.aliens[0];
  Object.assign(alien, { state: 'active', mode: 'wander', floor: 4, x: 230, wcDone: true, tf: 4, tx: 230 });
  Object.assign(captain, { defenseTarget: alien.id, defenseT: 3 });
  const before = captain.x;
  sim.advance(s, 0.1, opts);
  assert.equal(captain.order?.defensive, true);
  assert.equal(captain.order?.target, alien.id);
  assert.notEqual(captain.x, before);
  assert.ok(p.members.slice(1).every((m) => !m.order));
  captain.level = 3;
  captain.xp = 25;
  s.patrolXp.captain = 25;
  captain.maxHp = captain.maxStamina = 240;
  captain.order = { type: 'execution', target: alien.id };
  sim.advance(s, 0.05, opts);
  assert.equal(captain.order?.type, 'execution');
});

test('a targeted beam, including a miss, alerts only its trained recipient', () => {
  const { s, p, captain } = setup();
  sim.buyUpgrade(s, 'patrolSelfPreservation', captain.id);
  const alien = s.invasion.aliens[0];
  Object.assign(alien, { state: 'active', mode: 'wander', floor: 4, x: 270, wcDone: true, tf: 4, tx: 270,
    beam: { ox: 270, x: 210, floor: 4, t: 0.35, d: 0.35, target: captain.id } });
  sim.step(s, 0, opts);
  assert.equal(captain.defenseTarget, alien.id);
  assert.equal(captain.order?.defensive, true);
  assert.ok(p.members.slice(1).every((m) => !m.defenseT));
});

test('a sustained exchange occasionally starts a bounded roll', () => {
  const { s, captain } = setup();
  sim.buyUpgrade(s, 'patrolSelfPreservation', captain.id);
  const alien = s.invasion.aliens[0];
  const before = config.TUNING.patrolHitChance;
  config.TUNING.patrolHitChance = 0;
  try {
    let rolled = false;
    for (let i = 0; i < 300 && !rolled; i++) {
      Object.assign(alien, { state: 'active', mode: 'wander', floor: 4, x: 230, wcDone: true, tf: 4, tx: 230 });
      Object.assign(captain, { floor: 4, x: 200, defenseTarget: alien.id, defenseT: 3 });
      sim.advance(s, 0.05, opts);
      rolled = captain.rollT > 0;
    }
    assert.ok(rolled);
    assert.ok(captain.rollT <= 0.6 && captain.rollCooldown > 0);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  } finally {
    config.TUNING.patrolHitChance = before;
  }
});

test('critical trained captain retreats, waits 60 seconds and returns without replacing or healing members', () => {
  const { s, p, captain } = setup();
  sim.buyUpgrade(s, 'patrolSelfPreservation', captain.id);
  const alien = s.invasion.aliens[0];
  Object.assign(alien, { state: 'active', mode: 'wander', floor: 4, x: 230, wcDone: true, tf: 4, tx: 230 });
  Object.assign(captain, { hp: captain.maxHp * 0.1, defenseTarget: alien.id, defenseT: 3 });
  const ids = p.members.map((m) => m.id);
  sim.advance(s, 0.05, opts);
  assert.equal(p.phase, 'leaving');
  assert.equal(captain.say, 'spierdalamy tepe huje');
  for (const m of p.members) Object.assign(m, { floor: config.FLOORS - 1, x: 305 });
  sim.advance(s, 4.2, opts);
  assert.equal(p.phase, 'gone');
  assert.ok(p.members.every((m) => m.aboard));
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, false);
  const loaded = sim.deserialize(sim.serialize(s));
  sim.advance(loaded, 60, opts);
  assert.equal(sim.callStarPatrol(loaded, loaded.crew[0].id).ok, true);
  assert.deepEqual(loaded.invasion.patrol.members.map((m) => m.id), ids);
  assert.equal(loaded.invasion.patrol.members[0].hp, captain.hp);
  assert.equal(loaded.invasion.patrol.members[0].selfPreservation, true);
});

test('retreat movement is 20 percent faster and idle critical Tytus does not flee', () => {
  const normal = setup();
  const retreat = setup();
  for (const context of [normal, retreat]) {
    sim.buyUpgrade(context.s, 'patrolSelfPreservation', context.captain.id);
    context.captain.hp = 20;
    sim.step(context.s, 0, opts);
    assert.equal(context.p.phase, 'hunt');
    context.p.phase = 'leaving';
    context.p.retreat = context === retreat;
    Object.assign(context.captain, { floor: config.FLOORS - 1, x: 100, stairsOnly: true });
  }
  sim.advance(normal.s, 0.1, opts);
  sim.advance(retreat.s, 0.1, opts);
  assert.ok(Math.abs((retreat.captain.x - 100) / (normal.captain.x - 100) - 1.2) < 1e-8);
});
