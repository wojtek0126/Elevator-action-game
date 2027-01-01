const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };
const reload = (s) => sim.deserialize(sim.serialize(s));

function setup() {
  const s = sim.createState(531);
  s.day = 36;
  s.minutes = C.TUNING.shiftMinutes - 0.01;
  sim.advance(s, 0.05, quiet);
  assert.equal(sim.continueToEndlessNight(s).ok, true);
  s.minutes = 1140;
  s.money = 100000;
  sim.step(s, 0, { noPeople: true });
  const boss = s.incidents.find((inc) => inc.type === 'imperator');
  boss.hp = 1;
  s.valeShots.push({ floor: boss.floor, x: boss.x, ox: boss.x - 20,
    remaining: 0.01, yOff: 7, target: boss.id, hit: true });
  sim.advance(s, 0.01, quiet);
  assert.equal(boss.type, 'suczygonov');
  Object.assign(boss, { floor: 4, x: 200, stairsT: 0, stairsDir: 0 });
  Object.assign(boss.endlessBoss, { tf: 4, tx: 360 });
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: C.STAFF_HIDEOUT_FLOOR,
    x: C.STAFF_HIDEOUT_X, goal: null, task: null }));
  return { s, boss };
}

function addBait(s, options = {}) {
  return sim.addIncident(s, 'corpse', C.MIN_FLOOR,
    sim.doorX(C.ELEVATORS.findIndex((e) => e.service)), {
      victim: 'Porkhead', crewVictim: null, sceneVictim: true, timer: null,
      shaftDropper: s.crew[0].id, dumpDone: true, peeDone: true, ...options,
    });
}

test('Roadworks unlocks on shift 36 and rolls over an eating werewolf twice', () => {
  let { s, boss } = setup();
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 0, x: 100, exhausted: false });
  s.day = 35;
  assert.equal(sim.buyUpgrade(s, 'roadworks').ok, false);
  s.day = 37;
  assert.equal(sim.buyUpgrade(s, 'roadworks').ok, true);
  assert.equal(sim.callRoadworks(s, manager.id).ok, false);
  const bait = addBait(s);
  Object.assign(boss, { floor: C.MIN_FLOOR, x: bait.x });
  sim.step(s, 0.01, quiet);
  assert.equal(boss.werewolf.phase, 'eating');
  assert.equal(sim.callRoadworks(s, manager.id).ok, true);
  assert.equal(sim.callRoadworks(s, manager.id).ok, false);
  s = reload(s);
  const id = boss.id;
  while (s.roadworks.phase === 'outbound') sim.step(s, 0.1, quiet);
  assert.equal(s.endlessNight.bossStage, 'suczygonov');
  assert.ok(s.events.some((event) => event.text === 'Opps I forgot to fix over there' ||
    event.msg === 'Opps I forgot to fix over there'));
  s = reload(s);
  while (s.roadworks?.phase === 'return') sim.step(s, 0.1, quiet);
  assert.equal(s.endlessNight.bossStage, 'defeated');
  assert.equal(s.endlessNight.phase, 'night');
  assert.ok(!s.incidents.some((inc) => inc.id === id));
  assert.ok(s.incidents.some((inc) => inc.type === 'mess' && inc.kind === 'blood stain'));
  assert.equal(s.won, false);
  s = reload(s);
  while (s.roadworks) sim.step(s, 0.1, quiet);
  assert.equal(s.endlessNight.phase, 'aftermath');
  assert.doesNotThrow(() => reload(s));
});

test('Roadworks leaves without killing if the corpse bait is removed', () => {
  let { s, boss } = setup();
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 0, x: 100, exhausted: false });
  assert.equal(sim.buyUpgrade(s, 'roadworks').ok, true);
  const bait = addBait(s);
  Object.assign(boss, { floor: C.MIN_FLOOR, x: bait.x });
  sim.step(s, 0.01, quiet);
  assert.equal(sim.callRoadworks(s, manager.id).ok, true);
  sim.step(s, 1, quiet);
  s.incidents = s.incidents.filter((inc) => inc.id !== bait.id);
  sim.step(s, 0.1, quiet);
  assert.equal(s.roadworks.phase, 'leaving');
  assert.equal(s.endlessNight.bossStage, 'suczygonov');
  s = reload(s);
  while (s.roadworks) sim.step(s, 0.1, quiet);
  assert.equal(s.endlessNight.bossStage, 'suczygonov');
});

test('Roadworks rejects malformed saved roller state', () => {
  const { s, boss } = setup();
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 0, x: 100, exhausted: false });
  assert.equal(sim.buyUpgrade(s, 'roadworks').ok, true);
  const bait = addBait(s);
  Object.assign(boss, { floor: C.MIN_FLOOR, x: bait.x });
  sim.step(s, 0.01, quiet);
  assert.equal(sim.callRoadworks(s, manager.id).ok, true);
  for (const corrupt of [
    (r) => { r.phase = 'teleport'; },
    (r) => { r.x = -1; },
    (r) => { r.target++; },
    (r) => { r.targetX = -1; },
  ]) {
    const invalid = JSON.parse(sim.serialize(s));
    corrupt(invalid.roadworks);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  }
});

test('Suczygonov cycles through walking, running and sitting without leaving the frozen night', () => {
  const { s, boss } = setup();
  const initial = boss.x;
  sim.advance(s, 0.1, quiet);
  assert.ok(boss.x > initial);
  const walkDistance = boss.x - initial;
  boss.werewolf.remaining = 0.01;
  sim.step(s, 0.01, quiet);
  assert.equal(boss.werewolf.phase, 'run');
  const runX = boss.x;
  sim.step(s, 0.1, quiet);
  assert.ok(boss.x - runX > walkDistance * 2);
  boss.werewolf.remaining = 0.01;
  sim.step(s, 0.01, quiet);
  assert.equal(boss.werewolf.phase, 'sit');
  const seatedX = boss.x;
  sim.advance(s, 1, quiet);
  assert.equal(boss.x, seatedX);
  assert.equal(boss.moving, false);
  assert.equal(s.minutes, 1140);
  assert.equal(s.won, false);
  assert.doesNotThrow(() => reload(s));
});

test('a running werewolf leaps toward an exposed target and resumes safely after loading', () => {
  let { s, boss } = setup();
  const person = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(person, { x: 250, state: 'waiting' });
  boss.werewolf.phase = 'run';
  boss.werewolf.remaining = 4;
  sim.step(s, 0.01, quiet);
  assert.equal(boss.werewolf.phase, 'leap');
  assert.equal(boss.werewolf.leap.toX, 250);
  s = reload(s);
  boss = s.incidents.find((inc) => inc.id === boss.id);
  sim.advance(s, 0.3, quiet);
  assert.ok(boss.x > 200 && boss.x < 250);
  assert.equal(boss.floor, 4);
  sim.advance(s, 0.3, quiet);
  assert.equal(boss.x, 250);
  assert.equal(boss.werewolf.phase, 'walk');
  assert.equal(boss.werewolf.leap, null);
  assert.doesNotThrow(() => reload(s));
});

test('werewolf claws ragdoll visitors into knockouts or random injuries, with valid saved recovery', () => {
  const { s, boss } = setup();
  const person = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(person, { x: 205, state: 'waiting' });
  boss.werewolf.meleeT = 0;
  const initial = sim.serialize(s);
  const outcomes = new Set();
  const injuries = new Set();
  for (let seed = 1; seed <= 64; seed++) {
    const current = sim.deserialize(initial);
    current.seed = seed;
    sim.step(current, 0.01, quiet);
    const victim = current.people.find((p) => p.id === person.id);
    assert.ok(victim.blastRagT > 0);
    assert.ok(victim.x > 205);
    assert.ok(['knockedOut', 'injured'].includes(victim.state));
    outcomes.add(victim.state);
    if (victim.state === 'knockedOut') assert.equal(victim.knockoutCause, 'suczygonov');
    else injuries.add(current.incidents.find((inc) => inc.id === victim.injury).severity);
    assert.doesNotThrow(() => reload(current));
  }
  assert.deepEqual([...outcomes].sort(), ['injured', 'knockedOut']);
  assert.deepEqual([...injuries].sort(), ['light', 'medium', 'serious']);
});

test('sitting venom reaches exactly four tiles, rolls about 60% hits and deals 20 HP on impact', () => {
  const { s, boss } = setup();
  const person = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(person, { x: 264, state: 'waiting' });
  Object.assign(boss.werewolf, { phase: 'sit', remaining: 6, venomT: 0 });
  const initial = sim.serialize(s);
  let hits = 0, hitSave, missSave;
  for (let seed = 1; seed <= 500; seed++) {
    const current = sim.deserialize(initial);
    current.seed = seed;
    sim.step(current, 0, quiet);
    assert.equal(current.endlessNight.venom.length, 1);
    if (current.endlessNight.venom[0].hit) { hits++; hitSave ??= sim.serialize(current); }
    else missSave ??= sim.serialize(current);
  }
  assert.ok(hits >= 275 && hits <= 325, 'hit rate: ' + hits + '/500');
  for (const [save, damage] of [[hitSave, 20], [missSave, 0]]) {
    const current = sim.deserialize(save);
    const hp = current.people.find((p) => p.id === person.id).hp;
    sim.advance(current, 0.35, quiet);
    const victim = current.people.find((p) => p.id === person.id);
    assert.equal(victim.hp, hp - damage);
    assert.equal(!!victim.stains?.vomit, damage > 0);
    assert.equal(current.endlessNight.venom.length, 0);
    assert.doesNotThrow(() => reload(current));
  }
  const outside = sim.deserialize(initial);
  outside.people.find((p) => p.id === person.id).x = 264.01;
  sim.step(outside, 0, quiet);
  assert.equal(outside.endlessNight.venom.length, 0);
});

test('fired venom keeps its fuse after the werewolf dies', () => {
  const { s, boss } = setup();
  const person = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(person, { x: 240, state: 'waiting' });
  s.endlessNight.venom.push({ id: s.nextId++, floor: 4, x: 240, fromX: 200,
    target: person.id, remaining: 0.35, hit: true });
  const hp = person.hp;
  boss.hp = 1;
  s.valeShots.push({ floor: 4, x: 200, ox: 180, target: boss.id,
    remaining: 0.01, yOff: 7, hit: true });
  sim.advance(s, 0.01, quiet);
  assert.equal(s.endlessNight.bossStage, 'defeated');
  assert.equal(s.endlessNight.venom.length, 1);
  assert.equal(s.endlessNight.phase, 'night');
  const loaded = reload(s);
  sim.advance(loaded, 0.34, quiet);
  assert.equal(loaded.people.find((p) => p.id === person.id).hp, hp - 20);
  assert.equal(loaded.endlessNight.phase, 'aftermath');
  assert.equal(loaded.won, false);
  assert.doesNotThrow(() => reload(loaded));
});

test('venom ejects covered Marcus and applies exactly 20 HP despite Combat Rolls', () => {
  let { s, boss } = setup();
  Object.assign(s.crew[0], { state: 'idle', floor: 0, x: 60 });
  s.valeUnlocked = true;
  s.upgrades.valeRolls = true;
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  Object.assign(s.vale, { floor: 4, x: 78 });
  boss.x = 100;
  Object.assign(boss.werewolf, { phase: 'sit', remaining: 6, venomT: 4 });
  assert.equal(sim.buyDoorCombat(s, s.vale.id).ok, true);
  assert.equal(sim.orderDoorCover(s, s.vale.id, { kind: 'door', floor: 4, x: 78 }).ok, true);
  sim.step(s, 0.01, quiet);
  assert.ok(s.vale.doorCover);
  const hp = s.vale.hp;
  s.endlessNight.venom.push({ id: s.nextId++, floor: 4, x: 78, fromX: 100,
    target: s.vale.id, remaining: 0.1, hit: true });
  s = reload(s);
  sim.advance(s, 0.1, quiet);
  assert.equal(s.vale.hp, hp - 20);
  assert.equal(s.vale.doorCover, undefined);
  assert.ok(s.vale.doorKoT > 0);
  assert.equal(s.vale.stains.vomit, true);
  assert.doesNotThrow(() => reload(s));
});

test('bait requires both actual dumps and draws Suczygonov downstairs into a saved two-minute meal', () => {
  let { s, boss } = setup();
  const worker = s.crew[0];
  const corpse = addBait(s);
  delete corpse.dumpDone;
  delete corpse.peeDone;
  Object.assign(worker, { state: 'idle', floor: C.FLOORS - 1,
    x: corpse.x, dumpAPoo: true, dumpAPee: true });
  for (const type of ['dumpAPoo', 'dumpAPee']) {
    const action = sim.crewActions(s, worker.id, corpse.floor, corpse.x)
      .find((item) => item.intent?.type === type && item.intent.id === corpse.id);
    assert.ok(action);
    assert.equal(sim.performAction(s, worker.id, action), true);
    sim.advance(s, 4.2, quiet);
    if (type === 'dumpAPoo') assert.equal(boss.werewolf.bait, null);
  }
  sim.step(s, 0.01, quiet);
  assert.equal(boss.werewolf.phase, 'hunt');
  assert.equal(boss.werewolf.bait, corpse.id);
  assert.ok(s.events.some((ev) => ev.text === 'Suczygonov: sniff sniff'));
  for (let i = 0; i < 1000 && boss.werewolf.phase !== 'eating'; i++) sim.step(s, 0.05, quiet);
  assert.equal(boss.floor, C.MIN_FLOOR);
  assert.equal(boss.x, corpse.x);
  assert.equal(boss.werewolf.phase, 'eating');
  assert.equal(boss.werewolf.remaining, 120);
  assert.equal(boss.stains.poo, true);
  assert.ok(s.events.some((ev) => ev.text === 'Suczygonov: yummy'));
  s = reload(s);
  boss = s.incidents.find((inc) => inc.id === boss.id);
  sim.advance(s, 4.05, quiet);
  assert.ok(s.events.some((ev) => ev.text === 'Suczygonov: my first roastbeef since 1649'));
  assert.equal(boss.moving, false);
  sim.advance(s, 115.85, quiet);
  assert.equal(boss.werewolf.phase, 'eating');
  assert.ok(s.incidents.some((inc) => inc.id === corpse.id));
  sim.advance(s, 0.1, quiet);
  assert.equal(boss.werewolf.phase, 'walk');
  assert.equal(boss.werewolf.bait, null);
  assert.equal(s.incidents.some((inc) => inc.id === corpse.id), false);
  assert.equal(s.won, false);
  assert.doesNotThrow(() => reload(s));
});

test('missing, moved or collected bait interrupts hunting and eating explicitly', () => {
  for (const phase of ['hunt', 'eating']) {
    let { s, boss } = setup();
    const corpse = addBait(s);
    Object.assign(boss.werewolf, { phase, remaining: phase === 'eating' ? 100 : 0, bait: corpse.id });
    if (phase === 'eating') Object.assign(boss, { floor: corpse.floor, x: corpse.x, moving: false });
    s.incidents = s.incidents.filter((inc) => inc.id !== corpse.id);
    s = reload(s);
    sim.step(s, 0.01, quiet);
    boss = s.incidents.find((inc) => inc.id === boss.id);
    assert.equal(boss.werewolf.bait, null);
    assert.equal(boss.werewolf.phase, 'walk');
    assert.ok(s.events.some((ev) => ev.text.includes('lost his corpse bait')));
    assert.doesNotThrow(() => reload(s));
  }
  const { s, boss } = setup();
  const corpse = addBait(s);
  sim.step(s, 0.01, quiet);
  corpse.x += 20;
  sim.step(s, 0.01, quiet);
  assert.equal(boss.werewolf.bait, null);
});

test('legacy combat saves migrate wolf behavior and reject malformed phases, leaps and venom', () => {
  const { s, boss } = setup();
  const legacy = JSON.parse(sim.serialize(s));
  delete legacy.endlessNight.venom;
  delete legacy.incidents.find((inc) => inc.id === boss.id).werewolf;
  assert.equal(sim.deserialize(JSON.stringify(legacy)).incidents.find((inc) =>
    inc.id === boss.id).werewolf.phase, 'walk');
  for (const corrupt of [
    (state, wolf) => { wolf.phase = 'sleep'; },
    (state, wolf) => { wolf.phase = 'eating'; wolf.remaining = 121; },
    (state, wolf) => { wolf.phase = 'hunt'; wolf.bait = null; },
    (state, wolf) => { wolf.phase = 'leap'; wolf.remaining = 0.3; wolf.leap = { fromX: 200, toX: -1 }; },
    (state) => { state.endlessNight.venom = [{ id: state.nextId++, floor: 4, x: 200, fromX: 180,
      target: boss.id, remaining: 1, hit: true }]; },
  ]) {
    const invalid = JSON.parse(sim.serialize(s));
    corrupt(invalid, invalid.incidents.find((inc) => inc.id === boss.id).werewolf);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  }
});
