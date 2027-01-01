const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim, config } = globalThis.KOE;

function finishShift(state) {
  state.minutes = config.TUNING.shiftMinutes - 0.01;
  sim.advance(state, 0.05, { noPeople: true, noIncidents: true });
}

test('completed shift pays exactly half the difference and only once', () => {
  const state = sim.createState(1);
  state.stats.joyDay = 101;
  state.stats.shpDay = 20;
  state.stats.moneyDay = 10;
  finishShift(state);
  assert.equal(state.summary.bonus, 40.5);
  assert.equal(state.money, config.TUNING.startMoney + 40.5);
  assert.equal(state.stats.moneyDay, 50.5);
  assert.equal(state.summary.money, 50.5);
  sim.advance(state, 1, { noPeople: true, noIncidents: true });
  assert.equal(state.money, config.TUNING.startMoney + 40.5);
  sim.nextDay(state);
  assert.equal(state.stats.moneyDay, 0);
  assert.equal(state.money, config.TUNING.startMoney + 40.5);
});

test('bonus cannot become a penalty when SHP exceeds joy', () => {
  const state = sim.createState(1);
  state.stats.joyDay = 10;
  state.stats.shpDay = 30;
  finishShift(state);
  assert.equal(state.summary.bonus, 0);
  assert.equal(state.money, config.TUNING.startMoney);
});

test('final shift also awards and records the bonus', () => {
  const state = sim.createState(1);
  state.day = config.TUNING.lastDay;
  state.stats.joyDay = 200;
  state.stats.shpDay = 40;
  finishShift(state);
  assert.equal(state.won, true);
  assert.equal(state.summary.bonus, 80);
  assert.equal(state.money, config.TUNING.startMoney + 80 + 1000);
});

test('bonus caps change at shifts 4 and 10 and cap cash, not joy', () => {
  for (const [day, cap] of [[1, 3000], [3, 3000], [4, 5000], [9, 5000], [10, 10000], [36, 10000]]) {
    const state = sim.createState(day);
    state.day = day;
    state.stats.joyDay = 25000;
    state.stats.shpDay = 100;
    finishShift(state);
    assert.equal(state.summary.bonus, cap);
    assert.equal(state.summary.joy, 25000);
    const reward = day % 3 ? 0 : day === config.TUNING.lastDay ? 1000 : 200;
    assert.equal(state.money, config.TUNING.startMoney + cap + reward);
  }
});

test('exactly one shift of elapsed time completes the campaign on the final shift', () => {
  const state = sim.createState(1);
  state.day = config.TUNING.lastDay;
  sim.advance(state, config.TUNING.shiftMinutes / config.TUNING.gameMinutesPerSecond, { noPeople: true, noIncidents: true });
  assert.equal(state.won, true);
  assert.equal(state.minutes, config.TUNING.shiftMinutes);
  assert.equal(sim.deserialize(sim.serialize(state)).won, true);
});

test('game over does not award a completion bonus', () => {
  const state = sim.createState(1);
  state.stats.joyDay = 100;
  const elevator = state.elevators[0];
  sim.startFall(state, elevator);
  Object.assign(elevator, { pos: config.MIN_FLOOR - 1.99, fallV: 10 });
  finishShift(state);
  assert.ok(state.over);
  assert.equal(state.summary, null);
  assert.equal(state.money, config.TUNING.startMoney);
});

test('explicit Endless Night continuation preserves a won save and freezes only the shift clock', () => {
  let state = sim.createState(1);
  state.day = config.TUNING.lastDay;
  state.stats.joyDay = 200;
  finishShift(state);
  const completed = sim.serialize(state);
  const money = state.money;
  assert.equal(sim.continueToEndlessNight(state).ok, true);
  assert.equal(state.day, config.TUNING.lastDay + 1);
  assert.equal(state.money, money);
  assert.equal(sim.deserialize(completed).won, true);
  assert.equal(sim.continueToEndlessNight(state).ok, false);
  state = sim.deserialize(sim.serialize(state));
  state.minutes = 1140 - 0.1;
  state.valeAbilityCooldowns.hide = 10;
  sim.advance(state, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(state.minutes, 1140);
  assert.equal(state.endlessNight.phase, 'night');
  state = sim.deserialize(sim.serialize(state));
  sim.advance(state, 1, { noPeople: true, noIncidents: true });
  assert.equal(state.minutes, 1140);
  assert.ok(state.valeAbilityCooldowns.hide < 9);
  assert.equal(state.won, false);
  assert.equal(sim.deserialize(sim.serialize(state)).endlessNight.phase, 'night');
});

test('Endless Night save rejects malformed phase, timer and day combinations', () => {
  const state = sim.createState(1);
  state.day = config.TUNING.lastDay;
  finishShift(state);
  sim.continueToEndlessNight(state);
  const save = sim.serialize(state);
  for (const corrupt of [
    (s) => { delete s.endlessNight; },
    (s) => { s.endlessNight.phase = 'night'; },
    (s) => { s.endlessNight.ghosts.remaining = -1; },
    (s) => { s.endlessNight.ghosts.cursor = 1.5; },
  ]) {
    const invalid = JSON.parse(save);
    corrupt(invalid);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  }
});

const endlessQuiet = { noPeople: true, noIncidents: true };

function endlessCombat() {
  const state = sim.createState(521);
  state.day = config.TUNING.lastDay;
  finishShift(state);
  assert.equal(sim.continueToEndlessNight(state).ok, true);
  state.money = 100000;
  state.minutes = 1140;
  sim.advance(state, 0.01, { noPeople: true });
  const boss = state.incidents.find((inc) => inc.type === 'imperator');
  assert.ok(boss);
  Object.assign(boss.endlessBoss, { tf: boss.floor, tx: boss.x, suctionT: 10 });
  return { state, boss };
}

function addEndlessMarcus(state, boss) {
  state.valeUnlocked = true;
  assert.equal(sim.callMarcusVale(state, state.crew[0].id).ok, true);
  Object.assign(state.vale, { floor: boss.floor, x: boss.x - 20, phase: 'active' });
  return state.vale;
}

test('Endless Night with no graves spawns one Imperator at 01:00 and migrates legacy hidden saves', () => {
  const { state, boss } = endlessCombat();
  assert.equal(boss.floor, config.FLOORS - 1);
  assert.equal(boss.hp, 1500);
  assert.equal(state.endlessNight.bossId, boss.id);
  sim.advance(state, 1, endlessQuiet);
  assert.equal(state.incidents.filter((inc) => inc.type === 'imperator').length, 1);
  assert.equal(state.minutes, 1140);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
  const legacy = JSON.parse(sim.serialize(state));
  legacy.incidents = legacy.incidents.filter((inc) => inc.id !== boss.id);
  legacy.endlessNight = { phase: 'night', ghosts: legacy.endlessNight.ghosts };
  const loaded = sim.deserialize(JSON.stringify(legacy));
  assert.equal(loaded.endlessNight.bossStage, 'pending');
  sim.advance(loaded, 0.01, { noPeople: true });
  assert.equal(loaded.incidents.filter((inc) => inc.type === 'imperator').length, 1);
});

test('Endless Night requires every grave to be purged before the boss appears', () => {
  let state = sim.createState(521);
  state.day = config.TUNING.lastDay;
  finishShift(state);
  assert.equal(sim.continueToEndlessNight(state).ok, true);
  const grave = { name: 'A casualty', category: 'npc', floor: 4, x: 200,
    cause: 'Died', minute: 0, tier: 1, actorId: null, specialType: null };
  state.casualties.push(
    { ...grave, day: 1, ghost: 'pending' },
    { ...grave, day: config.TUNING.lastDay, ghost: 'spawned' },
    { ...grave, day: state.day, ghost: 'cancelled' },
  );
  const ghost = sim.addIncident(state, 'ghost', 4, 200, { tier: 1 });
  state.casualties[1].ghostId = ghost.id;
  state.minutes = 1140;
  sim.advance(state, 0.01, { noPeople: true });
  assert.equal(state.endlessNight.bossStage, 'pending');
  assert.equal(state.endlessNight.bossId, null);
  sim.updateEndlessGhostCycle(state, state.endlessNight.ghosts, 10);
  assert.ok(state.incidents.some((inc) => inc.id === state.casualties[0].ghostId));

  // Removing ghosts without purging their graves cannot unlock the boss.
  state.incidents = state.incidents.filter((inc) => inc.type !== 'ghost');
  sim.advance(state, 0.01, { noPeople: true });
  assert.equal(state.endlessNight.bossStage, 'pending');
  for (const index of [0, 1]) {
    assert.equal(sim.purgeCoffin(state, index).ok, true);
    state = sim.deserialize(sim.serialize(state));
    sim.advance(state, 0.01, { noPeople: true });
    assert.equal(state.endlessNight.bossStage, 'pending');
    assert.ok(!state.incidents.some((inc) => inc.type === 'imperator'));
  }
  state.money = 0;
  assert.equal(sim.purgeCoffin(state, 2).ok, true);
  state = sim.deserialize(sim.serialize(state));
  sim.advance(state, 0.01, { noPeople: true });
  const boss = state.incidents.find((inc) => inc.type === 'imperator');
  assert.ok(boss);
  assert.equal(state.endlessNight.bossId, boss.id);
  sim.advance(state, 0.1, { noPeople: true });
  assert.equal(state.incidents.filter((inc) => inc.type === 'imperator').length, 1);
  assert.equal(state.minutes, 1140);
  assert.equal(state.won, false);
});

test('existing active boss saves are not rewound by an unpurged grave', () => {
  let { state, boss } = endlessCombat();
  state.casualties.push({ name: 'A casualty', category: 'npc', floor: 4, x: 200,
    cause: 'Died', day: 1, minute: 0, tier: 1, ghost: 'pending',
    actorId: null, specialType: null });
  state = sim.deserialize(sim.serialize(state));
  sim.advance(state, 0.01, { noPeople: true });
  assert.equal(state.endlessNight.bossStage, 'imperator');
  assert.equal(state.endlessNight.bossId, boss.id);
  assert.equal(state.incidents.filter((inc) => inc.type === 'imperator').length, 1);
});

test('Imperator plasma survives loading, deals 30 HP and immediately knocks out NPCs', () => {
  let { state, boss } = endlessCombat();
  const marcus = addEndlessMarcus(state, boss);
  state.upgrades.valeRolls = true;
  const worker = state.crew[1];
  Object.assign(worker, { floor: boss.floor, x: boss.x - 20, state: 'idle' });
  const person = sim.spawnPerson(state, boss.floor, 0, 'regular');
  Object.assign(person, { floor: boss.floor, x: boss.x - 20, state: 'waiting' });
  state.endlessNight.plasma.push({ id: state.nextId++, floor: boss.floor,
    x: boss.x - 20, fromX: boss.x, remaining: 0.1 });
  const hp = { marcus: marcus.hp, worker: worker.hp, person: person.hp };
  const ids = { worker: worker.id, person: person.id };
  state = sim.deserialize(sim.serialize(state));
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(state.vale.hp, hp.marcus);
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(state.vale.hp, hp.marcus - 30);
  assert.equal(state.crew.find((c) => c.id === ids.worker).hp, hp.worker - 30);
  const victim = state.people.find((p) => p.id === ids.person);
  assert.equal(victim.state, 'knockedOut');
  assert.equal(victim.knockoutCause, 'imperator');
  assert.equal(victim.hp, hp.person);
  assert.equal(state.endlessNight.plasma.length, 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
});

test('Imperator sucks, twists and spits a saved visitor into terror and green goo', () => {
  let { state, boss } = endlessCombat();
  const person = sim.spawnPerson(state, boss.floor, 0, 'regular');
  Object.assign(person, { floor: boss.floor, x: boss.x - 15, state: 'waiting' });
  boss.endlessBoss.suctionT = 0;
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(person.frozenBy, boss.id);
  assert.equal(boss.endlessBoss.suction.id, person.id);
  state = sim.deserialize(sim.serialize(state));
  sim.advance(state, 2.05, endlessQuiet);
  const victim = state.people.find((p) => p.id === person.id);
  assert.equal(victim.frozenBy, null);
  assert.equal(victim.stains.vomit, true);
  assert.ok(victim.terror?.fleeing);
  assert.equal(state.incidents.find((inc) => inc.id === boss.id).endlessBoss.suction, null);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
});

test('Marcus bullets transform Imperator once, preserve target identity and cannot end the finale', () => {
  const { state, boss } = endlessCombat();
  addEndlessMarcus(state, boss);
  assert.equal(sim.orderValeAttack(state, 'incident', boss.id).ok, true);
  boss.hp = 1;
  state.valeShots.push({ floor: boss.floor, x: boss.x, ox: boss.x - 20,
    remaining: 0.01, yOff: 7, target: boss.id, hit: true });
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(boss.type, 'suczygonov');
  assert.equal(boss.hp, 6666);
  assert.equal(state.endlessNight.bossStage, 'suczygonov');
  assert.equal(state.vale.attackOrder.id, boss.id);
  assert.ok(state.events.some((ev) => ev.text ===
    'Suczygonov: i was the janitor of the very fround I see my cemetery grew'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
  boss.hp = 1;
  state.valeShots.push({ floor: boss.floor, x: boss.x, ox: boss.x - 20,
    remaining: 0.01, yOff: 7, target: boss.id, hit: true });
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(state.endlessNight.bossStage, 'defeated');
  assert.equal(state.incidents.includes(boss), false);
  assert.equal(state.won, false);
  assert.equal(state.dayEnded, false);
  assert.equal(state.valeXp, 5);
  sim.advance(state, 0.05, { noPeople: true });
  assert.equal(state.incidents.some((inc) => ['imperator', 'suczygonov'].includes(inc.type)), false);
  assert.equal(state.endlessNight.phase, 'celebrating');
  assert.equal(state.won, false);
  assert.equal(state.events.filter((ev) => ev.text === 'The final boss is defeated. The tower awaits its celebration.').length, 1);
  sim.advance(state, 1, { noPeople: true });
  assert.equal(state.endlessNight.phase, 'celebrating');
  assert.equal(state.events.filter((ev) => ev.text === 'The final boss is defeated. The tower awaits its celebration.').length, 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
});

test('Marcus rockets and grenades damage both finale forms rather than instant-killing them', () => {
  const { state, boss } = endlessCombat();
  const marcus = addEndlessMarcus(state, boss);
  state.upgrades.valeGrenades = true;
  assert.equal(sim.throwValeGrenade(state, 'incident', boss.id).ok, true);
  state.valeGrenades[0].remaining = 0.01;
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(boss.hp, 1500 - sim.patrolWeapons.grenade.damage);
  boss.hp = 1;
  marcus.rockets.push({ floor: boss.floor, x: boss.x, fromX: marcus.x, target: boss.id, remaining: 0.01 });
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(boss.type, 'suczygonov');
  assert.equal(boss.hp, 6666);
  marcus.rockets.push({ floor: boss.floor, x: boss.x, fromX: marcus.x, target: boss.id, remaining: 0.01 });
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(boss.hp, 6566);
});

test('transforming an Imperator immediately releases a held visitor', () => {
  const { state, boss } = endlessCombat();
  const person = sim.spawnPerson(state, boss.floor, 0, 'regular');
  Object.assign(person, { floor: boss.floor, x: boss.x - 15, state: 'waiting' });
  boss.endlessBoss.suctionT = 0;
  sim.advance(state, 0.05, endlessQuiet);
  boss.hp = 1;
  state.valeShots.push({ floor: boss.floor, x: boss.x, ox: boss.x - 20,
    remaining: 0.01, yOff: 7, target: boss.id, hit: true });
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(boss.type, 'suczygonov');
  assert.equal(person.frozenBy, null);
  assert.equal(boss.endlessBoss.suction, null);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
});

test('Endless combat saves reject mismatched bosses, plasma and held victims', () => {
  const { state, boss } = endlessCombat();
  const save = sim.serialize(state);
  for (const corrupt of [
    (s) => { s.endlessNight.bossStage = 'suczygonov'; },
    (s) => { s.endlessNight.bossId = null; },
    (s) => { s.incidents.find((inc) => inc.id === boss.id).hp = 1501; },
    (s) => { delete s.incidents.find((inc) => inc.id === boss.id).hp; },
    (s) => { s.endlessNight.plasma.push({ id: s.nextId++, floor: boss.floor,
      x: boss.x, fromX: boss.x, remaining: 4 }); },
    (s) => { s.incidents.find((inc) => inc.id === boss.id).endlessBoss.suction = { id: 999999, remaining: 1 }; },
  ]) {
    const invalid = JSON.parse(save);
    corrupt(invalid);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  }
});

test('aftermath rejects active bosses and legacy defeated saves transition once', () => {
  const { state, boss } = endlessCombat();
  const invalid = JSON.parse(sim.serialize(state));
  invalid.endlessNight.phase = 'aftermath';
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  state.incidents = state.incidents.filter((inc) => inc.id !== boss.id);
  state.endlessNight.bossStage = 'defeated';
  let restored = sim.deserialize(sim.serialize(state));
  sim.advance(restored, 0.05, endlessQuiet);
  assert.equal(restored.endlessNight.phase, 'aftermath');
  restored = sim.deserialize(sim.serialize(restored));
  restored.casualties.push({ name: 'A later casualty', category: 'npc', floor: 4, x: 200,
    cause: 'Died', day: restored.day, minute: 0, tier: 1, ghost: 'pending',
    actorId: null, specialType: null });
  restored.endlessNight.ghosts.remaining = 0.01;
  sim.advance(restored, 0.05, { noPeople: true });
  assert.equal(restored.casualties[0].ghost, 'pending');
  assert.equal(restored.endlessNight.ghosts.remaining, 0.01);
  sim.advance(restored, 0.05, endlessQuiet);
  assert.equal(restored.endlessNight.phase, 'celebrating');
  assert.equal(restored.events.filter((ev) => ev.text === 'The final boss is defeated. The tower awaits its celebration.').length, 0);
});

test('Star Patrol stays to fight both finale forms and plasma damages a covered member once', () => {
  let { state, boss } = endlessCombat();
  state.upgrades.starPatrol = true;
  assert.equal(sim.callStarPatrol(state, state.crew[0].id).ok, true);
  const patrol = state.invasion.patrol;
  patrol.phase = 'hunt';
  patrol.members.forEach((member) => { member.autoAttack = false; });
  const member = patrol.members[0];
  Object.assign(member, { floor: boss.floor, x: boss.x - 20 });
  assert.equal(sim.patrolCommand(state, member.id,
    { type: 'npcKnockout', kind: 'incident', target: boss.id }).ok, false);
  assert.equal(sim.patrolCommand(state, member.id,
    { type: 'npcShoot', kind: 'incident', target: boss.id }).ok, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
  boss.hp = 1;
  for (let i = 0; i < 50 && boss.type === 'imperator'; i++) sim.advance(state, 0.05, endlessQuiet);
  assert.equal(boss.type, 'suczygonov');
  assert.equal(patrol.phase, 'hunt');
  assert.equal(member.order.target, boss.id);
  state = sim.deserialize(sim.serialize(state));
  const loadedMember = state.invasion.patrol.members[0];
  const spot = sim.doorCombatSpots(state, loadedMember.floor, loadedMember.id)[0];
  assert.ok(spot);
  loadedMember.x = spot.x;
  assert.equal(sim.buyDoorCombat(state, loadedMember.id).ok, true);
  assert.equal(sim.orderDoorCover(state, loadedMember.id, spot).ok, true);
  sim.advance(state, 0.05, endlessQuiet);
  assert.ok(loadedMember.doorCover);
  const hp = loadedMember.hp;
  state.endlessNight.plasma.push({ id: state.nextId++, floor: loadedMember.floor,
    x: spot.x, fromX: boss.x, remaining: 0.01 });
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(loadedMember.hp, hp - 30);
  assert.equal(loadedMember.doorCover, undefined);
  assert.ok(loadedMember.doorKoT > 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(state)));
});

test('attached Patrol dynamite retains its target across transformation and loading', () => {
  let { state, boss } = endlessCombat();
  Object.assign(state.upgrades, { starPatrol: true, patrolDynamite: true });
  assert.equal(sim.callStarPatrol(state, state.crew[0].id).ok, true);
  const patrol = state.invasion.patrol;
  patrol.phase = 'hunt';
  patrol.members.forEach((member) => { member.autoAttack = false; });
  const member = patrol.members[0];
  Object.assign(member, { floor: boss.floor, x: boss.x - 10 });
  assert.equal(sim.patrolCommand(state, member.id,
    { type: 'dynamite', kind: 'incident', target: boss.id, fuse: 3 }).ok, true);
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(state.invasion.explosives[0].target.id, boss.id);
  boss.hp = 1;
  state.valeShots.push({ floor: boss.floor, x: boss.x, ox: boss.x - 20,
    remaining: 0.01, yOff: 7, target: boss.id, hit: true });
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(boss.type, 'suczygonov');
  state = sim.deserialize(sim.serialize(state));
  assert.equal(state.invasion.explosives[0].target.id, boss.id);
  state.invasion.explosives[0].remaining = 0.01;
  sim.advance(state, 0.05, endlessQuiet);
  assert.equal(state.incidents.find((inc) => inc.id === boss.id).hp,
    6666 - sim.patrolWeapons.dynamite.damage);
  assert.equal(state.invasion.explosives.length, 0);
});
