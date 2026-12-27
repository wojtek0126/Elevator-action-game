const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const T = config.TUNING;
const opts = { noPeople: true, noIncidents: true };
const advance = (s, n) => sim.advance(s, n, opts);
const save = (s) => sim.deserialize(sim.serialize(s));
const tune = (values, fn) => {
  const before = Object.fromEntries(Object.keys(values).map((key) => [key, T[key]]));
  Object.assign(T, values);
  try { return fn(); } finally { Object.assign(T, before); }
};

function setup() {
  const s = sim.createState(44);
  s.day = 2;
  s.minutes = T.invasionStartSeconds * T.gameMinutesPerSecond;
  s.money = 100000;
  s.upgrades.starPatrol = true;
  sim.step(s, 0, { noPeople: true });
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  const p = s.invasion.patrol;
  p.phase = 'hunt';
  for (const m of p.members) Object.assign(m, { floor: 4, x: 200 });
  for (const a of s.invasion.aliens) Object.assign(a, { state: 'ko', koT: 999, mode: 'wander', floor: 8, x: 300 });
  for (const c of s.crew) Object.assign(c, { state: 'hidden', floor: config.STAFF_HIDEOUT_FLOOR, x: config.STAFF_HIDEOUT_X });
  Object.assign(s.crew[0], { state: 'idle', floor: 4, x: 200 });
  return { s, p, body: p.members[0], carrier: s.crew[0] };
}

function dead(m) {
  Object.assign(m, { state: 'dead', hp: 0, order: null, draggedBy: null, rescueCarrier: null });
}

function until(s, predicate, limit = 100) {
  for (let t = 0; t < limit && !predicate(); t += 0.1) advance(s, 0.1);
  assert.ok(predicate(), 'condition did not occur');
}

test('auto attack is per-member opt-in and fires at the nearest visible alien', () => {
  tune({ patrolHitChance: 1, curvinoxRetaliationChance: 0 }, () => {
    const { s, p, body } = setup();
    const [farther, nearest] = s.invasion.aliens;
    Object.assign(farther, { state: 'active', floor: 4, x: 230, wcDone: true, tf: 4, tx: 230 });
    Object.assign(nearest, { state: 'active', floor: 4, x: 210, wcDone: true, tf: 4, tx: 210 });
    sim.step(s, 0, opts);
    assert.equal(body.order, null);
    assert.equal(sim.patrolCommand(s, body.id, { type: 'autoAttack', enabled: true }).ok, true);
    const hp = nearest.hp;
    advance(s, 0.25);
    assert.equal(body.order?.type, 'shoot');
    assert.equal(body.order.target, nearest.id);
    assert.equal(body.order.autoAttack, true);
    assert.ok(nearest.hp < hp);
    assert.ok(p.members.slice(1).every((m) => !m.autoAttack && !m.order));
  });
});

test('auto attack yields to manual orders, rescue and cease-fire and stops without cancelling manual work', () => {
  const { s, body } = setup();
  const alien = s.invasion.aliens[0];
  Object.assign(alien, { state: 'active', floor: 4, x: 210, wcDone: true, tf: 4, tx: 210 });
  assert.equal(sim.patrolCommand(s, body.id, { type: 'autoAttack', enabled: true }).ok, true);
  assert.equal(sim.patrolCommand(s, body.id, { type: 'move', floor: 4, x: 300 }).ok, true);
  sim.step(s, 0, opts);
  assert.equal(body.order.type, 'move');
  sim.patrolCommand(s, body.id, { type: 'autoAttack', enabled: false });
  assert.equal(body.order.type, 'move');
  body.order = null;
  sim.patrolCommand(s, body.id, { type: 'autoAttack', enabled: true });
  sim.step(s, 0, opts);
  assert.equal(body.order.autoAttack, true);
  sim.patrolCommand(s, body.id, { type: 'autoAttack', enabled: false });
  assert.equal(body.order, null);
  assert.equal(body.firing, false);
  sim.patrolCommand(s, body.id, { type: 'autoAttack', enabled: true });
  const casualty = s.invasion.patrol.members[1];
  dead(casualty);
  casualty.x = 280;
  assert.equal(sim.dragPatrolMember(s, body.id, casualty.id).ok, true);
  sim.step(s, 0, opts);
  assert.equal(body.order.type, 'drag');
  sim.patrolCommand(s, body.id, { type: 'move', floor: 4, x: 200 });
  body.order = null;
  s.invasion.aliens.slice(1).forEach((a) => { a.state = 'dead'; });
  sim.step(s, 0, opts);
  assert.equal(s.invasion.patrol.holdFire, true);
  assert.equal(body.order, null);
});

test('auto attack ignores unavailable targets and pauses during recovery or transport', () => {
  const { s, body } = setup();
  const alien = s.invasion.aliens[0];
  sim.patrolCommand(s, body.id, { type: 'autoAttack', enabled: true });
  Object.assign(alien, { floor: 4, x: 210, wcDone: true, tf: 4, tx: 210 });
  sim.step(s, 0, opts);
  assert.equal(body.order, null, 'knocked-out aliens are not automatic targets');
  alien.state = 'active';
  alien.floor = 5;
  sim.step(s, 0, opts);
  assert.equal(body.order, null, 'aliens on other floors are not visible');
  alien.floor = 4;
  alien.x = body.x + T.patrolRange + 1;
  sim.step(s, 0, opts);
  assert.equal(body.order, null, 'out-of-range aliens are not chased');
  alien.x = 210;
  body.eatT = 10;
  sim.step(s, 0, opts);
  assert.equal(body.order, null);
  body.eatT = 0;
  body.stamina = 0;
  sim.step(s, 0, opts);
  assert.equal(body.order, null);
  body.stamina = body.maxStamina;
  const lift = s.elevators[0];
  lift.pos = 4;
  lift.broken = true;
  lift.riders.push(body.id);
  body.lift = { id: lift.id, phase: 'riding' };
  sim.step(s, 0, opts);
  assert.equal(body.order, null, 'trapped riders cannot fire');
  delete body.lift;
  lift.riders = [];
  Object.assign(body, { floor: 4, x: 200 });
  sim.step(s, 0, opts);
  assert.equal(body.order?.autoAttack, true);
  alien.floor = 5;
  sim.step(s, 0, opts);
  assert.equal(body.order, null, 'automatic attacks stop when the target leaves sight');
  dead(body);
  assert.equal(sim.patrolCommand(s, body.id, { type: 'autoAttack', enabled: false }).ok, false);
});

test('auto attack survives saves, defaults off for old saves and rejects malformed toggles', () => {
  const { s, body } = setup();
  assert.equal(sim.patrolCommand(s, body.id, { type: 'autoAttack', enabled: 'yes' }).ok, false);
  sim.patrolCommand(s, body.id, { type: 'autoAttack', enabled: true });
  assert.equal(save(s).invasion.patrol.members[0].autoAttack, true);
  assert.equal(save(s).invasion.patrol.members[1].autoAttack, false);
  const legacy = JSON.parse(sim.serialize(s));
  legacy.invasion.patrol.members.forEach((m) => { delete m.autoAttack; });
  assert.ok(sim.deserialize(JSON.stringify(legacy)).invasion.patrol.members.every((m) => m.autoAttack === false));
  legacy.invasion.patrol.members[0].autoAttack = 'yes';
  assert.throws(() => sim.deserialize(JSON.stringify(legacy)));
});

test('Curvinox returns fire only against a nearby attacker, with independent attempts and accuracy', () => {
  tune({ curvinoxRetaliationChance: 1, curvinoxRetaliationHitChance: 1, patrolHitChance: 0 }, () => {
    const { s, p } = setup();
    const a = s.invasion.aliens[0], m = p.members[0];
    Object.assign(a, { state: 'active', mode: 'wander', floor: 4, x: 210, retaliationT: 3, wcDone: true, tf: 4, tx: 210 });
    m.order = { type: 'shoot', target: a.id };
    const hp = m.hp;
    advance(s, 0.05);
    assert.equal(m.hp, hp - 6);
    assert.ok(s.events.some((event) => event.kind === 'blood' && event.x === m.x));
    a.retaliationT = 3;
    T.curvinoxRetaliationHitChance = 0;
    advance(s, 0.05);
    assert.equal(m.hp, hp - 6);
    T.curvinoxRetaliationHitChance = 1;
    a.state = 'ko';
    a.retaliationT = 3;
    advance(s, 0.05);
    assert.equal(m.hp, hp - 6);
    a.state = 'active';
    m.order = null;
    advance(s, 0.05);
    assert.equal(m.hp, hp - 6);
    m.order = { type: 'shoot', target: a.id };
    T.curvinoxRetaliationChance = 0;
    a.retaliationT = 3;
    advance(s, 0.05);
    assert.equal(m.hp, hp - 6);
  });
});

test('seeded Curvinox retaliation uses occasional fire and ten-percent accuracy', () => {
  tune({ patrolHitChance: 0 }, () => {
    const { s, body } = setup();
    const a = s.invasion.aliens[0];
    Object.assign(a, { state: 'active', mode: 'wander', floor: 4, x: 210, wcDone: true, tf: 4, tx: 210 });
    Object.assign(body, { hp: 20000, maxHp: 20000, order: { type: 'shoot', target: a.id } });
    let shots = 0, hits = 0;
    for (let i = 0; i < 2000; i++) {
      a.retaliationT = T.curvinoxRetaliationInterval;
      const beam = a.beam, hp = body.hp;
      sim.step(s, 0, opts);
      if (a.beam !== beam) shots++;
      if (body.hp < hp) {
        assert.equal(hp - body.hp, 6);
        hits++;
      }
    }
    assert.ok(shots > 900 && shots < 1100, 'expected roughly half of the 2000 opportunities to fire: ' + shots);
    assert.ok(hits / shots > 0.075 && hits / shots < 0.125, 'expected roughly 10% accuracy: ' + hits + '/' + shots);
  });
});

test('multiple deliveries wait for a single ambulance and persist through a new wave', () => {
    const { s, p, carrier } = setup();
    const [first, second] = p.members;
    dead(first);
    dead(second);
    Object.assign(first, { floor: -1, x: 420 });
    Object.assign(second, { floor: -1, x: 420 });
    Object.assign(carrier, { floor: -1, x: 420 });
    assert.equal(sim.dragPatrolMember(s, carrier.id, first.id).ok, true);
    until(s, () => s.spaceAmbulance.phase === 'treating');
    assert.equal(sim.dragPatrolMember(s, carrier.id, second.id).ok, true);
    until(s, () => s.spaceAmbulance.queue.includes(second.id));
    assert.equal(sim.dragPatrolMember(s, p.members[2].id, second.id).ok, false);
    const restored = save(s);
    assert.deepEqual(restored.spaceAmbulance.queue, [second.id]);
    s.invasion.phase = 'done';
    s.day = 3;
    s.shp = 3000;
    tune({ alienWaveChance: 1 }, () => sim.step(s, 0, { noPeople: true }));
    assert.equal(s.invasion.patrol, p);
    assert.equal(s.spaceAmbulance.patientId, first.id);
    assert.deepEqual(s.spaceAmbulance.queue, [second.id]);
    advance(s, 65);
    assert.equal(first.state, 'active');
    assert.equal(second.state, 'active');
  });

test('rescue replacement clears pending multitasking orders and preserves training', () => {
    const { s, body, carrier } = setup();
    assert.equal(sim.buyUpgrade(s, 'multitasking1', carrier.id).ok, true);
    assert.equal(sim.queueCrewAction(s, carrier.id, { floor: 4, x: 240 }).ok, true);
    assert.equal(sim.queueCrewAction(s, carrier.id, { floor: 4, x: 260 }).ok, true);
    assert.equal(carrier.goalQueue.length, 1);
    dead(body);
    assert.equal(sim.dragPatrolMember(s, carrier.id, body.id).ok, true);
    assert.equal(carrier.multitasking, 1);
    assert.equal(carrier.multitaskingOn, true);
    assert.deepEqual(carrier.goalQueue, []);
    assert.doesNotThrow(() => save(s));
  });

test('lethal shot marks a single corpse and prevents all commands and finale actions', () => {
  tune({ curvinoxRetaliationChance: 1, curvinoxRetaliationHitChance: 1, patrolHitChance: 0 }, () => {
    const { s, p, body } = setup();
    const a = s.invasion.aliens[0];
    Object.assign(a, { state: 'active', mode: 'wander', floor: 4, x: 210, retaliationT: 3, wcDone: true, tf: 4, tx: 210 });
    body.hp = 6;
    body.order = { type: 'shoot', target: a.id };
    advance(s, 0.05);
    assert.equal(body.state, 'dead');
    assert.equal(body.hp, 0);
    assert.equal(sim.patrolCommand(s, body.id, { type: 'burger' }).ok, false);
    assert.equal(sim.patrolCommand(s, body.id, { type: 'move', floor: 3, x: 100 }).ok, false);
    a.retaliationT = 3;
    advance(s, 0.1);
    assert.equal(s.events.filter((e) => e.text?.includes('has fallen')).length, 1);
    assert.equal(p.members.length, 3);
  });
});

test('a haunting ghost attaches to a patrol member and drains stamina', () => {
  const { s, p, body } = setup();
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: config.STAFF_HIDEOUT_FLOOR, x: config.STAFF_HIDEOUT_X }));
  p.holdFire = true;
  p.members.slice(1).forEach((m) => Object.assign(m, { floor: 8, x: 400 }));
  Object.assign(body, { floor: 4, x: 200, order: null, aboard: false });
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 1, haunting: true });
  advance(s, 0.05);
  assert.equal(ghost.hauntTarget, body.id);
  assert.equal(ghost.hauntAttached, true);
  const stamina = body.stamina;
  advance(s, 1);
  assert.ok(body.stamina <= stamina - 1 + 1e-6);
  assert.doesNotThrow(() => save(s));
});

test('staff carry bodies using stairs, cancellation drops and reserves only one carrier', () => {
  const { s, body, carrier, p } = setup();
  dead(body);
  body.x = 240;
  assert.equal(sim.dragPatrolMember(s, carrier.id, body.id).ok, true);
  assert.equal(sim.dragPatrolMember(s, p.members[1].id, body.id).ok, false);
  until(s, () => body.draggedBy === carrier.id);
  const x = body.x;
  assert.equal(sim.commandCrew(s, carrier.id, 4, 100), true);
  assert.equal(body.draggedBy, null);
  assert.equal(body.rescueCarrier, null);
  assert.equal(body.x, x);
  assert.equal(sim.dragPatrolMember(s, carrier.id, body.id).ok, true);
  until(s, () => body.draggedBy === carrier.id);
  until(s, () => carrier.state === 'stairs');
  assert.equal(body.floor, carrier.floor);
  assert.equal(body.x, carrier.x);
  carrier.hp = 0;
  advance(s, 0.05);
  assert.equal(body.draggedBy, null);
  assert.equal(body.rescueCarrier, null);
});

test('patrol carrier retains a rescue after a rejected command and drops it on a valid new order', () => {
  const { s, p, body } = setup();
  const carrier = p.members[1];
  dead(body);
  assert.equal(sim.dragPatrolMember(s, carrier.id, body.id).ok, true);
  until(s, () => body.draggedBy === carrier.id);
  assert.equal(sim.patrolCommand(s, carrier.id, { type: 'move', x: NaN, floor: 4 }).ok, false);
  assert.equal(body.draggedBy, carrier.id);
  assert.equal(sim.patrolCommand(s, carrier.id, { type: 'move', x: 150, floor: 4 }).ok, true);
  assert.equal(body.draggedBy, null);
  assert.equal(body.rescueCarrier, null);
});

test('automatic recovery drops the body and does not resume a stale rescue reservation', () => {
  const { s, body, carrier } = setup();
  dead(body);
  assert.equal(sim.dragPatrolMember(s, carrier.id, body.id).ok, true);
  until(s, () => body.draggedBy === carrier.id);
  s.upgrades.autoRecovery = true;
  carrier.stamina = 1;
  advance(s, 0.05);
  assert.ok(carrier.autoRecovery);
  assert.equal(carrier.autoRecovery.resume, null);
  assert.equal(body.draggedBy, null);
  assert.equal(body.rescueCarrier, null);
  assert.doesNotThrow(() => save(s));
});

test('patrol can deliver after invasion ends and ambulance revives after the full treatment', () => {
  const { s, p, body } = setup();
  const carrier = p.members[1];
  dead(body);
  Object.assign(body, { floor: -1, x: 420 });
  Object.assign(carrier, { floor: -1, x: 420 });
  s.invasion.phase = 'done';
  assert.equal(sim.dragPatrolMember(s, carrier.id, body.id).ok, true);
  until(s, () => s.spaceAmbulance.phase === 'arriving');
  assert.equal(body.floor, -1);
  assert.equal(body.x, config.LITTER_LIFT_X);
  until(s, () => s.spaceAmbulance.phase === 'treating');
  assert.equal(body.state, 'reviving');
  const xp = body.xp, id = body.id, maxHp = body.maxHp, maxStamina = body.maxStamina;
  const left = T.spaceAmbulanceTreatment - s.spaceAmbulance.timer;
  advance(s, left - 0.1);
  assert.equal(body.state, 'reviving');
  advance(s, 0.11);
  assert.equal(body.state, 'active');
  assert.equal(body.hp, maxHp);
  assert.equal(body.stamina, maxStamina);
  assert.equal(body.id, id);
  assert.equal(body.xp, xp);
  assert.equal(body.floor, -1);
  assert.equal(body.x, config.LITTER_LIFT_X);
  const quotes = s.events.filter((e) => [
    'juz nic sie nie da zrobić!', 'wstrzykuję substancję pozakosmiczną', 'udało się',
    'będziesz miał kutasa zamiast kciuka', 'albo nosa, heehee', 'spowrotem na front żołnieżu',
  ].includes(e.text)).map((e) => e.text);
  assert.deepEqual(quotes, ['juz nic sie nie da zrobić!', 'wstrzykuję substancję pozakosmiczną', 'udało się',
    'będziesz miał kutasa zamiast kciuka', 'albo nosa, heehee', 'spowrotem na front żołnieżu']);
});

test('reviving a fallen patrol member cancels their pending ghost without erasing the death', () => {
  tune({ curvinoxRetaliationChance: 1, curvinoxRetaliationHitChance: 1, patrolHitChance: 0 }, () => {
    const { s, p, body } = setup();
    const alien = s.invasion.aliens[0];
    Object.assign(alien, { state: 'active', mode: 'wander', floor: 4, x: 210, retaliationT: 3, wcDone: true, tf: 4, tx: 210 });
    Object.assign(body, { hp: 6, order: { type: 'shoot', target: alien.id } });
    advance(s, 0.05);
    assert.equal(body.state, 'dead');
    assert.equal(s.casualties.length, 1);
    assert.equal(s.casualties[0].tier, 4);
    assert.equal(s.casualties[0].ghost, 'pending');
    const carrier = p.members[1];
    Object.assign(body, { floor: -1, x: 420 });
    Object.assign(carrier, { floor: -1, x: 420 });
    s.invasion.phase = 'done';
    assert.equal(sim.dragPatrolMember(s, carrier.id, body.id).ok, true);
    until(s, () => body.state === 'active');
    assert.equal(s.casualties[0].ghost, 'cancelled');
    assert.deepEqual(save(s).casualties, s.casualties);
  });
});

test('all rescue phases save and migrate; malformed ambulance data is rejected', () => {
  const { s, body, carrier } = setup();
  dead(body);
  Object.assign(body, { floor: -1, x: 420 });
  Object.assign(carrier, { floor: -1, x: 420 });
  assert.equal(sim.dragPatrolMember(s, carrier.id, body.id).ok, true);
  assert.doesNotThrow(() => save(s));
  until(s, () => body.draggedBy === carrier.id);
  assert.doesNotThrow(() => save(s));
  until(s, () => s.spaceAmbulance.phase === 'arriving');
  assert.doesNotThrow(() => save(s));
  until(s, () => s.spaceAmbulance.phase === 'treating');
  const restored = save(s);
  advance(restored, 31);
  assert.equal(restored.invasion.patrol.members[0].state, 'active');
  const malformed = JSON.parse(sim.serialize(s));
  malformed.spaceAmbulance.timer = -1;
  assert.throws(() => sim.deserialize(JSON.stringify(malformed)));
  const invalidLaser = JSON.parse(sim.serialize(s));
  invalidLaser.invasion.aliens[0].retaliationT = -1;
  assert.throws(() => sim.deserialize(JSON.stringify(invalidLaser)));
  const legacy = JSON.parse(sim.serialize(setup().s));
  delete legacy.spaceAmbulance;
  for (const m of legacy.invasion.patrol.members) {
    delete m.state;
    delete m.draggedBy;
    delete m.rescueCarrier;
  }
  assert.equal(sim.deserialize(JSON.stringify(legacy)).spaceAmbulance.phase, 'idle');
});
