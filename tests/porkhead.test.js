const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config, locale } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };
const tick = (s, dt) => sim.advance(s, dt, opts);

function setup(data = {}) {
  const s = sim.createState(44);
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: 78 }));
  const pork = sim.addIncident(s, 'porkhead', 5, 200, { routine: 'done', ...data });
  return { s, pork };
}

test('Porkhead arrives alone through the left entrance without triggering the office pair', () => {
  const s = sim.createState(3);
  s.day = 2;
  const pork = sim.spawnRandomIncident(s, 'porkhead');
  assert.equal(pork.floor, 0);
  assert.equal(pork.x, 10);
  assert.equal(pork.hp, 50);
  assert.equal(s.harassersSpawned, false);
  assert.equal(sim.spawnRandomIncident(s, 'porkhead'), null);
  tick(s, 1);
  assert.ok(pork.x > 10);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Porkhead cannot return while he is in a bin, carried waste or a corpse', () => {
  for (const location of ['bin', 'crew', 'lift', 'queued', 'corpse']) {
    const s = sim.createState(3);
    if (location === 'bin') Object.assign(s.bins[2], { fill: 1, porkBag: true });
    if (location === 'crew') {
      const janitor = s.crew.find((c) => c.role === 'janitor');
      Object.assign(janitor, { litterLoad: 1, porkBag: true });
    }
    if (location === 'lift') Object.assign(s.waste, { bags: 1, porkBags: 1 });
    if (location === 'queued') Object.assign(s.waste, { phase: 'arriving', queued: 1, porkQueued: 1 });
    if (location === 'corpse') sim.addIncident(s, 'corpse', 2, 200,
      { victim: config.INCIDENTS.porkhead.name, crewVictim: null, sceneVictim: true, timer: null });
    assert.equal(sim.spawnRandomIncident(s, 'porkhead'), null, location);
    if (location === 'bin') delete s.bins[2].porkBag;
    if (location === 'crew') delete s.crew.find((c) => c.role === 'janitor').porkBag;
    if (location === 'lift') s.waste.porkBags = 0;
    if (location === 'queued') s.waste.porkQueued = 0;
    if (location === 'corpse') s.incidents = s.incidents.filter((inc) => inc.type !== 'corpse');
    assert.ok(sim.spawnRandomIncident(s, 'porkhead'), location + ' cleared');
  }
});

test('Porkhead arrives at the start of shift 1 and at 9:00 on later shifts, once per window even at the incident cap', () => {
  const s = sim.createState(44);
  s.alienInvasionTriggered = true;
  sim.step(s, 0, { noPeople: true });
  const first = s.incidents.find((inc) => inc.type === 'porkhead');
  assert.ok(first);
  assert.equal(first.x, 10);
  assert.equal(sim.clockText(s), '06:00');
  s.incidents.splice(s.incidents.indexOf(first), 1);
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.incidents.some((inc) => inc.type === 'porkhead'), false);
  for (const day of [2, 3, 4]) {
    s.day = day;
    s.holidayRollDay = day;
    s.minutes = 179.99;
    sim.step(s, 0, { noPeople: true });
    assert.equal(s.incidents.some((inc) => inc.type === 'porkhead'), false);
    if (day === 2) {
      for (let i = 0; i < config.TUNING.maxIncidentsBase + 10; i++) sim.addIncident(s, 'mess', 4, 54);
    }
    s.minutes = 180;
    sim.step(s, 0, { noPeople: true });
    const arrivals = s.incidents.filter((inc) => inc.type === 'porkhead');
    assert.equal(arrivals.length, 1);
    if (arrivals.length) {
      assert.equal(sim.clockText(s), '09:00');
      assert.equal(arrivals[0].x, 10);
      s.incidents.splice(s.incidents.indexOf(arrivals[0]), 1);
      const restored = sim.deserialize(sim.serialize(s));
      sim.step(restored, 0, { noPeople: true });
      assert.equal(restored.incidents.some((inc) => inc.type === 'porkhead'), false);
    }
  }
});

test('Porkhead returns for lunch only if absent, and missed windows do not spawn late', () => {
  const s = sim.createState(44);
  s.day = 3;
  s.porkArrivalDay = 3;
  s.holidayRollDay = 3;
  s.alienInvasionTriggered = true;
  s.minutes = 420;
  sim.step(s, 0, { noPeople: true });
  const pork = s.incidents.find((inc) => inc.type === 'porkhead');
  assert.ok(pork);
  assert.equal(s.porkLunchDay, 3);
  s.incidents.splice(s.incidents.indexOf(pork), 1);
  const restored = sim.deserialize(sim.serialize(s));
  sim.step(restored, 0, { noPeople: true });
  assert.equal(restored.incidents.filter((inc) => inc.type === 'porkhead').length, 0);

  const occupied = sim.createState(45);
  occupied.day = 3;
  occupied.porkArrivalDay = 3;
  occupied.holidayRollDay = 3;
  occupied.minutes = 420;
  sim.addIncident(occupied, 'porkhead', 5, 100);
  sim.step(occupied, 0, { noPeople: true });
  assert.equal(occupied.incidents.filter((inc) => inc.type === 'porkhead').length, 1);
  const late = sim.createState(46);
  late.day = 3;
  late.holidayRollDay = 3;
  late.minutes = 500;
  sim.step(late, 0, { noPeople: true });
  assert.equal(late.incidents.filter((inc) => inc.type === 'porkhead').length, 0);
});

test('Porkhead eats in both regular windows and takes a random extra meal across saves', () => {
  const { s, pork } = setup();
  Object.assign(pork, { floor: 2, x: config.CANTEEN.x, routine: 'done' });
  s.minutes = 180;
  tick(s, 0.05);
  assert.equal(pork.routine, 'eating');
  assert.equal(pork.porkMeals.morning, true);
  assert.equal(pork.porkMeals.lunch, false);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.incidents.find((inc) => inc.id === pork.id).porkMeals, pork.porkMeals);
  for (const [minute, slot] of [[420, 'lunch'], [pork.porkMeals.randomMinute, 'randomDone']].sort((a, b) => a[0] - b[0])) {
    pork.routine = 'done';
    pork.routineT = 0;
    s.minutes = minute;
    tick(s, 0.05);
    assert.equal(pork.routine, 'eating', slot);
    assert.equal(pork.porkMeals[slot], true);
  }
  pork.routine = 'done';
  pork.routineT = 0;
  tick(s, 0.05);
  assert.notEqual(pork.routine, 'eating');
  const invalid = JSON.parse(sim.serialize(s));
  invalid.incidents.find((inc) => inc.id === pork.id).porkMeals.randomDone = 'yes';
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
});

test('Porkhead sometimes accompanies office visitors without creating a duplicate', () => {
  const outcomes = new Set();
  for (let seed = 1; seed <= 80; seed++) {
    const s = sim.createState(seed);
    s.day = 2;
    s.holidayRollDay = 2;
    s.porkArrivalDay = 2;
    s.alienInvasionTriggered = true;
    s.bullySchedule = { day: 2, arrival: 60, departure: 600, visitors: ['dick'], arrived: false };
    s.minutes = 60;
    sim.step(s, 0, { noPeople: true });
    const count = s.incidents.filter((inc) => inc.type === 'porkhead').length;
    outcomes.add(count);
    sim.step(s, 0, { noPeople: true });
    assert.equal(s.incidents.filter((inc) => inc.type === 'porkhead').length, count);
    if (count) {
      s.bullySchedule.arrived = false;
      s.incidents = s.incidents.filter((inc) => inc.type !== 'dick');
      sim.step(s, 0, { noPeople: true });
      assert.equal(s.incidents.filter((inc) => inc.type === 'porkhead').length, 1);
    }
  }
  assert.deepEqual(outcomes, new Set([0, 1]));
});

test('scheduled arrival does not duplicate an existing visitor and old saves do not spawn retroactively', () => {
  const s = sim.createState(44);
  s.day = 4;
  s.minutes = 179;
  s.holidayRollDay = 4;
  const pork = sim.addIncident(s, 'porkhead', 0, 100);
  s.minutes = 180;
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.incidents.filter((inc) => inc.type === 'porkhead').length, 1);
  s.incidents.splice(s.incidents.indexOf(pork), 1);
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.incidents.some((inc) => inc.type === 'porkhead'), false);
  const legacy = JSON.parse(sim.serialize(s));
  delete legacy.porkArrivalDay;
  const loaded = sim.deserialize(JSON.stringify(legacy));
  assert.equal(loaded.porkArrivalDay, 4);
  sim.step(loaded, 0, { noPeople: true });
  assert.equal(loaded.incidents.some((inc) => inc.type === 'porkhead'), false);
  loaded.day = 6;
  loaded.holidayRollDay = 6;
  loaded.minutes = 180;
  sim.step(loaded, 0, { noPeople: true });
  assert.equal(loaded.incidents.filter((inc) => inc.type === 'porkhead').length, 1);
  const invalid = JSON.parse(sim.serialize(loaded));
  invalid.porkArrivalDay = 7;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
});

test('a save before 9:00 still receives the scheduled arrival as time advances', () => {
  const s = sim.createState(44);
  s.day = 4;
  s.holidayRollDay = 4;
  s.minutes = 179.85;
  const restored = sim.deserialize(sim.serialize(s));
  sim.step(restored, 0.1, { noPeople: true });
  assert.ok(restored.minutes >= 180);
  assert.equal(restored.incidents.filter((inc) => inc.type === 'porkhead').length, 1);
});

test('Porkhead stays after three minutes and leaves at 17:00 across save/load', () => {
  let { s, pork } = setup();
  tick(s, 181);
  assert.ok(s.incidents.includes(pork));
  assert.ok(pork.age > config.TUNING.harasserVisitSeconds);
  s = sim.deserialize(sim.serialize(s));
  pork = s.incidents.find((inc) => inc.type === 'porkhead');
  s.minutes = (17 - config.TUNING.shiftStartHour) * 60 - 0.3;
  tick(s, 0.05);
  assert.ok(s.incidents.includes(pork));
  tick(s, 0.05);
  assert.equal(sim.clockText(s), '17:00');
  assert.ok(!s.incidents.includes(pork));
});

test('Porkhead still leaves at 17:00 while scared or knocked out', () => {
  for (const condition of ['scared', 'knockedOut']) {
    const { s, pork } = setup();
    pork.age = 200;
    if (condition === 'scared') pork.terror = { remaining: 10, fleeing: false, destination: 200 };
    else Object.assign(pork, { knockoutT: 20, knockoutCause: 'victim' });
    s.minutes = (17 - config.TUNING.shiftStartHour) * 60 - 0.15;
    tick(s, 0.05);
    assert.ok(!s.incidents.includes(pork), condition);
  }
});

test('Porkhead inspects each bodily mess once and inspection survives saves and removal', () => {
  for (const kind of ['vomit', 'panic pee', 'canteen poo']) {
    const { s, pork } = setup();
    const mess = sim.addIncident(s, 'mess', 5, 205, { kind });
    tick(s, 0.05);
    assert.equal(pork.porkInspect.id, mess.id);
    const loaded = sim.deserialize(sim.serialize(s));
    tick(s, 5);
    tick(loaded, 5);
    assert.equal(sim.serialize(loaded), sim.serialize(s));
    assert.equal(pork.porkInspect, undefined);
    assert.equal(pork.porkLastMess, mess.id);
    assert.ok(s.events.some((event) => /^Porkhead: (vegan|non vegan)$/.test(event.text || '')));
    tick(s, 0.05);
    assert.equal(pork.porkInspect, undefined);
  }
  const { s, pork } = setup();
  const mess = sim.addIncident(s, 'mess', 5, 200, { kind: 'vomit' });
  tick(s, 0.05);
  s.incidents.splice(s.incidents.indexOf(mess), 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  tick(s, 0.05);
  assert.equal(pork.porkInspect, undefined);
});

test('inspection uses both verdicts and malformed saves are rejected', () => {
  const verdicts = new Set();
  for (let seed = 1; seed <= 80; seed++) {
    const { s, pork } = setup();
    sim.addIncident(s, 'mess', 5, 200, { kind: 'poo' });
    s.seed = seed * 100000;
    tick(s, 0.05);
    verdicts.add(pork.porkInspect.vegan);
  }
  assert.deepEqual(verdicts, new Set([true, false]));
  const { s, pork } = setup();
  pork.porkInspect = { id: 1, remaining: 5, vegan: 'yes' };
  assert.throws(() => sim.deserialize(sim.serialize(s)));
});

test('all staff roles can knock out Porkhead without level requirements', () => {
  for (const role of ['manager', 'janitor', 'technician', 'medic', 'security']) {
    const { s, pork } = setup();
    if (role === 'security') {
      s.day = 3;
      s.upgrades.cctv = true;
      s.upgrades.securityBooth = true;
      s.money = 100000;
      assert.ok(sim.hire(s, 'security').ok);
    }
    const worker = s.crew.find((c) => c.role === role);
    Object.assign(worker, { state: 'idle', floor: 5, x: 200, stamina: 100 });
    const action = sim.crewActions(s, worker.id, 5, 200).find((a) => a.intent?.type === 'knockout' && a.intent.id === pork.id);
    assert.ok(action, role);
    assert.ok(sim.performAction(s, worker.id, action), role);
    tick(s, 0.1);
    assert.ok(pork.knockoutT > 29, role);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('harassed visitors sometimes slap Porkhead into a ragdoll knockout', () => {
  let slap;
  for (let seed = 1; seed < 100 && !slap; seed++) {
    const { s, pork } = setup({ harassT: 4.99 });
    const p = sim.spawnPerson(s, 5, 0, 'regular');
    Object.assign(p, { floor: 5, x: 205, state: 'waiting' });
    s.seed = seed * 99991;
    tick(s, 0.05);
    if (pork.knockoutCause === 'victim') slap = { s, pork };
  }
  assert.ok(slap);
  assert.ok(slap.pork.blastRagT > 0);
  assert.ok(slap.s.events.some((event) => event.kind === 'slap'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(slap.s)));
});

test('Porkhead takes routes to the canteen, coffee machines and toilets', () => {
  for (const [routine, expected] of [['coffee', 'drinking'], ['canteen', 'eating'], ['toilet', 'using']]) {
    const { s, pork } = setup({ routine });
    const destination = routine === 'coffee' ? config.COFFEE_MACHINES[0] :
      routine === 'canteen' ? config.CANTEEN : config.TOILETS[0];
    Object.assign(pork, { floor: destination.floor, x: destination.x });
    tick(s, 0.05);
    assert.equal(pork.routine, expected, routine);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('staff drag knocked-out Porkhead into a bin and the normal rubbish route collects him', () => {
  const { s, pork } = setup({ knockoutT: 30, knockoutCause: 'victim' });
  const worker = s.crew.find((c) => c.role === 'technician');
  Object.assign(worker, { state: 'idle', floor: 5, x: 200 });
  const action = sim.crewActions(s, worker.id, 5, 200).find((a) => a.intent?.type === 'porkBin');
  assert.ok(action);
  assert.ok(sim.performAction(s, worker.id, action));
  tick(s, 0.1);
  assert.equal(pork.porkCarrier, worker.id);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 100 && s.incidents.includes(pork); i++) tick(s, 1);
  assert.ok(!s.incidents.includes(pork));
  const bin = s.bins.find((b) => b.floor === 5);
  assert.equal(bin.porkBag, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: 5, x: config.BIN_X });
  const empty = sim.crewActions(s, janitor.id, 5, config.BIN_X).find((a) => a.intent?.type === 'litter' && a.intent.action === 'empty');
  assert.ok(sim.performAction(s, janitor.id, empty));
  for (let i = 0; i < 15 && !janitor.porkBag; i++) tick(s, 1);
  assert.equal(janitor.porkBag, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 200 && !s.events.some((event) => event.text === 'The rubbish collector collected Porkhead.'); i++) tick(s, 1);
  assert.ok(s.events.some((event) => event.text === 'The rubbish collector collected Porkhead.'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('interrupting a drag drops Porkhead without losing him', () => {
  const { s, pork } = setup({ knockoutT: 30, knockoutCause: 'victim' });
  const worker = s.crew[0];
  Object.assign(worker, { state: 'idle', floor: 5, x: 200 });
  assert.ok(sim.performAction(s, worker.id, { intent: { type: 'porkBin', id: pork.id } }));
  tick(s, 0.1);
  assert.equal(pork.porkCarrier, worker.id);
  assert.ok(sim.commandCrew(s, worker.id, 5, 190, null));
  tick(s, 0.1);
  assert.equal(pork.porkCarrier, undefined);
  assert.ok(s.incidents.includes(pork));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('staff carry an unconscious Porkhead to the shaft, drop him, and the coroner collects the body', () => {
  let { s, pork } = setup({ knockoutT: 30, knockoutCause: 'victim' });
  s.money = 10000;
  let worker = s.crew.find((c) => c.role === 'technician');
  Object.assign(worker, { state: 'idle', floor: pork.floor, x: pork.x });
  const action = sim.crewActions(s, worker.id, pork.floor, pork.x).find((a) => a.intent?.type === 'porkShaft');
  assert.ok(action);
  assert.equal(sim.performAction(s, worker.id, action), true);
  tick(s, 0.1);
  assert.equal(pork.porkCarrier, worker.id);
  s = sim.deserialize(sim.serialize(s));
  let sawFall = false;
  let blood = 0;
  let focus = false;
  let landed = false;
  const porkId = pork.id;
  for (let i = 0; i < 4000 && s.incidents.some((inc) => inc.type === 'porkhead'); i++) {
    s.minutes = 0;
    tick(s, 0.25);
    pork = s.incidents.find((inc) => inc.type === 'porkhead');
    focus ||= s.events.some((event) => event.porkFallFocus === porkId);
    landed ||= s.events.some((event) => event.porkFallLanded === porkId);
    if (pork?.porkShaft && !sawFall) {
      sawFall = true;
      assert.equal(pork.floor, Math.round(config.FLOORS - 1 +
        (config.MIN_FLOOR - (config.FLOORS - 1)) * pork.porkShaft.t / 4));
      s = sim.deserialize(sim.serialize(s));
    }
    blood += s.events.filter((event) => event.kind === 'blood' && event.floor === config.MIN_FLOOR).length;
    s.events.length = 0;
  }
  const corpse = s.incidents.find((inc) => inc.type === 'corpse' && inc.victim === 'Porkhead');
  assert.ok(sawFall && corpse);
  assert.equal(s.casualties.filter((entry) => entry.specialType === 'porkhead' && entry.tier === 2).length, 1);
  assert.equal(corpse.floor, config.MIN_FLOOR);
  assert.equal(corpse.porkShaftDropped, true);
  assert.equal(corpse.shaftDropper, worker.id);
  const afterBurial = sim.deserialize(sim.serialize(s));
  afterBurial.incidents = afterBurial.incidents.filter((inc) => inc.id !== corpse.id);
  assert.equal(sim.spawnRandomIncident(afterBurial, 'porkhead'), null);
  assert.equal(s.achievements.unlocked['event:porkDrop'], true);
  assert.ok(focus && landed, 'camera receives fall and impact events');
  assert.ok(blood >= 2);
  assert.equal(sim.callService(s, 'coroner').ok, true);
  const coroner = s.responders.find((r) => r.kind === 'coroner');
  Object.assign(coroner, { phase: 'work', floor: corpse.floor, x: corpse.x, state: 'idle', goal: null });
  tick(s, 4.1);
  assert.equal(coroner.phase, 'escort');
  assert.equal(coroner.porkDrop, undefined, 'the corpse is not dropped twice');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('staff can repeatedly drop an unclaimed Porkhead corpse for 50 joy per impact', () => {
  let { s } = setup();
  s.incidents = s.incidents.filter((inc) => inc.type !== 'porkhead');
  s.money = 10000;
  const body = sim.addIncident(s, 'corpse', -2, 200, {
    victim: 'Porkhead', crewVictim: null, sceneVictim: true, timer: null, porkShaftDropped: true,
  });
  const bodyId = body.id;
  const workerId = s.crew[0].id;
  const startJoy = s.joyTotal;
  const startDayJoy = s.stats.joyDay;
  for (let drop = 0; drop < 2; drop++) {
    let corpse = s.incidents.find((inc) => inc.id === bodyId);
    let worker = s.crew.find((c) => c.id === workerId);
    Object.assign(worker, { state: 'idle', floor: corpse.floor, x: corpse.x });
    const action = sim.crewActions(s, worker.id, corpse.floor, corpse.x).find((a) => a.intent?.type === 'porkShaft');
    assert.ok(action);
    assert.equal(sim.performAction(s, worker.id, action), true);
    tick(s, 0.1);
    assert.equal(corpse.porkCarrier, worker.id);
    assert.equal(sim.callService(s, 'coroner').ok, false);
    s = sim.deserialize(sim.serialize(s));
    corpse = s.incidents.find((inc) => inc.id === bodyId);
    worker = s.crew.find((c) => c.id === workerId);
    const shaft = sim.doorX(config.ELEVATORS.findIndex((e) => e.service));
    Object.assign(worker, { state: 'idle', floor: config.FLOORS - 1, x: shaft });
    assert.ok(sim.commandCrew(s, worker.id, config.FLOORS - 1, shaft, { type: 'porkShaft', id: bodyId }));
    tick(s, 0.1);
    assert.ok(corpse.porkShaft);
    assert.equal(s.joyTotal, startJoy + drop * 50);
    assert.equal(sim.callService(s, 'coroner').ok, false);
    s = sim.deserialize(sim.serialize(s));
    tick(s, 4.1);
    corpse = s.incidents.find((inc) => inc.id === bodyId);
    assert.equal(corpse.floor, config.MIN_FLOOR);
    assert.equal(corpse.porkShaft, undefined);
    assert.equal(s.joyTotal, startJoy + (drop + 1) * 50);
    assert.equal(s.stats.joyDay, startDayJoy + (drop + 1) * 50);
  }
  tick(s, 1);
  assert.equal(s.joyTotal, startJoy + 100);
  assert.equal(sim.callService(s, 'coroner').ok, true);
  assert.equal(sim.performAction(s, workerId, { intent: { type: 'porkShaft', id: bodyId } }), false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('a Porkhead bag delivered during pickup waits for the next rubbish truck', () => {
  const { s } = setup();
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: -1, x: config.LITTER_LIFT_X, litterLoad: 1, porkBag: true });
  Object.assign(s.waste, { phase: 'collecting', progress: 0, bags: 1 });
  assert.ok(sim.commandCrew(s, janitor.id, -1, config.LITTER_LIFT_X,
    { type: 'litter', action: 'deliver', stage: 'travel', progress: 0 }));
  tick(s, 0.1);
  assert.equal(s.waste.porkQueued, 1);
  let loaded = sim.deserialize(sim.serialize(s));
  tick(loaded, 8);
  assert.equal(loaded.events.some((event) => event.text === 'The rubbish collector collected Porkhead.'), false);
  loaded = sim.deserialize(sim.serialize(loaded));
  tick(loaded, 26);
  assert.ok(loaded.events.some((event) => event.text === 'The rubbish collector collected Porkhead.'));
});

test('Porkhead is localized', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('Porkhead'), 'Czywege');
  assert.equal(locale.t('non vegan'), 'niewegańskie');
  locale.setLanguage('en');
});
