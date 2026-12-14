const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function setup(seed = 1001) {
  const s = sim.createState(seed);
  s.elevators.forEach((e) => {
    Object.keys(e.parts).forEach((part) => { e.parts[part] = 100; });
  });
  const date = sim.spawnLovers(s);
  return { s, date };
}

function reach(s, predicate, limit = 80) {
  for (let t = 0; t < limit && !predicate(); t += 0.05) advance(s, 0.05);
  assert.ok(predicate(), 'Expected lovers phase was not reached');
}

test('lovers charge SUPER and their date joy is quadrupled while SUPER is active', () => {
  const { s, date } = setup(1033);
  assert.equal(s.superBar, 10);
  reach(s, () => date.phase === 'riding');
  const e = s.elevators.find((cab) => cab.id === date.lift);
  reach(s, () => date.phase === 'celebrating');
  assert.ok(s.superBar >= 10);
  sim.superEvent(s, 'investor');
  const before = s.joyTotal;
  const remaining = e.dateT;
  advance(s, 2);
  assert.ok(Math.abs(s.joyTotal - before - 400) < 1e-5);
  assert.ok(e.dateT < remaining);
});

test('rare couples participate in normal spawning and respect noPeople suppression', () => {
  for (const noPeople of [false, true]) {
    const s = sim.createState(1000);
    s.seed = 28190;
    sim.advance(s, 0.05, { noPeople, noIncidents: true });
    assert.equal(!!s.lovers, !noPeople);
    if (s.lovers) assert.equal(s.lovers.ids.length, 2);
  }
});

test('adult lovers enter together, board alone, jam at a served floor, wear once and generate 600 joy', () => {
  const { s, date } = setup();
  assert.deepEqual(date.ids.map((id) => sim.getAgent(s, id).gender), ['m', 'f']);
  assert.equal(sim.spawnLovers(s), null);
  reach(s, () => date.phase === 'riding');
  const e = s.elevators.find((cab) => cab.id === date.lift);
  assert.deepEqual(e.riders, date.ids);
  assert.ok(e.floors.includes(date.destination));
  assert.ok(date.destination >= 2);
  reach(s, () => e.phase === 'opening' && e.pos === date.destination);
  e.doorT = 0.99;
  const parts = { ...e.parts };
  advance(s, 0.05);
  assert.equal(date.phase, 'celebrating');
  assert.equal(e.dateT, 12);
  assert.equal(e.doorT, 0);
  for (const part of C.PARTS) {
    assert.ok(Math.abs(parts[part] - e.parts[part] - (part === 'doors' ? 10.2 : 10)) < 1e-8, part);
  }
  const worn = { ...e.parts };
  const joy = s.joyTotal;
  const pos = e.pos;
  advance(s, 6);
  assert.equal(e.pos, pos);
  assert.deepEqual(e.parts, worn);
  assert.ok(Math.abs(s.joyTotal - joy - 300) < 1e-6);
  assert.equal(sim.usable(e), false);
  advance(s, 6);
  assert.equal(e.dateT, 0);
  assert.equal(e.loveT, 0);
  assert.equal(s.lovers, null);
  assert.ok(Math.abs(s.joyTotal - joy - 600) < 1e-6);
  assert.equal(sim.usable(e), true);
  advance(s, 3);
  assert.ok(date.ids.every((id) => !e.riders.includes(id)));
  assert.equal(sim.spawnLovers(s), null);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('lovers never board an occupied or service cabin and abandon their search safely', () => {
  const { s, date } = setup(1002);
  s.elevators.filter((e) => !e.service).forEach((e) => { e.oos = true; });
  const cab = s.elevators[0];
  const crew = s.crew[0];
  Object.assign(cab, { oos: false, pos: 0, riders: [crew.id], phase: 'idle', stops: [] });
  Object.assign(crew, { state: 'riding', liftId: cab.id, liftTarget: null });
  advance(s, 89.9);
  assert.equal(date.phase, 'seeking');
  assert.ok(s.elevators.every((e) => date.ids.every((id) => !e.riders.includes(id))));
  advance(s, 0.15);
  assert.equal(s.lovers, null);
  assert.ok(date.ids.every((id) => ['walkIn', 'waiting'].includes(sim.getAgent(s, id).state)));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('lovers select another empty cabin and reserve it while walking to its doors', () => {
  const { s, date } = setup(1010);
  s.elevators.filter((e) => !e.service).forEach((e) => { e.oos = true; });
  const occupied = s.elevators.find((e) => e.id === 'A');
  const empty = s.elevators.find((e) => e.id === 'B');
  const crew = s.crew[0];
  Object.assign(occupied, { oos: false, pos: 0, riders: [crew.id], phase: 'idle', stops: [] });
  Object.assign(crew, { state: 'riding', liftId: occupied.id, liftTarget: null });
  Object.assign(empty, { oos: false, pos: 0, phase: 'idle', stops: [] });

  const outsider = sim.spawnPerson(s, 0, 2, 'regular');
  Object.assign(outsider, { state: 'waiting', elev: empty.id, floor: 0, x: sim.doorX(empty.idx), replan: 100 });
  reach(s, () => date.phase === 'riding');

  assert.equal(date.lift, empty.id);
  assert.deepEqual(empty.riders, date.ids);
  assert.ok(!empty.riders.includes(outsider.id));
  assert.ok(occupied.riders.includes(crew.id));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('private elevator excludes new passengers and pauses joy during lockdown and blackout', () => {
  const { s, date } = setup(1003);
  reach(s, () => date.phase === 'riding');
  const e = s.elevators.find((cab) => cab.id === date.lift);
  const outsider = sim.spawnPerson(s, 0, date.destination, 'regular');
  Object.assign(outsider, { elev: e.id, state: 'waiting', x: sim.doorX(e.idx), replan: 100 });
  advance(s, 0.05);
  assert.ok(!e.riders.includes(outsider.id));
  s.people = s.people.filter((p) => p.id !== outsider.id);
  reach(s, () => date.phase === 'celebrating');
  const remaining = e.dateT;
  const joy = s.joyTotal;
  s.blackout = 5;
  advance(s, 1);
  assert.equal(e.dateT, remaining);
  assert.equal(s.joyTotal, joy);
  s.blackout = 0;
  const fires = [sim.addIncident(s, 'fire', 10, 50), sim.addIncident(s, 'fire', 11, 50)];
  const fireJoy = s.joyTotal;
  advance(s, 1);
  assert.equal(e.dateT, remaining);
  assert.equal(s.joyTotal, fireJoy);
  s.incidents = s.incidents.filter((i) => !fires.includes(i));
  advance(s, 1);
  assert.ok(e.dateT < remaining);
});

test('waiting passengers cannot trap a private ride in a door loop and are served afterward', () => {
  const { s, date } = setup(1003);
  reach(s, () => date.phase === 'riding');
  const e = s.elevators.find((cab) => cab.id === date.lift);
  const outsider = sim.spawnPerson(s, 0, date.destination, 'regular');
  Object.assign(outsider, {
    elev: e.id, leg: date.destination, state: 'waiting', floor: 0, x: sim.doorX(e.idx), replan: 0,
  });
  advance(s, 0.05);
  assert.ok(e.stops.includes(0));
  outsider.replan = 100;

  reach(s, () => date.phase === 'celebrating', 45);
  assert.deepEqual(e.riders, date.ids);
  assert.equal(outsider.state, 'waiting');
  reach(s, () => s.lovers === null, 15);
  reach(s, () => outsider.state === 'riding', 45);
  assert.ok(e.riders.includes(outsider.id));
});

test('a priority pickup cannot divert a private ride or discard queued stops', () => {
  const { s, date } = setup(1003);
  reach(s, () => date.phase === 'riding');
  const e = s.elevators.find((cab) => cab.id === date.lift);
  const manager = s.crew.find((c) => c.role === 'manager');
  s.upgrades.managerOverride1 = true;
  Object.assign(manager, { floor: 0, x: sim.doorX(e.idx), state: 'idle' });
  assert.equal(sim.requestManagerOverride(s, manager.id, e.id).ok, true);
  const queued = e.floors.find((floor) => floor > 0 && floor !== date.destination);
  e.stops.push(queued);

  reach(s, () => date.phase === 'celebrating', 45);
  assert.ok(e.stops.includes(queued));
  assert.equal(e.managerOverride.manager, manager.id);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  reach(s, () => s.lovers === null, 15);
  reach(s, () => e.pos === queued && e.phase === 'open', 60);
});

test('lovers resume deterministically in every phase and migrate legacy saves', () => {
  const { s, date } = setup(1004);
  for (const phase of ['seeking', 'riding', 'celebrating']) {
    reach(s, () => date.phase === phase);
    const restored = sim.deserialize(sim.serialize(s));
    advance(s, 0.2);
    advance(restored, 0.2);
    assert.equal(sim.serialize(restored), sim.serialize(s), phase);
  }
  const old = sim.createState(1005);
  delete old.lovers;
  delete old.loversDay;
  old.elevators.forEach((e) => { delete e.dateT; });
  const restored = sim.deserialize(sim.serialize(old));
  assert.equal(restored.lovers, null);
  assert.ok(restored.elevators.every((e) => e.dateT === 0));
  for (const mutate of [
    (state) => { state.lovers.ids[1] = state.lovers.ids[0]; },
    (state) => { state.lovers.phase = 'teleport'; },
    (state) => { state.lovers.destination = 99; },
    (state) => { state.elevators.find((e) => e.dateT > 0).dateT = 13; },
    (state) => { state.elevators.find((e) => e.dateT > 0).dateT = 0; },
  ]) {
    const invalid = JSON.parse(sim.serialize(s));
    mutate(invalid);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  }
});

test('active dates persist across shift boundaries, pause off duty and cannot leave orphan lovers in saves', () => {
  const { s, date } = setup(1007);
  reach(s, () => date.phase === 'celebrating');
  s.minutes = C.TUNING.shiftMinutes - 0.15;
  advance(s, 0.05);
  assert.equal(s.dayEnded, true);
  const saved = sim.serialize(s);
  advance(s, 10);
  assert.equal(sim.serialize(s), saved);
  const restored = sim.deserialize(saved);
  sim.nextDay(restored);
  advance(restored, 1);
  assert.ok(restored.elevators.find((e) => e.id === date.lift).dateT < 12);
  assert.equal(sim.spawnLovers(restored), null);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(restored)));
  const waiting = setup(1008).s;
  waiting.lovers = null;
  assert.throws(() => sim.deserialize(sim.serialize(waiting)));
});

test('an interrupted private date releases the cabin and does not strand a surviving partner', () => {
  const { s, date } = setup(1006);
  reach(s, () => date.phase === 'celebrating');
  const e = s.elevators.find((cab) => cab.id === date.lift);
  sim.breakdown(s, e, e.pos);
  advance(s, 0.05);
  assert.equal(s.lovers, null);
  assert.equal(e.dateT, 0);
  assert.ok(s.incidents.some((i) => i.type === 'trapped' && i.elev === e.id));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});
