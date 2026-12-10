const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });
const veteran = (s, role) => Object.assign(s.crew.find((c) => c.role === role), { level: 3, xp: 80, floor: 5, x: 320 });

test('patrol is a cheap crew-level-gated purchase and is opt-in per active worker', () => {
  const s = sim.createState(50);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  assert.equal(sim.buyUpgrade(s, 'patrol').ok, false);
  veteran(s, 'janitor');
  const money = s.money;
  assert.equal(sim.buyUpgrade(s, 'patrol').ok, true);
  assert.equal(s.money, money - 450 + 100);
  assert.equal(sim.setCrewPatrol(s, s.crew[0].id, true).ok, false);
  assert.equal(sim.setCrewPatrol(s, janitor.id, true).ok, true);
  assert.ok(s.crew.filter((c) => c !== janitor).every((c) => !c.patrol));
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.crew.find((c) => c.id === janitor.id).patrol, true);
  assert.equal(sim.setCrewPatrol(s, janitor.id, false).ok, true);
  janitor.state = 'down';
  assert.equal(sim.setCrewPatrol(s, janitor.id, true).ok, false);
});

test('patrollers intercept suitable nearby accidents without overriding manual orders or spending money', () => {
  const s = sim.createState(51);
  const janitor = veteran(s, 'janitor');
  s.crew.filter((c) => c !== janitor).forEach((c) => Object.assign(c, { state: 'hospital', away: 100 }));
  janitor.x = 200;
  s.upgrades.patrol = true;
  sim.setCrewPatrol(s, janitor.id, true);
  const inc = sim.addIncident(s, 'mess', 5, 340);
  const money = s.money;
  advance(s, 0.05);
  assert.equal(janitor.goal.intent.id, inc.id);
  advance(s, 9);
  assert.ok(!s.incidents.includes(inc));
  assert.equal(s.money, money);
  const other = sim.addIncident(s, 'mess', 5, 200);
  sim.commandCrew(s, janitor.id, 6, 350);
  advance(s, 0.05);
  assert.equal(janitor.goal.floor, 6);
  assert.equal(janitor.goal.intent, null);
  assert.ok(s.incidents.includes(other));
});

test('seated tenants chat at reserved chairs, resume their trips and immediately leave unsafe lounges', () => {
  const s = sim.createState(52);
  const lounge = config.LOUNGES.find((spot) => spot.floor === 5);
  const people = lounge.seats.map((x) => {
    const p = sim.spawnPerson(s, 0, 5, 'regular');
    return Object.assign(p, { floor: 5, x, state: 'chatting', seat: { floor: 5, x }, chatted: true, socialRemaining: 8, mood: 70 });
  });
  assert.equal(sim.hasChatPartner(s, people[0]), true);
  advance(s, 1);
  assert.ok(people[0].mood > 70);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.people[0].state, 'chatting');
  sim.addIncident(s, 'fire', 5, 80);
  advance(s, 0.05);
  assert.ok(people.every((p) => p.state === 'walkOut' && p.seat === null));
  advance(loaded, 8);
  assert.ok(loaded.people.every((p) => p.state !== 'chatting'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(loaded)));
});

test('patrolling crew leave social breaks to intercept jobs and pause while unavailable', () => {
  const s = sim.createState(53);
  const c = veteran(s, 'janitor');
  s.upgrades.patrol = true;
  sim.setCrewPatrol(s, c.id, true);
  Object.assign(c, { state: 'chatting', x: 314, seat: { floor: 5, x: 314 }, socialRemaining: 8 });
  const inc = sim.addIncident(s, 'mess', 6, 340);
  advance(s, 0.05);
  assert.equal(c.goal.intent.id, inc.id);
  assert.equal(c.seat, null);
  Object.assign(c, { state: 'hospital', goal: null, away: 40 });
  advance(s, 1);
  assert.equal(c.goal, null);
  assert.equal(c.patrol, true);
});

test('server overheat ignites a fire and funny sources unlock at shift 10 with normal responder rules', () => {
  const s = sim.createState(54);
  const hot = sim.addIncident(s, 'overheat', 3, 60);
  hot.timer = 0.01;
  advance(s, 0.05);
  assert.equal(s.blackout, 20);
  assert.equal(s.incidents.find((inc) => inc.type === 'fire').source, 'server');
  assert.equal(sim.startFire(s, 'funny'), null);
  s.day = 10;
  const fire = sim.startFire(s, 'funny', 5, 340);
  assert.ok(config.FIRE_CAUSES.funny.includes(fire.cause));
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.incidents.find((inc) => inc.id === fire.id).cause, fire.cause);
  assert.equal(sim.callService(s, 'firebrigade').ok, true);
  const responder = s.responders[0];
  const firstTarget = responder.inc;
  const target = s.incidents.find((inc) => inc.id === firstTarget);
  Object.assign(responder, { phase: 'work', floor: target.floor, x: target.x });
  advance(s, 4.1);
  assert.ok(!s.incidents.some((inc) => inc.id === firstTarget));
  assert.notEqual(responder.inc, firstTarget);
});
