const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;

const quiet = { noPeople: true, noIncidents: true };

function setup() {
  const s = sim.createState(864);
  s.day = 7;
  s.money = 100000;
  s.valeUnlocked = true;
  s.slimeyTriggered = true;
  s.slimeyLastDay = 7;
  s.holidayRollDay = s.porkArrivalDay = 7;
  const boss = sim.addIncident(s, 'slimey', 4, 200, {
    mode: 'inspecting', targetX: 340, laserT: 100, hp: 25,
  });
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  s.vale.floor = boss.floor;
  s.vale.x = boss.x;
  return { s, boss };
}

test('Marcus earns XP only for a Vale-attributed defeat and persists it across calls', () => {
  const { s, boss } = setup();
  s.valeGrenades.push({ floor: boss.floor, x: boss.x, fromX: boss.x - 20, remaining: 0.01 });
  s.vale = null;
  sim.advance(s, 0.05, quiet);
  assert.equal(s.valeXp, 5);
  assert.equal(s.incidents.includes(boss), false);

  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.valeXp, 5);
  loaded.day = 8;
  loaded.valeCallDay = 7;
  assert.equal(sim.callMarcusVale(loaded, loaded.crew[0].id).ok, true);
  assert.equal(loaded.vale.level, 1);
  assert.equal(loaded.vale.maxHp, 200);
  assert.equal(loaded.vale.maxStamina, 200);
});

test('Marcus gains max stats only at the agreed thresholds and caps at level seven', () => {
  const s = sim.createState(865);
  for (const [xp, level] of [[0, 1], [9, 1], [10, 2], [25, 3], [45, 4], [70, 5], [100, 6], [140, 7], [500, 7]]) {
    s.valeXp = xp;
    assert.equal(sim.valeLevel(xp), level);
    assert.equal(sim.valeMaxStat(xp), 200 + (level - 1) * 20);
  }
});

test('a live Marcus levels up immediately when his grenade defeats an enemy', () => {
  const { s, boss } = setup();
  s.valeXp = 5;
  s.vale.hp = 150;
  s.vale.stamina = 120;
  s.valeGrenades.push({ floor: boss.floor, x: boss.x, fromX: boss.x - 20, remaining: 0.01 });
  sim.advance(s, 0.05, quiet);
  assert.equal(s.valeXp, 10);
  assert.equal(s.vale.level, 2);
  assert.equal(s.vale.maxHp, 220);
  assert.equal(s.vale.hp, 170);
  assert.equal(s.vale.maxStamina, 220);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('a posthumous grenade levels wounded Marcus without reviving or interrupting retreat', () => {
  const { s, boss } = setup();
  s.valeXp = 5;
  Object.assign(s.vale, { hp: 0, phase: 'leaving', woundedRetreat: true, x: 200 });
  s.valeGrenades.push({ floor: boss.floor, x: boss.x, fromX: boss.x - 20, remaining: 0.01 });
  sim.advance(s, 0.05, quiet);
  assert.equal(s.vale.level, 2);
  assert.equal(s.vale.hp, 0);
  assert.equal(s.vale.phase, 'leaving');
  assert.equal(s.vale.woundedRetreat, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('legacy saves migrate Vale progression and active actor maxima safely', () => {
  const { s } = setup();
  s.valeXp = 45;
  s.vale = null;
  s.valeCallDay = 7;
  const legacy = JSON.parse(sim.serialize(s));
  delete legacy.valeXp;
  delete legacy.valeAbilityCooldowns;
  legacy.vale = {
    id: legacy.nextId++, name: 'Marcus Vale', phase: 'active', bossVisit: true,
    hp: 150, stamina: 160, floor: 4, x: 200, face: 1, stairsT: 0, fireT: 0,
    rocketT: 0, grenadeT: 0, duckT: 0, rollT: 0, rockets: [],
  };
  const loaded = sim.deserialize(JSON.stringify(legacy));
  assert.equal(loaded.valeXp, 0);
  assert.equal(loaded.vale.level, 1);
  assert.equal(loaded.vale.maxHp, 200);
  assert.equal(loaded.vale.hp, 150);
  assert.equal(loaded.vale.weapon, 'auto');
  assert.deepEqual(loaded.valeAbilityCooldowns, { hide: 0, revival: 0 });
});

test('Marcus can switch between unlocked rocket and pistol, including across saves', () => {
  const { s } = setup();
  assert.equal(sim.selectValeWeapon(s, 'rocket').ok, false);
  assert.equal(s.vale.weapon, 'auto');
  s.upgrades.valeRocket = true;
  assert.equal(sim.selectValeWeapon(s, 'pistol').ok, true);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.vale.weapon, 'pistol');
  sim.step(loaded, 0.05, quiet);
  assert.ok(loaded.valeShots.length > 0);
  assert.equal(loaded.vale.rockets.length, 0);
  assert.equal(sim.selectValeWeapon(loaded, 'rocket').ok, true);
  sim.step(loaded, 0.05, quiet);
  assert.equal(loaded.vale.rockets.length, 1);
  assert.equal(sim.deserialize(sim.serialize(loaded)).vale.weapon, 'rocket');
  assert.equal(sim.selectValeWeapon(loaded, 'unknown').ok, false);
});

test('Marcus minigun requires its upgrade, fires faster and consumes stamina', () => {
  const { s, boss } = setup();
  boss.hp = 1000;
  assert.equal(sim.selectValeWeapon(s, 'minigun').ok, false);
  s.upgrades.patrolMinigun = true;
  assert.equal(sim.selectValeWeapon(s, 'minigun').ok, true);
  const stamina = s.vale.stamina;
  sim.step(s, 0.2, quiet);
  assert.ok(s.valeShots.length >= 2);
  assert.ok(s.vale.stamina < stamina);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.vale.weapon, 'minigun');
  loaded.vale.stamina = 0;
  loaded.valeShots = [];
  sim.step(loaded, 0.05, quiet);
  assert.equal(loaded.valeShots.length, 0);
});

test('Marcus pursues an ordered target across a save and releases a lost target', () => {
  const { s, boss } = setup();
  const second = sim.addIncident(s, 'slimey', 4, 225, {
    mode: 'inspecting', targetX: 340, laserT: 100, hp: 100,
  });
  assert.equal(sim.orderValeAttack(s, 'incident', second.id).ok, true);
  const loaded = sim.deserialize(sim.serialize(s));
  sim.step(loaded, 0.05, quiet);
  assert.equal(loaded.vale.target, second.id);
  loaded.incidents.splice(loaded.incidents.findIndex((inc) => inc.id === second.id), 1);
  sim.step(loaded, 0.05, quiet);
  assert.equal(loaded.vale.attackOrder, undefined);
  assert.equal(loaded.vale.target, boss.id);
  assert.ok(loaded.events.some((event) => event.text === 'Marcus attack target is no longer available.'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(loaded)));
});

test('Marcus holds a manual destination across saves until another order replaces it', () => {
  const { s, boss } = setup();
  assert.equal(sim.orderValeMove(s, boss.floor, 280).ok, true);
  let loaded = sim.deserialize(sim.serialize(s));
  sim.advance(loaded, 10, quiet);
  assert.ok(Math.abs(loaded.vale.x - 280) < 2);
  assert.equal(loaded.vale.floor, boss.floor);
  assert.equal(loaded.vale.target, null);
  loaded = sim.deserialize(sim.serialize(loaded));
  assert.equal(sim.orderValeAttack(loaded, 'incident', boss.id).ok, true);
  assert.equal(loaded.vale.moveOrder, undefined);
  assert.equal(sim.orderValeMove(loaded, -100, 10).ok, false);
  assert.equal(loaded.vale.attackOrder.id, boss.id);
});

test('Marcus follows a manual move between floors and holds the destination', () => {
  const { s, boss } = setup();
  s.incidents.splice(s.incidents.indexOf(boss), 1);
  s.vale.bossVisit = false;
  assert.equal(sim.orderValeMove(s, 5, 280).ok, true);
  sim.advance(s, 2, quiet);
  const loaded = sim.deserialize(sim.serialize(s));
  sim.advance(loaded, 30, quiet);
  assert.equal(loaded.vale.floor, 5);
  assert.ok(Math.abs(loaded.vale.x - 280) < 2);
  assert.ok(loaded.vale.moveOrder);
});

test('Marcus attacks hostile humans but cannot target innocent visitors', () => {
  const { s, boss } = setup();
  const robber = sim.addIncident(s, 'robber', boss.floor, boss.x + 10);
  const visitor = sim.addIncident(s, 'santa', boss.floor, boss.x + 20);
  assert.equal(sim.orderValeAttack(s, 'incident', visitor.id).ok, false);
  assert.equal(sim.orderValeAttack(s, 'incident', robber.id).ok, true);
  let loaded = sim.deserialize(sim.serialize(s));
  loaded.vale.fireT = 100;
  loaded.valeShots.push({ floor: robber.floor, x: robber.x, ox: boss.x,
    remaining: 0.01, yOff: 7, target: robber.id, hit: true });
  sim.step(loaded, 0.05, quiet);
  assert.ok(loaded.incidents.find((inc) => inc.id === robber.id).hp < 50);
  loaded = sim.deserialize(sim.serialize(loaded));
  loaded.vale.rockets.push({ floor: robber.floor, x: robber.x, fromX: boss.x,
    target: robber.id, remaining: 0.01 });
  sim.step(loaded, 0.05, quiet);
  assert.equal(loaded.incidents.some((inc) => inc.id === robber.id), false);
  assert.ok(loaded.incidents.some((inc) => inc.id === visitor.id));
});

test('Kungfuriior knocks out ghosts temporarily and does not award kill XP', () => {
  const s = sim.createState(866);
  s.day = 7;
  s.money = 100000;
  s.valeUnlocked = true;
  s.valeXp = 25;
  s.holidayRollDay = s.porkArrivalDay = 7;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  Object.assign(s.crew[0], { state: 'idle', floor: 0, x: 50 });
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { hidden: false, mode: 'idle' });
  const stamina = s.vale.stamina;
  assert.equal(sim.useValeKungfuriior(s, 'incident', ghost.id).ok, true);
  assert.equal(ghost.knockoutT, config.TUNING.valeKungfuriiorSeconds);
  assert.equal(s.vale.stamina, stamina - config.TUNING.valeKungfuriiorStamina);
  assert.equal(s.valeXp, 25);
  assert.equal(sim.deserialize(sim.serialize(s)).incidents.find((inc) => inc.id === ghost.id).knockoutT, 30);
  sim.advance(s, 30, quiet);
  assert.equal(ghost.knockoutT, undefined);
  assert.equal(s.incidents.includes(ghost), true);
  assert.equal(s.valeXp, 25);
});

test('Kungfuriior knocks out a selected person and round-trips the temporary state', () => {
  const s = sim.createState(871);
  s.money = 100000;
  s.valeUnlocked = true;
  s.valeXp = 25;
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  const person = sim.spawnPerson(s, 0, 4, 'regular');
  assert.equal(sim.useValeKungfuriior(s, 'person', person.id).ok, true);
  assert.equal(person.state, 'knockedOut');
  assert.equal(person.knockoutT, 30);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.people.find((p) => p.id === person.id).knockoutCause, 'vale');
  sim.advance(loaded, 30, quiet);
  assert.notEqual(loaded.people.find((p) => p.id === person.id).state, 'knockedOut');
});

test('Kungfuriior can knock out an eligible special NPC without an HP field', () => {
  const s = sim.createState(872);
  s.money = 100000;
  s.valeUnlocked = true;
  s.valeXp = 25;
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  const santa = sim.addIncident(s, 'santa', 4, 200);
  assert.equal(sim.useValeKungfuriior(s, 'incident', santa.id).ok, true);
  assert.equal(santa.knockoutT, 30);
  assert.equal(santa.knockoutCause, 'vale');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Kungfuriior temporarily disables a Voss boss without downing or finishing him', () => {
  const s = sim.createState(867);
  s.day = 33;
  s.minutes = config.BASTARD_WAVE.arrivalMinute;
  s.money = 100000;
  s.valeUnlocked = true;
  s.valeXp = 25;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  Object.assign(s.crew[0], { state: 'idle', floor: 0, x: 50 });
  sim.step(s, 0, { noPeople: true });
  const boss = s.incidents.find((inc) => inc.type === 'bastard' && inc.bastard.name === 'Dietrich Voss');
  boss.bastard.phase = 'floorWait';
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  const hp = boss.hp;
  assert.equal(sim.useValeKungfuriior(s, 'incident', boss.id).ok, true);
  assert.equal(boss.hp, hp);
  assert.equal(boss.bastard.downT, undefined);
  assert.equal(boss.bastard.blastDownT, 30);
  assert.equal(sim.deserialize(sim.serialize(s)).incidents.find((inc) => inc.id === boss.id).hp, hp);
});

test('Hide moves to a door, restores once on arrival and remains orderable after loading', () => {
  const s = sim.createState(868);
  s.day = 7;
  s.money = 100000;
  s.valeUnlocked = true;
  s.valeXp = 70;
  s.holidayRollDay = s.porkArrivalDay = 7;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  Object.assign(s.crew[0], { state: 'idle', floor: 0, x: 50 });
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  Object.assign(s.vale, { floor: 4, x: 30, hp: 100, stamina: 100 });
  assert.equal(sim.useValeHide(s).ok, true);
  assert.equal(s.vale.stamina, 80);
  assert.equal(s.valeAbilityCooldowns.hide, 180);
  sim.step(s, 0.05, quiet);
  assert.equal(s.vale.manualHidden, true);
  assert.equal(s.vale.phase, 'hiding');
  assert.equal(s.vale.hp, 130);
  assert.equal(s.vale.stamina, 110);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.vale.manualHidden, true);
  assert.equal(sim.orderValeOut(loaded).ok, true);
  assert.equal(loaded.vale.manualHidden, false);
  assert.equal(loaded.vale.phase, 'active');
  assert.equal(sim.useValeHide(loaded).ok, false);
});

test('idle Marcus can hide from the lobby and uses a door on a floor with rooms', () => {
  const s = sim.createState(870);
  s.money = 100000;
  s.valeUnlocked = true;
  s.valeXp = 70;
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  s.vale.phase = 'hiding';
  assert.equal(sim.useValeHide(s).ok, true);
  assert.equal(s.vale.hideOrder.floor, 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  sim.advance(s, 30, quiet);
  assert.equal(s.vale.manualHidden, true);
  assert.equal(s.vale.floor, 1);
});

test('a lethal hit interrupts Marcus while he is traveling to hide', () => {
  const { s, boss } = setup();
  s.valeXp = 70;
  Object.assign(s.vale, { level: 5, maxHp: 280, maxStamina: 280, hp: 1, x: 200 });
  assert.equal(sim.useValeHide(s).ok, true);
  s.slimeyGrenades.push({ id: s.nextId++, bossId: boss.id, floor: 4, x: 200, remaining: 0.01 });
  sim.step(s, 0.05, quiet);
  assert.equal(s.vale.hp, 0);
  assert.equal(s.vale.phase, 'leaving');
  assert.equal(s.vale.hideOrder, undefined);
  assert.equal(s.vale.manualHidden, false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('defeating the last Slimey releases Marcus from manual cover before departure', () => {
  const { s, boss } = setup();
  s.valeXp = 70;
  Object.assign(s.vale, { level: 5, maxHp: 280, maxStamina: 280, phase: 'hiding', manualHidden: true });
  s.valeGrenades.push({ floor: boss.floor, x: boss.x, fromX: boss.x - 20, remaining: 0.01 });
  sim.advance(s, 0.05, quiet);
  assert.equal(s.vale.phase, 'leaving');
  assert.equal(s.vale.manualHidden, false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('level-seven Revival recovers Marcus from a wounded retreat and enforces its cooldown', () => {
  const s = sim.createState(869);
  s.day = 7;
  s.money = 100000;
  s.valeUnlocked = true;
  s.valeXp = 140;
  s.holidayRollDay = s.porkArrivalDay = 7;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  Object.assign(s.crew[0], { state: 'idle', floor: 0, x: 50 });
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  Object.assign(s.vale, { hp: 0, phase: 'leaving', woundedRetreat: true, stamina: 100 });
  assert.equal(sim.useValeRevival(s).ok, true);
  assert.equal(s.vale.hp, 320);
  assert.equal(s.vale.stamina, 50);
  assert.equal(s.vale.phase, 'active');
  assert.equal(s.valeAbilityCooldowns.revival, 180);
  assert.equal(sim.useValeRevival(s).ok, false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});
