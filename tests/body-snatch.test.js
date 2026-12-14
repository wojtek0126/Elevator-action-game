const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };

function setup() {
  const s = sim.createState(44);
  s.day = 2;
  s.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
  s.money = 100000;
  s.upgrades.starPatrol = true;
  sim.step(s, 0, { noPeople: true });
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  s.invasion.patrol.phase = 'hunt';
  for (const m of s.invasion.patrol.members) Object.assign(m, { floor: 4, x: 200 });
  for (const a of s.invasion.aliens) Object.assign(a, { state: 'ko', koT: 999, mode: 'wander', floor: 8, x: 300 });
  for (const c of s.crew) Object.assign(c, { state: 'hidden', floor: config.STAFF_HIDEOUT_FLOOR, x: config.STAFF_HIDEOUT_X });
  Object.assign(s.crew[0], { state: 'idle', floor: 4, x: 200 });
  const body = s.invasion.patrol.members[0];
  Object.assign(body, { state: 'dead', hp: 0, order: null, draggedBy: null, rescueCarrier: null });
  return { s, body, carrier: s.crew[0] };
}

function until(s, predicate, limit = 100) {
  for (let t = 0; t < limit && !predicate(); t += 0.1) sim.advance(s, 0.1, opts);
  assert.ok(predicate(), 'condition did not occur');
}

test('body snatch moves a fallen patrol member visibly, uses stairs and survives saving', () => {
  const { s, body, carrier } = setup();
  assert.equal(sim.startBodySnatch(s, carrier.id, 'patrol', body.id, 5, 250).ok, false);
  s.upgrades.bodySnatch = true;
  assert.equal(sim.startBodySnatch(s, carrier.id, 'patrol', body.id, 5, 250).ok, true);
  until(s, () => s.bodySnatches[0]?.stage === 'carrying');
  until(s, () => body.x !== 200 || body.floor !== 4);
  assert.ok(Math.abs(body.x - carrier.x) <= 8);
  const loaded = sim.deserialize(sim.serialize(s));
  sim.advance(s, 1, opts);
  sim.advance(loaded, 1, opts);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  until(s, () => s.bodySnatches.length === 0);
  assert.equal(body.floor, 5);
  assert.equal(body.x, 250);
  assert.equal(s.spaceAmbulance.queue.length, 0);
  assert.equal(carrier.goal, null);
});

test('body snatch is exclusive, drops on interruption, and rejects malformed saves', () => {
  const { s, body, carrier } = setup();
  s.upgrades.bodySnatch = true;
  assert.equal(sim.startBodySnatch(s, carrier.id, 'patrol', body.id, 4, 300).ok, true);
  assert.equal(sim.dragPatrolMember(s, s.invasion.patrol.members[1].id, body.id).ok, false);
  const bad = JSON.parse(sim.serialize(s));
  bad.bodySnatches.push({ ...bad.bodySnatches[0] });
  assert.throws(() => sim.deserialize(JSON.stringify(bad)));
  bad.bodySnatches.pop();
  bad.bodySnatches[0].target = s.nextId + 1;
  assert.throws(() => sim.deserialize(JSON.stringify(bad)));
  until(s, () => s.bodySnatches[0]?.stage === 'carrying');
  sim.moveCrewTo(s, carrier.id, 4, 150);
  assert.equal(s.bodySnatches.length, 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('a patrol member can drag a knocked-out alien and releases it on waking', () => {
  const { s } = setup();
  s.upgrades.bodySnatch = true;
  const carrier = s.invasion.patrol.members[1];
  const alien = s.invasion.aliens[0];
  Object.assign(alien, { floor: 4, x: 200, koT: 999 });
  assert.equal(sim.startBodySnatch(s, carrier.id, 'alien', alien.id, 4, 300).ok, true);
  until(s, () => s.bodySnatches[0]?.stage === 'carrying');
  until(s, () => alien.x > 210);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  alien.state = 'active';
  sim.step(s, 0, opts);
  assert.equal(s.bodySnatches.length, 0);
  assert.equal(carrier.order, null);
});

test('injured crew and their incident move together, and assigned responders take priority', () => {
  const { s, carrier } = setup();
  s.upgrades.bodySnatch = true;
  const patient = s.crew[1];
  Object.assign(patient, { state: 'down', floor: 4, x: 200, hp: 0 });
  const incident = sim.addIncident(s, 'injury', 4, 200,
    { severity: 'serious', stabilized: true, crewVictim: patient.id, victim: patient.name });
  assert.equal(sim.startBodySnatch(s, carrier.id, 'crew', patient.id, 4, 300).ok, true);
  until(s, () => s.bodySnatches[0]?.stage === 'carrying');
  until(s, () => patient.x > 210);
  assert.equal(patient.x, incident.x);
  assert.equal(patient.floor, incident.floor);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.equal(sim.callService(s, 'ambulance').ok, true);
  sim.step(s, 0.1, opts);
  assert.equal(s.bodySnatches.length, 0);
  assert.equal(patient.x, incident.x);
});

test('a corpse incident can be moved without summoning the coroner', () => {
  const { s, carrier } = setup();
  s.upgrades.bodySnatch = true;
  const body = sim.addIncident(s, 'corpse', 4, 200, { victim: 'Curvinox', sceneVictim: true, timer: null });
  assert.equal(sim.startBodySnatch(s, carrier.id, 'incident', body.id, 4, 260).ok, true);
  until(s, () => !s.bodySnatches.length);
  assert.equal(body.x, 260);
  assert.ok(s.incidents.includes(body));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('a knocked-out visitor wakes normally during transport and is released', () => {
  const { s, carrier } = setup();
  s.upgrades.bodySnatch = true;
  const person = sim.spawnPerson(s, 4, 8, 'regular');
  Object.assign(person, { x: 200, state: 'knockedOut', knockoutT: 3, knockoutState: 'walkIn', knockoutCause: 'patrol' });
  assert.equal(sim.startBodySnatch(s, carrier.id, 'person', person.id, 4, 350).ok, true);
  until(s, () => s.bodySnatches[0]?.stage === 'carrying');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  until(s, () => person.state !== 'knockedOut');
  assert.equal(s.bodySnatches.length, 0);
  assert.equal(carrier.goal, null);
});

test('special unconscious visitors can be moved and keep their recovery timer', () => {
  const { s, carrier } = setup();
  s.upgrades.bodySnatch = true;
  const visitor = sim.addIncident(s, 'intruder', 4, 200);
  visitor.knockoutT = 20;
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)), 'fixture must be valid before transport');
  assert.equal(sim.startBodySnatch(s, carrier.id, 'incident', visitor.id, 4, 250).ok, true);
  until(s, () => visitor.x > 210);
  assert.ok(visitor.knockoutT < 20);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  until(s, () => !s.bodySnatches.length);
  assert.equal(visitor.x, 250);
});

test('a knocked-out responder can be moved until they recover', () => {
  const { s, carrier } = setup();
  s.upgrades.bodySnatch = true;
  sim.addIncident(s, 'robber', 4, 260);
  assert.equal(sim.callService(s, 'police').ok, true);
  const responder = s.responders.find((r) => r.kind === 'police');
  Object.assign(responder, { floor: 4, x: 200, phase: 'knockedOut', knockoutT: 3, state: 'idle', goal: null });
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)), 'fixture must be valid before transport');
  assert.equal(sim.startBodySnatch(s, carrier.id, 'responder', responder.id, 4, 350).ok, true);
  until(s, () => s.bodySnatches[0]?.stage === 'carrying');
  until(s, () => responder.phase !== 'knockedOut');
  assert.equal(s.bodySnatches.length, 0);
  assert.equal(carrier.goal, null);
});

test('knocked-out children can be moved together until they recover', () => {
  const { s, carrier } = setup();
  s.upgrades.bodySnatch = true;
  const group = { floor: 4, x: 200, remaining: 20, shpT: 0, state: 'knockedOut',
    stairsT: 0, stairsDir: 0, knockoutT: 3, koId: s.nextId++ };
  s.cryingChildren.push(group);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.equal(sim.startBodySnatch(s, carrier.id, 'children', group.koId, -1, 200).ok, false);
  assert.equal(sim.startBodySnatch(s, carrier.id, 'children', group.koId, 4, 350).ok, true);
  until(s, () => s.bodySnatches[0]?.stage === 'carrying');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  until(s, () => group.state !== 'knockedOut');
  assert.equal(s.bodySnatches.length, 0);
});
