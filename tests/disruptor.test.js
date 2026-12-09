const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });
const seedFor = (succeeds) => {
  for (let seed = 0; seed < 100; seed++) if ((sim._rnd({ seed }) < 0.5) === succeeds) return seed;
  throw new Error('No suitable test seed');
};

test('each elevator must exceed 50% dirt and the 50% spawn attempt occurs at most once per shift', () => {
  for (const succeeds of [false, true]) {
    const s = sim.createState(70);
    s.minutes = 60;
    s.crew.forEach((c) => Object.assign(c, { state: 'hospital', away: 100 }));
    s.elevators.forEach((e) => { e.dirt = 51; });
    s.elevators[0].dirt = 50;
    s.seed = seedFor(succeeds);
    sim.advance(s, 0.05, { noPeople: true });
    assert.equal(s.disruptorAttemptDay, undefined);
    assert.ok(!s.incidents.some((inc) => inc.type === 'disruptor'));
    s.elevators[0].dirt = 51;
    s.seed = seedFor(succeeds);
    sim.advance(s, 0.05, { noPeople: true });
    assert.equal(s.disruptorAttemptDay, s.day);
    assert.equal(s.incidents.some((inc) => inc.type === 'disruptor'), succeeds);
    const loaded = sim.deserialize(sim.serialize(s));
    loaded.incidents = [];
    loaded.seed = seedFor(true);
    sim.advance(loaded, 0.05, { noPeople: true });
    assert.ok(!loaded.incidents.some((inc) => inc.type === 'disruptor'));
    sim.nextDay(loaded);
    loaded.seed = seedFor(true);
    sim.advance(loaded, 0.05, { noPeople: true });
    assert.ok(loaded.incidents.some((inc) => inc.type === 'disruptor'));
  }
});

test('the troublemaker walks slowly, generates recurring SHP and makes cabin messes', () => {
  const s = sim.createState(71);
  s.crew.forEach((c) => Object.assign(c, { state: 'hospital', away: 100 }));
  const inc = sim.spawnRandomIncident(s, 'disruptor');
  const x = inc.x;
  const shp = s.shp;
  const cab = s.elevators[0];
  Object.assign(cab, { pos: 0, phase: 'idle', stops: [], dirt: 0 });
  advance(s, 1);
  assert.ok(Math.abs(inc.x - x - config.TUNING.walkSpeed * 0.35) < 1e-8);
  advance(s, 9.1);
  assert.ok(s.shp >= shp + 8);
  assert.ok(cab.dirt >= 40);
  assert.equal(cab.soiled, 'vomit');
  assert.ok(s.incidents.some((i) => i.type === 'mess'));
  assert.equal(sim.deserialize(sim.serialize(s)).incidents.find((i) => i.id === inc.id).shpT, inc.shpT);
});

test('staff lose their jobs and patrol while tenants abandon trips and run to the lobby', () => {
  const s = sim.createState(72);
  const c = s.crew.find((person) => person.role === 'technician');
  Object.assign(s.crew[0], { floor: 20, x: 350 });
  Object.assign(c, { floor: 5, x: 340, patrol: true, level: 3, xp: 80, goal: { floor: 6, x: 340, intent: { type: 'incident', id: 999 } }, follow: 999 });
  const p = sim.spawnPerson(s, 5, 8, 'regular');
  Object.assign(p, { x: 340, state: 'walkIn' });
  const inc = sim.spawnRandomIncident(s, 'disruptor');
  Object.assign(inc, { floor: 5, targetFloor: 5, x: 340, targetX: 350 });
  advance(s, 0.05);
  assert.equal(c.patrol, false);
  assert.equal(c.follow, null);
  assert.equal(c.awaitingOrders, true);
  assert.equal(c.goal.intent.type, 'flee');
  assert.equal(p.state, 'fleeLobby');
  assert.equal(p.abandoned, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  advance(s, 30);
  assert.equal(c.floor, 0);
  assert.equal(c.awaitingOrders, true);
  assert.equal(c.goal, null);
  assert.ok(!s.people.includes(p));
  assert.equal(s.stats.delivered, 0);
  assert.equal(sim.commandCrew(s, c.id, 6, 340), true);
  assert.equal(c.awaitingOrders, false);
});

test('only the manager can tackle him, losing exactly 50 HP, and fatal clashes end the game', () => {
  for (const hp of [90, 40]) {
    const s = sim.createState(73);
    const m = s.crew[0];
    Object.assign(m, { floor: 0, x: 30, hp, hurt: 2 });
    const inc = sim.spawnRandomIncident(s, 'disruptor');
    inc.progress = config.INCIDENTS.disruptor.work - 0.001;
    assert.equal(sim.canHelp(m, inc), true);
    assert.ok(sim.crewActions(s, m.id, inc.floor, inc.x).some((a) => a.intent && a.intent.id === inc.id && a.label.includes('-50 HP')));
    assert.ok(s.crew.filter((c) => c !== m).every((c) => !sim.canHelp(c, inc)));
    assert.equal(sim.callService(s, 'police').ok, false);
    advance(s, 0.05);
    assert.equal(m.hp, Math.max(0, hp - 50));
    assert.equal(!!s.over, hp <= 50);
    if (s.over) {
      assert.equal(m.state, 'dead');
      assert.equal(s.over.reason, 'death');
    } else {
      assert.equal(inc.detained, true);
      assert.equal(s.responders.find((r) => r.inc === inc.id).kind, 'police');
    }
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('drunk and drug-affected tenants can abandon trips without leaving incompatible incident saves', () => {
  const s = sim.createState(74);
  s.day = 11;
  const inc = sim.spawnRandomIncident(s, 'disruptor');
  Object.assign(inc, { floor: 5, targetFloor: 5, x: 340, targetX: 350 });
  for (const kind of ['drunk', 'drugvisitor']) {
    const p = sim.spawnPerson(s, 5, 9, kind);
    Object.assign(p, { x: 340, state: 'walkIn' });
  }
  advance(s, 0.05);
  assert.ok(s.people.every((p) => p.state === 'fleeLobby'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  advance(s, 30);
  assert.equal(s.people.length, 0);
  assert.ok(!s.incidents.some((i) => ['drunk', 'drugvisitor'].includes(i.type)));
});
