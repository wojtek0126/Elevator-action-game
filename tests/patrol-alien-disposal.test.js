const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };

function setup() {
  const s = sim.createState(44);
  s.day = 2;
  s.porkArrivalDay = 2;
  s.minutes = C.TUNING.invasionStartSeconds * C.TUNING.gameMinutesPerSecond;
  s.money = 100000;
  s.upgrades.starPatrol = true;
  sim.step(s, 0, { noPeople: true });
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  s.invasion.patrol.phase = 'hunt';
  for (const m of s.invasion.patrol.members) Object.assign(m, { floor: 4, x: C.BIN_X });
  for (const a of s.invasion.aliens) Object.assign(a, { state: 'ko', koT: 999, mode: 'wander', floor: 8, x: 300 });
  for (const c of s.crew) Object.assign(c, { state: 'hidden', floor: C.STAFF_HIDEOUT_FLOOR, x: C.STAFF_HIDEOUT_X });
  const member = s.invasion.patrol.members[0];
  const alien = s.invasion.aliens[0];
  Object.assign(alien, { floor: 4, x: C.BIN_X });
  return { s, member, alien };
}
const tick = (s, dt = 0.1) => sim.advance(s, dt, opts);
function until(s, predicate, limit = 1000) {
  for (let i = 0; i < limit && !predicate(); i++) tick(s);
  assert.ok(predicate(), 'condition did not occur');
}
const save = (s) => sim.deserialize(sim.serialize(s));

test('martial arts is purchasable, persists and improves knockout outcomes for the same seeds', () => {
  let baseSuccess = 0, trainedSuccess = 0;
  for (let seed = 0; seed < 100; seed++) {
    const results = [];
    for (const trained of [false, true]) {
      const { s, member, alien } = setup();
      if (trained) {
        assert.equal(sim.buyUpgrade(s, 'patrolMartialArts').ok, true);
        assert.equal(save(s).upgrades.patrolMartialArts, true);
      }
      Object.assign(alien, { state: 'active', mode: 'wander', ragT: 0 });
      assert.equal(sim.patrolCommand(s, member.id, { type: 'alienKnockout', target: alien.id }).ok, true);
      s.seed = seed;
      sim.step(s, 0, opts);
      results.push(alien.state === 'ko');
    }
    assert.ok(!results[0] || results[1]);
    baseSuccess += results[0];
    trainedSuccess += results[1];
  }
  assert.ok(baseSuccess > 30 && baseSuccess < 70);
  assert.ok(trainedSuccess > baseSuccess && trainedSuccess < 90);
});

test('bin disposal wakes the alien or removes it when a janitor collects the bag', () => {
  for (const collect of [false, true]) {
    const { s, member, alien } = setup();
    assert.equal(sim.patrolCommand(s, member.id, { type: 'alienBin', target: alien.id }).ok, true);
    tick(s);
    assert.equal(alien.inBin, true);
    assert.equal(save(s).invasion.aliens[0].inBin, true);
    assert.equal(sim.startBodySnatch(s, member.id, 'alien', alien.id, 4, 250).ok, false);
    if (collect) {
      const janitor = s.crew.find((c) => c.role === 'janitor');
      Object.assign(janitor, { state: 'idle', floor: 4, x: C.BIN_X });
      const action = sim.crewActions(s, janitor.id, 4, C.BIN_X)
        .find((a) => a.intent?.type === 'litter' && a.intent.action === 'empty');
      assert.ok(action?.useful);
      assert.ok(sim.performAction(s, janitor.id, action));
      until(s, () => alien.state === 'arrested');
      assert.equal(s.bins.find((b) => b.floor === 4).fill, 0);
      assert.equal(s.achievements.unlocked['alienDefeat:' + alien.type], undefined);
    } else {
      alien.koT = 0.1;
      tick(s, 0.2);
      assert.equal(alien.state, 'active');
      assert.equal(alien.inBin, undefined);
    }
    assert.doesNotThrow(() => save(s));
  }
});

test('shaft disposal and impact bomb survive saves and award their respective achievements', () => {
  for (const bomb of [false, true]) {
    const { s, member, alien } = setup();
    if (bomb) s.upgrades.patrolBomb = true;
    const type = bomb ? 'alienShaftBomb' : 'alienShaft';
    assert.equal(sim.patrolCommand(s, member.id, { type, target: alien.id }).ok, true);
    assert.doesNotThrow(() => save(s));
    until(s, () => !!alien.shaftDrop);
    assert.equal(alien.shaftDrop.bomb, bomb);
    assert.doesNotThrow(() => save(s));
    tick(s, 1);
    assert.doesNotThrow(() => save(s));
    until(s, () => alien.state === 'dead');
    assert.ok(s.achievements.unlocked['alienKill:' + (bomb ? 'bomb' : 'shaft')]);
    assert.doesNotThrow(() => save(s));
  }
});

test('dead aliens remain alien corpses in messages and saves without changing staff or visitor death rules', () => {
  const { s, member, alien } = setup();
  const crewIds = s.crew.map((c) => c.id);
  assert.equal(sim.patrolCommand(s, member.id, { type: 'finish', target: alien.id }).ok, true);
  until(s, () => alien.state === 'dead');
  const body = s.incidents.find((inc) => inc.type === 'corpse');
  assert.ok(body);
  assert.equal(sim.incidentName(body), 'Deceased alien');
  assert.equal(body.crewVictim, null);
  assert.equal(body.visitorDeath, undefined);
  assert.equal(s.over, null);
  assert.deepEqual(s.crew.map((c) => c.id), crewIds);
  assert.ok(s.events.some((event) => event.text?.includes('Deceased alien')));
  assert.ok(!s.events.some((event) => event.text?.includes('Deceased staff')));
  assert.equal(sim.incidentName(save(s).incidents.find((inc) => inc.id === body.id)), 'Deceased alien');
  for (const victim of ['Curvinox', 'Scoorvol', 'Doodlosaur', 'Perveesaurus', 'Suckodoodler']) {
    assert.equal(sim.incidentName({ ...body, victim }), 'Deceased alien');
  }
  assert.equal(sim.incidentName({ ...body, victim: 'Visitor', visitorDeath: true }), 'Deceased person');
  assert.equal(sim.incidentName({ ...body, sceneVictim: false, crewVictim: crewIds[0] }), 'Deceased staff');
  s.money = 1000;
  assert.equal(sim.callService(s, 'coroner').ok, true);
  const coroner = s.responders.find((r) => r.kind === 'coroner');
  Object.assign(coroner, { phase: 'work', floor: body.floor, x: body.x, work: 0 });
  until(s, () => coroner.phase === 'escort');
  const money = s.money;
  Object.assign(coroner, { floor: C.MIN_FLOOR, x: [32, 68, 308, 346][coroner.id % 4], state: 'idle', goal: null });
  tick(s);
  assert.ok(!s.incidents.includes(body));
  assert.equal(s.money, money + 200);
  assert.deepEqual(s.crew.map((c) => c.id), crewIds);
  assert.ok(s.events.some((event) => event.text?.includes('Deceased alien') && event.text.includes('collected by the coroner')));
});

test('body snatch and disposal reserve targets and replacement orders release immediately', () => {
  const { s, member, alien } = setup();
  s.upgrades.bodySnatch = true;
  const other = s.invasion.patrol.members[1];
  assert.equal(sim.startBodySnatch(s, member.id, 'alien', alien.id, 4, 250).ok, true);
  assert.equal(sim.patrolCommand(s, other.id, { type: 'alienBin', target: alien.id }).ok, false);
  assert.equal(sim.patrolCommand(s, member.id, { type: 'move', floor: 4, x: 260 }).ok, true);
  assert.equal(s.bodySnatches.length, 0);
  assert.doesNotThrow(() => save(s));
  assert.equal(sim.patrolCommand(s, other.id, { type: 'alienBin', target: alien.id }).ok, true);
  assert.equal(sim.startBodySnatch(s, member.id, 'alien', alien.id, 4, 250).ok, false);
  assert.doesNotThrow(() => save(s));
});

test('a waking carried alien escapes and malformed disposal saves are rejected', () => {
  const { s, member, alien } = setup();
  alien.x = member.x + 5;
  assert.equal(sim.patrolCommand(s, member.id, { type: 'alienShaft', target: alien.id }).ok, true);
  tick(s);
  assert.equal(alien.heldBy, member.id);
  alien.koT = 0.1;
  tick(s, 0.2);
  assert.equal(alien.state, 'active');
  assert.equal(alien.heldBy, null);
  assert.equal(member.order, null);
  assert.doesNotThrow(() => save(s));
  const bad = JSON.parse(sim.serialize(s));
  bad.invasion.aliens[0].inBin = true;
  assert.throws(() => sim.deserialize(JSON.stringify(bad)));
});

test('a disposal carry can be replaced by finishing the same alien and saved immediately', () => {
  const { s, member, alien } = setup();
  alien.x = member.x + 5;
  assert.equal(sim.patrolCommand(s, member.id, { type: 'alienShaft', target: alien.id }).ok, true);
  tick(s);
  assert.equal(alien.heldBy, member.id);
  assert.equal(sim.patrolCommand(s, member.id, { type: 'finish', target: alien.id }).ok, true);
  assert.equal(alien.heldBy, null);
  assert.doesNotThrow(() => save(s));
});

test('an assigned ambulance immediately releases a snatched patient and allows saving', () => {
  const { s } = setup();
  s.upgrades.bodySnatch = true;
  const carrier = s.crew[0];
  Object.assign(carrier, { state: 'idle', floor: 4, x: 200 });
  const patient = s.crew[1];
  Object.assign(patient, { state: 'down', floor: 4, x: 200, hp: 0 });
  const incident = sim.addIncident(s, 'injury', 4, 200,
    { severity: 'serious', stabilized: true, crewVictim: patient.id, victim: patient.name });
  assert.equal(sim.startBodySnatch(s, carrier.id, 'crew', patient.id, 4, 300).ok, true);
  assert.equal(sim.callService(s, 'ambulance').ok, true);
  assert.notEqual(incident.responder, null);
  assert.equal(s.bodySnatches.length, 0);
  assert.doesNotThrow(() => save(s));
});

test('crew and police do not arrest an alien reserved by Body Snatch', () => {
  const { s, member, alien } = setup();
  s.upgrades.bodySnatch = true;
  s.incidents = [];
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: alien.floor, x: alien.x });
  assert.equal(sim.startBodySnatch(s, member.id, 'alien', alien.id, 4, 300).ok, true);
  assert.equal(sim.callService(s, 'police').ok, true);
  s.invasion.police.phase = 'hunt';
  const chance = C.TUNING.crewArrestChance;
  C.TUNING.crewArrestChance = 1;
  try { tick(s); } finally { C.TUNING.crewArrestChance = chance; }
  assert.equal(alien.state, 'ko');
  assert.notEqual(s.invasion.police.target, alien.id);
  assert.equal(s.bodySnatches.length, 1);
  assert.doesNotThrow(() => save(s));
});
