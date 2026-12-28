const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config, locale } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

test('unique ghost sightings unlock once and persist, but generic ghosts do not', () => {
  const s = sim.createState(20);
  s.day = 7;
  s.slimeyTriggered = true;
  sim.addIncident(s, 'ghost', 4, 200, { tier: 1 });
  assert.equal(s.achievements.unlocked['ghost:bum'], undefined);
  for (const [identity, tier] of [['bum', 3], ['santa', 4], ['blobfish', 2], ['dick', 2],
    ['celebrity', 4], ['daniel', 3]]) {
    sim.addIncident(s, 'ghost', 4, 200, { tier, identity });
    assert.equal(s.achievements.unlocked['ghost:' + identity], true);
  }
  sim.addIncident(s, 'slimey', 4, 200);
  assert.equal(s.achievements.unlocked['ghost:slimey'], true);
  const money = s.money;
  sim.addIncident(s, 'ghost', 4, 200, { tier: 3, identity: 'bum' });
  assert.equal(s.money, money);
  assert.deepEqual(sim.deserialize(sim.serialize(s)).achievements, s.achievements);
  locale.setLanguage('pl');
  try {
    assert.equal(locale.t('Spot Slimey ghost'), 'Zauważ ducha Oślizga');
    assert.match(locale.achievementDescription(sim.ACHIEVEMENTS.find((item) => item.id === 'ghost:slimey')), /duch/);
  } finally { locale.setLanguage('en'); }
});

test('Polish alien achievement labels translate spotting and defeating, including future species', () => {
  locale.setLanguage('pl');
  try {
    assert.equal(locale.t('Spot Suckodoodler'), 'Zauważ ścierwiouja');
    assert.equal(locale.t('Defeat Suckodoodler'), 'Pokonaj ścierwiouja');
    for (const achievement of sim.ACHIEVEMENTS.filter((a) => ['alien', 'alienDefeat'].includes(a.id.split(':')[0]))) {
      assert.doesNotMatch(locale.t(achievement.label), /\b(Spot|Defeat)\b/);
    }
    assert.equal(locale.t('Spot Moonvisitor'), 'Zauważ Moonvisitor');
    assert.equal(locale.t('Defeat Moonvisitor'), 'Pokonaj Moonvisitor');
  } finally { locale.setLanguage('en'); }
});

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
  assert.match(rule('alien:perveesaurus'), /shift 6.*3,000.*50%/);
  assert.match(rule('incident:slimey'), /halfway through shift 7.*14, 21, 28 and 35.*waits/i);
  assert.match(rule('alienDefeat:slimey'), /reducing its HP to zero.*shift 7/i);
  locale.setLanguage('pl');
  assert.match(rule('incident:slimey'), /połowie zmiany 7.*14, 21, 28 i 35/);
  assert.match(rule('alienDefeat:slimey'), /PŻ do zera.*zmiany 7/);
  locale.setLanguage('en');
  assert.match(rule('alienKill:mine'), /Purchase.*mine/i);
  assert.match(rule('elevatorRarity:legendary'), /three|3/i);
});

test('alien sightings and weapon purchases unlock once and persist', () => {
  const s = sim.createState(20);
  assert.ok(s.achievements.unlocked['elevatorModel:rattlebox']);
  s.day = 2;
  s.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.achievements.unlocked['alien:curvinox'], true);
  assert.equal(s.achievements.unlocked['alien:scoorvol'], true);
  s.money = 100000;
  assert.equal(sim.buyUpgrade(s, 'starPatrol').ok, true);
  for (const key of ['patrolMinigun', 'patrolGrenades', 'patrolBomb', 'patrolDynamite', 'patrolPooMine']) {
    assert.equal(sim.buyUpgrade(s, key).ok, true);
    assert.equal(s.achievements.unlocked['upgrade:' + key], true);
    assert.equal(sim.buyUpgrade(s, key).ok, false);
  }
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.achievements, s.achievements);
  assert.equal(loaded.money, s.money);
});

test('model, mystery rarity and ability achievements follow actual installations', () => {
  for (const [min, max, rarity, count] of [[0.25, 1, 'rare', 1], [0.05, 0.25, 'ultraRare', 2], [0, 0.05, 'legendary', 3]]) {
    const s = sim.createState(15);
    s.money = 100000;
    assert.equal(sim.buyModel(s, 'campaign1', 0).ok, false);
    assert.equal(s.achievements.unlocked['elevatorModel:campaign1'], undefined);
    assert.equal(sim.buyModel(s, 'steady', 0).ok, true);
    assert.equal(s.achievements.unlocked['elevatorModel:steady'], true);
    for (let seed = 1; ; seed++) {
      s.seed = seed;
      const roll = sim._rnd(s);
      if (roll >= min && roll < max) { s.seed = seed; break; }
    }
    assert.equal(sim.buyMysteryElevator(s, 0, 'motor').ok, true);
    const e = s.elevators[0];
    assert.equal(e.abilities.length, count);
    assert.equal(s.achievements.unlocked['elevatorRarity:special'], true);
    assert.equal(s.achievements.unlocked['elevatorRarity:' + rarity], true);
    assert.equal(s.achievements.unlocked['elevatorModel:' + e.model], true);
    for (const ability of e.abilities) assert.equal(s.achievements.unlocked['elevatorAbility:' + ability], true);
    assert.deepEqual(sim.deserialize(sim.serialize(s)).achievements, s.achievements);
  }
});

test('legacy saves silently index owned cabins and weapons without inventing kill history', () => {
  const s = sim.createState(25);
  s.money = 100000;
  s.upgrades.starPatrol = true;
  s.upgrades.patrolBomb = true;
  assert.equal(sim.buyMysteryElevator(s, 0, 'motor').ok, true);
  const old = JSON.parse(sim.serialize(s));
  const e = old.elevators[0];
  old.achievements.unlocked = {};
  delete old.achievements.collectionIndexed;
  const loaded = sim.deserialize(JSON.stringify(old));
  assert.equal(loaded.money, old.money);
  assert.equal(loaded.achievements.unlocked['upgrade:patrolBomb'], true);
  assert.equal(loaded.achievements.unlocked['elevatorModel:' + e.model], true);
  assert.equal(loaded.achievements.unlocked['elevatorRarity:special'], true);
  for (const ability of e.abilities) assert.equal(loaded.achievements.unlocked['elevatorAbility:' + ability], true);
  assert.equal(loaded.achievements.unlocked['alienKill:bomb'], undefined);
  assert.deepEqual(sim.deserialize(sim.serialize(loaded)).achievements, loaded.achievements);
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
  assert.deepEqual(loaded.achievements, { unlocked: { 'elevatorModel:rattlebox': true }, toilets: 0, presents: 0, upgradesIndexed: true, collectionIndexed: true });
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
