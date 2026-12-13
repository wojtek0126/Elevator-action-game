const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function tenants(s) {
  for (const floor of [5, 10, 15, 20, 28]) {
    const p = sim.spawnPerson(s, floor, 0, 'regular');
    Object.assign(p, { state: 'waiting', x: 320, elev: null });
  }
}

test('strikes unlock on shift 25, hit after the warning, and are limited to one per shift', () => {
  const s = sim.createState(1);
  s.day = 24;
  assert.equal(sim.startRoofStrike(s, 'missile'), false);
  s.day = 25;
  assert.equal(sim.startRoofStrike(s, 'missile'), true);
  assert.ok(s.events.some((e) => e.roofStrike && e.text.includes('missile')));
  advance(s, 1.4);
  assert.equal(s.roofScars.length, 0);
  advance(s, 0.2);
  assert.equal(s.roofScars.length, 1);
  assert.ok(s.events.some((e) => e.impact && e.text.includes('BOOM')));
  assert.equal(sim.startRoofStrike(s, 'meteorite'), false);
  sim.nextDay(s);
  assert.equal(s.roofScars.length, 1);
  assert.equal(sim.startRoofStrike(s, 'meteorite'), true);
  advance(s, 1.6);
  assert.deepEqual(s.roofScars.map((scar) => scar.kind), ['missile', 'meteorite']);
  assert.equal(sim.startRoofStrike(s, 'unknown'), false);
});

test('random spawning respects the unlock, disabled incidents, and rare probability', () => {
  let luckySeed;
  let sparedSeed;
  for (let seed = 0; seed < 200000 && luckySeed === undefined; seed++) {
    const value = sim._rnd({ seed });
    if (value < 0.05 / 1200) luckySeed = seed;
    else sparedSeed = seed;
  }
  assert.notEqual(luckySeed, undefined);
  for (const [day, seed, disabled, expected] of [
    [24, luckySeed, false, false],
    [25, luckySeed, true, false],
    [25, sparedSeed, false, false],
    [25, luckySeed, false, true],
  ]) {
    const s = sim.createState(1);
    Object.assign(s, { day, seed, minutes: 180 });
    sim.advance(s, 0.05, { noPeople: true, noIncidents: disabled });
    assert.equal(!!s.roofStrike, expected);
  }
});

test('strikes injure random actual tenants, including riders, without duplicate or mass-serious injuries', () => {
  const severities = new Set();
  const victims = new Set();
  let riderInjured = false;
  for (let seed = 1; seed <= 40; seed++) {
    const s = sim.createState(seed);
    s.day = 25;
    tenants(s);
    const rider = s.people[0];
    Object.assign(rider, { state: 'riding' });
    Object.assign(s.elevators[0], { pos: 5, riders: [rider.id], phase: 'idle', held: true });
    const dog = sim.spawnPerson(s, 5, 0, 'dog');
    assert.equal(sim.startRoofStrike(s, seed % 2 ? 'missile' : 'meteorite'), true);
    advance(s, 1.6);
    const injuries = s.incidents.filter((inc) => inc.personVictim !== undefined);
    assert.ok(injuries.length >= 1 && injuries.length <= 3);
    assert.equal(new Set(injuries.map((inc) => inc.personVictim)).size, injuries.length);
    assert.ok(injuries.filter((inc) => inc.severity === 'serious').length <= 1);
    assert.ok(injuries.every((inc) => inc.personVictim !== dog.id));
    for (const inc of injuries) {
      const p = s.people.find((person) => person.id === inc.personVictim);
      assert.equal(p.state, 'injured');
      assert.equal(p.injury, inc.id);
      assert.ok(inc.victim.includes(p.name));
      assert.equal(inc.crewVictim, null);
      severities.add(inc.severity);
      victims.add(p.id);
      if (p === rider) {
        riderInjured = true;
        assert.ok(s.elevators.every((e) => !e.riders.includes(p.id)));
      }
    }
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
  assert.deepEqual([...severities].sort(), ['light', 'medium', 'serious']);
  assert.ok(victims.size > 1);
  assert.equal(riderInjured, true);
});

test('injured tenants stop travelling and return after first aid, or leave with an ambulance', () => {
  const treated = new Set();
  for (let seed = 1; seed <= 40 && treated.size < 3; seed++) {
    const s = sim.createState(seed);
    s.day = 25;
    s.money = 10000;
    tenants(s);
    sim.startRoofStrike(s, 'meteorite');
    advance(s, 1.6);
    for (const inc of s.incidents.filter((incident) => incident.personVictim !== undefined)) {
      const p = s.people.find((person) => person.id === inc.personVictim);
      const before = { x: p.x, floor: p.floor, patience: p.patience };
      advance(s, 0.2);
      assert.deepEqual({ x: p.x, floor: p.floor, patience: p.patience }, before);
      const medic = s.crew.find((c) => c.role === 'medic');
      Object.assign(medic, { floor: inc.floor, x: inc.x, item: { type: 'medkit', uses: 1 } });
      assert.equal(sim.applyItem(s, medic, { inc: inc.id }), true);
      if (inc.severity === 'medium') advance(s, 3.1);
      if (inc.severity === 'serious') {
        assert.equal(p.state, 'injured');
        assert.equal(inc.stabilized, true);
        assert.equal(sim.callService(s, 'ambulance').ok, true);
        const responder = s.responders.find((r) => r.inc === inc.id);
        Object.assign(responder, { phase: 'work', floor: inc.floor, x: inc.x });
        advance(s, 2.1);
        assert.equal(responder.phase, 'escort');
        Object.assign(responder, { floor: -2, x: [32, 68, 308, 346][responder.id % 4], state: 'idle', goal: null });
        advance(s, 0.05);
        assert.ok(!s.people.includes(p));
      } else {
        assert.ok(s.people.includes(p));
        assert.ok(['walkIn', 'waiting', 'walkOut'].includes(p.state));
        assert.equal(p.injury, null);
      }
      assert.ok(!s.incidents.includes(inc));
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
      treated.add(inc.severity);
    }
  }
  assert.equal(treated.size, 3);
});

test('saved incoming strikes hit once, preserve injured tenants, and accumulate roof scars across shifts', () => {
  const s = sim.createState(8);
  s.day = 25;
  tenants(s);
  sim.startRoofStrike(s, 'missile');
  advance(s, 0.75);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.deepEqual(JSON.parse(sim.serialize(s)), JSON.parse(sim.serialize(loaded)));
  assert.equal(loaded.roofScars.length, 1);
  const impactCount = loaded.events.filter((e) => e.impact).length;
  advance(loaded, 2);
  assert.equal(loaded.events.filter((e) => e.impact).length, impactCount);
  const saved = sim.deserialize(sim.serialize(loaded));
  assert.ok(saved.people.some((p) => p.state === 'injured'));
  const roofOnly = sim.createState(10);
  roofOnly.day = 25;
  roofOnly.roofScars = saved.roofScars.map((scar) => ({ ...scar }));
  for (let i = 0; i < 4; i++) {
    sim.nextDay(roofOnly);
    assert.equal(sim.startRoofStrike(roofOnly, 'meteorite'), true);
    advance(roofOnly, 1.6);
  }
  assert.equal(roofOnly.roofScars.length, 5);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(roofOnly)));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(saved)));
  const old = sim.createState(9);
  delete old.roofStrike;
  delete old.roofScars;
  const migrated = sim.deserialize(sim.serialize(old));
  assert.equal(migrated.roofStrike, null);
  assert.deepEqual(migrated.roofScars, []);
  const invalid = JSON.parse(sim.serialize(s));
  invalid.people.find((p) => p.state === 'injured').injury = 999999;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid or incompatible/);
  const badRoof = JSON.parse(sim.serialize(s));
  badRoof.roofStrike.age = -1;
  assert.throws(() => sim.deserialize(JSON.stringify(badRoof)), /Invalid or incompatible/);
});

test('basement ghosts do not freeze patients who are already injured', () => {
  const s = sim.createState(8);
  s.day = 25;
  tenants(s);
  sim.startRoofStrike(s, 'meteorite');
  advance(s, 1.6);
  const patient = s.people.find((p) => p.state === 'injured');
  const ghost = sim.addIncident(s, 'ghost', patient.floor, patient.x);
  Object.assign(ghost, { floor: patient.floor, x: patient.x, hidden: false, mode: 'idle', moveT: 100 });
  advance(s, 0.1);
  assert.ok(!patient.frozenBy);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});
