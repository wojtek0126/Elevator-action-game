const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/render.js');
const { sim, config, render } = globalThis.KOE;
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

test('trained valve operator selects an installed WC and the burst survives a save', () => {
  let { s, worker, other } = setup();
  assert.equal(sim.buyUpgrade(s, 'toiletValve1', worker.id).ok, false);
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  assert.ok(sim.buyUpgrade(s, 'canteenConnection').ok);
  assert.ok(sim.buyUpgrade(s, 'pooPotion').ok);
  assert.equal(sim.buyUpgrade(s, 'toiletValve2', worker.id).ok, false);
  assert.equal(sim.buyUpgrade(s, 'toiletValve1', other.id).ok, false);
  assert.ok(sim.buyUpgrade(s, 'toiletValve1', worker.id).ok);
  assert.ok(sim.buyUpgrade(s, 'toiletValve2', worker.id).ok);
  Object.assign(worker, { state: 'idle', floor: config.TOILET_VALVE.floor, x: config.TOILET_VALVE.x });
  const action = sim.crewActions(s, worker.id, worker.floor, worker.x)
    .find((item) => item.intent?.type === 'toiletValve' && item.intent.floor === 4);
  assert.ok(action);
  assert.ok(sim.performAction(s, worker.id, action));
  advance(s, 0.1);
  assert.equal(s.toiletValveSequence.floor, 4);
  assert.equal(s.toiletValveSequence.tier, 2);
  assert.ok(s.events.some((event) => event.toiletValveFocus && event.floor === 4));
  assert.equal(sim.performAction(s, worker.id, action), false);
  advance(s, 2);
  s = sim.deserialize(sim.serialize(s));
  advance(s, 4.1);
  assert.equal(s.toiletValveSequence, undefined);
  assert.ok(s.incidents.some((inc) => inc.floor === 4 && inc.type === 'toiletjam'));
  assert.ok(s.incidents.some((inc) => inc.floor === 4 && inc.kind === 'dirty toilet' && inc.dirt.poo > 0));
  assert.ok(s.incidents.some((inc) => inc.floor === 4 && inc.kind === 'poo burst'));
  assert.equal(s.joyTotal, config.TOILET_VALVE.joy);
  assert.equal(s.achievements.unlocked['event:toiletBlow'], true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const joy = s.joyTotal;
  advance(s, 4);
  assert.equal(s.joyTotal, joy);
});

test('tier one valve chooses a working WC and refuses a chosen target', () => {
  const { s, worker } = setup();
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  assert.ok(sim.buyUpgrade(s, 'canteenConnection').ok);
  assert.ok(sim.buyUpgrade(s, 'pooPotion').ok);
  assert.ok(sim.buyUpgrade(s, 'toiletValve1', worker.id).ok);
  Object.assign(worker, { state: 'idle', floor: config.TOILET_VALVE.floor, x: config.TOILET_VALVE.x });
  assert.equal(sim.performAction(s, worker.id, { intent: { type: 'toiletValve', floor: 4 } }), false);
  const spots = sim.toiletLocations(s);
  for (const spot of spots.filter((item) => item.floor !== 4)) sim.addIncident(s, 'toiletjam', spot.floor, spot.x);
  const action = sim.crewActions(s, worker.id, worker.floor, worker.x)
    .find((item) => item.intent?.type === 'toiletValve');
  assert.ok(sim.performAction(s, worker.id, action));
  advance(s, 0.1);
  assert.equal(s.toiletValveSequence.floor, 4);
  assert.equal(s.toiletValveSequence.tier, 1);
});

test('a Bastard in the shaking WC is ejected soiled and knocked out across saves', () => {
  let { s, worker } = setup();
  for (const key of ['dumpAPoo', 'canteenConnection', 'pooPotion', 'toiletValve1', 'toiletValve2']) {
    assert.ok(sim.buyUpgrade(s, key, worker.id).ok);
  }
  s.day = 13;
  s.minutes = config.BASTARD_WAVE.arrivalMinute;
  sim.step(s, 0, { noPeople: true });
  s.bastardWave.phase = 'active';
  const target = s.incidents.find((inc) => inc.type === 'bastard');
  const toilet = sim.toiletLocations(s).find((spot) => spot.floor === 4);
  Object.assign(target, { floor: 4, x: toilet.x });
  Object.assign(target.bastard, { phase: 'floorWait', waitT: 60, roamX: toilet.x,
    toilet: { phase: 'use', floor: 4, x: toilet.x, remaining: 0.1, resumeX: toilet.x } });
  Object.assign(worker, { state: 'idle', floor: config.TOILET_VALVE.floor, x: config.TOILET_VALVE.x });
  const action = sim.crewActions(s, worker.id, worker.floor, worker.x)
    .find((item) => item.intent?.type === 'toiletValve' && item.intent.floor === 4);
  assert.ok(sim.performAction(s, worker.id, action));
  advance(s, 3.1);
  s = sim.deserialize(sim.serialize(s));
  advance(s, 3.1);
  const victim = s.incidents.find((inc) => inc.id === target.id);
  assert.ok(victim.bastard.blastDownT > 29.8 && victim.bastard.blastDownT <= 30);
  assert.equal(victim.bastard.toiletBlown, true);
  assert.equal(victim.stains.poo, true);
  assert.equal(victim.x, toilet.x + 14);
  s = sim.deserialize(sim.serialize(s));
  assert.equal(s.incidents.find((inc) => inc.id === target.id).bastard.toiletBlown, true);
  advance(s, 30.1);
  assert.equal(s.incidents.find((inc) => inc.id === target.id).bastard.blastDownT, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('valve journeys and timers validate on load and pause between shifts', () => {
  let { s, worker } = setup();
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  assert.ok(sim.buyUpgrade(s, 'canteenConnection').ok);
  assert.ok(sim.buyUpgrade(s, 'pooPotion').ok);
  assert.ok(sim.buyUpgrade(s, 'toiletValve1', worker.id).ok);
  Object.assign(worker, { state: 'idle', floor: 0, x: 30 });
  const action = sim.crewActions(s, worker.id, config.TOILET_VALVE.floor, config.TOILET_VALVE.x)
    .find((item) => item.intent?.type === 'toiletValve');
  assert.ok(sim.performAction(s, worker.id, action));
  s = sim.deserialize(sim.serialize(s));
  for (let t = 0; t < 100 && !s.toiletValveSequence; t += 0.1) advance(s, 0.1);
  assert.ok(s.toiletValveSequence);
  const save = JSON.parse(sim.serialize(s));
  for (const invalid of [-1, 0, 7, 'bad']) {
    const broken = structuredClone(save);
    broken.toiletValveSequence.remaining = invalid;
    assert.throws(() => sim.deserialize(JSON.stringify(broken)), /Invalid/);
  }
  const brokenFloor = structuredClone(save);
  brokenFloor.toiletValveSequence.floor = 13;
  assert.throws(() => sim.deserialize(JSON.stringify(brokenFloor)), /Invalid/);
  const remaining = s.toiletValveSequence.remaining;
  const cooldown = s.toiletValveCooldown;
  s.dayEnded = true;
  advance(s, 1);
  assert.equal(s.toiletValveSequence.remaining, remaining);
  assert.equal(s.toiletValveCooldown, cooldown);
});

test('multitasking queues a valve order and restores it from a save', () => {
  let { s, worker } = setup();
  for (const key of ['dumpAPoo', 'canteenConnection', 'pooPotion', 'toiletValve1', 'multitasking1'])
    assert.ok(sim.buyUpgrade(s, key, worker.id).ok);
  Object.assign(worker, { state: 'idle', floor: -1, x: 120 });
  assert.ok(sim.moveCrewTo(s, worker.id, -1, 100));
  const action = sim.crewActions(s, worker.id, -1, config.TOILET_VALVE.x)
    .find((item) => item.intent?.type === 'toiletValve');
  assert.ok(sim.queueCrewAction(s, worker.id, action).ok);
  s = sim.deserialize(sim.serialize(s));
  worker = s.crew.find((c) => c.id === worker.id);
  assert.equal(worker.goalQueue.length, 1);
  for (let t = 0; t < 30 && !s.toiletValveSequence; t += 0.1) advance(s, 0.1);
  assert.ok(s.toiletValveSequence);
});

test('valve shakes and leaks without a concurrent Poo-tion', () => {
  const previous = globalThis.document;
  const rectangles = [];
  const context = () => new Proxy({
    fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  globalThis.document = { createElement: () => ({ getContext: context }) };
  try {
    const { s } = setup();
    const toilet = config.TOILETS.find((spot) => spot.floor === 4);
    s.toiletValveSequence = { floor: toilet.floor, remaining: 5 };
    const renderer = render.create({ width: 800, height: 600, getContext: context });
    const y = render.feetY(toilet.floor);
    const has = (color) => rectangles.some((r) => r.color === color &&
      Math.abs(r.x - toilet.x) < 70 && r.y >= y - 35 && r.y <= y);
    renderer.draw(s, 0, 0);
    assert.ok(has('#ffb74d'), 'shaking occupied door is drawn');
    assert.equal(has('#6d4c41'), false, 'leaks start only after three seconds');
    rectangles.length = 0;
    s.toiletValveSequence.remaining = 2;
    renderer.draw(s, 0, 0);
    assert.ok(has('#6d4c41'), 'leak is drawn');
    assert.ok(has('#ffca80'), 'warning is drawn');
  } finally {
    globalThis.document = previous;
  }
});
