const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

test('completed work earns increasing XP thresholds and levels improve health and stamina', () => {
  const s = sim.createState(1);
  const c = s.crew[0];
  Object.assign(c, { floor: 5, x: 320, hp: 80, stamina: 70 });
  for (let i = 1; i <= 21; i++) {
    const inc = sim.addIncident(s, 'mess', 5, 320);
    c.item = { type: 'mop', uses: 1 };
    assert.equal(sim.applyItem(s, c, { inc: inc.id }), true);
    assert.equal(c.xp, i * 10);
    assert.equal(c.level, i < 3 ? 1 : i < 8 ? 2 : i < 14 ? 3 : i < 21 ? 4 : 5);
  }
  assert.equal(sim.crewMax(c), 140);
  assert.equal(c.hp, 120);
  assert.equal(c.stamina, 110);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.crew[0].level, 5);
  assert.equal(loaded.crew[0].xp, 210);
  c.item = { type: 'coffee', uses: 1 };
  assert.equal(sim.performAction(s, c.id, { drink: true }), true);
  assert.equal(c.stamina, 140);
  c.item = { type: 'medkit', uses: 1 };
  assert.equal(sim.performAction(s, c.id, { selfHeal: true }), true);
  assert.equal(c.hp, 140);
  assert.equal(c.xp, 210);
});

test('manager gains more HP and stamina per level than other staff', () => {
  const s = sim.createState(12);
  const manager = s.crew[0];
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(manager, { floor: 5, x: 320, xp: 20 });
  Object.assign(janitor, { floor: 6, x: 320, xp: 20 });
  for (const c of [manager, janitor]) {
    const inc = sim.addIncident(s, 'mess', c.floor, c.x);
    c.item = { type: 'mop', uses: 1 };
    assert.equal(sim.applyItem(s, c, { inc: inc.id }), true);
  }
  assert.equal(manager.level, 2);
  assert.equal(manager.hp, 110);
  assert.equal(manager.stamina, 110);
  assert.equal(janitor.level, 2);
  assert.equal(janitor.hp, 105);
  assert.equal(janitor.stamina, 105);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(sim.crewMax(loaded.crew[0]), 110);
});

test('level 5 crew can earn level 6 and stop earning XP at the new cap', () => {
  const s = sim.createState(13);
  const c = s.crew[0];
  Object.assign(c, { floor: 5, x: 320, level: 5, xp: 290, hp: 140, stamina: 140 });
  for (let i = 0; i < 2; i++) {
    const inc = sim.addIncident(s, 'mess', 5, 320);
    c.item = { type: 'mop', uses: 1 };
    assert.equal(sim.applyItem(s, c, { inc: inc.id }), true);
  }
  assert.equal(c.level, 6);
  assert.equal(c.xp, 300);
  assert.equal(c.hp, 150);
  assert.equal(c.stamina, 150);
  assert.equal(sim.deserialize(sim.serialize(s)).crew[0].level, 6);
});

test('higher levels move and complete incident work faster without rewarding unsuccessful actions', () => {
  const base = sim.createState(2);
  const veteran = sim.deserialize(sim.serialize(base));
  const a = base.crew.find((c) => c.role === 'janitor');
  const b = veteran.crew.find((c) => c.role === 'janitor');
  Object.assign(b, { level: 5, xp: 210, hp: 120, stamina: 120 });
  Object.assign(a, { floor: 5, x: 200 });
  Object.assign(b, { floor: 5, x: 200 });
  assert.equal(sim.commandCrew(base, a.id, 5, 300), true);
  assert.equal(sim.commandCrew(veteran, b.id, 5, 300), true);
  advance(base, 1);
  advance(veteran, 1);
  assert.ok(b.x - 200 > a.x - 200);
  for (const [s, c] of [[base, a], [veteran, b]]) {
    Object.assign(c, { state: 'idle', goal: null, x: 320 });
    sim.addIncident(s, 'mess', 5, 320);
    advance(s, 1);
  }
  assert.ok(veteran.incidents[0].progress > base.incidents[0].progress);
  assert.equal(a.xp, 0);
  a.item = { type: 'mop', uses: 1 };
  assert.equal(sim.applyItem(base, a, { inc: -1 }), false);
  assert.equal(a.xp, 0);
});

test('completed crew work awards XP once, including stabilization and cab cleaning', () => {
  const s = sim.createState(20);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { floor: 5, x: 320 });
  sim.addIncident(s, 'mess', 5, 320);
  advance(s, 4.1);
  assert.equal(janitor.xp, 10);
  advance(s, 1);
  assert.equal(janitor.xp, 10);
  const e = s.elevators[0];
  Object.assign(e, { pos: 5, phase: 'idle', dirt: 10, riders: [] });
  janitor.x = sim.doorX(e.idx);
  advance(s, 1);
  assert.equal(janitor.xp, 20);
  const medic = s.crew.find((c) => c.role === 'medic');
  Object.assign(medic, { floor: 6, x: 320 });
  const inc = sim.addIncident(s, 'injury', 6, 320, { severity: 'serious', victim: 'Patient' });
  advance(s, 5.1);
  assert.equal(inc.stabilized, true);
  assert.equal(medic.xp, 10);
  advance(s, 2);
  assert.equal(medic.xp, 10);
  medic.item = { type: 'medkit', uses: 1 };
  assert.equal(sim.applyItem(s, medic, { inc: inc.id }), false);
  assert.equal(medic.xp, 10);
});

test('reinforcement is purchased once per elevator between shifts and reduces actual wear', () => {
  const s = sim.createState(3);
  s.money = 10000;
  assert.equal(sim.reinforceElevator(s, 0).ok, false);
  s.minutes = config.TUNING.shiftMinutes - 0.1;
  advance(s, 0.05);
  const price = sim.reinforcementPrice(s, s.elevators[0]);
  const money = s.money;
  assert.equal(sim.reinforceElevator(s, 0).ok, true);
  assert.equal(s.money, money - price);
  assert.equal(sim.reinforceElevator(s, 0).ok, false);
  const control = sim.deserialize(sim.serialize(s));
  control.elevators[0].reinforcement = 0;
  control.elevators[0].reinforcementDay = 0;
  sim.nextDay(s);
  sim.nextDay(control);
  for (const state of [s, control]) {
    const e = state.elevators[0];
    e.stops = [5];
    e.pos = 0;
  }
  advance(s, 4);
  advance(control, 4);
  assert.ok(s.elevators[0].parts.motor > control.elevators[0].parts.motor);
  assert.equal(sim.deserialize(sim.serialize(s)).elevators[0].reinforcement, 1);
  for (let tier = 2; tier <= 4; tier++) {
    s.dayEnded = true;
    assert.equal(sim.reinforceElevator(s, 0).ok, true);
    assert.equal(s.elevators[0].reinforcement, tier);
    sim.nextDay(s);
  }
  s.dayEnded = true;
  assert.equal(sim.reinforceElevator(s, 0).ok, false);
});

test('legacy saves migrate progression and malformed progression is rejected', () => {
  const s = JSON.parse(sim.serialize(sim.createState(4)));
  s.crew.forEach((c) => { delete c.level; delete c.xp; });
  s.elevators.forEach((e) => { delete e.reinforcement; delete e.reinforcementDay; });
  const loaded = sim.deserialize(JSON.stringify(s));
  assert.ok(loaded.crew.every((c) => c.level === 1 && c.xp === 0));
  assert.ok(loaded.elevators.every((e) => e.reinforcement === 0));
  loaded.crew[0].level = 5;
  assert.throws(() => sim.deserialize(sim.serialize(loaded)));
});
