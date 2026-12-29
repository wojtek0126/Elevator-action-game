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
  assert.equal(c.hp, 140);
  assert.equal(c.stamina, 140);
  assert.equal(s.events.filter((event) => event.text === 'LEVEL UP!' && event.crossover).length, 4);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.crew[0].level, 5);
  assert.equal(loaded.crew[0].xp, 210);
  c.stamina = 110;
  c.item = { type: 'coffee', uses: 1 };
  assert.equal(sim.performAction(s, c.id, { drink: true }), true);
  assert.equal(c.stamina, 140);
  c.hp = 120;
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

test('level 5 crew can earn level 6 and continue earning XP at the cap', () => {
  const s = sim.createState(13);
  const c = s.crew[0];
  Object.assign(c, { floor: 5, x: 320, level: 5, xp: 290, hp: 140, stamina: 140 });
  for (let i = 0; i < 2; i++) {
    const inc = sim.addIncident(s, 'mess', 5, 320);
    c.item = { type: 'mop', uses: 1 };
    assert.equal(sim.applyItem(s, c, { inc: inc.id }), true);
  }
  assert.equal(c.level, 6);
  assert.equal(c.xp, 310);
  assert.equal(c.bonusXp, 10);
  assert.equal(c.hp, 150);
  assert.equal(c.stamina, 150);
  assert.equal(sim.deserialize(sim.serialize(s)).crew[0].level, 6);
});

test('post-cap XP carries across levels and repeatedly increases and restores both maxima', () => {
  const s = sim.createState(14);
  const c = s.crew[0];
  Object.assign(c, { floor: 5, x: 320, level: 5, xp: 299, hp: 100, stamina: 90 });
  const work = () => {
    const inc = sim.addIncident(s, 'mess', 5, 320);
    c.item = { type: 'mop', uses: 1 };
    assert.equal(sim.applyItem(s, c, { inc: inc.id }), true);
  };
  work();
  assert.equal(c.level, 6);
  assert.equal(c.bonusXp, 9);
  for (let i = 0; i < 8; i++) work();
  assert.equal(c.bonusXp, 89);
  assert.equal(c.bonusLevels, 0);
  c.hp = 80;
  c.stamina = 70;
  work();
  assert.equal(c.level, 6);
  assert.equal(c.bonusXp, 9);
  assert.equal(c.bonusLevels, 1);
  assert.equal(c.hp, 151);
  assert.equal(c.stamina, 151);
  assert.equal(s.events.filter((event) => event.text === 'LEVEL UP!' && event.crossover).length, 2);
  let restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.crew[0].bonusXp, 9);
  assert.equal(sim.crewMax(restored.crew[0]), 151);
  for (let i = 0; i < 9; i++) work();
  assert.equal(c.bonusLevels, 2);
  assert.equal(c.bonusXp, 9);
  assert.equal(c.hp, 152);
  assert.equal(c.stamina, 152);
  restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.crew[0].bonusLevels, 2);
});

test('older capped saves retain their health and start a fresh bonus bar', () => {
  const s = sim.createState(15);
  const c = s.crew[0];
  Object.assign(c, { level: 6, xp: 307, hp: 77, stamina: 65 });
  const old = JSON.parse(sim.serialize(s));
  delete old.crew[0].bonusXp;
  delete old.crew[0].bonusLevels;
  const restored = sim.deserialize(JSON.stringify(old));
  assert.equal(restored.crew[0].xp, 307);
  assert.equal(restored.crew[0].hp, 77);
  assert.equal(restored.crew[0].stamina, 65);
  assert.equal(restored.crew[0].bonusXp, 0);
  assert.equal(restored.crew[0].bonusLevels, 0);
  const invalid = JSON.parse(sim.serialize(restored));
  invalid.crew[0].bonusXp = sim.crewBonusXpRequired(restored.crew[0]);
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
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

test('continuous shadow damage cannot repeatedly award idle medic healing XP during a blackout', () => {
  const s = sim.createState(44);
  s.day = 5;
  s.blackout = 20;
  s.crew.forEach((c, i) => Object.assign(c, { floor: 10 + i, x: 100, state: 'idle', goal: null, task: null }));
  const medic = s.crew.find((c) => c.role === 'medic');
  const patient = s.crew.find((c) => c.role === 'janitor');
  Object.assign(medic, { floor: 5, x: 200, level: 6, xp: 3000, bonusLevels: 30, bonusXp: 0, hp: 155, stamina: 155 });
  Object.assign(patient, { floor: 5, x: 210, hp: 100 });
  const shadow = sim.addIncident(s, 'shadow', 5, 200, { home: 200, phase: 0 });
  advance(s, 2);
  const restored = sim.deserialize(sim.serialize(s));
  advance(s, 3);
  advance(restored, 3);
  assert.equal(medic.xp, 3010);
  assert.equal(medic.bonusLevels, 30);
  assert.equal(sim.serialize(restored), sim.serialize(s));
  s.incidents.splice(s.incidents.indexOf(shadow), 1);
  advance(s, 1);
  patient.hp -= 5;
  patient.hurt = 0.3;
  advance(s, 1);
  assert.equal(medic.xp, 3020, 'a later injury can still earn healing XP');
});

test('completed incident, healing, cleaning and maintenance tasks clear their status immediately', () => {
  const s = sim.createState(23);
  s.money = 10000;
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { floor: 5, x: 320 });
  const mess = sim.addIncident(s, 'mess', 5, 320);
  mess.progress = config.INCIDENTS.mess.work - 0.05;
  janitor.follow = mess.id;
  advance(s, 0.05);
  assert.ok(!s.incidents.includes(mess));
  assert.equal(janitor.task, null);
  assert.equal(janitor.follow, null);

  const e = s.elevators[0];
  Object.assign(e, { pos: 5, phase: 'idle', dirt: 0.01, riders: [] });
  janitor.x = sim.doorX(e.idx);
  advance(s, 0.05);
  assert.equal(e.dirt, 0);
  assert.equal(janitor.task, null);

  const tech = s.crew.find((c) => c.role === 'technician');
  Object.assign(tech, { floor: 6, x: sim.doorX(e.idx) });
  Object.assign(e, { pos: 6, phase: 'idle', dirt: 0 });
  config.PARTS.forEach((part) => { e.parts[part] = 100; });
  e.parts.cable = 99.8;
  advance(s, 0.05);
  assert.ok(e.parts.cable >= 99.9);
  assert.equal(tech.task, null);

  const medic = s.crew.find((c) => c.role === 'medic');
  const patient = s.crew[0];
  Object.assign(medic, { floor: 7, x: 320 });
  Object.assign(patient, { floor: 7, x: 320, hp: 99.9, hurt: 1 });
  advance(s, 0.05);
  assert.equal(patient.hp, sim.crewMax(patient));
  assert.equal(medic.task, null);

  const serious = sim.addIncident(s, 'injury', 7, 320, { severity: 'serious', victim: 'Patient' });
  serious.progress = config.INCIDENTS.injury.work - 0.05;
  medic.follow = serious.id;
  advance(s, 0.05);
  assert.equal(serious.stabilized, true);
  assert.equal(medic.task, null);
  assert.equal(medic.follow, null);
  advance(s, 0.05);
  assert.equal(medic.task, null);
});

test('resolved incidents clear assigned destination flags without interrupting unrelated work', () => {
  const s = sim.createState(24);
  const [manager, janitor, medic] = s.crew;
  Object.assign(manager, { floor: 5, x: 320, item: { type: 'mop', uses: 1 } });
  Object.assign(janitor, { floor: 2, x: 200 });
  const mess = sim.addIncident(s, 'mess', 5, 320);
  assert.equal(sim.commandCrew(s, janitor.id, 5, 320, { type: 'incident', id: mess.id }), true);
  assert.equal(sim.commandCrew(s, medic.id, 4, 200), true);
  assert.equal(sim.applyItem(s, manager, { inc: mess.id }), true);
  assert.equal(janitor.goal, null);
  assert.equal(janitor.state, 'idle');
  assert.equal(medic.goal.floor, 4);
});

test('elevator and healing assignments clear when another worker completes the job', () => {
  const s = sim.createState(26);
  s.money = 10000;
  const [manager, janitor, medic, tech] = s.crew;
  const e = s.elevators[0];
  const x = sim.doorX(e.idx);
  Object.assign(e, { pos: 5, phase: 'idle', dirt: 10, riders: [] });
  Object.assign(manager, { floor: 5, x, item: { type: 'mop', uses: 1 } });
  Object.assign(janitor, { floor: 2, x: 200 });
  assert.equal(sim.performAction(s, janitor.id, { floor: 5, x, intent: { type: 'clean', elev: e.id } }), true);
  assert.equal(e.oos, true);
  assert.equal(sim.applyItem(s, manager, { elev: e.id }), true);
  assert.equal(janitor.goal, null);
  assert.equal(e.oos, false);

  config.PARTS.forEach((part) => { e.parts[part] = 90; });
  Object.assign(manager, { item: { type: 'toolbox', uses: 1 } });
  Object.assign(tech, { floor: 2, x: 200 });
  assert.equal(sim.performAction(s, tech.id, { floor: 5, x, intent: { type: 'maint', elev: e.id } }), true);
  assert.equal(sim.applyItem(s, manager, { elev: e.id }), true);
  assert.equal(tech.goal, null);
  assert.equal(e.oos, false);

  Object.assign(janitor, { floor: 5, x: 320, hp: 80, hurt: 1 });
  Object.assign(manager, { floor: 5, x: 320, item: { type: 'medkit', uses: 1 } });
  Object.assign(medic, { floor: 2, x: 200 });
  assert.equal(sim.commandCrew(s, medic.id, 5, 320, { type: 'heal', crew: janitor.id }), true);
  assert.equal(sim.applyItem(s, manager, { crew: janitor.id }), true);
  assert.equal(medic.goal, null);
  assert.equal(medic.state, 'idle');
});

test('resolved destinations clear while riders and stair climbers finish their current transit safely', () => {
  let s = sim.createState(25);
  const [manager, janitor, medic] = s.crew;
  Object.assign(manager, { floor: 5, x: 320, item: { type: 'mop', uses: 1 } });
  const mess = sim.addIncident(s, 'mess', 5, 320);
  const lift = s.elevators.find((e) => e.service);
  Object.assign(lift, { pos: 2, phase: 'idle', stops: [3], riders: [medic.id] });
  Object.assign(medic, { floor: 2, state: 'riding', liftId: lift.id, liftTarget: 3,
    goal: { floor: 5, x: 320, intent: { type: 'incident', id: mess.id } } });
  Object.assign(janitor, { floor: 2, x: 8, state: 'stairs', stairsT: 1,
    goal: { floor: 5, x: 320, intent: { type: 'incident', id: mess.id } } });
  assert.equal(sim.applyItem(s, manager, { inc: mess.id }), true);
  assert.equal(medic.goal, null);
  assert.equal(medic.state, 'riding');
  assert.equal(janitor.floor, 2);
  assert.equal(janitor.goal.intent.type, 'finishTransit');
  assert.equal(janitor.goal.floor, 3);
  s = sim.deserialize(sim.serialize(s));
  const restoredJanitor = s.crew.find((c) => c.id === janitor.id);
  const restoredMedic = s.crew.find((c) => c.id === medic.id);
  advance(s, 6);
  assert.equal(restoredJanitor.floor, 3);
  assert.equal(restoredJanitor.goal, null);
  assert.equal(restoredJanitor.state, 'idle');
  assert.equal(restoredMedic.floor, 3);
  assert.equal(restoredMedic.state, 'idle');
});

test('loading clears stale completed task flags', () => {
  const s = sim.createState(27);
  const [manager, janitor, medic, tech] = s.crew;
  const lift = s.elevators[0];
  config.PARTS.forEach((part) => { lift.parts[part] = 100; });
  Object.assign(lift, { dirt: 0, soiled: null });
  sim.commandCrew(s, manager.id, 5, 200, { type: 'incident', id: 999 });
  manager.task = 999;
  sim.commandCrew(s, janitor.id, 5, 200, { type: 'clean', elev: lift.id });
  janitor.task = 'clean:' + lift.id;
  sim.commandCrew(s, medic.id, 5, 200, { type: 'heal', crew: janitor.id });
  tech.task = 'maint:' + lift.id;
  const restored = sim.deserialize(sim.serialize(s));
  for (const c of restored.crew) assert.equal(c.task, null);
  assert.equal(restored.crew[0].goal, null);
  assert.equal(restored.crew[1].goal, null);
  assert.equal(restored.crew[2].goal, null);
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
