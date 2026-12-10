const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

test('dispatch selects the nearest available technician and maintains the selected elevator', () => {
  const s = sim.createState(1);
  s.money = 10000;
  const far = s.crew.find((c) => c.role === 'technician');
  const near = sim.hire(s, 'technician').crew;
  Object.assign(far, { floor: 9, x: sim.doorX(0) });
  Object.assign(near, { floor: 5, x: sim.doorX(0) });
  const e = s.elevators[0];
  Object.assign(e, { pos: 5, phase: 'idle' });
  config.PARTS.forEach((part) => { e.parts[part] = 90; });
  const result = sim.dispatchElevatorTechnician(s, e.idx);
  assert.equal(result.crew, near.id);
  assert.equal(e.oos, true);
  assert.equal(e.summon, 5);
  assert.equal(sim.dispatchElevatorTechnician(s, e.idx).ok, false);
  const before = s.money;
  advance(s, 4);
  assert.ok(config.PARTS.every((part) => e.parts[part] >= 99.7));
  assert.ok(s.money < before);
  assert.equal(e.oos, false);
  assert.ok(near.xp > 0);
});

test('a broken elevator dispatches an idle technician to the malfunction and repairs it', () => {
  const s = sim.createState(2);
  s.money = 10000;
  const busy = s.crew.find((c) => c.role === 'technician');
  const available = sim.hire(s, 'technician').crew;
  Object.assign(busy, { floor: 5, x: sim.doorX(0), goal: { floor: 5, x: 200, intent: null } });
  Object.assign(available, { floor: 5, x: sim.doorX(0) });
  const e = s.elevators[0];
  sim.breakdown(s, e, 5.2);
  const inc = s.incidents.find((i) => i.type === 'malfunction');
  const result = sim.dispatchElevatorTechnician(s, e.idx);
  assert.equal(result.crew, available.id);
  assert.equal(available.goal.intent.id, inc.id);
  assert.equal(sim.dispatchElevatorTechnician(s, e.idx).ok, false);
  advance(s, 6);
  assert.equal(e.broken, false);
  assert.ok(!s.incidents.includes(inc));
});

test('dispatch gives actionable failures without altering unavailable or unsafe elevators', () => {
  const s = sim.createState(3);
  const e = s.elevators[0];
  const tech = s.crew.find((c) => c.role === 'technician');
  tech.state = 'hidden';
  assert.match(sim.dispatchElevatorTechnician(s, e.idx).msg, /No available technician/);
  tech.state = 'idle';
  e.falling = true;
  assert.match(sim.dispatchElevatorTechnician(s, e.idx).msg, /falling/);
  e.falling = false;
  e.possessed = true;
  assert.match(sim.dispatchElevatorTechnician(s, e.idx).msg, /haunting/);
  e.possessed = false;
  const p = sim.spawnPerson(s, 5, 0, 'regular');
  e.riders.push(p.id);
  sim.breakdown(s, e, 5);
  assert.match(sim.dispatchElevatorTechnician(s, e.idx).msg, /rescue team/);
  assert.equal(tech.goal, null);
});

test('maintenance summons high-zone elevators only to a floor they serve', () => {
  const s = sim.createState(4);
  const e = s.elevators[2];
  Object.assign(e, { pos: 11.6, phase: 'idle' });
  const result = sim.dispatchElevatorTechnician(s, e.idx);
  assert.equal(result.ok, true);
  assert.equal(e.summon, 12);
  assert.equal(s.crew.find((c) => c.id === result.crew).goal.floor, 12);
});

test('clean dispatch selects the closest idle janitor and restores the requested dirty elevator', () => {
  const s = sim.createState(20);
  s.money = 10000;
  s.shp = 100;
  const far = s.crew.find((c) => c.role === 'janitor');
  const near = sim.hire(s, 'janitor').crew;
  const e = s.elevators[2];
  Object.assign(e, { pos: 12, phase: 'idle', dirt: 45, soiled: 'stench' });
  Object.assign(far, { floor: 9, x: sim.doorX(e.idx) });
  Object.assign(near, { floor: 12, x: sim.doorX(e.idx) });
  const result = sim.dispatchElevatorJanitor(s, e.idx);
  assert.equal(result.crew, near.id);
  assert.equal(e.oos, true);
  assert.equal(e.summon, 12);
  assert.equal(sim.dispatchElevatorJanitor(s, e.idx).ok, false);
  advance(s, 12);
  assert.equal(e.dirt, 0);
  assert.equal(e.soiled, null);
  assert.equal(e.oos, false);
  assert.equal(s.shp, 97);
  assert.ok(near.xp > 0);
});

test('clean dispatch rejects clean or unsafe cabs and unavailable janitors', () => {
  const s = sim.createState(21);
  const e = s.elevators[0];
  assert.match(sim.dispatchElevatorJanitor(s, 0).msg, /already clean/);
  e.dirt = 10;
  e.broken = true;
  assert.match(sim.dispatchElevatorJanitor(s, 0).msg, /Repair/);
  e.broken = false;
  e.possessed = true;
  assert.match(sim.dispatchElevatorJanitor(s, 0).msg, /haunting/);
  e.possessed = false;
  s.crew.find((c) => c.role === 'janitor').state = 'hidden';
  assert.match(sim.dispatchElevatorJanitor(s, 0).msg, /No available janitor/);
  assert.equal(e.oos, false);
});
