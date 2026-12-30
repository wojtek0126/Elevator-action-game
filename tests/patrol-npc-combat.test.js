const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };

function setup() {
  const s = sim.createState(44);
  s.day = 2;
  s.porkArrivalDay = 2;
  s.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
  s.money = 100000;
  s.upgrades.starPatrol = true;
  sim.step(s, 0, { noPeople: true });
  s.incidents = s.incidents.filter((inc) => !['santa', 'grinch'].includes(inc.type));
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  const patrol = s.invasion.patrol;
  patrol.phase = 'hunt';
  patrol.members.forEach((m) => Object.assign(m, { floor: 4, x: 200 }));
  s.invasion.aliens.forEach((a) => Object.assign(a, { state: 'ko', koT: 9999, floor: 8, x: 300 }));
  return { s, patrol, captain: patrol.members[0] };
}
function levelCaptain(s, m) {
  s.patrolXp.captain = m.xp = 25;
  m.level = 3;
  m.maxHp = m.maxStamina = 240;
  m.stamina = 240;
}
function tick(s, seconds = 0.1) { sim.advance(s, seconds, opts); }

function linkedVisitor(s, type) {
  if (type === 'drugvisitor') s.day = 11;
  const person = sim.spawnPerson(s, 4, 0, type === 'furious' ? 'regular' : type);
  Object.assign(person, { floor: 4, x: 208, state: 'waiting' });
  if (type === 'furious') {
    person.disappointments = config.TUNING.furiousAfter;
    sim.makeFurious(s, person);
  }
  const incident = s.incidents.find((inc) => inc.type === type && inc.person === person.id);
  return { person, incident };
}

test('linked incidents resolve to the real person for knockout and recovery', () => {
  for (const type of ['drunk', 'drugvisitor', 'furious']) {
    const { s, captain } = setup();
    const { person, incident } = linkedVisitor(s, type);
    Object.assign(person, { ratFleeT: 2, ratFleeX: 350 });
    incident.x = 340;
    assert.equal(sim.patrolNpcTarget(s, 'incident', incident.id), person);
    assert.equal(sim.patrolCommand(s, captain.id, { type: 'npcKnockout', kind: 'incident', target: incident.id }).ok, true);
    assert.deepEqual(captain.order, { type: 'npcKnockout', kind: 'person', target: person.id });
    const legacy = JSON.parse(sim.serialize(s));
    Object.assign(legacy.invasion.patrol.members[0].order, { kind: 'incident', target: incident.id });
    assert.deepEqual(sim.deserialize(JSON.stringify(legacy)).invasion.patrol.members[0].order, captain.order);
    tick(s);
    assert.equal(person.state, 'knockedOut', type);
    assert.equal(person.knockoutCause, 'patrol');
    assert.equal(incident.knockoutT, undefined);
    assert.equal(incident.x, person.x);
    assert.equal(person.ratFleeT, undefined);
    const x = person.x;
    tick(s, 1);
    assert.equal(person.x, x);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    person.knockoutT = 0.01;
    tick(s);
    assert.notEqual(person.state, 'knockedOut');
    assert.ok(s.incidents.includes(incident));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('intimidated linked visitors escape, clean their incidents and dismiss responders', () => {
  for (const type of ['drunk', 'drugvisitor', 'furious']) {
    const { s, captain } = setup();
    levelCaptain(s, captain);
    const { person, incident } = linkedVisitor(s, type);
    Object.assign(person, { ratFleeT: 2, ratFleeX: 350 });
    assert.equal(sim.callService(s, 'police').ok, true);
    const officer = s.responders.find((r) => r.kind === 'police' && r.inc === incident.id);
    assert.ok(officer, type);
    const worker = s.crew[0];
    assert.equal(sim.commandCrew(s, worker.id, 4, person.x, { type: 'incident', id: incident.id }), true);
    assert.equal(sim.patrolCommand(s, captain.id, { type: 'npcIntimidate', kind: 'incident', target: incident.id }).ok, true);
    tick(s);
    assert.equal(person.state, 'fleeLobby', type);
    assert.equal(person.ratFleeT, undefined);
    assert.ok(!s.incidents.includes(incident));
    assert.notEqual(worker.task, incident.id);
    assert.notEqual(worker.goal?.intent?.id, incident.id);
    assert.ok(['leaving', 'departing'].includes(officer.phase));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    for (let i = 0; i < 500 && person.floor === 4; i++) tick(s);
    assert.notEqual(person.floor, 4);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('knocking out a seated drug-affected visitor keeps recovery and saves consistent', () => {
  const { s, captain } = setup();
  const { person, incident } = linkedVisitor(s, 'drugvisitor');
  Object.assign(person, { state: 'sitting', ratFleeT: 2, ratFleeX: 350 });
  Object.assign(incident, { mode: 'sitting', sitT: 10 });
  assert.equal(sim.patrolCommand(s, captain.id, { type: 'npcKnockout', kind: 'incident', target: incident.id }).ok, true);
  tick(s);
  assert.equal(person.state, 'knockedOut');
  assert.equal(incident.mode, 'roaming');
  assert.equal(incident.sitT, 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  person.knockoutT = 0.01;
  sim.step(s, 0.01, opts);
  assert.equal(person.state, 'walkOut');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('linked incidents cannot bypass protected, missing or detained people', () => {
  const { s, captain } = setup();
  const staff = sim.spawnPerson(s, 4, 0, 'staff');
  staff.disappointments = config.TUNING.furiousAfter;
  const furious = sim.makeFurious(s, staff);
  const command = (incident) => sim.patrolCommand(s, captain.id,
    { type: 'npcKnockout', kind: 'incident', target: incident.id });
  assert.equal(command(furious).ok, false);
  const { person, incident } = linkedVisitor(s, 'drunk');
  incident.detained = true;
  assert.equal(command(incident).ok, false);
  delete incident.detained;
  s.people = s.people.filter((p) => p !== person);
  assert.equal(command(incident).ok, false);
});

test('police can capture a patrol-knocked-out linked visitor without stale knockout state', () => {
  const { s, captain } = setup();
  const { person, incident } = linkedVisitor(s, 'drugvisitor');
  assert.equal(sim.patrolCommand(s, captain.id, { type: 'npcKnockout', kind: 'incident', target: incident.id }).ok, true);
  tick(s);
  assert.equal(person.state, 'knockedOut');
  assert.equal(sim.callService(s, 'police').ok, true);
  const officer = s.responders.find((r) => r.kind === 'police' && r.inc === incident.id);
  Object.assign(officer, { phase: 'work', floor: person.floor, x: person.x, state: 'idle',
    work: config.TUNING.policeCatchSeconds - 0.01 });
  tick(s);
  assert.equal(officer.phase, 'escort');
  assert.equal(person.state, 'escorted');
  assert.equal(person.knockoutT, undefined);
  assert.equal(person.knockoutState, undefined);
  assert.equal(person.knockoutCause, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('patrol pursues visitors, knocks them out and rejects staff, animals and Daniel', () => {
  const { s, captain } = setup();
  const visitor = sim.spawnPerson(s, 4, 0, 'celebrity');
  Object.assign(visitor, { floor: 4, x: 225, state: 'waiting' });
  const order = (kind, target) => sim.patrolCommand(s, captain.id, { type: 'npcKnockout', kind, target: target.id });
  const staff = sim.spawnPerson(s, 4, 0, 'staff');
  const dog = sim.spawnPerson(s, 4, 0, 'dog');
  const daniel = sim.addIncident(s, 'daniel', 4, 350);
  assert.equal(order('person', staff).ok, false);
  assert.equal(order('person', dog).ok, false);
  assert.equal(order('incident', daniel).ok, false);
  assert.equal(order('person', visitor).ok, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  visitor.x = 235;
  for (let i = 0; i < 100 && visitor.state !== 'knockedOut'; i++) tick(s);
  assert.equal(visitor.state, 'knockedOut');
  assert.equal(visitor.knockoutCause, 'patrol');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  visitor.knockoutT = 0.01;
  tick(s);
  assert.notEqual(visitor.state, 'knockedOut');
  assert.equal(visitor.knockoutCause, undefined);
  assert.equal(order('person', visitor).ok, true);
  s.people = s.people.filter((p) => p !== visitor);
  tick(s);
  assert.equal(captain.order, null);
});

test('intimidation requires Tytus level and stamina and makes targets leave the floor', () => {
  const { s, captain, patrol } = setup();
  const victim = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(victim, { floor: 4, x: 207, state: 'waiting' });
  const cmd = { type: 'npcIntimidate', kind: 'person', target: victim.id };
  assert.equal(sim.patrolCommand(s, captain.id, cmd).ok, false);
  levelCaptain(s, captain);
  assert.equal(sim.patrolCommand(s, patrol.members[1].id, cmd).ok, false);
  captain.stamina = 19;
  assert.equal(sim.patrolCommand(s, captain.id, cmd).ok, false);
  captain.stamina = 100;
  assert.equal(sim.patrolCommand(s, captain.id, cmd).ok, true);
  tick(s);
  assert.equal(victim.state, 'fleeLobby');
  assert.equal(captain.stamina, 80);
  assert.ok(['no co?', 'wypierdalać'].includes(captain.say));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 500 && victim.floor === 4; i++) tick(s);
  assert.notEqual(victim.floor, 4);
  const special = sim.addIncident(s, 'grinch', 4, captain.x);
  assert.equal(sim.patrolCommand(s, captain.id, { type: 'npcIntimidate', kind: 'incident', target: special.id }).ok, true);
  tick(s);
  assert.ok(special.patrolFlee);
  const loaded = sim.deserialize(sim.serialize(s));
  tick(s);
  tick(loaded);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  const invalid = JSON.parse(sim.serialize(s));
  invalid.incidents.find((inc) => inc.id === special.id).patrolFlee.from = 99;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  for (let i = 0; i < 500 && special.floor === 4; i++) tick(s);
  assert.notEqual(special.floor, 4);
  assert.equal(special.patrolFlee, undefined);
});

test('shootable NPC HP migrates and patrol shooting produces a corpse and drops Grinch loot', () => {
  for (const [type, hp] of [['santa', 45], ['grinch', 75], ['porkhead', 50], ['blobfish', 35], ['dick', 35]]) {
    const { s, captain } = setup();
    const target = sim.addIncident(s, type, 4, 210);
    if (type === 'grinch') Object.assign(target, { loot: 2, presents: [42, 43] });
    assert.equal(target.hp, hp);
    const legacy = JSON.parse(sim.serialize(s));
    delete legacy.incidents.find((i) => i.id === target.id).hp;
    assert.equal(sim.deserialize(JSON.stringify(legacy)).incidents.find((i) => i.id === target.id).hp, hp);
    const bad = JSON.parse(sim.serialize(s));
    bad.incidents.find((i) => i.id === target.id).hp = hp + 1;
    assert.throws(() => sim.deserialize(JSON.stringify(bad)));
    assert.equal(sim.patrolCommand(s, captain.id, { type: 'npcShoot', kind: 'incident', target: target.id }).ok, true);
    for (let i = 0; i < 1000 && s.incidents.includes(target); i++) tick(s);
    assert.ok(!s.incidents.includes(target));
    assert.ok(s.incidents.some((i) => i.type === 'corpse' && i.victim === config.INCIDENTS[type].name));
    if (type === 'grinch') assert.equal(s.reindeerGifts.filter((p) => [42, 43].includes(p.money)).length, 2);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('Porkhead dynamite uses contact, upgrade, fuse, stamina and cooldown and survives invasion end', () => {
  const { s, captain, patrol } = setup();
  const pork = sim.addIncident(s, 'porkhead', 4, 240, { routine: 'done' });
  const cmd = { type: 'dynamite', kind: 'incident', target: pork.id, fuse: 4 };
  assert.equal(sim.patrolCommand(s, captain.id, cmd).ok, false);
  s.upgrades.patrolDynamite = true;
  for (const fuse of [2, 121, 3.5]) assert.equal(sim.patrolCommand(s, captain.id, { ...cmd, fuse }).ok, false);
  const santa = sim.addIncident(s, 'santa', 4, 220);
  assert.equal(sim.patrolCommand(s, captain.id, { ...cmd, target: santa.id }).ok, true);
  assert.equal(sim.patrolCommand(s, captain.id, cmd).ok, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  tick(s, 0.05);
  assert.equal(s.invasion.explosives.length, 0);
  for (let i = 0; i < 100 && !s.invasion.explosives.length; i++) tick(s, 0.05);
  const charge = s.invasion.explosives[0];
  assert.deepEqual(charge.target, { kind: 'incident', id: pork.id });
  const legacy = JSON.parse(sim.serialize(s));
  legacy.invasion.explosives[0].target = pork.id;
  assert.doesNotThrow(() => sim.deserialize(JSON.stringify(legacy)));
  assert.ok(captain.cooldowns.dynamite > 19);
  assert.ok(captain.stamina <= 185);
  assert.equal(sim.patrolCommand(s, patrol.members[1].id, cmd).ok, false);
  pork.x = 280;
  s.invasion.phase = 'done';
  tick(s, 0.1);
  assert.ok(Math.abs(charge.x - pork.x) < 3);
  const loaded = sim.deserialize(sim.serialize(s));
  tick(s, 4);
  tick(loaded, 4);
  assert.equal(s.invasion.explosives.length, 0);
  assert.ok(pork.knockoutT > 0);
  assert.ok(s.events.some((event) => event.kind === 'alienExplosion'));
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

test('Patrol grenades and bombs can target human visitors and cause normal blast injuries', () => {
  for (const [type, upgrade, fuse] of [['grenade', 'patrolGrenades', 3], ['bomb', 'patrolBomb', 6]]) {
    const { s, captain } = setup();
    s.upgrades[upgrade] = true;
    const person = sim.spawnPerson(s, 4, 0, 'regular');
    Object.assign(person, { floor: 4, x: 208, state: 'waiting' });
    assert.equal(sim.patrolCommand(s, captain.id, { type, kind: 'person', target: person.id }).ok, true);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    tick(s, 0.05);
    assert.equal(s.invasion.explosives[0].type, type);
    assert.equal(s.invasion.explosives[0].remaining, fuse);
    s.invasion.explosives[0].remaining = 0.01;
    tick(s, 0.05);
    assert.equal(person.state, 'injured', type);
    assert.ok(s.incidents.some((inc) => inc.type === 'injury' && inc.personVictim === person.id), type);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)), type);
  }
});

test('Patrol dynamite attaches to a visitor, tracks movement and survives saves', () => {
  const { s, captain } = setup();
  s.upgrades.patrolDynamite = true;
  const person = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(person, { floor: 4, x: 208, state: 'waiting' });
  assert.equal(sim.patrolCommand(s, captain.id, {
    type: 'dynamite', kind: 'person', target: person.id, fuse: 10,
  }).ok, true);
  tick(s);
  const charge = s.invasion.explosives[0];
  assert.deepEqual(charge.target, { kind: 'person', id: person.id });
  const loaded = sim.deserialize(sim.serialize(s));
  person.x = loaded.people.find((p) => p.id === person.id).x = 240;
  tick(s);
  tick(loaded);
  assert.equal(charge.x, 240);
  assert.equal(loaded.invasion.explosives[0].x, 240);
  charge.remaining = loaded.invasion.explosives[0].remaining = 0.01;
  tick(s);
  tick(loaded);
  assert.equal(person.state, 'injured');
  assert.equal(loaded.people.find((p) => p.id === person.id).state, 'injured');
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

test('attached Patrol dynamite only damages passengers when the elevator doors are open', () => {
  for (const phase of ['moving', 'open']) {
    const { s, captain } = setup();
    s.upgrades.patrolDynamite = true;
    const person = sim.spawnPerson(s, 4, 0, 'regular');
    Object.assign(person, { floor: 4, x: 208, state: 'waiting' });
    assert.equal(sim.patrolCommand(s, captain.id, {
      type: 'dynamite', kind: 'person', target: person.id, fuse: 10,
    }).ok, true);
    tick(s);
    const charge = s.invasion.explosives[0];
    const cab = s.elevators[0];
    Object.assign(cab, { pos: 4, phase, dir: 1, timer: 20, doorT: phase === 'open' ? 1 : 0,
      stops: [], riders: [person.id] });
    Object.assign(person, { state: 'riding', elev: cab.id, floor: 4, x: sim.doorX(cab.idx) });
    charge.remaining = 0.01;
    tick(s, 0.05);
    if (phase === 'open') assert.equal(person.state, 'injured');
    else assert.equal(person.state, 'riding');
  }
});

test('Patrol explosives deal their configured damage to Slimey', () => {
  for (const [type, upgrade, damage] of [
    ['grenade', 'patrolGrenades', 25], ['bomb', 'patrolBomb', 50], ['dynamite', 'patrolDynamite', 50],
  ]) {
    const { s, captain } = setup();
    const boss = sim.addIncident(s, 'slimey', 4, 208, { mode: 'inspecting', hp: 300 });
    s.upgrades[upgrade] = true;
    const command = { type, kind: 'incident', target: boss.id };
    if (type === 'dynamite') command.fuse = 10;
    assert.equal(sim.patrolCommand(s, captain.id, command).ok, true, type);
    tick(s, 0.05);
    const charge = s.invasion.explosives[0];
    assert.equal(charge.type, type);
    if (type === 'dynamite') assert.deepEqual(charge.target, { kind: 'incident', id: boss.id });
    charge.remaining = 0.01;
    tick(s, 0.05);
    assert.equal(boss.hp, 300 - damage, type);
  }
});

test('Porkhead charge survives shooting and follows the corpse to detonation', () => {
  const { s, captain } = setup();
  s.upgrades.patrolDynamite = true;
  const pork = sim.addIncident(s, 'porkhead', 4, 205, { routine: 'done',
    porkMeals: { day: 2, morning: true, lunch: false, randomMinute: 300, randomDone: false } });
  assert.equal(sim.patrolCommand(s, captain.id, { type: 'dynamite', kind: 'incident', target: pork.id, fuse: 30 }).ok, true);
  tick(s, 0.1);
  const charge = s.invasion.explosives[0];
  assert.equal(sim.patrolCommand(s, captain.id, { type: 'npcShoot', kind: 'incident', target: pork.id }).ok, true);
  for (let i = 0; i < 200 && s.incidents.includes(pork); i++) tick(s, 0.1);
  const corpse = s.incidents.find((inc) => inc.type === 'corpse' && inc.victim === config.INCIDENTS.porkhead.name);
  assert.ok(corpse);
  assert.deepEqual(charge.target, { kind: 'incident', id: corpse.id });
  corpse.x = 310;
  tick(s, 0.1);
  assert.equal(charge.x, 310);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  tick(s, 30);
  assert.ok(s.incidents.includes(corpse), 'corpse remains available for the coroner');
  assert.ok(s.events.some((event) => event.kind === 'alienExplosion' && event.x === 310));
});

test('Star Patrol can attach dynamite to an unconscious Porkhead', () => {
  const { s, captain } = setup();
  s.upgrades.patrolDynamite = true;
  const pork = sim.addIncident(s, 'porkhead', 4, 205, {
    routine: 'done', knockoutT: 30, knockoutCause: 'patrol',
  });
  assert.equal(sim.patrolCommand(s, captain.id, { type: 'dynamite', kind: 'incident', target: pork.id, fuse: 10 }).ok, true);
  tick(s, 0.1);
  assert.deepEqual(s.invasion.explosives[0].target, { kind: 'incident', id: pork.id });
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Porkhead dynamite keeps counting down while he falls or leaves', () => {
  for (const departure of ['shaft', 'leaves']) {
    const { s, captain } = setup();
    s.upgrades.patrolDynamite = true;
    const pork = sim.addIncident(s, 'porkhead', 4, 205, { routine: 'done' });
    const cmd = { type: 'dynamite', kind: 'incident', target: pork.id, fuse: 3 };
    assert.equal(sim.patrolCommand(s, captain.id, cmd).ok, true);
    tick(s, 0.1);
    const charge = s.invasion.explosives[0];
    if (departure === 'shaft') {
      Object.assign(pork, { knockoutT: 30, knockoutCause: 'patrol', porkShaft: { t: 0 } });
      assert.equal(sim.patrolCommand(s, s.invasion.patrol.members[1].id, cmd).ok, false);
    } else s.minutes = (config.TUNING.porkDepartureHour - config.TUNING.shiftStartHour) * 60;
    tick(s, 0.5);
    assert.ok(charge.remaining < 3);
    if (departure === 'shaft') {
      assert.ok(pork.porkShaft.t > 0);
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    } else {
      assert.ok(!s.incidents.includes(pork));
      tick(s, 0.1);
      assert.equal(charge.target, undefined);
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
    tick(s, 3);
    assert.ok(s.events.some((event) => event.kind === 'alienExplosion'));
  }
});

test('Grinch knockout drops loot and police can take the unconscious target', () => {
  const { s, captain } = setup();
  const grinch = sim.addIncident(s, 'grinch', 4, 205, { presents: [42], loot: 1 });
  assert.equal(sim.patrolCommand(s, captain.id, { type: 'npcKnockout', kind: 'incident', target: grinch.id }).ok, true);
  tick(s);
  assert.equal(grinch.knockoutCause, 'patrol');
  assert.equal(grinch.loot, 0);
  assert.ok(s.reindeerGifts.some((gift) => gift.money === 42));
  assert.equal(sim.callService(s, 'police').ok, true);
  const officer = s.responders.find((r) => r.kind === 'police' && r.inc === grinch.id);
  Object.assign(officer, { phase: 'work', floor: 4, x: grinch.x, state: 'idle', work: 0 });
  tick(s);
  assert.equal(officer.phase, 'escort');
  assert.equal(officer.dragging, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('orders wait for riders, reject forged targets and survive a disappearing target', () => {
  const { s, captain } = setup();
  const visitor = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(visitor, { floor: 4, x: 230, state: 'waiting' });
  assert.equal(sim.patrolCommand(s, captain.id, { type: 'npcKnockout', kind: 'person', target: visitor.id }).ok, true);
  const cab = s.elevators[0];
  visitor.state = 'riding';
  visitor.elev = cab.id;
  cab.riders.push(visitor.id);
  tick(s);
  assert.equal(captain.order?.target, visitor.id);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const invalid = JSON.parse(sim.serialize(s));
  invalid.people.find((p) => p.id === visitor.id).kind = 'staff';
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  cab.riders = cab.riders.filter((id) => id !== visitor.id);
  s.people = s.people.filter((p) => p !== visitor);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  tick(s);
  assert.equal(captain.order, null);
});

test('shooting cancels a police response and the coroner can collect the corpse', () => {
  const { s, captain } = setup();
  const santa = sim.addIncident(s, 'santa', 4, 205, { hp: 5 });
  assert.equal(sim.callService(s, 'police').ok, true);
  const officer = s.responders.find((r) => r.kind === 'police' && r.inc === santa.id);
  assert.equal(sim.patrolCommand(s, captain.id, { type: 'npcShoot', kind: 'incident', target: santa.id }).ok, true);
  for (let i = 0; i < 50 && s.incidents.includes(santa); i++) tick(s);
  assert.ok(!s.incidents.includes(santa));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  tick(s);
  assert.ok(['leaving', 'departing'].includes(officer.phase));
  const corpse = s.incidents.find((inc) => inc.type === 'corpse' && inc.victim === config.INCIDENTS.santa.name);
  assert.equal(sim.callService(s, 'coroner').ok, true);
  const coroner = s.responders.find((r) => r.kind === 'coroner' && r.inc === corpse.id);
  Object.assign(coroner, { phase: 'work', floor: corpse.floor, x: corpse.x, state: 'idle',
    work: 3.99, t: 0 });
  tick(s);
  assert.equal(coroner.phase, 'escort');
  assert.equal(corpse.escortedBy, coroner.id);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});
