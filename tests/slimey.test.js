const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
require('../js/render.js');
const { sim, config, locale } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };
const tick = (s, dt) => sim.advance(s, dt, quiet);

function setup() {
  const s = sim.createState(721);
  s.day = 7;
  s.money = 100000;
  s.valeUnlocked = true;
  s.slimeyTriggered = true;
  s.holidayRollDay = 7;
  s.porkArrivalDay = 7;
  s.crew.forEach((c) => Object.assign(c, { floor: 0, x: 50, state: 'idle', goal: null }));
  const boss = sim.addIncident(s, 'slimey', 4, 200, { mode: 'inspecting', targetX: 340, laserT: 10 });
  return { s, boss, manager: s.crew[0] };
}

function patrol(s, boss) {
  s.upgrades.starPatrol = true;
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  s.invasion.patrol.phase = 'hunt';
  s.invasion.patrol.members.forEach((m) => Object.assign(m, {
    floor: boss.floor, x: boss.x - 20, autoAttack: false, order: null,
  }));
  return s.invasion.patrol.members[0];
}

test('Slimey arrives exactly halfway through shift seven, once, with 1000 HP', () => {
  const s = sim.createState(722);
  s.day = 7;
  s.holidayRollDay = s.porkArrivalDay = 7;
  s.minutes = config.TUNING.shiftMinutes / 2 - 0.2;
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(s.incidents.some((i) => i.type === 'slimey'), false);
  sim.advance(s, 0.05, { noPeople: true });
  const boss = s.incidents.find((i) => i.type === 'slimey');
  assert.equal(boss.hp, 1000);
  assert.equal(boss.floor, config.FLOORS - 1);
  assert.equal(boss.mode, 'landing');
  tick(s, 4);
  assert.equal(boss.mode, 'inspecting');
  assert.equal(s.incidents.filter((i) => i.type === 'slimey').length, 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('every seventh shift spawns the requested Slimey tiers and groups only once', () => {
  for (const [day, expected] of [[7, [1]], [14, [2]], [21, [3]], [28, [4, 4]], [35, [4, 4, 2]]]) {
    const s = sim.createState(730 + day);
    s.day = day;
    s.slimeyLastDay = day - 7;
    s.minutes = config.TUNING.shiftMinutes / 2;
    s.holidayRollDay = s.porkArrivalDay = day;
    sim.step(s, 0, { noPeople: true });
    const bosses = s.incidents.filter((i) => i.type === 'slimey');
    assert.deepEqual(bosses.map((boss) => boss.tier), expected);
    assert.deepEqual(bosses.map((boss) => boss.hp),
      expected.map((tier) => Math.round(1000 * 1.07 ** (tier - 1))));
    assert.equal(new Set(bosses.map((boss) => boss.landingX)).size, expected.length);
    sim.step(s, 0, { noPeople: true });
    assert.equal(s.incidents.filter((i) => i.type === 'slimey').length, expected.length);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('red Slimey throws two independently returnable grenades only below 30 percent', () => {
  const s = sim.createState(751);
  s.day = 21;
  s.slimeyLastDay = 14;
  s.minutes = config.TUNING.shiftMinutes / 2;
  s.money = 100000;
  s.holidayRollDay = s.porkArrivalDay = 21;
  sim.step(s, 0, { noPeople: true });
  const boss = s.incidents.find((i) => i.type === 'slimey');
  Object.assign(boss, { floor: 4, x: 200, mode: 'eating', hp: Math.round(1000 * 1.07 ** 2) * 0.3,
    laserT: 100, grenadeT: 0 });
  const member = patrol(s, boss);
  sim.step(s, 0, quiet);
  assert.equal(s.slimeyGrenades.length, 1);
  s.slimeyGrenades.length = 0;
  boss.grenadeT = 0;
  boss.hp -= 0.1;
  sim.step(s, 0, quiet);
  assert.equal(s.slimeyGrenades.length, 2);
  assert.ok(s.slimeyGrenades.every((g) => g.bossId === boss.id));
  assert.ok(s.slimeyGrenades.every((g) => g.damage === 30 * 1.07 ** 2));
  assert.equal(new Set(s.slimeyGrenades.map((g) => g.id)).size, 2);
  const hp = boss.hp;
  const first = s.slimeyGrenades[0];
  assert.equal(sim.returnSlimeyGrenade(s, member.id, first.id).ok, true);
  assert.equal(boss.hp, hp - 300);
  assert.equal(s.slimeyGrenades.length, 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('higher-tier Slimey moves faster and an unfinished encounter prevents overlapping arrivals', () => {
  const normal = setup();
  const blue = setup();
  Object.assign(blue.boss, { tier: 4, hp: Math.round(1000 * 1.07 ** 3) });
  tick(normal.s, 0.05);
  tick(blue.s, 0.05);
  assert.ok(Math.abs((blue.boss.x - 200) / (normal.boss.x - 200) - 1.03 ** 3) < 1e-10);
  blue.s.day = 14;
  blue.s.slimeyLastDay = 7;
  blue.s.minutes = config.TUNING.shiftMinutes / 2;
  blue.s.holidayRollDay = blue.s.porkArrivalDay = 14;
  sim.step(blue.s, 0, { noPeople: true });
  assert.equal(blue.s.incidents.filter((i) => i.type === 'slimey').length, 1);
  assert.equal(blue.s.slimeyLastDay, 7);
  blue.s.day = 15;
  blue.s.holidayRollDay = blue.s.porkArrivalDay = 15;
  blue.s.incidents.splice(blue.s.incidents.indexOf(blue.boss), 1);
  sim.step(blue.s, 0, { noPeople: true });
  assert.deepEqual(blue.s.incidents.filter((i) => i.type === 'slimey').map((i) => i.tier), [2]);
});

test('returning a grenade damages its owner and does not dismiss Vale while another boss lives', () => {
  const s = sim.createState(758);
  s.day = 28;
  s.slimeyLastDay = 21;
  s.minutes = config.TUNING.shiftMinutes / 2;
  s.money = 100000;
  s.holidayRollDay = s.porkArrivalDay = 28;
  s.valeUnlocked = true;
  sim.step(s, 0, { noPeople: true });
  const [first, second] = s.incidents.filter((i) => i.type === 'slimey');
  Object.assign(first, { floor: 4, x: 160, mode: 'eating' });
  Object.assign(second, { floor: 4, x: 210, mode: 'eating', hp: 300 });
  const member = patrol(s, second);
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  const g = { id: s.nextId++, bossId: second.id, floor: 4, x: member.x, remaining: 3,
    damage: 30 * 1.07 ** 3 };
  s.slimeyGrenades.push(g);
  const hp = first.hp;
  assert.equal(sim.returnSlimeyGrenade(s, member.id, g.id).ok, true);
  assert.equal(first.hp, hp);
  assert.equal(s.incidents.includes(second), false);
  assert.equal(s.achievements.unlocked['alienDefeat:slimey'], true);
  assert.equal(s.vale.phase, 'active');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Slimey sighting and defeat achievements unlock once and persist', () => {
  const s = sim.createState(771);
  s.day = 28;
  s.slimeyLastDay = 21;
  s.minutes = config.TUNING.shiftMinutes / 2;
  s.money = 100000;
  s.holidayRollDay = s.porkArrivalDay = 28;
  assert.equal(s.achievements.unlocked['incident:slimey'], undefined);
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.achievements.unlocked['incident:slimey'], true);
  assert.equal(s.achievements.unlocked['alienDefeat:slimey'], undefined);
  const bosses = s.incidents.filter((inc) => inc.type === 'slimey');
  const member = patrol(s, bosses[0]);
  const reward = sim.ACHIEVEMENTS.find((item) => item.id === 'alienDefeat:slimey').reward;
  for (const [index, boss] of bosses.entries()) {
    Object.assign(boss, { floor: member.floor, x: member.x, mode: 'eating', hp: 300 });
    s.slimeyGrenades.push({ id: s.nextId++, bossId: boss.id, floor: member.floor, x: member.x, remaining: 3 });
    const money = s.money;
    assert.equal(sim.returnSlimeyGrenade(s, member.id).ok, true);
    assert.equal(s.money, money + (index === 0 ? reward : 0));
    assert.equal(s.achievements.unlocked['alienDefeat:slimey'], true);
  }
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.achievements.unlocked['alienDefeat:slimey'], true);
  assert.equal(loaded.money, s.money);
});

test('old saves credit recorded Slimey defeats without paying twice', () => {
  const { s } = setup();
  s.slimeyDefeated = true;
  const money = s.money;
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.achievements.unlocked['alienDefeat:slimey'], true);
  assert.equal(loaded.money, money);
  assert.equal(sim.deserialize(sim.serialize(loaded)).money, money);
});

test('a later encounter can spawn and save after the first boss was defeated', () => {
  const { s, boss } = setup();
  s.slimeyLastDay = 7;
  const member = patrol(s, boss);
  boss.hp = 300;
  s.slimeyGrenades.push({ id: s.nextId++, floor: member.floor, x: member.x, remaining: 3 });
  assert.equal(sim.returnSlimeyGrenade(s, member.id).ok, true);
  assert.equal(s.slimeyDefeated, true);
  s.day = 14;
  s.minutes = config.TUNING.shiftMinutes / 2;
  s.holidayRollDay = s.porkArrivalDay = 14;
  sim.step(s, 0, { noPeople: true });
  assert.deepEqual(s.incidents.filter((i) => i.type === 'slimey').map((i) => i.tier), [2]);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('a legacy grenade expires before a pending new encounter can claim it', () => {
  const s = sim.createState(760);
  s.day = 14;
  s.slimeyTriggered = true;
  s.slimeyDefeated = true;
  s.slimeyLastDay = 7;
  s.minutes = config.TUNING.shiftMinutes / 2;
  s.holidayRollDay = s.porkArrivalDay = 14;
  s.slimeyGrenades.push({ id: s.nextId++, floor: 4, x: 200, remaining: 0.1 });
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.incidents.some((i) => i.type === 'slimey'), false);
  sim.advance(s, 0.15, { noPeople: true });
  assert.deepEqual(s.incidents.filter((i) => i.type === 'slimey').map((i) => i.tier), [2]);
});

test('multiple Slimeys move independently and resume deterministically after saving', () => {
  const s = sim.createState(759);
  s.day = 28;
  s.slimeyLastDay = 21;
  s.minutes = config.TUNING.shiftMinutes / 2;
  s.holidayRollDay = s.porkArrivalDay = 28;
  sim.step(s, 0, { noPeople: true });
  tick(s, 4.05);
  const bosses = s.incidents.filter((i) => i.type === 'slimey');
  assert.ok(bosses.every((boss) => boss.mode === 'inspecting'));
  bosses.forEach((boss, i) => Object.assign(boss, { floor: 4, x: 100 + i * 80, targetX: 340 }));
  const loaded = sim.deserialize(sim.serialize(s));
  tick(s, 1);
  tick(loaded, 1);
  assert.ok(bosses.every((boss, i) => boss.x > 100 + i * 80));
  assert.equal(sim.serialize(s), sim.serialize(loaded));
});

test('boss walks down floors, eats at the canteen, roams and leaves cleanable poo', () => {
  const { s, boss } = setup();
  Object.assign(boss, { x: sim.STAIRS_CX, targetX: sim.STAIRS_CX, stairsT: config.TUNING.stairsSecondsPerFloor * 1.5 - 0.05 });
  tick(s, 0.1);
  assert.equal(boss.floor, 3);
  Object.assign(boss, { floor: 0, x: sim.STAIRS_CX, targetX: sim.STAIRS_CX, stairsT: config.TUNING.stairsSecondsPerFloor * 1.5 - 0.05 });
  tick(s, 0.1);
  assert.equal(boss.mode, 'canteen');
  Object.assign(boss, { floor: config.CANTEEN.floor, x: config.CANTEEN.x });
  tick(s, 0.1);
  assert.equal(boss.mode, 'eating');
  tick(s, config.CANTEEN.mealSeconds);
  assert.equal(boss.mode, 'roaming');
  assert.ok(s.incidents.some((i) => i.type === 'mess' && i.kind === 'alien poo'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('close visitors and staff are knocked out, recover, and cannot work while unconscious', () => {
  const { s, boss } = setup();
  const person = sim.spawnPerson(s, boss.floor, 0, 'regular');
  Object.assign(person, { floor: boss.floor, x: boss.x, state: 'waiting' });
  tick(s, 0.05);
  assert.equal(person.state, 'knockedOut');
  assert.equal(person.knockoutCause, 'slimey');
  const worker = s.crew[1];
  Object.assign(worker, { floor: boss.floor, x: boss.x, state: 'idle' });
  boss.meleeT = 0;
  tick(s, 0.05);
  assert.ok(worker.slimeyKnockoutT > 0);
  assert.equal(sim.commandCrew(s, worker.id, 2, 100), false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  boss.floor = 8;
  tick(s, 30.1);
  assert.equal(worker.slimeyKnockoutT, undefined);
  assert.notEqual(person.state, 'knockedOut');
});

test('hunger starts strictly below half health, visitors flee, and a catch restores 100 HP', () => {
  const { s, boss } = setup();
  boss.hp = 500;
  const person = sim.spawnPerson(s, boss.floor, 0, 'regular');
  Object.assign(person, { floor: boss.floor, x: boss.x + 50, state: 'waiting' });
  tick(s, 0.05);
  assert.ok(person.ratFleeT > 0);
  assert.ok(s.people.includes(person));
  boss.hp = 499;
  Object.assign(person, { x: boss.x, ratFleeT: 0, state: 'waiting' });
  boss.meleeT = 0;
  tick(s, 0.05);
  assert.equal(boss.hp, 599);
  assert.equal(s.people.includes(person), false);
  assert.equal(s.casualties.filter((entry) => entry.actorId === person.id &&
    entry.tier === 1 && entry.cause === 'Devoured by Slimey').length, 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('poo grenade expires at three seconds and hits at exactly two tiles, not outside', () => {
  const { s, boss } = setup();
  boss.floor = 10;
  const hit = s.crew[1], safe = s.crew[3];
  Object.assign(hit, { floor: 4, x: 232 });
  Object.assign(safe, { floor: 4, x: 232.1 });
  s.slimeyGrenades.push({ id: s.nextId++, floor: 4, x: 200, remaining: 3 });
  tick(s, 2.95);
  assert.equal(hit.hp, 100);
  tick(s, 0.1);
  assert.equal(hit.hp, 70);
  assert.equal(safe.hp, 100);
  assert.equal(s.slimeyGrenades.length, 0);
});

test('poo grenade knocks out surviving visitors with a saved ragdoll, but preserves lethal injury', () => {
  const { s, boss } = setup();
  boss.floor = 10;
  const hit = sim.spawnPerson(s, 4, 0, 'regular');
  const lethal = sim.spawnPerson(s, 4, 0, 'regular');
  const safe = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(hit, { floor: 4, x: 200, state: 'waiting' });
  Object.assign(lethal, { floor: 4, x: 205, state: 'waiting', hp: 30 });
  Object.assign(safe, { floor: 4, x: 233, state: 'waiting' });
  s.slimeyGrenades.push({ id: s.nextId++, floor: 4, x: 200, remaining: 0.05 });
  tick(s, 0.05);
  assert.equal(hit.hp, 70);
  assert.equal(hit.state, 'knockedOut');
  assert.equal(hit.knockoutCause, 'slimey');
  assert.ok(hit.blastRagT > 0);
  assert.equal(lethal.state, 'injured');
  assert.equal(safe.state, 'waiting');
  const loaded = sim.deserialize(sim.serialize(s));
  assert.ok(loaded.people.find((p) => p.id === hit.id).blastRagT > 0);
  tick(s, 0.7);
  tick(loaded, 0.7);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  assert.equal(hit.blastRagT, undefined);
  tick(s, 30);
  assert.notEqual(hit.state, 'knockedOut');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Slimey shows damage at half health and distress at one fifth, including after healing', () => {
  const previous = globalThis.document;
  const colors = [];
  function context() {
    return new Proxy({
      fillRect() { colors.push(this.fillStyle); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const { s, boss } = setup();
    const renderer = globalThis.KOE.render.create({ width: 800, height: 600, getContext: () => context() });
    for (const [hp, hurt, distressed] of [[501, false, false], [500, true, false],
      [201, true, false], [200, true, true], [600, false, false]]) {
      boss.hp = hp;
      colors.length = 0;
      renderer.draw(s, 0, 0);
      assert.equal(colors.includes('#6d4933'), hurt);
      assert.equal(colors.includes('#673d30'), distressed);
    }
    for (const [tier, color] of [[1, '#78823e'], [2, '#a69332'], [3, '#9e4940'], [4, '#436e9a']]) {
      boss.tier = tier;
      boss.hp = sim.slimeyMaxHp(boss);
      colors.length = 0;
      renderer.draw(s, 0, 0);
      assert.ok(colors.includes(color));
    }
  } finally {
    globalThis.document = previous;
  }
});

test('Patrol returns a live grenade for instant 300 HP, rejects late and distant returns', () => {
  const { s, boss } = setup();
  const member = patrol(s, boss);
  const grenade = { id: s.nextId++, floor: member.floor, x: member.x + 12, remaining: 3 };
  s.slimeyGrenades.push(grenade);
  member.x -= 0.1;
  assert.equal(sim.returnSlimeyGrenade(s, member.id).ok, false);
  member.x += 0.1;
  assert.equal(sim.returnSlimeyGrenade(s, member.id).ok, true);
  assert.equal(boss.hp, 700);
  assert.equal(s.slimeyGrenades.length, 0);
  assert.equal(sim.returnSlimeyGrenade(s, member.id).ok, false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Star Patrol can shoot the boss without a normal invasion, and cannot knock him out', () => {
  const { s, boss } = setup();
  const member = patrol(s, boss);
  assert.equal(sim.patrolCommand(s, member.id, { type: 'npcKnockout', kind: 'incident', target: boss.id }).ok, false);
  assert.equal(sim.patrolCommand(s, member.id, { type: 'npcShoot', kind: 'incident', target: boss.id }).ok, true);
  tick(s, 4);
  assert.ok(boss.hp < 1000);
  assert.equal(s.invasion.patrol.phase, 'hunt');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('failed patrol calls preserve state and disabling auto attack stops automatic boss pursuit', () => {
  const { s, boss } = setup();
  s.upgrades.starPatrol = true;
  s.money = 0;
  const before = sim.serialize(s);
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, false);
  assert.equal(sim.serialize(s), before);
  s.money = 10000;
  sim.callStarPatrol(s, s.crew[0].id);
  s.invasion.patrol.phase = 'hunt';
  const m = s.invasion.patrol.members[0];
  Object.assign(m, { floor: boss.floor, x: boss.x - 20 });
  tick(s, 0.05);
  assert.equal(m.order.autoBoss, true);
  assert.equal(sim.patrolCommand(s, m.id, { type: 'autoAttack', enabled: false }).ok, true);
  assert.equal(m.order, null);
});

test('police shoot Slimey for three damage rather than resolving him by arrest', () => {
  const { s, boss } = setup();
  assert.equal(sim.callService(s, 'police').ok, true);
  const officer = s.responders.find((r) => r.kind === 'police');
  Object.assign(officer, { phase: 'work', floor: boss.floor, x: boss.x - 20 });
  tick(s, 5);
  assert.ok(boss.hp < 1000);
  assert.equal((1000 - boss.hp) % 3, 0);
  assert.ok(s.incidents.includes(boss));
  assert.notEqual(officer.phase, 'escort');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Marcus costs $1000 once a shift, leaves after boss defeat, and later stays until shift end', () => {
  const { s, boss, manager } = setup();
  s.valeUnlocked = false;
  assert.equal(sim.callMarcusVale(s, manager.id).ok, false);
  s.valeUnlocked = true;
  const before = s.money;
  assert.equal(sim.callMarcusVale(s, manager.id).ok, true);
  assert.equal(s.money, before - 1000);
  assert.equal(s.vale.floor, 0);
  assert.equal(sim.callMarcusVale(s, manager.id).ok, false);
  const member = patrol(s, boss);
  boss.hp = 300;
  s.slimeyGrenades.push({ id: s.nextId++, floor: member.floor, x: member.x, remaining: 3 });
  assert.equal(sim.returnSlimeyGrenade(s, member.id).ok, true);
  assert.equal(s.slimeyDefeated, true);
  assert.equal(s.vale.phase, 'leaving');
  tick(s, 0.1);
  assert.equal(s.vale, null);
  assert.equal(sim.callMarcusVale(s, manager.id).ok, false);
  sim.nextDay(s);
  assert.equal(sim.callMarcusVale(s, manager.id).ok, true);
  tick(s, 5);
  assert.equal(s.vale.phase, 'hiding');
  assert.equal(s.vale.floor, config.STAFF_HIDEOUT_FLOOR);
  assert.equal(s.vale.x, config.STAFF_HIDEOUT_X);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  s.minutes = config.TUNING.shiftMinutes - 0.1;
  tick(s, 0.1);
  assert.equal(s.vale, null);
});

test('Vale rolls reduce grenade damage by 80% for six stamina and rockets deal 100 direct damage', () => {
  const { s, boss, manager } = setup();
  assert.equal(sim.buyUpgrade(s, 'valeRocket').ok, false);
  assert.equal(sim.buyUpgrade(s, 'valeRolls').ok, true);
  assert.equal(sim.callMarcusVale(s, manager.id).ok, true);
  const m = s.vale;
  Object.assign(m, { floor: boss.floor, x: boss.x - 20, fireT: 100 });
  s.slimeyGrenades.push({ id: s.nextId++, floor: m.floor, x: m.x, remaining: 0.05 });
  tick(s, 0.05);
  assert.equal(m.hp, 194);
  assert.equal(m.stamina, 194);
  assert.ok(m.rollT > 0);
  assert.equal(sim.buyUpgrade(s, 'valeRocket').ok, true);
  m.rocketT = 0;
  tick(s, 0.05);
  assert.equal(m.rockets.length, 1);
  const hp = boss.hp;
  const loaded = sim.deserialize(sim.serialize(s));
  tick(s, 0.65);
  tick(loaded, 0.65);
  assert.equal(boss.hp, hp - 100);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
});

test('Marcus handgun flight keeps origin and height across saves and damages only on impact', () => {
  const { s, boss, manager } = setup();
  Object.assign(boss, { mode: 'eating', laserT: 100, grenadeT: 12 });
  assert.equal(sim.callMarcusVale(s, manager.id).ok, true);
  Object.assign(s.vale, { floor: boss.floor, x: boss.x - 40, duckT: 0.3 });
  sim.step(s, 0, quiet);
  const hp = boss.hp;
  const shot = { ...s.valeShots[0] };
  assert.equal(shot.ox, boss.x - 40);
  assert.equal(shot.yOff, 5);
  assert.equal(shot.remaining, 0.18);
  assert.equal(boss.hp, hp);
  s.valeShots[0].hit = true;
  s.valeShots[0].x = boss.x;
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.valeShots, s.valeShots);
  s.vale = loaded.vale = null;
  tick(s, 0.1);
  tick(loaded, 0.1);
  assert.equal(boss.hp, hp);
  tick(s, 0.1);
  tick(loaded, 0.1);
  assert.equal(boss.hp, hp - config.TUNING.patrolDamage);
  assert.equal(s.valeShots.length, 0);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  const legacy = JSON.parse(sim.serialize(s));
  delete legacy.valeShots;
  assert.deepEqual(sim.deserialize(JSON.stringify(legacy)).valeShots, []);
  legacy.valeShots = [{ ...shot, yOff: 99 }];
  assert.throws(() => sim.deserialize(JSON.stringify(legacy)));
});

test('Marcus handgun misses and moved targets take no damage, and old beams expire while disengaging', () => {
  const { s, boss, manager } = setup();
  Object.assign(boss, { mode: 'eating', laserT: 100, grenadeT: 12 });
  assert.equal(sim.callMarcusVale(s, manager.id).ok, true);
  Object.assign(s.vale, { floor: boss.floor, x: boss.x - 40, fireT: 100,
    beam: { floor: boss.floor, ox: boss.x - 40, x: boss.x, t: 0.18 } });
  const hp = boss.hp;
  s.valeShots = [{ floor: boss.floor, x: boss.x, ox: boss.x - 40, target: boss.id,
    remaining: 0.1, yOff: 7, hit: false }];
  tick(s, 0.1);
  assert.equal(boss.hp, hp);
  s.valeShots.push({ floor: boss.floor, x: boss.x - 20, ox: boss.x - 40, target: boss.id,
    remaining: 0.1, yOff: 7, hit: true });
  tick(s, 0.1);
  assert.equal(boss.hp, hp);
  const loaded = sim.deserialize(sim.serialize(s));
  loaded.vale.beam.t = 0.18;
  loaded.incidents = loaded.incidents.filter((inc) => inc.id !== boss.id);
  tick(loaded, 0.2);
  assert.equal(loaded.vale.phase, 'hiding');
  assert.equal(loaded.vale.beam.t, 0);
});

test('Marcus throws grenades only on player order and preserves the fuse across saves', () => {
  const { s, boss, manager } = setup();
  Object.assign(boss, { mode: 'eating', phaseT: 0, laserT: 100, grenadeT: 12 });
  assert.equal(sim.callMarcusVale(s, manager.id).ok, true);
  Object.assign(s.vale, { floor: boss.floor, x: boss.x - 40, fireT: 100 });
  assert.equal(sim.throwValeGrenade(s, 'incident', boss.id).ok, false);
  assert.equal(sim.buyUpgrade(s, 'valeGrenades').ok, true);
  tick(s, 0.1);
  assert.equal(s.valeGrenades.length, 0);
  const stamina = s.vale.stamina;
  assert.equal(sim.throwValeGrenade(s, 'incident', boss.id).ok, true);
  assert.equal(s.vale.stamina, stamina - 10);
  assert.equal(sim.throwValeGrenade(s, 'incident', boss.id).ok, false);
  const loaded = sim.deserialize(sim.serialize(s));
  tick(s, 3.05);
  tick(loaded, 3.05);
  assert.equal(boss.hp, 975);
  assert.equal(s.valeGrenades.length, 0);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
});

test('Marcus cannot throw at out-of-range or invalid targets', () => {
  const { s, boss, manager } = setup();
  assert.equal(sim.buyUpgrade(s, 'valeGrenades').ok, true);
  assert.equal(sim.callMarcusVale(s, manager.id).ok, true);
  Object.assign(s.vale, { floor: boss.floor, x: boss.x - 61 });
  assert.equal(sim.throwValeGrenade(s, 'incident', boss.id).ok, false);
  assert.equal(sim.throwValeGrenade(s, 'alien', boss.id).ok, false);
  assert.equal(s.valeGrenades.length, 0);
  assert.equal(s.vale.stamina, 200);
});

test('Marcus grenade state migrates from old saves and rejects invalid fuses', () => {
  const { s, boss, manager } = setup();
  assert.equal(sim.buyUpgrade(s, 'valeGrenades').ok, true);
  assert.equal(sim.callMarcusVale(s, manager.id).ok, true);
  Object.assign(s.vale, { floor: boss.floor, x: boss.x - 40 });
  const old = JSON.parse(sim.serialize(s));
  delete old.valeGrenades;
  delete old.vale.grenadeT;
  const restored = sim.deserialize(JSON.stringify(old));
  assert.deepEqual(restored.valeGrenades, []);
  assert.equal(restored.vale.grenadeT, 0);
  assert.equal(sim.throwValeGrenade(s, 'incident', boss.id).ok, true);
  const damaged = JSON.parse(sim.serialize(s));
  damaged.valeGrenades[0].remaining = -1;
  assert.throws(() => sim.deserialize(JSON.stringify(damaged)), /Invalid or incompatible save/);
});

test('Marcus grenades damage hostile aliens and attribute the defeat to him', () => {
  const s = sim.createState(723);
  s.day = 2;
  s.holidayRollDay = 2;
  s.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
  sim.step(s, 0, { noPeople: true });
  s.day = 5;
  s.holidayRollDay = s.porkArrivalDay = 5;
  s.valeUnlocked = true;
  s.money = 10000;
  assert.equal(sim.buyUpgrade(s, 'valeGrenades').ok, true);
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  const alien = s.invasion.aliens.find((a) => a.type === 'curvinox');
  Object.assign(alien, { floor: 4, x: 200, state: 'active', mode: 'wander', tf: 4, tx: 200, hp: 10 });
  Object.assign(s.vale, { floor: 4, x: 160, fireT: 100 });
  assert.equal(sim.throwValeGrenade(s, 'alien', alien.id).ok, true);
  s.valeGrenades[0].remaining = 0.05;
  tick(s, 0.05);
  assert.equal(alien.state, 'dead');
  assert.ok(s.casualties.some((entry) => entry.cause.includes('Marcus Vale')));
  assert.equal(s.achievements.unlocked['alienKill:grenade'], true);
});

test('Marcus grenades damage nearby staff without harming those outside the blast', () => {
  const { s, boss, manager } = setup();
  assert.ok(sim.buyUpgrade(s, 'valeGrenades').ok);
  assert.ok(sim.callMarcusVale(s, manager.id).ok);
  Object.assign(boss, { mode: 'eating', phaseT: 0, laserT: 100, grenadeT: 12 });
  Object.assign(s.vale, { floor: boss.floor, x: boss.x - 40, fireT: 100 });
  const [near, far] = s.crew.slice(1, 3);
  Object.assign(near, { floor: boss.floor, x: boss.x + 30, state: 'idle', hp: 100 });
  Object.assign(far, { floor: boss.floor, x: boss.x + 31, state: 'idle', hp: 100 });
  assert.ok(sim.throwValeGrenade(s, 'incident', boss.id).ok);
  s.valeGrenades[0].remaining = 1e-8;
  sim.step(s, 0, quiet);
  assert.equal(boss.hp, 975);
  assert.equal(near.hp, 75);
  assert.equal(far.hp, 100);
});

test('new save fields migrate and corrupt boss, grenade and Vale values are rejected', () => {
  const { s } = setup();
  const old = JSON.parse(sim.serialize(sim.createState(720)));
  for (const key of ['slimeyTriggered', 'slimeyDefeated', 'slimeyGrenades', 'valeUnlocked', 'valeCallDay', 'vale']) delete old[key];
  assert.equal(sim.deserialize(JSON.stringify(old)).vale, null);
  for (const mutate of [
    (save) => { save.incidents.find((i) => i.type === 'slimey').hp = 1001; },
    (save) => { save.incidents.find((i) => i.type === 'slimey').tier = 5; },
    (save) => { save.slimeyLastDay = 8; },
    (save) => { save.slimeyGrenades = [{ id: 1, floor: 4, x: 200, remaining: 4 }]; },
    (save) => { save.vale = { hp: 999 }; },
  ]) {
    const invalid = JSON.parse(sim.serialize(s));
    mutate(invalid);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid or incompatible/);
  }
  const previous = JSON.parse(sim.serialize(s));
  delete previous.slimeyLastDay;
  assert.equal(sim.deserialize(JSON.stringify(previous)).slimeyLastDay, 7);
  locale.setLanguage('pl');
  assert.equal(locale.t('Slimey'), 'Oślizg');
  locale.setLanguage('en');
  assert.equal(locale.t('Slimey'), 'Slimey');
});

test('laser has slightly longer reach, 1–3 shots/second and 15% accuracy for exactly 15 damage', () => {
  const { s, boss } = setup();
  const worker = s.crew[3];
  Object.assign(worker, { floor: boss.floor, x: boss.x + config.TUNING.slimeyLaserRange, state: 'idle' });
  boss.mode = 'eating';
  let hits = 0;
  const rates = new Set();
  for (let i = 0; i < 600; i++) {
    boss.laserT = 0;
    worker.hp = 100;
    sim.step(s, 0, quiet);
    rates.add(Math.round(1 / boss.laserT));
    assert.ok([100, 85].includes(worker.hp));
    if (worker.hp === 85) hits++;
  }
  assert.deepEqual([...rates].sort(), [1, 2, 3]);
  assert.ok(hits > 60 && hits < 120, 'seeded hit rate should remain close to 15%');
  assert.ok(config.TUNING.slimeyLaserRange > config.TUNING.patrolRange);
  boss.beam = null;
  boss.laserT = 0;
  worker.x += 0.1;
  sim.step(s, 0, quiet);
  assert.equal(boss.beam, null);
});

test('Vale ducks about 75% of incoming shots, spending one stamina per attempt, never without stamina', () => {
  const { s, boss, manager } = setup();
  sim.callMarcusVale(s, manager.id);
  const m = s.vale;
  Object.assign(m, { floor: boss.floor, x: boss.x - 40 });
  boss.mode = 'eating';
  let ducks = 0;
  for (let i = 0; i < 600; i++) {
    Object.assign(m, { hp: 200, stamina: 200, duckT: 0, fireT: 1000 });
    boss.laserT = 0;
    sim.step(s, 0, quiet);
    assert.equal(m.stamina, 199);
    if (m.duckT > 0) ducks++;
  }
  assert.ok(ducks > 400 && ducks < 500, 'seeded duck rate should remain close to 75%');
  Object.assign(m, { stamina: 0, duckT: 0 });
  boss.laserT = 0;
  sim.step(s, 0, quiet);
  assert.equal(m.duckT, 0);
});

test('normal aliens return fire at Vale and his passive dodge works without Star Patrol', () => {
  const s = sim.createState(723);
  s.day = 2;
  s.holidayRollDay = 2;
  s.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
  sim.step(s, 0, { noPeople: true });
  s.valeUnlocked = true;
  s.money = 10000;
  sim.callMarcusVale(s, s.crew[0].id);
  const alien = s.invasion.aliens.find((a) => a.type === 'curvinox');
  s.invasion.aliens.filter((a) => a !== alien).forEach((a) => Object.assign(a, { state: 'ko', koT: 30 }));
  Object.assign(alien, { floor: 4, x: 200, state: 'active', mode: 'wander', tf: 4, tx: 200 });
  const m = s.vale;
  Object.assign(m, { floor: 4, x: 180, fireT: 1000, target: alien.id });
  let dodged = false;
  for (let i = 0; i < 50; i++) {
    alien.retaliationT = config.TUNING.curvinoxRetaliationInterval;
    m.duckT = 0;
    sim.step(s, 0, quiet);
    dodged ||= m.duckT > 0;
  }
  assert.equal(s.invasion.patrol, null);
  assert.ok(m.stamina < 200);
  assert.equal(dodged, true);
});
