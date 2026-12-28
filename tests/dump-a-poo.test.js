const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function setup() {
  const s = sim.createState(199);
  s.money = 10000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  const worker = s.crew[0];
  const other = s.crew[1];
  const shaft = sim.doorX(config.ELEVATORS.findIndex((e) => e.service));
  Object.assign(worker, { state: 'idle', floor: config.FLOORS - 1, x: shaft });
  Object.assign(other, { state: 'idle', floor: config.FLOORS - 1, x: shaft });
  const corpse = sim.addIncident(s, 'corpse', config.MIN_FLOOR, shaft,
    { victim: 'Porkhead', crewVictim: null, sceneVictim: true, timer: null, shaftDropper: worker.id });
  return { s, worker, other, corpse };
}

function setupValve() {
  const { s, worker, other } = setup();
  Object.assign(worker, { state: 'idle', floor: config.TOILET_BLOW_VALVE.floor, x: config.TOILET_BLOW_VALVE.x });
  return { s, worker, other };
}

function valveAction(s, worker, floor = null) {
  return { intent: { type: 'valveToiletBlow', toiletFloor: floor } };
}

test('valve training is individual and requires the previous tier and all prerequisites', () => {
  const { s, worker, other } = setupValve();
  assert.equal(sim.buyUpgrade(s, 'toiletBlow1', worker.id).ok, false);
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  s.upgrades.canteenConnection = true;
  assert.equal(sim.buyUpgrade(s, 'toiletBlow1', worker.id).ok, false);
  s.upgrades.pooPotion = true;
  assert.equal(sim.buyUpgrade(s, 'toiletBlow2', worker.id).ok, false);
  assert.ok(sim.buyUpgrade(s, 'toiletBlow1', worker.id).ok);
  assert.equal(sim.buyUpgrade(s, 'toiletBlow1', worker.id).ok, false);
  assert.equal(sim.buyUpgrade(s, 'toiletBlow1', other.id).ok, false);
  assert.ok(sim.buyUpgrade(s, 'toiletBlow2', worker.id).ok);
  assert.equal(worker.toiletBlowTier, 2);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('the valve chooses a random installed toilet, saves during its scene and respects cooldown', () => {
  let { s, worker } = setupValve();
  worker.dumpAPoo = true;
  s.upgrades.canteenConnection = s.upgrades.pooPotion = true;
  assert.ok(sim.buyUpgrade(s, 'toiletBlow1', worker.id).ok);
  assert.equal(sim.performAction(s, worker.id, valveAction(s, worker, 4)), false);
  assert.ok(sim.performAction(s, worker.id, valveAction(s, worker)));
  const target = { floor: s.toiletBlow.floor, x: s.toiletBlow.x };
  assert.ok(sim.toiletLocations(s).some((spot) => spot.floor === target.floor && spot.x === target.x));
  assert.equal(sim.performAction(s, worker.id, valveAction(s, worker)), false);
  advance(s, 2.95);
  assert.equal(s.toiletBlow.phase, 'shake');
  advance(s, 0.05);
  assert.equal(s.toiletBlow.phase, 'leak');
  s = sim.deserialize(sim.serialize(s));
  worker = s.crew.find((c) => c.id === worker.id);
  const joy = s.joyTotal;
  advance(s, 3);
  assert.equal(s.toiletBlow, null);
  assert.equal(s.joyTotal, joy + 1000);
  assert.ok(s.incidents.some((inc) => inc.type === 'toiletjam' && inc.floor === target.floor && inc.x === target.x));
  assert.ok(s.incidents.some((inc) => inc.kind === 'dirty toilet' && inc.floor === target.floor && inc.dirt.poo === 100));
  assert.ok(s.incidents.some((inc) => inc.kind === 'poo splatter' && inc.floor === target.floor));
  assert.equal(s.achievements.unlocked['event:toiletBlow'], undefined);
  assert.equal(sim.performAction(s, worker.id, valveAction(s, worker)), false);
  advance(s, 4.05);
  assert.ok(sim.performAction(s, worker.id, valveAction(s, worker)));
});

test('a hostile toilet occupant is blasted out unconscious, stained with poo and saved during the sequence', () => {
  let { s, worker } = setupValve();
  worker.dumpAPoo = true;
  worker.toiletBlowTier = 2;
  const toilet = sim.toiletLocations(s).find((spot) => spot.floor === 4);
  const target = sim.addIncident(s, 'bastard', toilet.floor, toilet.x, {
    name: 'Red Uniform: Orlov', wave: 2, hp: 300, maxHp: 300, weapon: 'pistol', mode: 'toilet', toiletT: 30,
    arrivalT: 0, waitT: 0, targetFloor: toilet.floor, stairsT: 0, shotT: 0,
  });
  assert.ok(sim.performAction(s, worker.id, valveAction(s, worker, toilet.floor)));
  assert.equal(s.toiletBlow.victimId, target.id);
  advance(s, 3);
  assert.equal(s.toiletBlow.phase, 'leak');
  s = sim.deserialize(sim.serialize(s));
  advance(s, 3);
  const savedTarget = s.incidents.find((inc) => inc.id === target.id);
  assert.equal(s.toiletBlow, null);
  assert.equal(savedTarget.mode, 'down');
  assert.equal(savedTarget.knockoutT, 30);
  assert.equal(savedTarget.toiletBlowSoiled, true);
  assert.equal(savedTarget.floor, toilet.floor);
  assert.equal(savedTarget.x, toilet.x + 14);
  assert.ok(s.events.some((event) => event.towerSceneFocus && event.floor === toilet.floor));
  assert.ok(s.events.some((event) => event.words?.includes('SPLAT!')));
});

test('a toilet blast knocks out Voss without reducing his health to zero', () => {
  let { s, worker } = setupValve();
  worker.dumpAPoo = true;
  worker.toiletBlowTier = 2;
  const toilet = sim.toiletLocations(s).find((spot) => spot.floor === 4);
  const target = sim.addIncident(s, 'voss', toilet.floor, toilet.x, {
    name: 'Ditrich Voss', wave: 3, hp: 300, maxHp: 500, weapon: 'rocket', mode: 'toilet', toiletT: 30,
    arrivalT: 0, waitT: 0, targetFloor: toilet.floor, stairsT: 0, shotT: 0,
  });
  assert.ok(sim.performAction(s, worker.id, valveAction(s, worker, toilet.floor)));
  advance(s, 6);
  assert.equal(target.hp, 300);
  assert.equal(target.knockoutT, 30);
  assert.equal(target.toiletBlowSoiled, true);
  s = sim.deserialize(sim.serialize(s));
  advance(s, 30);
  const recovered = s.incidents.find((inc) => inc.id === target.id);
  assert.equal(recovered.hp, 300);
  assert.notEqual(recovered.mode, 'down');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('tier two targets only installed toilets and finishes a scene crossing the end of shift', () => {
  let { s, worker } = setupValve();
  worker.dumpAPoo = true;
  s.upgrades.canteenConnection = s.upgrades.pooPotion = true;
  assert.ok(sim.buyUpgrade(s, 'toiletBlow1', worker.id).ok);
  assert.ok(sim.buyUpgrade(s, 'toiletBlow2', worker.id).ok);
  const extra = config.EXTRA_TOILETS[0];
  assert.equal(sim.performAction(s, worker.id, valveAction(s, worker, extra.floor)), false);
  s.upgrades[extra.upgrade] = true;
  s.minutes = config.TUNING.shiftMinutes - 3;
  assert.ok(sim.performAction(s, worker.id, valveAction(s, worker, extra.floor)));
  advance(s, 2);
  assert.equal(s.dayEnded, false);
  assert.equal(s.minutes, config.TUNING.shiftMinutes);
  s = sim.deserialize(sim.serialize(s));
  advance(s, 5);
  assert.equal(s.dayEnded, true);
  assert.equal(s.toiletBlow, null);
  assert.ok(s.incidents.some((inc) => inc.type === 'toiletjam' && inc.floor === extra.floor));
  assert.equal(s.summary.joy, 1000);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('valve save migration accepts old saves but rejects invalid cooldowns and scenes', () => {
  const { s, worker } = setupValve();
  const old = JSON.parse(sim.serialize(s));
  delete old.toiletBlow;
  delete old.toiletBlowCooldown;
  const restored = sim.deserialize(JSON.stringify(old));
  assert.equal(restored.toiletBlow, null);
  assert.equal(restored.toiletBlowCooldown, 0);
  const invalid = JSON.parse(sim.serialize(s));
  invalid.toiletBlowCooldown = null;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  worker.dumpAPoo = true;
  worker.toiletBlowTier = 1;
  assert.ok(sim.performAction(s, worker.id, valveAction(s, worker)));
  const badScene = JSON.parse(sim.serialize(s));
  badScene.toiletBlow.phase = 'leak';
  assert.throws(() => sim.deserialize(JSON.stringify(badScene)));
  badScene.toiletBlow.phase = 'shake';
  badScene.toiletBlow.floor = 5;
  assert.throws(() => sim.deserialize(JSON.stringify(badScene)));
});

test('trained dropper can launch once, follow the flight through a save, and earn joy and cash', () => {
  let { s, worker, other, corpse } = setup();
  const action = () => sim.crewActions(s, worker.id, corpse.floor, corpse.x).find((a) => a.intent?.type === 'dumpAPoo');
  assert.equal(action(), undefined);
  const money = s.money;
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  assert.equal(s.money, money - 150 + 200);
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', other.id).ok);
  assert.equal(sim.crewActions(s, other.id, corpse.floor, corpse.x).some((a) => a.intent?.type === 'dumpAPoo'), false);
  assert.ok(sim.performAction(s, worker.id, action()));
  advance(s, 0.1);
  assert.ok(corpse.dumpFlight);
  assert.ok(worker.dumpSitT > 0);
  assert.ok(s.events.some((event) => event.dumpFocus === corpse.id));
  assert.equal(sim.callService(s, 'coroner').ok, false);
  s = sim.deserialize(sim.serialize(s));
  worker = s.crew.find((c) => c.id === worker.id);
  corpse = s.incidents.find((inc) => inc.id === corpse.id);
  const beforeJoy = s.joyTotal;
  const beforeMoney = s.money;
  advance(s, 4);
  assert.equal(s.joyTotal, beforeJoy + 1000);
  assert.equal(s.money, beforeMoney + 300);
  assert.equal(s.achievements.unlocked['event:dumpAPoo'], true);
  assert.equal(corpse.dumpDone, true);
  assert.ok(s.events.some((event) => event.dumpLanded === corpse.id));
  assert.equal(action(), undefined);
  assert.equal(sim.performAction(s, worker.id, { intent: { type: 'dumpAPoo', id: corpse.id } }), false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.ok(sim.callService(s, 'coroner').ok);
});

test('a moving corpse cancels the falling load without joy or an achievement', () => {
  const { s, worker, corpse } = setup();
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  const action = sim.crewActions(s, worker.id, corpse.floor, corpse.x).find((a) => a.intent?.type === 'dumpAPoo');
  assert.ok(sim.performAction(s, worker.id, action));
  advance(s, 0.1);
  const joy = s.joyTotal;
  corpse.x += 20;
  advance(s, 0.1);
  assert.equal(corpse.dumpFlight, undefined);
  assert.equal(corpse.dumpDone, undefined);
  assert.equal(s.joyTotal, joy);
  assert.equal(s.achievements.unlocked['event:dumpAPoo'], undefined);
});

test('multitasking can queue the action without sending survival-trained staff to B2', () => {
  const { s, worker, corpse } = setup();
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  assert.ok(sim.buyUpgrade(s, 'survivalInstinct', worker.id).ok);
  assert.ok(sim.buyUpgrade(s, 'multitasking1', worker.id).ok);
  const action = sim.crewActions(s, worker.id, corpse.floor, corpse.x).find((a) => a.intent?.type === 'dumpAPoo');
  assert.ok(sim.queueCrewAction(s, worker.id, action).ok);
  advance(s, 0.1);
  assert.ok(corpse.dumpFlight);
  assert.equal(worker.floor, config.FLOORS - 1);
});

test('the achievement pays only on the first successful impact', () => {
  const { s, worker, corpse } = setup();
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  const launch = (target) => {
    const action = sim.crewActions(s, worker.id, target.floor, target.x)
      .find((a) => a.intent?.type === 'dumpAPoo' && a.intent.id === target.id);
    assert.ok(sim.performAction(s, worker.id, action));
    advance(s, 4.2);
  };
  launch(corpse);
  const money = s.money;
  const joy = s.joyTotal;
  const second = sim.addIncident(s, 'corpse', config.MIN_FLOOR, corpse.x,
    { victim: 'Scorecarder', crewVictim: null, sceneVictim: true, timer: null, shaftDropper: worker.id });
  launch(second);
  assert.equal(s.money, money);
  assert.equal(s.joyTotal, joy + 1000);
});

for (const type of ['blobfish', 'dick', 'porkhead', 'disruptor']) {
  test('trained staff can use Toilet Blow on ' + config.INCIDENTS[type].name + ' beside a working WC', () => {
    const { s, worker } = setup();
    const toilet = sim.toiletLocations(s).find((spot) => spot.floor === 4);
    const target = type === 'disruptor' ? sim.spawnRandomIncident(s, type) :
      sim.addIncident(s, type, toilet.floor, toilet.x + 20);
    Object.assign(target, {
      floor: toilet.floor, x: toilet.x + 20, targetFloor: toilet.floor, targetX: toilet.x + 20,
      mode: type === 'disruptor' ? 'walk' : target.mode,
    });
    Object.assign(worker, { state: 'idle', floor: target.floor, x: target.x });
    const action = () => sim.crewActions(s, worker.id, target.floor, target.x)
      .find((item) => item.intent?.type === 'toiletBlow' && item.intent.id === target.id);

    assert.equal(action(), undefined);
    assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
    const jam = sim.addIncident(s, 'toiletjam', toilet.floor, toilet.x);
    assert.equal(action(), undefined);
    assert.equal(sim.performAction(s, worker.id, { intent: { type: 'toiletBlow', id: target.id } }), false);
    s.incidents = s.incidents.filter((inc) => inc !== jam);
    assert.ok(action());
    assert.ok(sim.performAction(s, worker.id, action()));
    advance(s, 0.1);

    assert.equal(target.toiletBlowUsed, true);
    assert.equal(target.stains.poo, true);
    assert.ok(s.incidents.some((inc) => inc.type === 'mess' && inc.kind === 'dirty toilet' && inc.floor === toilet.floor));
    assert.equal(s.joyTotal, 1000);
    assert.equal(s.achievements.unlocked['event:toiletBlow'], true);
  });
}

test('Toilet Blow is one-time per special NPC and its achievement reward survives a save', () => {
  const { s, worker } = setup();
  const toilet = sim.toiletLocations(s).find((spot) => spot.floor === 4);
  const target = sim.addIncident(s, 'blobfish', toilet.floor, toilet.x + 20);
  Object.assign(worker, { state: 'idle', floor: target.floor, x: target.x });
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  const firstAction = sim.crewActions(s, worker.id, target.floor, target.x)
    .find((item) => item.intent?.type === 'toiletBlow');
  const beforeMoney = s.money;
  assert.ok(sim.performAction(s, worker.id, firstAction));
  advance(s, 0.1);
  assert.ok(s.money >= beforeMoney + 300);

  const saved = sim.deserialize(sim.serialize(s));
  const savedTarget = saved.incidents.find((inc) => inc.id === target.id);
  const savedWorker = saved.crew.find((c) => c.id === worker.id);
  assert.equal(savedTarget.toiletBlowUsed, true);
  assert.equal(sim.crewActions(saved, savedWorker.id, savedTarget.floor, savedTarget.x)
    .some((item) => item.intent?.type === 'toiletBlow'), false);

  const second = sim.addIncident(saved, 'dick', toilet.floor, toilet.x + 20);
  Object.assign(savedWorker, { state: 'idle', floor: second.floor, x: second.x, goal: null });
  const secondAction = sim.crewActions(saved, savedWorker.id, second.floor, second.x)
    .find((item) => item.intent?.type === 'toiletBlow');
  const money = saved.money;
  const joy = saved.joyTotal;
  assert.ok(sim.performAction(saved, savedWorker.id, secondAction));
  advance(saved, 0.1);
  assert.equal(saved.money, money);
  assert.equal(saved.joyTotal, joy + 1000);
});

test('Dump-a-pee training combines with Dump-a-poo on one corpse for separate joy rewards', () => {
  let { s, worker, corpse } = setup();
  const actionFor = (type) => sim.crewActions(s, worker.id, corpse.floor, corpse.x)
    .find((item) => item.intent?.type === type && item.intent.id === corpse.id);

  assert.equal(actionFor('dumpAPee'), undefined);
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  assert.ok(sim.buyUpgrade(s, 'dumpAPee', worker.id).ok);
  const initialJoy = s.joyTotal;
  const pooAction = actionFor('dumpAPoo');
  assert.ok(sim.performAction(s, worker.id, pooAction));
  advance(s, 4.2);
  assert.equal(corpse.dumpDone, true);
  assert.equal(s.joyTotal, initialJoy + 1000);

  const peeAction = actionFor('dumpAPee');
  assert.ok(peeAction);
  assert.ok(sim.performAction(s, worker.id, peeAction));
  advance(s, 0.1);
  assert.ok(corpse.peeFlight);
  assert.equal(sim.callService(s, 'coroner').ok, false);
  s = sim.deserialize(sim.serialize(s));
  worker = s.crew.find((c) => c.id === worker.id);
  corpse = s.incidents.find((inc) => inc.id === corpse.id);
  advance(s, 4);

  assert.equal(corpse.peeDone, true);
  assert.equal(s.joyTotal, initialJoy + 2000);
  assert.equal(s.achievements.unlocked['event:dumpAPoo'], true);
  assert.equal(s.achievements.unlocked['event:dumpAPee'], true);
  assert.ok(s.events.some((event) => event.dumpLanded === corpse.id &&
    event.text.includes('Dump-a-pee landed on the corpse: "rest in piss" +1000 joy!')));
  assert.equal(actionFor('dumpAPoo'), undefined);
  assert.equal(actionFor('dumpAPee'), undefined);
});
