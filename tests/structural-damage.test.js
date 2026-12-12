const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function strike(s, kind = 'missile') {
  assert.equal(sim.startRoofStrike(s, kind), true);
  advance(s, 1.6);
}

test('unrepaired hits accumulate through shifts, increase SHP and lower durability to a 60-point minimum', () => {
  const s = sim.createState(1);
  s.day = 25;
  for (let i = 0; i < 5; i++) {
    if (i) sim.nextDay(s);
    const shp = s.shp;
    const firesBefore = s.incidents.filter((inc) => inc.type === 'fire').length;
    strike(s, i % 2 ? 'meteorite' : 'missile');
    const newFires = s.incidents.filter((inc) => inc.type === 'fire').length - firesBefore;
    assert.equal(s.shp - shp, 50 + i * 25 + newFires * config.INCIDENTS.fire.shp);
    assert.equal(s.roofScars.length, i + 1);
    assert.equal(sim.durabilityCap(s), Math.max(60, 100 - (i + 1) * 10));
    assert.ok(s.elevators.every((e) => config.PARTS.every((p) => e.parts[p] <= sim.durabilityCap(s))));
  }
  assert.equal(s.roofScars[0].kind, 'missile');
  assert.equal(s.roofScars[1].kind, 'meteorite');
  assert.equal(s.incidents.filter((inc) => inc.type === 'roofdamage').length, 1);
  s.upgrades.fireSystems = true;
  sim.useFireSystems(s);
  const shp = s.shp;
  advance(s, 30);
  assert.equal(s.shp - shp, 8);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('booked repairs charge the current damage price, persist in saves and fix only at shift end', () => {
  const s = sim.createState(2);
  s.day = 25;
  s.money = 20000;
  strike(s);
  const cost = sim.servicePrice(s, 'buildingrepair');
  const before = s.money;
  assert.equal(sim.callService(s, 'buildingrepair').ok, true);
  assert.equal(s.money, before - cost + 100);
  assert.equal(sim.callService(s, 'buildingrepair').ok, false);
  const repair = s.incidents.find((inc) => inc.type === 'roofdamage');
  Object.assign(s.responders[0], { phase: 'work', floor: repair.floor, x: repair.x });
  advance(s, 20);
  assert.equal(s.roofScars.length, 1);
  assert.equal(sim.durabilityCap(s), 90);
  sim.addIncident(s, 'fire', 5, 320);
  const loaded = sim.deserialize(sim.serialize(s));
  for (const state of [s, loaded]) {
    state.minutes = config.TUNING.shiftMinutes - 0.1;
    advance(state, 0.05);
    assert.equal(state.dayEnded, true);
    assert.equal(state.roofScars.length, 0);
    assert.equal(sim.durabilityCap(state), 100);
    assert.ok(!state.incidents.some((inc) => inc.type === 'roofdamage'));
    assert.ok(state.responders.filter((r) => r.kind === 'buildingrepair').every((r) => r.phase === 'leaving'));
    assert.ok(state.elevators[0].parts[config.PARTS[0]] <= 90);
    assert.ok(state.incidents.some((inc) => inc.type === 'fire'));
  }
  assert.deepEqual(JSON.parse(sim.serialize(s)), JSON.parse(sim.serialize(loaded)));
});

test('toolboxes, technicians, new cabins and the Guardian Angel obey the damaged durability ceiling', () => {
  const s = sim.createState(3);
  s.day = 25;
  s.money = 20000;
  strike(s);
  const e = s.elevators[0];
  const manager = s.crew[0];
  Object.assign(manager, { floor: 0, x: sim.doorX(e.idx), item: { type: 'toolbox', uses: 1 } });
  config.PARTS.forEach((p) => { e.parts[p] = 70; });
  assert.equal(sim.applyItem(s, manager, { elev: e.id }), true);
  assert.ok(config.PARTS.every((p) => e.parts[p] === 90));
  const technician = s.crew.find((c) => c.role === 'technician');
  Object.assign(technician, { floor: 0, x: sim.doorX(e.idx) });
  Object.assign(e, { oos: true, autoReturn: 'maint' });
  const money = s.money;
  advance(s, 0.05);
  assert.equal(e.oos, false);
  assert.equal(s.money, money);
  config.PARTS.forEach((p) => { e.parts[p] = 85; });
  advance(s, 4);
  assert.ok(config.PARTS.every((p) => e.parts[p] <= 90));
  assert.ok(sim.minPart(e) >= 89.9);
  assert.equal(sim.buyModel(s, 'steady', e.idx).ok, true);
  assert.ok(config.PARTS.every((p) => e.parts[p] === 90));
  sim.superEvent(s, 'angel');
  assert.ok(s.elevators.every((cab) => config.PARTS.every((p) => cab.parts[p] === 90)));
  assert.ok(s.incidents.some((inc) => inc.type === 'roofdamage'));
});

test('the Fire Brigade extinguishes fires without repairing the roof and offers manager phone actions', () => {
  const s = sim.createState(4);
  s.day = 25;
  s.money = 10000;
  strike(s);
  s.upgrades.fireSystems = true;
  sim.useFireSystems(s);
  const fire = sim.addIncident(s, 'fire', 5, 320);
  const shp = s.shp;
  advance(s, 10.1);
  assert.equal(s.shp - shp, 5);
  assert.ok(sim.crewActions(s, s.crew[0].id, 5, 320).some((action) => action.phone === 'firebrigade'));
  assert.ok(!sim.crewActions(s, s.crew[1].id, 5, 320).some((action) => action.phone === 'firebrigade'));
  assert.equal(sim.callService(s, 'firebrigade').ok, true);
  const r = s.responders.find((responder) => responder.kind === 'firebrigade');
  Object.assign(r, { phase: 'work', floor: fire.floor, x: fire.x });
  advance(s, 4.1);
  assert.ok(!s.incidents.includes(fire));
  assert.equal(s.roofScars.length, 1);
  assert.equal(sim.durabilityCap(s), 90);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const fatal = sim.createState(5);
  sim.addIncident(fatal, 'fire', 5, 320);
  advance(fatal, 91);
  assert.equal(fatal.over.reason, 'fire');
});

test('random damage fires still spawn while undamaged towers can have funny fires after shift 10', () => {
  let seed;
  for (let candidate = 0; candidate < 500000 && seed === undefined; candidate++) {
    const random = { seed: candidate };
    let quiet = true;
    for (let i = 0; i < 10; i++) if (sim._rnd(random) < 0.01) quiet = false;
    if (quiet && sim._rnd(random) < 0.05 / config.TUNING.fireSeconds) seed = candidate;
  }
  assert.notEqual(seed, undefined);
  for (const damaged of [false, true]) {
    const s = sim.createState(6);
    Object.assign(s, { day: 25, seed, minutes: 180, roofStrike: { kind: 'missile', x: 80, day: 25, age: 8 } });
    if (damaged) {
      s.roofScars.push({ kind: 'missile', x: 80 });
      sim.addIncident(s, 'roofdamage', 29, 80);
    }
    sim.advance(s, 0.05, { noPeople: true });
    assert.equal(s.incidents.some((inc) => inc.type === 'fire'), true);
    if (!damaged) assert.equal(s.incidents.find((inc) => inc.type === 'fire').source, 'funny');
  }
});
