const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };
const advance = (s, n) => sim.advance(s, n, opts);

function setup() {
  const old = config.TUNING.alienWaveChance;
  config.TUNING.alienWaveChance = 1;
  try {
    for (let seed = 1; seed < 100; seed++) {
      const s = sim.createState(seed);
      s.day = 6;
      s.holidayRollDay = 6;
      s.money = 100000;
      s.shp = 3000;
      sim.step(s, 0, { noPeople: true });
      const a = s.invasion?.aliens.find((alien) => alien.type === 'perveesaurus');
      if (!a) continue;
      s.invasion.aliens.filter((alien) => alien !== a).forEach((alien) => { alien.state = 'arrested'; });
      s.invasion.phase = 'roam';
      Object.assign(a, { mode: 'wander', dropT: 0 });
      s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
      Object.assign(s.crew[0], { state: 'idle', floor: 0, x: 60 });
      return { s, a };
    }
    throw new Error('No perveesaurus wave found');
  } finally { config.TUNING.alienWaveChance = old; }
}

function lock(s, a) {
  const spot = sim.toiletLocations(s)[0];
  Object.assign(a, { floor: spot.floor, x: spot.x, mode: 'wander' });
  Object.assign(a.hostage, { phase: 'travel', toiletIndex: 0 });
  advance(s, 0.05);
  assert.equal(a.hostage.phase, 'locked');
  return spot;
}

function toiletVisitor(s, spot) {
  const person = sim.spawnPerson(s, spot.floor, 4, 'regular');
  Object.assign(person, { floor: spot.floor, x: spot.x, state: 'dining', dining: {
    phase: 'using', returnDest: 4, triedToilets: [spot.floor], toilet: spot.floor,
    cab: null, sick: true, vomitNext: false, timer: 10, messT: 0,
  } });
  return person;
}

function patrol(s, floor, x) {
  s.upgrades.starPatrol = true;
  assert.ok(sim.callStarPatrol(s, s.crew[0].id).ok);
  const p = s.invasion.patrol;
  p.phase = 'hunt';
  p.members.forEach((m, i) => Object.assign(m, { floor, x: x - i * 5 }));
  return p;
}

test('Perveesaurus conversations pause, resume, and sometimes include a slap', () => {
  const { s: initial, a: alien } = setup();
  Object.assign(alien, { floor: 4, x: 200, seen: [] });
  const visitor = sim.spawnPerson(initial, 4, 0, 'regular');
  Object.assign(visitor, { gender: 'f', floor: 4, x: 210, state: 'walkOut', tx: 350 });
  const snapshot = sim.serialize(initial);
  const cases = new Map();
  for (let seed = 0; seed < 100 && cases.size < 2; seed++) {
    const s = sim.deserialize(snapshot);
    s.seed = seed;
    sim.step(s, 0.05, opts);
    const a = s.invasion.aliens.find((other) => other.id === alien.id);
    if (a.pervConversation) cases.set(a.pervConversation.slap, s);
  }
  assert.equal(cases.size, 2, 'seeded encounters include both responses');
  for (const [slap, s] of cases) {
    const a = s.invasion.aliens.find((other) => other.id === alien.id);
    const woman = s.people.find((person) => person.id === visitor.id);
    const from = woman.x;
    assert.equal(a.say, 'Hey girl, hop on my chimney');
    assert.equal(a.pervConversation.stage, 'greeting');
    advance(s, 1.6);
    assert.equal(a.pervConversation.stage, 'reply');
    assert.ok(['Get lost!', 'What a creep!', 'Someone call security!'].includes(a.pervConversation.reply));
    assert.equal(woman.x, from);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    s.events = [];
    advance(s, 1.5);
    if (slap) {
      assert.equal(a.pervConversation.stage, 'answer');
      assert.equal(a.say, 'Yes, do that to me');
      assert.ok(s.events.some((event) => event.kind === 'slap' && event.targetX === a.x));
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
      advance(s, 1.5);
    }
    assert.equal(a.pervConversation, undefined);
    assert.ok(woman.pervDisgustT > 0);
    advance(s, 0.5);
    assert.notEqual(woman.x, from, 'the visitor continues on her way');
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('Perveesaurus conversation ends safely when the visitor disappears', () => {
  const { s, a } = setup();
  const person = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(person, { gender: 'f', floor: 4, x: 210, state: 'walkOut', tx: 350 });
  Object.assign(a, { floor: 4, x: 200, pervConversation: {
    person: person.id, stage: 'greeting', remaining: 1, reply: 'Get lost!', slap: false,
  } });
  s.people = s.people.filter((other) => other !== person);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  advance(s, 0.1);
  assert.equal(a.pervConversation, undefined);
});

test('shift six waves create 50HP aliens and a locked crisis survives saves and times out', () => {
  const { s, a } = setup();
  assert.equal(a.hp, 50);
  assert.equal(s.achievements.unlocked['alien:perveesaurus'], true);
  const spot = sim.toiletLocations(s)[0];
  const p = toiletVisitor(s, spot);
  lock(s, a);
  assert.deepEqual(a.hostage.hostageIds, [p.id]);
  assert.equal(sim.toiletLocations(s)[0].lockedBy, a.id);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.invasion.aliens.find((other) => other.id === a.id).hostage, a.hostage);
  a.hostage.remaining = 0.05;
  advance(s, 0.1);
  assert.equal(p.state, 'injured');
  assert.equal(s.incidents.find((i) => i.id === p.injury).severity, 'serious');
  assert.equal(a.hostage.phase, 'travel');
  assert.notEqual(a.hostage.toiletIndex, 0);
  assert.ok(s.incidents.some((i) => i.kind === 'dirty toilet' && i.floor === spot.floor));
  assert.equal(sim.toiletLocations(s)[0].lockedBy, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('alien waits at the roof when alternative toilets are unavailable and resumes once free', () => {
  const { s, a } = setup();
  lock(s, a);
  const spots = sim.toiletLocations(s);
  for (const spot of spots.slice(1)) sim.addIncident(s, 'toiletjam', spot.floor, spot.x);
  a.hostage.remaining = 0.01;
  advance(s, 0.05);
  assert.equal(a.hostage.phase, 'wait');
  Object.assign(a, { floor: config.FLOORS - 1, x: config.WORLD_W / 2 });
  advance(s, 0.1);
  assert.equal(a.hostage.phase, 'wait');
  const jam = s.incidents.find((i) => i.type === 'toiletjam' && i.floor === spots[1].floor);
  s.incidents.splice(s.incidents.indexOf(jam), 1);
  advance(s, 0.1);
  assert.equal(a.hostage.phase, 'travel');
  assert.equal(a.hostage.toiletIndex, 1);
});

test('negotiation is a single attempt and door bomb refuses hostages', () => {
  const { s, a } = setup();
  const spot = lock(s, a);
  const p = patrol(s, spot.floor, spot.x - 5);
  const captain = p.members[0];
  s.upgrades.patrolBomb = true;
  a.hostage.hostageIds.push(s.crew[1].id);
  assert.equal(sim.patrolCommand(s, captain.id, { type: 'doorBomb', target: a.id }).ok, false);
  a.hostage.hostageIds = [];
  assert.ok(sim.patrolCommand(s, captain.id, { type: 'negotiate', target: a.id }).ok);
  advance(s, 0.1);
  assert.equal(a.hostage.phase, 'negotiating');
  a.hostage.success = false;
  advance(s, 3.1);
  assert.equal(a.hostage.phase, 'locked');
  assert.equal(sim.patrolCommand(s, captain.id, { type: 'negotiate', target: a.id }).ok, false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('successful negotiation frees the hostage and credits the captain', () => {
  const { s, a } = setup();
  const spot = sim.toiletLocations(s)[0];
  const person = toiletVisitor(s, spot);
  lock(s, a);
  const p = patrol(s, spot.floor, spot.x - 5);
  assert.ok(sim.patrolCommand(s, p.members[0].id, { type: 'negotiate', target: a.id }).ok);
  advance(s, 0.1);
  a.hostage.success = true;
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  advance(s, 3.1);
  assert.equal(person.state, 'dining');
  assert.equal(a.state, 'dead');
  assert.equal(s.achievements.unlocked['alienDefeat:perveesaurus'], true);
  assert.equal(s.achievements.unlocked['alienKill:negotiation'], true);
  assert.equal(p.members[0].say, 'tepy chuj');
  assert.ok(s.patrolXp.captain > 0);
});

test('door bomb waits for the entire squad and instantly kills the alien', () => {
  const { s, a } = setup();
  const spot = lock(s, a);
  const p = patrol(s, spot.floor, spot.x - 5);
  s.upgrades.patrolBomb = true;
  assert.ok(sim.patrolCommand(s, p.members[0].id, { type: 'doorBomb', target: a.id }).ok);
  advance(s, 0.1);
  assert.equal(a.hostage.phase, 'breach');
  assert.equal(a.hostage.bombT, 6);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  advance(s, 0.5);
  assert.equal(a.hostage.bombT, 6);
  p.members.forEach((m) => { m.floor = spot.floor; m.x = spot.x - 110; m.order = null; });
  advance(s, 6.1);
  assert.equal(a.state, 'dead');
  assert.equal(s.achievements.unlocked['alienKill:bomb'], true);
  assert.ok(s.events.some((event) => event.kind === 'alienExplosion' && event.dismember));
});

test('door bomb is cancelled if a hostage appears during approach or the standoff', () => {
  for (const duringBreach of [false, true]) {
    const { s, a } = setup();
    const spot = lock(s, a);
    const p = patrol(s, spot.floor, duringBreach ? spot.x - 5 : spot.x - 70);
    s.upgrades.patrolBomb = true;
    assert.ok(sim.patrolCommand(s, p.members[0].id, { type: 'doorBomb', target: a.id }).ok);
    if (duringBreach) {
      advance(s, 0.1);
      assert.equal(a.hostage.phase, 'breach');
    }
    const person = toiletVisitor(s, spot);
    advance(s, 0.1);
    assert.equal(a.hostage.phase, 'locked');
    assert.ok(a.hostage.hostageIds.includes(person.id));
    assert.equal(a.hostage.bombT, undefined);
    assert.notEqual(p.members[0].order?.type, 'doorBomb');
    assert.equal(a.state, 'active');
  }
});

test('hostage saves reject malformed phases, timers, toilet indices and references', () => {
  const { s, a } = setup();
  lock(s, a);
  const json = sim.serialize(s);
  for (const change of [
    (h) => { h.phase = 'escaped'; },
    (h) => { h.remaining = 301; },
    (h) => { h.toiletIndex = -1; },
    (h) => { h.hostageIds = [999999]; },
    (h) => { h.phase = 'breach'; h.bombT = 99; },
  ]) {
    const saved = JSON.parse(json);
    change(saved.invasion.aliens.find((alien) => alien.id === a.id).hostage);
    assert.throws(() => sim.deserialize(JSON.stringify(saved)), /Invalid or incompatible/);
  }
});

test('police breach rolls independently for each hostage, including fatal injury', () => {
  const outcomes = new Set();
  for (let seed = 0; seed < 180 && !(outcomes.has('true,false') && outcomes.has('false,true') && outcomes.has('fatal')); seed++) {
    const { s, a } = setup();
    const spot = sim.toiletLocations(s)[0];
    const first = toiletVisitor(s, spot);
    const second = toiletVisitor(s, spot);
    lock(s, a);
    assert.ok(sim.callService(s, 'police').ok);
    const police = s.invasion.police;
    Object.assign(police, { phase: 'hunt', target: a.id, arrestT: config.TUNING.policeCatchSeconds });
    police.officers.forEach((officer) => Object.assign(officer, { floor: spot.floor, x: spot.x - 10 }));
    s.seed = seed;
    sim.step(s, 0.05, opts);
    const injured = [first, second].map((p) => p.state === 'injured');
    outcomes.add(injured.join(','));
    if (s.incidents.some((inc) => inc.visitorDeath)) {
      outcomes.add('fatal');
      assert.equal(s.over, null);
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
    assert.equal(a.hostage.hostageIds.length, 0);
    assert.ok(['ko', 'dead'].includes(a.state));
    assert.ok(s.events.some((event) => event.kind === 'sfx' && event.sfx === 'gunfire'));
  }
  assert.ok(outcomes.has('true,false') && outcomes.has('false,true') && outcomes.has('fatal'));
});

test('a fatal police rescue counts the real employee without ending a surviving profession', () => {
  let observed = false;
  for (let seed = 1; seed <= 100 && !observed; seed++) {
    const { s, a } = setup();
    const spot = sim.toiletLocations(s)[0];
    const person = toiletVisitor(s, spot);
    const member = s.staff.find((m) => m.id === 'devops:1');
    member.attendedDay = s.day;
    Object.assign(person, { name: member.name, kind: 'staff', staffId: member.id,
      staffActivity: 'work', staffTargetX: member.workX, staffTripFrom: 0, staffBreaks: [] });
    lock(s, a);
    assert.ok(sim.callService(s, 'police').ok);
    const police = s.invasion.police;
    Object.assign(police, { phase: 'hunt', target: a.id, arrestT: config.TUNING.policeCatchSeconds });
    police.officers.forEach((officer) => Object.assign(officer, { floor: spot.floor, x: spot.x - 10 }));
    s.seed = seed;
    sim.step(s, 0.05, opts);
    if (!member.dead) continue;
    observed = true;
    assert.equal(s.over, null);
    assert.ok(!s.people.includes(person));
    assert.equal(s.staff.filter((m) => m.profession === 'devops' && !m.dead).length, 1);
    assert.ok(s.incidents.some((inc) => inc.type === 'corpse' && inc.staffId === member.id));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
  assert.ok(observed, 'exercise a fatal rescue rather than an injury-only outcome');
});

test('blood stains are persistent, lose joy only once per observer, and can be cleaned', () => {
  const s = sim.createState(402);
  s.joyTotal = 100;
  s.stats.joyDay = 100;
  const person = sim.spawnPerson(s, 4, 8, 'regular');
  Object.assign(person, { x: 200, state: 'waiting', replan: 100 });
  const shp = s.shp;
  const stain = sim.addIncident(s, 'mess', 4, 200, { kind: 'blood stain' });
  assert.ok(s.shp > shp);
  sim.step(s, 0.05, opts);
  const joy = s.joyTotal;
  assert.equal(joy, 90);
  advance(s, 0.5);
  assert.equal(s.joyTotal, joy);
  assert.deepEqual(sim.deserialize(sim.serialize(s)).incidents.find((i) => i.id === stain.id).seenBlood, [person.id]);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { floor: 4, x: 200, state: 'idle', goal: null });
  assert.ok(sim.dispatchIncident(s, stain.id, janitor.id).ok);
  advance(s, 8);
  assert.ok(!s.incidents.includes(stain));
});

test('bombs kill aliens only; friendly fire injures people and animals recover after three seconds', () => {
  const { s, a } = setup();
  Object.assign(a, { floor: 4, x: 200 });
  a.hostage.phase = 'travel';
  const p = patrol(s, 4, 200);
  const manager = s.crew[0];
  Object.assign(manager, { floor: 4, x: 205, hp: 1 });
  p.members[1].hp = 1;
  const person = sim.spawnPerson(s, 4, 9, 'regular');
  const dog = sim.spawnPerson(s, 4, 9, 'dog');
  Object.assign(person, { x: 210, state: 'waiting', replan: 100 });
  Object.assign(dog, { x: 215, state: 'waiting', replan: 100 });
  const owner = p.members[0];
  s.invasion.explosives.push({ id: s.nextId++, type: 'bomb', floor: 4, x: 200, remaining: 0.01,
    owner: owner.id, armed: false, sniffT: 0 });
  sim.step(s, 0.05, opts);
  assert.equal(a.state, 'dead');
  assert.equal(manager.hp, 1);
  assert.equal(p.members[1].hp, 1);
  assert.equal(s.over, null);
  assert.equal(person.state, 'injured');
  assert.ok(dog.blastKoT > 2.9);
  assert.notEqual(dog.blastDead, true);
  assert.ok(s.incidents.some((inc) => inc.kind === 'blood stain'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  advance(s, 3.1);
  assert.equal(dog.blastKoT, undefined);
  assert.ok(s.people.includes(dog));
  assert.ok(!s.incidents.some((inc) => inc.type === 'petcorpse'));
});

test('grenades deal 25 alien damage, do not hit elevator riders and knock cats out temporarily', () => {
  const { s, a } = setup();
  Object.assign(a, { floor: 4, x: 200 });
  a.hostage.phase = 'travel';
  const p = patrol(s, 4, 200);
  const rider = sim.spawnPerson(s, 4, 9, 'regular');
  const e = s.elevators[0];
  e.riders.push(rider.id);
  Object.assign(rider, { floor: 4, x: 200, state: 'riding', elev: e.id });
  const cat = sim.addIncident(s, 'cat', 4, 210);
  s.invasion.explosives.push({ id: s.nextId++, type: 'grenade', floor: 4, x: 200, remaining: 0.01,
    owner: p.members[0].id, armed: false, sniffT: 0 });
  sim.step(s, 0.05, opts);
  assert.equal(a.hp, 25);
  assert.notEqual(rider.state, 'injured');
  assert.ok(cat.blastKoT > 2.9);
  advance(s, 3.1);
  assert.equal(cat.blastKoT, undefined);
  assert.ok(s.incidents.includes(cat));
});

test('animal killed by fire leaves a pet corpse collected by the distinct pet coroner', () => {
  const s = sim.createState(77);
  s.money = 100000;
  const dog = sim.spawnPerson(s, 4, 8, 'dog');
  Object.assign(dog, { x: 200, state: 'waiting', replan: 100, hp: 0.1 });
  sim.startFire(s, 'alien', 4, 200);
  sim.step(s, 0.05, opts);
  const corpse = s.incidents.find((inc) => inc.type === 'petcorpse');
  assert.ok(corpse);
  assert.equal(corpse.animalId, dog.id);
  assert.equal(s.casualties.filter((entry) => entry.actorId === dog.id && entry.tier === 1).length, 1);
  assert.equal(sim.callService(s, 'coroner').ok, false);
  assert.equal(sim.callService(s, 'petCoroner').ok, true);
  const r = s.responders.find((responder) => responder.kind === 'petCoroner');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  s.incidents = s.incidents.filter((inc) => inc.type !== 'fire');
  Object.assign(r, { phase: 'work', floor: corpse.floor, x: corpse.x, work: 3.99 });
  sim.step(s, 0.05, opts);
  assert.equal(r.phase, 'leaving');
  assert.ok(!s.incidents.includes(corpse));
  assert.ok(!s.people.includes(dog));
});

test('a cat lost to fire also requires a pet coroner', () => {
  const s = sim.createState(78);
  const cat = sim.addIncident(s, 'cat', 4, 200);
  cat.fireExposure = 4.99;
  sim.startFire(s, 'alien', 4, 200);
  sim.step(s, 0.05, opts);
  assert.ok(!s.incidents.includes(cat));
  assert.ok(s.incidents.some((inc) => inc.type === 'petcorpse' && inc.animal === 'cat' && inc.animalId === null));
  assert.equal(s.casualties.filter((entry) => entry.actorId === cat.id && entry.tier === 1).length, 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});
