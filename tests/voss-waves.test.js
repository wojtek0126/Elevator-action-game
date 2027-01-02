const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim, config: C } = globalThis.KOE;
const QUIET = { noPeople: true, noIncidents: true };

const bastards = (s) => s.incidents.filter((inc) => inc.type === 'bastard');
const reload = (s) => sim.deserialize(sim.serialize(s));
const run = (s, seconds) => {
  for (let t = 0; t < seconds; t += 0.1) sim.step(s, 0.1, QUIET);
};

function arrive(day) {
  const s = sim.createState(733);
  s.day = day;
  s.minutes = C.BASTARD_WAVE.arrivalMinute;
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  sim.step(s, 0, { noPeople: true });
  return s;
}

function activate(s) {
  s.bastardWave.phase = 'active';
  bastards(s).forEach((b) => Object.assign(b.bastard, { phase: 'floorWait', waitT: 60 }));
}

function finishAll(s) {
  for (const target of bastards(s)) {
    target.hp = 0;
    s.incidents.splice(s.incidents.indexOf(target), 1);
  }
}

test('shift 33 spawns Dietrich Voss with his five Bastards and survives a reload', () => {
  const s = reload(arrive(33));
  assert.deepEqual(bastards(s).map((b) => b.bastard.weapon),
    ['machinegun', 'machinegun', 'shotgun', 'shotgun', 'grenadier', 'rocket']);
  assert.equal(bastards(s).at(-1).bastard.name, 'Dietrich Voss');
  assert.equal(bastards(s).at(-1).hp, 1000);
  activate(s);
  run(s, 30);
  assert.doesNotThrow(() => reload(s));
});

test('shift 35 sends the second Voss stage as soon as the first falls', () => {
  const s = arrive(35);
  assert.equal(bastards(s).length, 7);
  activate(s);
  finishAll(s);
  sim.step(s, 0.1, QUIET);
  assert.equal(s.bastardWave.num, 5);
  assert.deepEqual(bastards(s).map((b) => b.hp), [2000, 1000, 300, 300, 300]);
  const money = s.money;
  activate(s);
  run(s, 5);
  const loaded = reload(s);
  finishAll(loaded);
  sim.step(loaded, 0.1, QUIET);
  assert.equal(loaded.bastardWave.phase, 'complete');
  assert.ok(loaded.money >= money + 10000);
  assert.equal(loaded.achievements.unlocked['event:finalWave'], true);
});

test('a downed boss blocks the clear until staff finish him', () => {
  let s = arrive(33);
  activate(s);
  const boss = bastards(s).at(-1);
  bastards(s).slice(0, -1).forEach((b) => s.incidents.splice(s.incidents.indexOf(b), 1));
  const worker = s.crew[0];
  boss.x = sim.doorX(C.ELEVATORS.findIndex((e) => e.service)) + 30;
  Object.assign(worker, { state: 'idle', floor: boss.floor, x: boss.x });
  Object.assign(boss, { hp: 0 });
  boss.bastard.downT = C.BASTARD_WAVE.bossReviveSeconds;
  s = reload(s);
  const action = sim.crewActions(s, worker.id, boss.floor, boss.x)
    .find((item) => item.intent?.type === 'finishVoss' && item.intent.method === 'shaft');
  assert.match(action.label, /Dietrich Voss/);
  assert.ok(sim.performAction(s, worker.id, action));
  run(s, 0.3);
  let carried = bastards(s)[0];
  assert.equal(carried.vossCarrier, worker.id);
  const startX = carried.x;
  run(s, 0.5);
  assert.notEqual(carried.x, startX);
  s = reload(s);
  run(s, 4);
  carried = bastards(s)[0];
  assert.ok(carried?.vossShaft);
  assert.doesNotThrow(() => reload(s));
  run(s, 5);
  assert.equal(bastards(s).length, 0);
  assert.equal(s.bastardWave.phase, 'complete');
  assert.equal(s.incidents.find((inc) => inc.type === 'corpse' &&
    inc.victim === boss.bastard.name)?.shaftDropper, worker.id);
});

test('a replaced staff order releases a carried Voss without killing him', () => {
  const s = arrive(33);
  activate(s);
  const boss = bastards(s).at(-1);
  const worker = s.crew[0];
  Object.assign(worker, { state: 'idle', floor: boss.floor, x: boss.x });
  boss.hp = 0;
  boss.bastard.downT = C.BASTARD_WAVE.bossReviveSeconds;
  const action = sim.crewActions(s, worker.id, boss.floor, boss.x)
    .find((item) => item.intent?.type === 'finishVoss' && item.intent.method === 'shaft');
  assert.equal(sim.performAction(s, worker.id, action), true);
  run(s, 0.3);
  assert.equal(boss.vossCarrier, worker.id);
  assert.equal(sim.moveCrewTo(s, worker.id, worker.floor, worker.x + 30), true);
  assert.equal(boss.vossCarrier, undefined);
  assert.ok(s.incidents.includes(boss));
  assert.doesNotThrow(() => reload(s));
});

test('a Voss who recovers while being dragged interrupts the shaft order', () => {
  const s = arrive(33);
  activate(s);
  const boss = bastards(s).at(-1);
  const worker = s.crew[0];
  Object.assign(worker, { state: 'idle', floor: boss.floor, x: boss.x });
  boss.hp = 0;
  boss.bastard.downT = 1;
  const action = sim.crewActions(s, worker.id, boss.floor, boss.x)
    .find((item) => item.intent?.type === 'finishVoss' && item.intent.method === 'shaft');
  assert.equal(sim.performAction(s, worker.id, action), true);
  run(s, 0.3);
  assert.equal(boss.vossCarrier, worker.id);
  run(s, 1);
  assert.equal(boss.vossCarrier, undefined);
  assert.equal(worker.goal, null);
  assert.equal(boss.hp, 1);
  assert.doesNotThrow(() => reload(s));
});

test('Marcus explosives down a Voss boss without bypassing the required finish', () => {
  const s = arrive(33);
  activate(s);
  const boss = bastards(s).at(-1);
  s.valeUnlocked = true;
  s.upgrades.patrolBomb = true;
  Object.assign(s.crew[0], { state: 'idle', floor: 0, x: 50 });
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  Object.assign(s.vale, { floor: boss.floor, x: boss.x, fireT: 100 });
  boss.hp = 50;
  assert.equal(sim.orderValeExplosive(s, { type: 'bomb', kind: 'incident', id: boss.id }).ok, true);
  sim.step(s, 0.1, QUIET);
  run(s, 5.8);
  Object.assign(boss, { floor: s.valeExplosives[0].floor, x: s.valeExplosives[0].x });
  sim.step(s, 0.2, QUIET);
  assert.equal(boss.hp, 0);
  assert.ok(boss.bastard.downT > 0);
  assert.ok(s.incidents.includes(boss));
  assert.notEqual(s.bastardWave.phase, 'complete');
});

test('Star Patrol bombs can down a Voss boss but still require the finish', () => {
  const s = arrive(33);
  activate(s);
  const boss = bastards(s).at(-1);
  Object.assign(boss, { floor: 4, x: 208, hp: 50 });
  s.money = 100000;
  s.upgrades.starPatrol = true;
  s.upgrades.patrolBomb = true;
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 0, x: 60, hp: 100, goal: null, task: null });
  assert.equal(sim.callStarPatrol(s, manager.id).ok, true);
  s.invasion.patrol.phase = 'hunt';
  s.invasion.patrol.members.forEach((m) => Object.assign(m, { floor: 4, x: 200 }));
  const captain = s.invasion.patrol.members[0];
  assert.equal(sim.patrolCommand(s, captain.id, {
    type: 'bomb', kind: 'incident', target: boss.id,
  }).ok, true);
  run(s, 0.1);
  const bomb = s.invasion.explosives.find((charge) => charge.type === 'bomb');
  assert.ok(bomb);
  bomb.remaining = 0.05;
  run(s, 0.1);
  assert.equal(boss.hp, 0);
  assert.ok(boss.bastard.downT > 0);
  assert.ok(bastards(s).includes(boss), 'the boss must remain for the required finishing action');
  assert.doesNotThrow(() => reload(s));
});

test('Poo-tion and the toilet valve turn Dietrich into the poo yeti who flees to the showers', () => {
  let s = arrive(33);
  activate(s);
  s.upgrades.canteenConnection = true;
  s.upgrades.pooPotion = true;
  s.upgrades.shower10 = true;
  s.showers.push({ floor: 10, dirt: {} });
  const boss = bastards(s).at(-1);
  Object.assign(boss, { floor: C.CANTEEN.floor, x: C.CANTEEN.x });
  boss.bastard.routine = { kind: 'eating', t: 30 };
  assert.ok(sim.performAction(s, Object.assign(s.crew.find((c) => c.role === 'manager'), { state: 'idle' }).id,
    { intent: { type: 'pooPotion', id: boss.id } }));
  s = reload(s);
  const current = () => bastards(s).find((b) => b.bastard.name === 'Dietrich Voss');
  for (let t = 0; t < 120 && current().bastard.toilet?.phase !== 'use'; t += 0.1) sim.step(s, 0.1, QUIET);
  const { floor } = current().bastard.toilet;
  s.toiletValveSequence = { floor, remaining: C.TOILET_VALVE.seconds + C.BASTARD_WAVE.bossBlastExtraSeconds };
  s = reload(s);
  run(s, 11);
  assert.equal(current().stains.poo, true);
  assert.ok(['yeti', 'shower', 'washing'].includes(current().bastard.routine.kind));
  for (let t = 0; t < 200 && !s.bastardWave.washed; t += 0.5) {
    sim.step(s, 0.5, QUIET);
    bastards(s).forEach((b) => { b.hp = sim.bastardMaxHp(b); delete b.bastard.downT; });
    s = reload(s);
  }
  assert.equal(s.bastardWave.washed, true);
});

test('Poo-tion sends Voss to a cleared, exclusive WC for one minute, with bursts en route', () => {
  let s = arrive(33);
  activate(s);
  s.upgrades.canteenConnection = true;
  s.upgrades.pooPotion = true;
  s.upgrades.shower10 = true;
  s.showers.push({ floor: 10, dirt: {} });
  let boss = bastards(s).at(-1);
  Object.assign(boss, { floor: C.CANTEEN.floor, x: C.CANTEEN.x });
  boss.bastard.routine = { kind: 'eating', t: 30 };
  const manager = s.crew.find((c) => c.role === 'manager');
  manager.state = 'idle';
  assert.ok(sim.performAction(s, manager.id, { intent: { type: 'pooPotion', id: boss.id } }));
  const startX = boss.x;
  run(s, 5);
  assert.ok(boss.x < startX);
  assert.ok(s.incidents.filter((item) => item.kind === 'poo burst').length >= 2);
  s = reload(s);
  boss = bastards(s).at(-1);
  const spot = sim.toiletLocations(s).find((item) => item.floor === boss.bastard.routine.floor);
  Object.assign(boss, { floor: spot.floor, x: spot.x - 0.1 });
  const visitor = sim.spawnPerson(s, spot.floor, 8, 'regular');
  Object.assign(visitor, { floor: spot.floor, x: spot.x, state: 'dining', stains: { poo: true },
    dining: { phase: 'using', returnDest: 8, toilet: spot.floor, cab: null, timer: 15,
      sick: false, messT: 0, vomitNext: true, triedToilets: [] } });
  const worker = s.crew.find((c) => c.role === 'janitor');
  Object.assign(worker, { state: 'toilet', floor: spot.floor, x: spot.x, wcRemaining: 15, goal: null, task: null });
  const harasser = sim.addIncident(s, 'blobfish', spot.floor, spot.x,
    { routine: 'using', routineT: 15, wcFloor: spot.floor });
  sim.step(s, 0.05, QUIET);
  assert.equal(boss.bastard.toilet.phase, 'use');
  assert.equal(boss.bastard.toilet.remaining, 60);
  assert.equal(boss.bastard.say, 'get the fuck out boss came to shit');
  assert.notEqual(visitor.state, 'dining');
  assert.equal(visitor.stains.poo, true);
  assert.equal(worker.state, 'idle');
  assert.notEqual(harasser.routine, 'using');
  assert.equal(sim.toiletOccupancy(s, spot.floor), 1);
  assert.equal(sim.visitToilet(s, worker.id, spot.floor).ok, false);
  assert.equal(sim.doorCombatSpots(s, spot.floor).some((item) => item.kind === 'wc'), false);
  s = reload(s);
  boss = bastards(s).at(-1);
  run(s, 59);
  assert.equal(boss.bastard.toilet.phase, 'use');
  run(s, 1.2);
  assert.notEqual(boss.bastard.toilet?.phase, 'use');
  assert.doesNotThrow(() => reload(s));
});

test('a Poo-tioned Voss changes destination when his chosen WC becomes unusable', () => {
  let s = arrive(33);
  activate(s);
  s.upgrades.canteenConnection = true;
  s.upgrades.pooPotion = true;
  s.upgrades.shower10 = true;
  s.showers.push({ floor: 10, dirt: {} });
  let boss = bastards(s).at(-1);
  Object.assign(boss, { floor: C.CANTEEN.floor, x: C.CANTEEN.x });
  boss.bastard.routine = { kind: 'eating', t: 30 };
  const manager = s.crew.find((c) => c.role === 'manager');
  manager.state = 'idle';
  assert.ok(sim.performAction(s, manager.id, { intent: { type: 'pooPotion', id: boss.id } }));
  const oldFloor = boss.bastard.routine.floor;
  sim.addIncident(s, 'toiletjam', oldFloor, boss.bastard.routine.x);
  sim.step(s, 0.05, QUIET);
  assert.notEqual(boss.bastard.routine.floor, oldFloor);
  s = reload(s);
  boss = bastards(s).at(-1);
  for (let t = 0; t < 120 && boss.bastard.toilet?.phase !== 'use'; t += 0.1) sim.step(s, 0.1, QUIET);
  assert.equal(boss.bastard.toilet.phase, 'use');
  assert.notEqual(boss.floor, oldFloor);
});

test('tier I valve can miss or hit Voss, while tier II always hits, including after reload', () => {
  let s = arrive(33);
  activate(s);
  const boss = bastards(s).at(-1);
  const toilet = sim.toiletLocations(s).find((spot) => spot.floor === 4);
  Object.assign(boss, { floor: toilet.floor, x: toilet.x });
  Object.assign(boss.bastard, { phase: 'floorWait', toilet: {
    phase: 'use', floor: toilet.floor, x: toilet.x, resumeX: toilet.x, remaining: 60, exclusive: true,
  } });
  const before = sim.serialize(s);
  const outcomes = new Set();
  for (let seed = 0; seed < 80; seed++) {
    const attempt = sim.deserialize(before);
    attempt.seed = seed;
    attempt.toiletValveSequence = { floor: toilet.floor, tier: 1, remaining: 0.01 };
    const loaded = reload(attempt);
    sim.step(loaded, 0.05, QUIET);
    const victim = bastards(loaded).at(-1);
    if (victim.bastard.toiletBlown) outcomes.add('hit');
    else {
      outcomes.add('miss');
      assert.equal(victim.bastard.toilet.phase, 'use');
      assert.ok(loaded.events.some((event) => event.text === 'The tier I toilet blow missed Voss!'));
      const guaranteed = sim.deserialize(before);
      guaranteed.seed = seed;
      guaranteed.toiletValveSequence = { floor: toilet.floor, tier: 2, remaining: 0.01 };
      const tierTwo = reload(guaranteed);
      sim.step(tierTwo, 0.05, QUIET);
      assert.equal(bastards(tierTwo).at(-1).bastard.toiletBlown, true);
    }
    if (outcomes.size === 2) break;
  }
  assert.deepEqual(outcomes, new Set(['hit', 'miss']));
});
