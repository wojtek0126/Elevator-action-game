const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config, locale } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

test('all achievement rules are available in both languages and describe key unlock conditions', () => {
  for (const language of ['en', 'pl']) {
    locale.setLanguage(language);
    for (const achievement of sim.ACHIEVEMENTS) {
      assert.ok(locale.achievementDescription(achievement).length > 15, achievement.id + ' ' + language);
    }
  }
  locale.setLanguage('en');
  const rule = (id) => locale.achievementDescription(sim.ACHIEVEMENTS.find((item) => item.id === id));
  assert.match(rule('incident:robber'), /appear.*not required/i);
  assert.match(rule('service:vending'), /Vending Service Sync.*manager.*refilling/i);
  assert.match(rule('upgrade:cleaningCrew2'), /shift 9.*Cleaning Crew I/i);
  assert.match(rule('event:poisoning'), /2,500 SHP.*one-time 50%/);
  assert.match(rule('event:crewLove'), /emergency stop/);
  assert.match(rule('catch:highGhost'), /box.*tier 3 or tier 4/);
  assert.match(rule('shift:3'), /Complete shift 3/);
});

test('incidents, visitors and successful service calls pay only on their first occurrence', () => {
  const s = sim.createState(20);
  const money = s.money;
  const seed = s.seed;
  sim.addIncident(s, 'robber', 5, 200);
  assert.equal(s.money, money + 100);
  assert.equal(s.achievements.unlocked['incident:robber'], true);
  assert.equal(s.seed, seed);
  sim.addIncident(s, 'robber', 5, 220);
  assert.equal(s.money, money + 100);
  sim.spawnPerson(s, 0, 4, 'dog');
  assert.equal(s.achievements.unlocked['visitor:dog'], true);
  const before = s.money;
  assert.equal(sim.callService(s, 'police').ok, true);
  assert.equal(s.money, before - sim.servicePrice(s, 'police') + 100);
  assert.equal(s.achievements.unlocked['service:police'], true);
  assert.equal(sim.callService(s, 'rescue').ok, false);
  assert.equal(s.achievements.unlocked['service:rescue'], undefined);
  const restored = sim.deserialize(sim.serialize(s));
  const savedMoney = restored.money;
  sim.addIncident(restored, 'robber', 6, 200);
  assert.equal(restored.money, savedMoney);
});

test('special appearances and scripted events have larger one-time rewards, including after loading', () => {
  const s = sim.createState(20);
  sim.addIncident(s, 'santa', 0, 30);
  assert.equal(s.money, config.TUNING.startMoney + 250);
  s.day = config.TUNING.roofStrikeShift;
  assert.equal(sim.startRoofStrike(s, 'missile'), true);
  assert.equal(s.money, config.TUNING.startMoney + 250 + 1500);
  const loaded = sim.deserialize(sim.serialize(s));
  const before = loaded.money;
  sim.addIncident(loaded, 'santa', 0, 30);
  assert.equal(loaded.money, before);
});

test('toilet cleaning tracks the first and tenth cleanup, including across saves', () => {
  let s = sim.createState(21);
  s.shp = 25;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  for (let n = 1; n <= 11; n++) {
    const mess = sim.spawnRandomIncident(s, 'dirtyToilet');
    const janitor = s.crew.find((c) => c.role === 'janitor');
    Object.assign(janitor, { state: 'idle', floor: mess.floor, x: mess.x });
    const before = s.money;
    advance(s, 4.2);
    assert.ok(!s.incidents.includes(mess));
    assert.equal(s.divineShpOffset, 2 * n);
    assert.equal(s.achievements.toilets, Math.min(n, 10));
    assert.equal(s.money - before, n === 1 ? 100 : n === 10 ? 200 : 0);
    if (n === 5) s = sim.deserialize(sim.serialize(s));
  }
  assert.equal(s.achievements.unlocked['toilet:1'], true);
  assert.equal(s.achievements.unlocked['toilet:10'], true);
});

test('presents can grant the opening manager three XP', () => {
  const found = new Set();
  for (let seed = 1; seed <= 100; seed++) {
    const s = sim.createState(seed);
    const manager = s.crew[0];
    Object.assign(manager, { state: 'idle', floor: 4, x: 200 });
    const gift = { id: s.nextId++, floor: 4, x: 200, money: 10 };
    s.reindeerGifts.push(gift);
    assert.equal(sim.performAction(s, manager.id, { intent: { type: 'openGift', id: gift.id } }), true);
    const expected = sim._rnd({ seed: s.seed }) < 0.1 ? 3 : 0;
    advance(s, 0.05);
    assert.equal(manager.xp, expected, 'seed ' + seed);
    found.add(manager.xp);
  }
  assert.deepEqual(found, new Set([0, 3]));
});

test('opening 50 presents awards the special reward exactly once', () => {
  let s = sim.createState(22);
  for (let n = 1; n <= 51; n++) {
    const manager = s.crew[0];
    Object.assign(manager, { state: 'idle', floor: 4, x: 200 });
    const gift = { id: s.nextId++, floor: 4, x: 200, money: 10 };
    s.reindeerGifts.push(gift);
    assert.equal(sim.performAction(s, manager.id, { intent: { type: 'openGift', id: gift.id } }), true);
    const before = s.money;
    advance(s, 0.05);
    assert.equal(s.money - before, n === 50 ? 1010 : 10);
    assert.equal(s.achievements.presents, Math.min(n, 50));
    if (n === 49) s = sim.deserialize(sim.serialize(s));
  }
  assert.equal(s.achievements.unlocked['presents:50'], true);
});

test('a successful high-tier spectral capture awards both ghost milestones', () => {
  const s = sim.createState(23);
  s.money = 10000;
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 3 });
  assert.equal(s.achievements.unlocked['catch:ghost'], undefined);
  assert.equal(s.achievements.unlocked['catch:highGhost'], undefined);
  assert.equal(sim.callService(s, 'ghostbusters').ok, true);
  const fighter = s.responders[0];
  Object.assign(fighter, { phase: 'work', floor: 4, x: 200 });
  s.seed = 7;
  const before = s.money;
  advance(s, 4.1);
  assert.ok(!s.incidents.includes(ghost));
  assert.equal(s.achievements.unlocked['catch:ghost'], true);
  assert.equal(s.achievements.unlocked['catch:highGhost'], true);
  assert.equal(s.money - before, 1200);
});

test('shift milestones reward completed shifts, not the start of one', () => {
  const s = sim.createState(24);
  s.day = 3;
  const before = s.money;
  s.minutes = config.TUNING.shiftMinutes - 0.01;
  advance(s, 0.05);
  assert.equal(s.achievements.unlocked['shift:3'], true);
  assert.equal(s.money, before + 200);
  advance(s, 1);
  assert.equal(s.money, before + 200);
});

test('old saves start fresh and malformed achievement data is rejected', () => {
  const original = JSON.parse(sim.serialize(sim.createState(25)));
  delete original.achievements;
  const loaded = sim.deserialize(JSON.stringify(original));
  assert.deepEqual(loaded.achievements, { unlocked: {}, toilets: 0, presents: 0, upgradesIndexed: true });
  assert.equal(loaded.money, original.money);
  for (const achievements of [
    { unlocked: { fake: true }, toilets: 0, presents: 0 },
    { unlocked: { 'shift:3': false }, toilets: 0, presents: 0 },
    { unlocked: {}, toilets: -1, presents: 0 },
    { unlocked: {}, toilets: 0, presents: 51 },
  ]) {
    assert.throws(() => sim.deserialize(JSON.stringify({ ...original, achievements })), /Invalid/);
  }
  locale.setLanguage('pl');
  assert.equal(locale.t('Clean 10 toilets'), 'Wyczyść 10 toalet');
  assert.equal(locale.t('Achievements'), 'Osiągnięcia');
  locale.setLanguage('en');
});
