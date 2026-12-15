const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
require('../js/render.js');
const { sim, config, render } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function setup(seed = 810) {
  const s = sim.createState(seed);
  s.day = 20;
  s.money = 100000;
  s.upgrades.cctv = true;
  s.upgrades.securityBooth = true;
  const guard = sim.hire(s, 'security').crew;
  guard.patrol = false;
  return { s, guard };
}

test('security hiring requires shift 3, CCTV and a purchased booth without spending on failed requests', () => {
  const s = sim.createState(810);
  s.money = 100000;
  const money = s.money;
  for (const day of [1, 2, 3]) {
    s.day = day;
    assert.equal(sim.hireAvailability(s, 'security').ok, false);
    assert.equal(sim.hire(s, 'security').ok, false);
    assert.equal(s.money, money);
  }
  assert.equal(sim.buyUpgrade(s, 'securityBooth').ok, false);
  assert.equal(sim.buyUpgrade(s, 'cctv').ok, true);
  s.day = 2;
  assert.equal(sim.buyUpgrade(s, 'securityBooth').ok, false);
  s.day = 3;
  assert.equal(sim.buyUpgrade(s, 'securityBooth').ok, true);
  assert.equal(sim.hireAvailability(s, 'security').ok, true);
  const before = s.money;
  const guard = sim.hire(s, 'security').crew;
  assert.equal(before - s.money, sim.price(s, config.HIRE_PRICE.security));
  assert.equal(guard.patrol, true);
  assert.equal(guard.level, 1);
  assert.equal(sim.crewLevelCap(guard), 4);
});

test('security hiring uses an 80/20 gender roll, matching names and deterministic saved RNG', () => {
  let men = 0;
  for (let seed = 0; seed < 500; seed++) {
    const s = sim.createState(seed);
    Object.assign(s, { day: 3, money: 100000, seed });
    Object.assign(s.upgrades, { cctv: true, securityBooth: true });
    const restored = sim.deserialize(sim.serialize(s));
    const expected = sim._rnd({ seed }) < 0.8 ? 'm' : 'f';
    const guard = sim.hire(s, 'security').crew;
    const savedGuard = sim.hire(restored, 'security').crew;
    assert.equal(guard.gender, expected);
    assert.equal(sim.genderOf(guard.name), expected);
    assert.deepEqual(savedGuard, guard);
    assert.equal(sim.deserialize(sim.serialize(s)).crew.at(-1).gender, expected);
    if (guard.gender === 'm') men++;
  }
  assert.ok(men > 375 && men < 425, 'independent hires should be approximately 80% male');
});

test('security gender rolls do not alter existing guards or non-security hiring when gendered names run out', () => {
  const { s, guard } = setup(840);
  guard.gender = 'f';
  s.usedNames = config.CREW_NAMES.slice();
  s.seed = 1;
  const second = sim.hire(s, 'security').crew;
  assert.equal(second.gender, 'm');
  assert.match(second.name, /^Worker #/);
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.crew.find((c) => c.id === guard.id).gender, 'f');
  const janitor = sim.hire(s, 'janitor').crew;
  assert.equal(janitor.gender, sim.genderOf(janitor.name));
});

test('guards move slowly, gain four levels of speed and power, and save at their level cap', () => {
  const { s, guard } = setup(811);
  const manager = s.crew[0];
  for (const c of [guard, manager]) {
    Object.assign(c, { floor: 5, x: 30 });
    sim.commandCrew(s, c.id, 5, 95);
  }
  advance(s, 1);
  const baseDistance = guard.x - 30;
  assert.ok(baseDistance < (manager.x - 30) / 2);
  Object.assign(guard, { xp: 130, level: 3, state: 'idle', goal: null, x: 320,
    item: { type: 'medkit', uses: 1 } });
  Object.assign(manager, { state: 'idle', goal: null, x: 320, hp: 80, hurt: 1 });
  assert.equal(sim.applyItem(s, guard, { crew: manager.id }), true);
  assert.equal(guard.level, 4);
  assert.equal(sim.securityPower(guard), 20);
  assert.equal(sim.crewMax(guard), 130);
  const xp = guard.xp;
  guard.item = { type: 'medkit', uses: 1 };
  manager.hp = 80;
  assert.equal(sim.applyItem(s, guard, { crew: manager.id }), true);
  assert.equal(guard.xp, xp + 10);
  assert.equal(guard.bonusXp, 15);
  guard.x = 30;
  sim.commandCrew(s, guard.id, 5, 95);
  advance(s, 1);
  assert.ok(Math.abs((guard.x - 30) / baseDistance - 1.6) < 1e-8);
  assert.equal(sim.deserialize(sim.serialize(s)).crew.at(-1).level, 4);
  const invalid = JSON.parse(sim.serialize(s));
  invalid.crew.at(-1).level = 5;
  invalid.crew.at(-1).xp = 210;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
});

test('security guards gain repeatable health and stamina bonuses after 60 XP at the cap', () => {
  const { s, guard } = setup(812);
  const manager = s.crew[0];
  Object.assign(guard, { floor: 5, x: 320, level: 4, xp: 185, bonusXp: 50, hp: 80, stamina: 70 });
  Object.assign(manager, { floor: 5, x: 320, hp: 80, hurt: 1 });
  guard.item = { type: 'medkit', uses: 1 };
  assert.equal(sim.applyItem(s, guard, { crew: manager.id }), true);
  assert.equal(guard.level, 4);
  assert.equal(guard.bonusXp, 0);
  assert.equal(guard.bonusLevels, 1);
  assert.equal(guard.hp, 131);
  assert.equal(guard.stamina, 131);
  assert.equal(sim.securityPower(guard), 20);
  assert.equal(sim.deserialize(sim.serialize(s)).crew.at(-1).bonusLevels, 1);
});

test('CCTV patrol works from guard level 1, avoids duplicate jobs and respects manual orders', () => {
  const { s, guard } = setup(812);
  const second = sim.hire(s, 'security').crew;
  assert.equal(sim.setCrewPatrol(s, guard.id, true).ok, true);
  const inc = sim.addIncident(s, 'scumbag', 22, 326);
  advance(s, 0.05);
  assert.equal(guard.goal.intent.id, inc.id);
  assert.notEqual(second.goal && second.goal.intent.id, inc.id);
  sim.commandCrew(s, guard.id, 5, 300);
  advance(s, 0.05);
  assert.equal(guard.goal.floor, 5);
  assert.equal(guard.goal.intent, null);
});

test('scumbag groups unlock at 2,000 SHP with shift-based sizes and marauders roll 30% per 1,333 SHP', () => {
  const s = sim.createState(813);
  assert.equal(sim.spawnRandomIncident(s, 'scumbag'), null);
  s.shp = 2000;
  for (const [day, min, max] of [[1, 1, 2], [10, 1, 2], [11, 1, 3], [14, 1, 3], [15, 2, 4], [30, 2, 4]]) {
    const sizes = new Set();
    for (let seed = 0; seed < 200; seed++) {
      const world = sim.createState(seed);
      Object.assign(world, { day, shp: 2000 });
      assert.ok(sim.spawnRandomIncident(world, 'scumbag'));
      sizes.add(world.incidents.filter((inc) => inc.type === 'scumbag').length);
      assert.equal(sim.spawnRandomIncident(world, 'scumbag'), null);
    }
    assert.equal(Math.min(...sizes), min, 'shift ' + day);
    assert.equal(Math.max(...sizes), max, 'shift ' + day);
  }
  assert.ok(sim.spawnRandomIncident(s, 'marauder'));
  assert.equal(sim.spawnRandomIncident(s, 'marauder'), null);
  let spawned = false;
  for (let seed = 0; seed < 50000 && !spawned; seed++) {
    const world = sim.createState(seed);
    world.shp = 2000;
    world.day = 2;
    sim.advance(world, 0.05, { noPeople: true });
    spawned = world.incidents.some((inc) => inc.type === 'scumbag');
  }
  assert.equal(spawned, true, 'scumbags must participate in normal incident spawning');
  let rolls = 0;
  let arrivals = 0;
  for (let seed = 0; seed < 400; seed++) {
    const world = sim.createState(seed);
    world.shp = 1332;
    world.streetVisitorMilestone = Math.floor(world.shp / 500);
    sim.advance(world, 0.05, { noPeople: true });
    assert.equal(world.marauderMilestone, 0);
    assert.ok(!world.incidents.some((inc) => inc.type === 'marauder'));
    world.shp = 1333;
    sim.advance(world, 0.05, { noPeople: true });
    assert.equal(world.marauderMilestone, 1);
    rolls++;
    if (world.incidents.some((inc) => inc.type === 'marauder')) arrivals++;
    world.incidents = world.incidents.filter((inc) => inc.type !== 'marauder');
    sim.advance(world, 0.05, { noPeople: true });
    assert.ok(!world.incidents.some((inc) => inc.type === 'marauder'), 'one roll per milestone');
    world.shp = 2666;
    sim.advance(world, 0.05, { noPeople: true });
    assert.equal(world.marauderMilestone, 2);
  }
  assert.ok(arrivals / rolls > 0.2 && arrivals / rolls < 0.4, 'arrival rate ' + arrivals / rolls);
});

test('scumbags visibly steal, reduce joy, leave recurring-SHP poo and start stage-one fires', () => {
  const s = sim.createState(814);
  s.day = 20;
  s.joyTotal = 1000;
  s.stats.joyDay = 500;
  const inc = sim.addIncident(s, 'scumbag', 4, 54, {
    targetFloor: 4, targetX: 54, mode: 'stealing', theftT: 2.95, messT: 34.95, fireT: 70,
  });
  const before = s.shp;
  advance(s, 0.1);
  assert.equal(inc.loot, 1);
  assert.equal(s.joyTotal, 980);
  assert.equal(s.stats.joyDay, 480);
  const poo = s.incidents.find((i) => i.type === 'mess' && i.foul);
  assert.ok(poo);
  assert.equal(inc.bodilyKind, 'poo');
  assert.ok(inc.bodilyT > 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const fire = s.incidents.find((i) => i.type === 'fire');
  assert.equal(fire.source, 'arson');
  assert.equal(fire.intensity, 1);
  assert.ok(s.shp > before);
  const shp = s.shp;
  advance(s, 10);
  assert.ok(s.shp >= shp + 3);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { floor: poo.floor, x: poo.x });
  poo.progress = config.INCIDENTS.mess.work - 0.01;
  advance(s, 0.05);
  assert.ok(!s.incidents.includes(poo));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('only guards can battle marauders, police cannot target them, and five minutes ends their visit', () => {
  const { s, guard } = setup(815);
  const marauder = sim.addIncident(s, 'marauder', 4, 54, { targetFloor: 4, targetX: 54, age: 299.8 });
  for (const c of s.crew) assert.equal(sim.canHelp(c, marauder), c === guard);
  assert.equal(sim.callService(s, 'police').ok, false);
  sim.commandCrew(s, guard.id, 4, 54, { type: 'incident', id: marauder.id });
  advance(s, 0.1);
  assert.ok(s.incidents.includes(marauder));
  advance(s, 0.1);
  assert.ok(!s.incidents.includes(marauder));
  assert.equal(guard.goal, null);
  assert.equal(guard.task, null);
  assert.equal(guard.xp, 0);
});

test('guard stamina battles can fail safely or succeed faster with experience and teamwork', () => {
  for (const level of [1, 4]) {
    const { s, guard } = setup(816);
    Object.assign(guard, { floor: 4, x: 54, level, xp: config.TUNING.crewXpThresholds[level - 1] });
    guard.hp = sim.crewMax(guard);
    guard.stamina = sim.crewMax(guard);
    const inc = sim.addIncident(s, 'marauder', 4, 54, { targetFloor: 4, targetX: 54 });
    guard.follow = inc.id;
    const hp = guard.hp;
    advance(s, level === 1 ? 10.1 : 5.1);
    assert.equal(guard.hp, hp);
    if (level === 1) {
      assert.ok(s.incidents.includes(inc));
      assert.ok(inc.stamina > 0 && inc.stamina < 100);
      assert.equal(guard.exhausted, true);
      assert.equal(guard.goal.intent.type, 'sleep');
      assert.equal(guard.follow, null);
      assert.equal(guard.task, null);
      assert.ok(s.events.some((event) => event.text && event.text.includes('ran out of stamina')));
    } else {
      assert.equal(inc.detained, true);
      assert.equal(guard.goal, null);
      assert.equal(guard.follow, null);
      assert.ok(guard.stamina > 0);
    }
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
  const { s, guard } = setup(817);
  const second = sim.hire(s, 'security').crew;
  Object.assign(guard, { floor: 4, x: 54 });
  Object.assign(second, { floor: 4, x: 54, patrol: false });
  const inc = sim.addIncident(s, 'marauder', 4, 54, { targetFloor: 4, targetX: 54 });
  advance(s, 6.3);
  assert.equal(inc.detained, true);
  assert.equal(guard.xp, 10);
  assert.equal(second.xp, 10);
  assert.ok(guard.stamina > 0 && second.stamina > 0);
});

test('security and Daniel battles visibly animate while fighters are in contact', () => {
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    for (const type of ['marauder', 'daniel', 'scumbag']) {
      const { s, guard } = setup(850);
      Object.assign(guard, { floor: 4, x: 200, state: 'idle' });
      const inc = sim.addIncident(s, type, 4, 205, { targetFloor: 4, targetX: 205 });
      advance(s, 0.1);
      assert.ok(sim.battleWorkers(s, inc).includes(guard));
      const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
      const before = sim.serialize(s);
      const y = render.feetY(4);
      const snapshot = (time) => {
        rectangles.length = 0;
        renderer.draw(s, time, 0);
        return rectangles.filter((r) => r.x >= 190 && r.x <= 220 && r.y >= y - 18 && r.y <= y);
      };
      const first = snapshot(0);
      const second = snapshot(0.13);
      assert.ok(first.some((r) => r.color === '#ffb357'), type + ' shows an impact');
      assert.notDeepEqual(first, second, type + ' shows animated action');
      assert.equal(sim.serialize(s), before);
      guard.x = 100;
      assert.equal(sim.battleWorkers(s, inc).length, 0);
      assert.ok(!snapshot(0).some((r) => r.color === '#ffb357'), 'effect ends after separation');
    }
  } finally {
    globalThis.document = previous;
  }
});

test('brief scuffle effects animate and disappear without changing simulation state', () => {
  const previous = globalThis.document;
  const rectangles = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const s = sim.createState(851);
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const before = sim.serialize(s);
    renderer.addScuffle({ floor: 4, x: 200 });
    renderer.draw(s, 0, 0);
    assert.ok(rectangles.some((r) => r.color === '#ffb357' && r.x >= 190 && r.x <= 210));
    rectangles.length = 0;
    renderer.draw(s, 1.3, 1.3);
    assert.equal(renderer.view.scuffles.length, 0);
    assert.ok(!rectangles.some((r) => r.color === '#ffb357' && r.x >= 190 && r.x <= 210));
    assert.equal(sim.serialize(s), before);
  } finally {
    globalThis.document = previous;
  }
});

test('guards remove ordinary bad guys with stamina instead of the manager HP penalty', () => {
  for (const type of ['intruder', 'robber', 'bum', 'disruptor', 'scumbag']) {
    const { s, guard } = setup(818);
    Object.assign(guard, { floor: 4, x: 54 });
    const inc = type === 'scumbag' ? sim.addIncident(s, type, 4, 54, { targetFloor: 4, targetX: 54 }) : sim.spawnRandomIncident(s, type);
    Object.assign(inc, { floor: 4, x: 54 });
    assert.equal(sim.canHelp(guard, inc), true);
    guard.follow = inc.id;
    advance(s, type === 'disruptor' ? 6.1 : 4.1);
    assert.equal(inc.detained, true, type);
    assert.equal(guard.hp, 100);
    assert.ok(guard.stamina < 100);
    assert.equal(guard.xp, 10);
    assert.equal(guard.follow, null);
    assert.equal(guard.task, null);
  }
});

test('guards fear ghosts and remain subject to trapped-cabin stamina and health loss', () => {
  const { s, guard } = setup(819);
  Object.assign(guard, { floor: 5, x: 320 });
  const ghost = sim.addIncident(s, 'ghost', 5, 320);
  Object.assign(ghost, { floor: 5, basement: undefined, hidden: false });
  advance(s, 0.05);
  assert.ok(guard.terrified > 0);
  const thug = sim.addIncident(s, 'scumbag', 5, 320);
  assert.equal(sim.canHelp(guard, thug), false);
  s.incidents = [];
  const lift = s.elevators.find((e) => e.service);
  Object.assign(lift, { pos: 5.5, phase: 'idle', riders: [guard.id] });
  Object.assign(guard, { state: 'riding', liftId: lift.id, liftTarget: 6, goal: null });
  sim.breakdown(s, lift, 5.5);
  const hp = guard.hp;
  const stamina = guard.stamina;
  advance(s, 1);
  assert.ok(guard.hp < hp);
  assert.ok(guard.stamina < stamina);
  assert.ok(s.incidents.some((inc) => inc.type === 'trapped'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('new NPC movement and active stamina battles resume deterministically and reject malformed saves', () => {
  const { s, guard } = setup(820);
  Object.assign(guard, { floor: 4, x: 54, level: 2, xp: 30 });
  sim.addIncident(s, 'marauder', 4, 54, { targetFloor: 4, targetX: 54 });
  sim.spawnRandomIncident(s, 'scumbag');
  advance(s, 1);
  const saved = sim.serialize(s);
  const restored = sim.deserialize(saved);
  advance(s, 2);
  advance(restored, 2);
  assert.equal(sim.serialize(restored), sim.serialize(s));
  for (const [key, value] of [['mode', 'teleport'], ['stamina', -1], ['loot', 1.5], ['targetFloor', 99]]) {
    const invalid = JSON.parse(saved);
    invalid.incidents.find((i) => i.type === 'marauder')[key] = value;
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)), key);
  }
});

test('security donut cravings slow movement, persist and clear with a guard-only purchased donut', () => {
  const { s, guard } = setup(821);
  Object.assign(guard, { floor: 5, x: 30, stamina: 20, donutT: 89.9 });
  const money = s.money;
  advance(s, 0.2);
  assert.equal(guard.donutT, config.TUNING.donutCravingSeconds);
  assert.equal(s.money, money);
  assert.equal(s.events.filter((event) => event.text && event.text.includes('is craving donuts')).length, 1);
  sim.commandCrew(s, guard.id, 5, 95);
  advance(s, 1);
  assert.ok(Math.abs(guard.x - 30 - config.TUNING.walkSpeed * 1.2 * 0.4 * 0.8) < 1e-8);
  assert.equal(sim.deserialize(sim.serialize(s)).crew.at(-1).donutT, 90);
  Object.assign(guard, { floor: 0, x: config.DISPENSER_X, state: 'idle', goal: null });
  const manager = s.crew[0];
  manager.x = config.DISPENSER_X;
  assert.equal(sim.buyItem(s, manager.id, 0, 'donut').ok, false);
  assert.equal(s.money, money);
  assert.equal(sim.buyItem(s, guard.id, 0, 'donut').ok, true);
  const before = guard.stamina;
  const eat = sim.crewActions(s, guard.id, 0, guard.x).find((action) => action.eat);
  assert.ok(eat);
  assert.equal(sim.performAction(s, guard.id, eat), true);
  assert.equal(guard.stamina, before + config.TUNING.donutStamina);
  assert.equal(guard.donutT, 0);
  assert.equal(guard.item, null);
});

test('donut timers pause off duty and old saves gain donut stock without accepting invalid craving timers', () => {
  const { s, guard } = setup(822);
  Object.assign(guard, { floor: 1, x: config.STAFF_HIDEOUT_X, state: 'hidden', donutT: 80 });
  advance(s, 3);
  assert.equal(guard.donutT, 80);
  const legacy = JSON.parse(sim.serialize(s));
  legacy.crew.forEach((c) => { delete c.donutT; });
  legacy.dispensers.forEach((d) => { delete d.stock.donut; });
  const restored = sim.deserialize(JSON.stringify(legacy));
  assert.ok(restored.crew.every((c) => c.donutT === 0));
  assert.ok(restored.dispensers.every((d) => d.stock.donut === config.ITEMS.donut.stock));
  for (const value of [-1, 91, 'hungry']) {
    legacy.crew.at(-1).donutT = value;
    assert.throws(() => sim.deserialize(JSON.stringify(legacy)));
  }
});

const officeBullies = (s) => s.incidents.filter((inc) => ['blobfish', 'dick'].includes(inc.type));

test('Blobfish and Dick visit on even shifts at their scheduled time, even at the incident cap', () => {
  const s = sim.createState(823);
  s.day = 2;
  s.bullySchedule = { day: 2, arrival: 60, departure: 600, visitors: ['blobfish', 'dick'], arrived: false };
  s.porkArrivalDay = 1;
  s.holidayRollDay = s.day;
  for (let i = 0; i < config.TUNING.maxIncidentsBase + 2; i++) sim.addIncident(s, 'mess', 4, 54);
  const existing = s.incidents.length;
  s.minutes = 59.8;
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(officeBullies(s).length, 0);
  advance(s, 0.05);
  assert.equal(officeBullies(s).length, 0, 'noIncidents suppresses scheduled arrivals');
  sim.advance(s, 0.05, { noPeople: true });
  assert.deepEqual(officeBullies(s).map((inc) => inc.type), ['blobfish', 'dick']);
  assert.equal(s.incidents.length, existing + 2);
  assert.ok(officeBullies(s).every((inc) => inc.hp === 35 && inc.departureMinute === 600));
  assert.equal(s.harassersSpawned, true);
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(officeBullies(s).length, 2);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('even-shift visitor schedules include solo and paired visits and survive save/load', () => {
  const combinations = new Set();
  for (let seed = 1; seed <= 30; seed++) {
    const s = sim.createState(seed);
    s.day = 2;
    s.holidayRollDay = 2;
    s.porkArrivalDay = 2;
    sim.step(s, 0, { noPeople: true });
    const visit = s.bullySchedule;
    combinations.add(visit.visitors.join(','));
    assert.ok(visit.arrival >= 0 && visit.arrival <= 180);
    assert.ok(visit.departure >= 480 && visit.departure <= 780);
    const restored = sim.deserialize(sim.serialize(s));
    assert.deepEqual(restored.bullySchedule, visit);
    s.minutes = Math.max(0, visit.arrival - 0.1);
    sim.step(s, 0.05, { noPeople: true });
    assert.deepEqual(officeBullies(s).map((inc) => inc.type), visit.visitors);
    assert.ok(officeBullies(s).every((inc) => inc.hp === 35));
  }
  assert.deepEqual(combinations, new Set(['blobfish', 'dick', 'blobfish,dick']));
  const odd = sim.createState(1);
  sim.step(odd, 0, { noPeople: true });
  assert.equal(odd.bullySchedule, null);
});

test('both office bullies harass nearby human tenants, reducing mood and patience without injury', () => {
  const s = sim.createState(824);
  s.shp = 1000;
  const p = sim.spawnPerson(s, 5, 0, 'regular');
  const x = config.LOUNGES.find((spot) => spot.floor === 5).seats[0];
  Object.assign(p, { x, state: 'chatting', seat: { floor: 5, x }, socialRemaining: 16, chatted: true, mood: 90 });
  for (const type of ['blobfish', 'dick']) sim.addIncident(s, type, 5, x, { harassT: 4.9 });
  s.seed = 2;
  advance(s, 0.05);
  assert.equal(p.mood, 90);
  const starts = s.events.filter((event) => event.text && event.text.includes(' started harassing '));
  assert.equal(starts.length, 2);
  for (const type of ['blobfish', 'dick']) {
    assert.ok(starts.some((event) => event.text === config.INCIDENTS[type].name + ' started harassing ' + p.name + '.' &&
      event.floor === 5 && event.x === x));
  }
  advance(s, 0.05);
  assert.equal(p.mood, 60);
  assert.equal(p.patience, 84);
  assert.equal(s.shp, 1006);
  assert.equal(p.state, 'chatting');
  assert.equal(s.incidents.some((inc) => inc.type === 'injury'), false);
  assert.ok(officeBullies(s).every((inc) => inc.mode === 'harassing' && inc.harassed === 1));
  assert.equal(s.events.filter((event) => event.text && event.text.includes(' started harassing ')).length, 2);
  assert.equal(s.events.filter((event) => event.text && event.text.includes(' harassed ' + p.name + ': -15 mood.')).length, 2);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('harassment faces the victim, logs each new interaction once and stops when security intervenes', () => {
  const { s, guard } = setup(840);
  s.shp = 1000;
  const p = sim.spawnPerson(s, 5, 0, 'regular');
  const x = config.LOUNGES.find((spot) => spot.floor === 5).seats[0];
  Object.assign(p, { x, state: 'chatting', seat: { floor: 5, x }, socialRemaining: 16, chatted: true });
  const inc = sim.addIncident(s, 'dick', 5, x + 12);
  advance(s, 0.05);
  assert.equal(inc.face, -1);
  assert.equal(inc.mode, 'harassing');
  const countStarts = () => s.events.filter((event) => event.text?.includes(' started harassing ')).length;
  assert.equal(countStarts(), 1);
  advance(s, 0.5);
  assert.equal(countStarts(), 1);
  p.state = 'riding';
  advance(s, 0.05);
  assert.equal(inc.mode, 'roaming');
  p.state = 'chatting';
  advance(s, 0.05);
  assert.equal(countStarts(), 2);
  Object.assign(guard, { floor: 5, x: inc.x });
  sim.commandCrew(s, guard.id, 5, inc.x, { type: 'incident', id: inc.id });
  advance(s, 0.05);
  assert.equal(inc.mode, 'roaming');
  assert.equal(inc.harassT, 0);
  assert.equal(countStarts(), 2);
});

test('Blobfish and Dick split up after roaming together and target tenants on different floors', () => {
  const s = sim.createState(841);
  s.shp = 1000;
  const tenants = [5, 8].map((floor) => {
    const p = sim.spawnPerson(s, floor, 0, 'regular');
    const x = config.LOUNGES.find((spot) => spot.floor === floor).seats[0];
    Object.assign(p, { x, state: 'chatting', seat: { floor, x }, socialRemaining: 16, chatted: true });
    return p;
  });
  const [blob, dick] = ['blobfish', 'dick'].map((type) => sim.addIncident(s, type, 6, 300,
    { togetherT: config.TUNING.harasserSpreadSeconds - 0.1 }));
  assert.equal(blob.spread, false);
  advance(s, 0.2);
  assert.ok(blob.spread && dick.spread);
  assert.equal(s.events.filter((event) => event.text === 'Blobfish and Dick split up to harass different floors.').length, 1);
  assert.notEqual(blob.target, dick.target);
  assert.deepEqual([blob, dick].map((inc) => s.people.find((p) => p.id === inc.target).floor).sort(), [5, 8]);
  assert.ok(tenants.every((p) => [blob.target, dick.target].includes(p.id)));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const legacy = JSON.parse(sim.serialize(s));
  legacy.incidents.forEach((inc) => { delete inc.togetherT; delete inc.spread; });
  assert.doesNotThrow(() => sim.deserialize(JSON.stringify(legacy)));
});

test('harassment sometimes causes vomiting, reuses nearby puddles and lets janitors clean them', () => {
  for (const type of ['blobfish', 'dick']) for (const [seed, vomits] of [[7, true], [2, false]]) {
    const s = sim.createState(832);
    s.shp = 1000;
    s.poisoningMilestone = 2;
    const x = config.LOUNGES.find((spot) => spot.floor === 5).seats[0];
    const p = sim.spawnPerson(s, 5, 0, 'regular');
    Object.assign(p, { x, state: 'chatting', seat: { floor: 5, x }, socialRemaining: 16, chatted: true });
    const inc = sim.addIncident(s, type, 5, x, { harassT: 4.95 });
    s.seed = seed;
    const restored = sim.deserialize(sim.serialize(s));
    advance(s, 0.05);
    advance(restored, 0.05);
    assert.equal(sim.serialize(restored), sim.serialize(s));
    const puddle = s.incidents.find((i) => i.type === 'mess' && i.kind === 'vomit');
    assert.equal(!!puddle, vomits, type + ' seed ' + seed);
    assert.equal(p.vomitT, vomits ? config.TUNING.vomitAnimationSeconds : undefined);
    if (!vomits) continue;
    assert.equal(puddle.foul, true);
    assert.equal(puddle.floor, p.floor);
    assert.equal(puddle.x, p.x);
    assert.ok(s.events.some((event) => event.text && event.text.includes(p.name + ' vomited')));
    inc.harassT = 4.95;
    s.seed = seed;
    advance(s, 0.05);
    assert.equal(s.incidents.filter((i) => i.type === 'mess' && i.kind === 'vomit').length, 1);
    const janitor = s.crew.find((c) => c.role === 'janitor');
    Object.assign(janitor, { floor: p.floor, x: p.x, follow: puddle.id });
    puddle.progress = config.INCIDENTS.mess.work - 0.01;
    advance(s, 0.05);
    assert.ok(!s.incidents.includes(puddle));
    assert.equal(janitor.task, null);
    assert.equal(janitor.follow, null);
    assert.equal(janitor.xp, 10);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('office bullies do not harass pets or tenants protected inside elevators, injured or frozen', () => {
  for (const condition of ['dog', 'chicken', 'riding', 'trapped', 'injured', 'frozen']) {
    const s = sim.createState(825);
    s.shp = 1000;
    const p = sim.spawnPerson(s, 5, 0, ['dog', 'chicken'].includes(condition) ? condition : 'regular');
    Object.assign(p, { x: 314, tx: 314 });
    if (['riding', 'trapped', 'injured'].includes(condition)) p.state = condition;
    if (condition === 'frozen') {
      s.day = 16;
      p.frozenBy = sim.addIncident(s, 'ghost', 5, 314).id;
    }
    const inc = sim.addIncident(s, 'blobfish', 5, 314, { harassT: 4.95 });
    const mood = p.mood;
    const shp = s.shp;
    advance(s, 0.05);
    assert.equal(p.mood, mood, condition);
    assert.equal(s.shp, shp, condition);
    assert.equal(inc.harassed, 0, condition);
    assert.equal(inc.target, null, condition);
  }
});

test('office bullies roam between floors and resume their pursuit deterministically after loading', () => {
  const s = sim.createState(826);
  s.shp = 1000;
  const p = sim.spawnPerson(s, 5, 0, 'regular');
  const x = config.LOUNGES.find((spot) => spot.floor === 5).seats[0];
  Object.assign(p, { x, state: 'chatting', seat: { floor: 5, x }, socialRemaining: 16, chatted: true });
  for (const type of ['blobfish', 'dick']) sim.addIncident(s, type, 4, sim.STAIRS_CX, {
    targetFloor: 5, targetX: sim.STAIRS_CX, mode: 'stairs', stairsT: 1,
  });
  const restored = sim.deserialize(sim.serialize(s));
  advance(s, 5);
  advance(restored, 5);
  assert.equal(sim.serialize(restored), sim.serialize(s));
  assert.ok(officeBullies(s).every((inc) => inc.floor === 5 && inc.x > sim.STAIRS_CX && inc.target === p.id));
});

test('office bullies board elevators for their routines and resume after saving mid-journey', () => {
  for (const type of ['blobfish', 'dick']) {
    const s = sim.createState(932);
    s.shp = 1000;
    s.poisoningMilestone = 2;
    s.danielMilestone = 1;
    s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
    const inc = sim.addIncident(s, type, 0, 40, { routine: 'canteen' });
    for (let n = 0; n < 800 && inc.lift?.phase !== 'riding'; n++) advance(s, 0.1);
    assert.equal(inc.lift?.phase, 'riding', type);
    const cab = s.elevators.find((e) => e.id === inc.lift.id);
    assert.ok(cab.riders.includes(inc.id));
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, 8);
    advance(loaded, 8);
    assert.equal(sim.serialize(s), sim.serialize(loaded));
    for (let n = 0; n < 1000 && inc.routine !== 'eating'; n++) advance(s, 0.1);
    assert.equal(inc.routine, 'eating');
    assert.equal(inc.floor, config.CANTEEN.floor);
    assert.ok(!s.elevators.some((e) => e.riders.includes(inc.id)));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('bullies harass shared cab passengers and can pee without overwriting existing mess', () => {
  const rate = config.TUNING.harasserCabPeeRate;
  config.TUNING.harasserCabPeeRate = 100;
  try {
    for (const soiled of [null, 'poo']) {
      const s = sim.createState(933);
      s.shp = 1000;
      s.poisoningMilestone = 2;
      s.danielMilestone = 1;
      s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
      const e = s.elevators.find((cab) => !cab.service && cab.floors.includes(5));
      const p = sim.spawnPerson(s, 0, 5, 'regular');
      Object.assign(p, { state: 'riding', floor: 0, x: sim.doorX(e.idx), elev: e.id, leg: 5 });
      const inc = sim.addIncident(s, 'dick', 0, sim.doorX(e.idx),
        { routine: 'done', harassT: 4.95, mode: 'harassing', target: p.id });
      inc.lift = { id: e.id, leg: 5, phase: 'riding', wait: 0 };
      Object.assign(e, { pos: 0, phase: 'idle', stops: [5], riders: [inc.id, p.id], soiled });
      const mood = p.mood;
      advance(s, 0.05);
      assert.equal(p.mood, mood - 15);
      assert.equal(inc.harassed, 1);
      assert.equal(e.soiled, soiled || 'pee');
      if (!soiled) {
        assert.equal(inc.bodilyKind, 'pee');
        assert.ok(e.dirt >= 30);
      }
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
  } finally {
    config.TUNING.harasserCabPeeRate = rate;
  }
});

test('a bully riding an out-of-service cab still exits, and visit expiry removes the rider', () => {
  for (const expiry of [false, true]) {
    const s = sim.createState(934);
    s.shp = 1000;
    s.poisoningMilestone = 2;
    s.danielMilestone = 1;
    s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
    const inc = sim.addIncident(s, 'blobfish', 0, 40, { routine: 'canteen' });
    for (let n = 0; n < 800 && inc.lift?.phase !== 'riding'; n++) advance(s, 0.1);
    assert.equal(inc.lift?.phase, 'riding');
    const cab = s.elevators.find((e) => e.id === inc.lift.id);
    if (expiry) inc.age = config.TUNING.harasserVisitSeconds - 0.1;
    else assert.equal(sim.setOutOfService(s, cab.idx, true), true);
    for (let n = 0; n < 600 && cab.riders.includes(inc.id); n++) advance(s, 0.1);
    assert.ok(!cab.riders.includes(inc.id));
    assert.equal(s.incidents.includes(inc), !expiry);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('rescuers evacuate a bully from a broken elevator without corrupting the visit', () => {
  const s = sim.createState(935);
  s.shp = 1000;
  s.money = 100000;
  s.poisoningMilestone = 2;
  s.danielMilestone = 1;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  const inc = sim.addIncident(s, 'dick', 0, 40, { routine: 'canteen' });
  for (let n = 0; n < 800 && inc.lift?.phase !== 'riding'; n++) advance(s, 0.1);
  assert.equal(inc.lift?.phase, 'riding');
  const e = s.elevators.find((cab) => cab.id === inc.lift.id);
  sim.breakdown(s, e, 0.4);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.equal(sim.callService(s, 'rescue').ok, true);
  for (let n = 0; n < 1200 && e.riders.includes(inc.id); n++) advance(s, 0.1);
  assert.ok(!e.riders.includes(inc.id));
  assert.ok(s.incidents.includes(inc));
  assert.equal(inc.lift, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Blobfish and Dick walk to eat, share WC capacity, and return to roaming once each', () => {
  const s = sim.createState(844);
  s.shp = 1000;
  s.poisoningMilestone = 2;
  s.danielMilestone = 1;
  for (const c of s.crew) Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X });
  const pair = ['blobfish', 'dick'].map((type) => sim.addIncident(s, type, 0, 30, { departureMinute: 780 }));
  const phases = pair.map(() => new Set());
  for (let second = 0; second < 220 && pair.some((inc) => inc.routine !== 'done'); second++) {
    advance(s, 1);
    pair.forEach((inc, i) => phases[i].add(inc.routine));
    for (const wc of config.TOILETS) assert.ok(sim.toiletOccupancy(s, wc.floor) <= config.WC.capacity);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)), 'save during second ' + second);
  }
  for (let i = 0; i < pair.length; i++) {
    assert.equal(pair[i].routine, 'done');
    assert.ok(phases[i].has('eating'));
    assert.ok(phases[i].has('using'));
    const name = config.INCIDENTS[pair[i].type].name;
    assert.equal(s.events.filter((event) => event.text === name + ' finished their WC visit.').length, 1);
  }
});

test('police interrupt a bully using the WC and escort them without corrupting saves', () => {
  const s = sim.createState(844);
  s.shp = 1000;
  s.poisoningMilestone = 2;
  s.danielMilestone = 1;
  const wc = config.TOILETS.find((spot) => spot.floor === 4);
  const inc = sim.addIncident(s, 'dick', wc.floor, wc.x,
    { routine: 'using', routineT: 10, wcFloor: wc.floor });
  assert.equal(sim.toiletOccupancy(s, wc.floor), 1);
  assert.equal(sim.callService(s, 'police').ok, true);
  const police = s.responders[0];
  Object.assign(police, { phase: 'work', floor: wc.floor, x: wc.x, state: 'idle' });
  advance(s, config.TUNING.policeCatchSeconds + 0.1);
  assert.equal(police.phase, 'escort');
  assert.equal(sim.toiletOccupancy(s, wc.floor), 0);
  for (let second = 0; second < 20 && s.incidents.includes(inc); second++) {
    advance(s, 1);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('scheduled visits expire at their departure time, clear staff flags and do not repeat that shift', () => {
  const s = sim.createState(827);
  s.day = 2;
  s.bullySchedule = { day: 2, arrival: 0, departure: 600, visitors: ['blobfish', 'dick'], arrived: false };
  sim.advance(s, 0.05, { noPeople: true });
  const pair = officeBullies(s);
  const manager = s.crew[0];
  const janitor = s.crew.find((c) => c.role === 'janitor');
  sim.commandCrew(s, manager.id, 0, 340, { type: 'incident', id: pair[0].id });
  janitor.follow = pair[1].id;
  s.minutes = 599.8;
  advance(s, 0.05);
  assert.equal(officeBullies(s).length, 2);
  advance(s, 0.05);
  assert.equal(officeBullies(s).length, 0);
  assert.equal(manager.goal, null);
  assert.equal(manager.task, null);
  assert.equal(janitor.follow, null);
  const restored = sim.deserialize(sim.serialize(s));
  sim.nextDay(restored);
  sim.advance(restored, 0.05, { noPeople: true });
  assert.equal(officeBullies(restored).length, 0);
});

test('office bully visits pause between shifts and preserve their remaining time across saves', () => {
  const s = sim.createState(828);
  s.shp = 1000;
  sim.advance(s, 0.05, { noPeople: true });
  s.minutes = config.TUNING.shiftMinutes - 0.3;
  advance(s, 0.1);
  assert.equal(s.dayEnded, true);
  const saved = sim.serialize(s);
  advance(s, 20);
  assert.equal(sim.serialize(s), saved);
  const restored = sim.deserialize(saved);
  sim.nextDay(s);
  sim.nextDay(restored);
  advance(s, 1);
  advance(restored, 1);
  assert.equal(sim.serialize(restored), sim.serialize(s));
  assert.ok(officeBullies(s).every((inc) => Math.abs(inc.age - 1.1) < 1e-7));
});

test('security and police can escort either office bully out before the three-minute timeout', () => {
  for (const type of ['blobfish', 'dick']) {
    const { s, guard } = setup(829);
    s.shp = 1000;
    Object.assign(guard, { floor: 5, x: 314 });
    const inc = sim.addIncident(s, type, 5, 314);
    assert.equal(sim.canHelp(guard, inc), true);
    sim.commandCrew(s, guard.id, 5, 314, { type: 'incident', id: inc.id });
    guard.follow = inc.id;
    advance(s, 5.1);
    assert.equal(inc.detained, true, type);
    assert.equal(guard.xp, 10);
    assert.equal(guard.goal, null);
    assert.equal(guard.task, null);
    assert.equal(guard.follow, null);
    assert.ok(guard.stamina < 100);

    const world = sim.createState(830);
    world.money = 1000;
    world.shp = 1000;
    const target = sim.addIncident(world, type, 0, sim.STAIRS_CX);
    assert.equal(sim.callService(world, 'police').ok, true);
    Object.assign(world.responders[0], { phase: 'work', floor: target.floor, x: target.x });
    advance(world, 175);
    assert.ok(!world.incidents.includes(target), type + ' police escort');
    assert.ok(target.age < 180);
  }
});

test('legacy bully saves migrate and malformed NPC saves are rejected', () => {
  const s = sim.createState(831);
  s.shp = 1500;
  sim.addIncident(s, 'blobfish', 0, 30);
  const legacy = JSON.parse(sim.serialize(s));
  delete legacy.harassersSpawned;
  delete legacy.bullySchedule;
  delete officeBullies(legacy)[0].hp;
  const restored = sim.deserialize(JSON.stringify(legacy));
  assert.equal(officeBullies(restored)[0].hp, 35);
  const saved = sim.serialize(restored);
  for (const [key, value] of [['mode', 'teleport'], ['harassT', -1], ['harassT', 5], ['harassed', 0.5],
    ['stairsT', 3], ['targetFloor', 99], ['target', 'tenant'], ['age', 180]]) {
    const invalid = JSON.parse(saved);
    officeBullies(invalid)[0][key] = value;
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)), key);
  }
  for (const value of ['yes', false]) {
    const invalid = JSON.parse(saved);
    invalid.harassersSpawned = value;
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  }
});
