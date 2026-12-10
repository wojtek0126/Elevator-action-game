const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
require('../js/render.js');
const { sim, config, render, locale } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function seedFor(predicate) {
  for (let seed = 0; seed < 10000; seed++) {
    const random = { seed };
    if (predicate(() => sim._rnd(random))) return seed;
  }
  throw new Error('No matching seed');
}

function santaEncounter() {
  const s = sim.createState(95);
  const victim = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(victim, { floor: 4, x: 340, state: 'waiting', replan: 100, patience: 100 });
  const santa = sim.addIncident(s, 'santa', 4, 340);
  return { s, santa, victim };
}

test('Santa gets exactly one seeded 50% arrival chance per shift, preserved across saves and pauses', () => {
  for (const arrives of [true, false]) {
    const s = sim.createState(90);
    s.seed = seedFor((rnd) => (rnd() < 0.5) === arrives);
    const before = sim.deserialize(sim.serialize(s));
    sim.advance(s, 0.05, { noPeople: true });
    sim.advance(before, 0.05, { noPeople: true });
    assert.equal(sim.serialize(before), sim.serialize(s));
    assert.equal(s.incidents.filter((inc) => inc.type === 'santa').length, arrives ? 1 : 0);
    assert.equal(s.incidents.filter((inc) => inc.type === 'grinch').length, 1);
    assert.equal(s.holidayRollDay, 1);
    const loaded = sim.deserialize(sim.serialize(s));
    sim.advance(loaded, 0.1, { noPeople: true });
    assert.equal(loaded.incidents.filter((inc) => inc.type === 'santa').length, arrives ? 1 : 0);
    s.dayEnded = true;
    const saved = sim.serialize(s);
    sim.advance(s, 5);
    assert.equal(sim.serialize(s), saved);
    sim.nextDay(s);
    s.incidents = s.incidents.filter((inc) => !['santa', 'grinch'].includes(inc.type));
    s.seed = seedFor((rnd) => rnd() < 0.5);
    sim.advance(s, 0.05, { noPeople: true });
    assert.equal(s.holidayRollDay, 2);
  }
});

test('holiday arrivals do not disappear behind the ordinary incident limit or duplicate active visits', () => {
  const s = sim.createState(94);
  for (let i = 0; i < config.TUNING.maxIncidentsBase; i++) sim.addIncident(s, 'mess', 4, 70);
  s.seed = seedFor((rnd) => rnd() < 0.5);
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(s.incidents.filter((inc) => inc.type === 'santa').length, 1);
  assert.equal(s.incidents.filter((inc) => inc.type === 'grinch').length, 1);
  sim.nextDay(s);
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(s.incidents.filter((inc) => inc.type === 'santa').length, 1);
  assert.equal(s.incidents.filter((inc) => inc.type === 'grinch').length, 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Santa leaves pee and vomit with a three-second animation and deterministic saves', () => {
  for (const antic of ['pee', 'vomit']) {
    const { s, santa } = santaEncounter();
    santa.mischiefT = config.TUNING.santaMischiefSeconds - 0.05;
    s.seed = seedFor((rnd) => (rnd() < 0.5) === (antic === 'pee'));
    advance(s, 0.05);
    assert.equal(santa.antic, antic);
    assert.equal(santa.anticT, 3);
    assert.ok(s.incidents.some((inc) => inc.type === 'mess' && inc.kind === 'Santa ' + antic && inc.foul));
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, 3.1);
    advance(loaded, 3.1);
    assert.equal(sim.serialize(s), sim.serialize(loaded));
    assert.equal(santa.antic, null);
    assert.equal(santa.anticT, 0);
  }
});

test('Santa harasses and punches nearby humans into a 30-second KO without HP loss', () => {
  const { s, santa, victim } = santaEncounter();
  santa.harassT = config.TUNING.harassmentSeconds - 0.05;
  s.seed = seedFor((rnd) => rnd() >= 0.2 && rnd() < config.TUNING.santaKnockoutChance);
  advance(s, 0.05);
  assert.equal(victim.state, 'knockedOut');
  assert.equal(victim.knockoutT, 30);
  assert.equal(victim.hp, 100);
  assert.equal(santa.strikeT, 0.8);
  assert.equal(santa.harassed, 1);
  const loaded = sim.deserialize(sim.serialize(s));
  // Keep the attacker busy elsewhere so recovery is not immediately followed by another attack.
  for (const state of [s, loaded]) {
    const attacker = state.incidents.find((inc) => inc.id === santa.id);
    Object.assign(attacker, { floor: 10, x: 340, antic: 'pee', anticT: 3 });
  }
  advance(s, 30);
  advance(loaded, 30);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  assert.notEqual(victim.state, 'knockedOut');
  assert.equal(victim.hp, 100);
  assert.equal(victim.knockoutCause, undefined);
});

test('Grinch runs to presents, visibly steals them and makes children generate SHP', () => {
  const s = sim.createState(96);
  const grinch = sim.addIncident(s, 'grinch', 2, 376);
  const present = s.furniture.find((item) => item.floor === 2 && item.kind === 'present');
  advance(s, 2.9);
  assert.equal(grinch.mode, 'stealing');
  assert.equal(present.stolen, false);
  const loaded = sim.deserialize(sim.serialize(s));
  const shp = s.shp;
  advance(s, 0.1);
  advance(loaded, 0.1);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  assert.equal(grinch.loot, 1);
  assert.equal(present.stolen, true);
  assert.equal(s.cryingChildren.length, 1);
  assert.equal(s.shp, shp + 5);
  // Stop further thefts while checking the exact crying cadence.
  grinch.knockoutT = 30;
  grinch.knockoutCause = 'crew';
  const beforeCrying = s.shp;
  advance(s, 5);
  assert.equal(s.shp, beforeCrying + 2);
  assert.ok(grinch.knockoutT > 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  sim.nextDay(s);
  assert.equal(s.cryingChildren.length, 0);
  assert.ok(s.furniture.filter((item) => item.kind === 'present').every((item) => !item.stolen));
});

test('police physically chase the Grinch, catch him and escort him to their vehicle', () => {
  const s = sim.createState(97);
  s.money = 10000;
  const grinch = sim.addIncident(s, 'grinch', 2, 350);
  assert.equal(sim.callService(s, 'police').ok, true);
  const police = s.responders[0];
  Object.assign(police, { phase: 'travel', floor: 2, x: 275, state: 'idle' });
  advance(s, 0.05);
  assert.equal(grinch.mode, 'fleeing');
  assert.notEqual(police.x, 275);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 12);
  advance(loaded, 12);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  for (let i = 0; i < 250 && s.incidents.includes(grinch); i++) advance(s, 1);
  assert.equal(s.over, null);
  assert.ok(!s.incidents.includes(grinch), 'police should actually catch and remove the thief');
  assert.ok(s.events.some((event) => event.text && event.text.includes('escorted to the police car')));
});

test('police can collect Santa-knocked-out visitors without leaving stale knockout state in saves', () => {
  const s = sim.createState(104);
  const p = sim.spawnPerson(s, 4, 0, 'drunk');
  Object.assign(p, { floor: 4, x: 340, state: 'knockedOut', knockoutState: 'waiting',
    knockoutT: 30, knockoutCause: 'santa' });
  assert.equal(sim.callService(s, 'police').ok, true);
  const police = s.responders[0];
  Object.assign(police, { phase: 'work', floor: 4, x: 340, state: 'idle' });
  advance(s, config.TUNING.policeCatchSeconds + 0.05);
  assert.equal(police.phase, 'escort');
  assert.equal(p.knockoutCause, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('manager and security knockouts require the right level, stamina and physical contact', () => {
  const s = sim.createState(98);
  const manager = s.crew[0];
  const grinch = sim.addIncident(s, 'grinch', 4, 350);
  const action = { floor: 4, x: 350, intent: { type: 'knockout', id: grinch.id } };
  assert.equal(sim.performAction(s, manager.id, action), false);
  Object.assign(manager, { level: 5, xp: config.TUNING.crewXpThresholds[4], stamina: 100, floor: 4, x: 300 });
  assert.equal(sim.performAction(s, manager.id, action), true);
  advance(s, 0.05);
  assert.equal(grinch.knockoutT, undefined, 'no remote knockouts');
  for (let i = 0; i < 200 && !grinch.knockoutT; i++) advance(s, 0.05);
  assert.ok(grinch.knockoutT > 29);
  assert.ok(manager.stamina <= 75);
  assert.ok(manager.strikeT > 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));

  const blobfish = sim.addIncident(s, 'blobfish', 4, manager.x);
  s.shp = 1000;
  s.danielMilestone = 1;
  Object.assign(manager, { level: 1, xp: 0, stamina: 100 });
  assert.equal(sim.performAction(s, manager.id, { intent: { type: 'knockout', id: blobfish.id } }), true);
  advance(s, 0.05);
  assert.ok(blobfish.knockoutT > 29);

  s.day = 3;
  s.money = 10000;
  Object.assign(s.upgrades, { cctv: true, securityBooth: true });
  const guard = sim.hire(s, 'security').crew;
  const santa = sim.addIncident(s, 'santa', 6, 340);
  const punch = { intent: { type: 'knockout', id: santa.id } };
  assert.equal(sim.performAction(s, guard.id, punch), false);
  Object.assign(guard, { level: 3, xp: config.TUNING.crewXpThresholds[2], stamina: 24, floor: 6, x: 340, patrol: false });
  assert.equal(sim.performAction(s, guard.id, punch), false);
  guard.stamina = 100;
  assert.equal(sim.performAction(s, guard.id, punch), true);
  advance(s, 0.05);
  assert.ok(santa.knockoutT > 29);
});

test('reindeer ride elevators, make messes and can be caught like other animals', () => {
  const s = sim.createState(99);
  const deer = sim.spawnPerson(s, 0, 4, 'reindeer');
  const e = s.elevators[0];
  Object.assign(deer, { state: 'riding', elev: e.id });
  e.riders.push(deer.id);
  s.seed = seedFor((rnd) => rnd() < config.PERSON_KINDS.reindeer.pooRate * 0.05);
  advance(s, 0.05);
  assert.equal(e.soiled, 'poo');
  e.riders = [];
  Object.assign(deer, { state: 'waiting', floor: 4, x: 340, replan: 100, elev: null });
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { floor: 4, x: 340 });
  const action = sim.crewActions(s, janitor.id, 4, 340).find((item) => item.intent?.type === 'catchAnimal');
  assert.ok(action);
  assert.equal(sim.performAction(s, janitor.id, action), true);
  advance(s, config.TUNING.animalCatchSeconds + 0.1);
  assert.ok(!s.people.includes(deer));
  assert.ok(s.events.some((event) => event.kind === 'animalCaught' && event.animal === 'reindeer'));
});

test('reindeer drop cash presents that only the manager can walk to and open once', () => {
  const s = sim.createState(100);
  const deer = sim.spawnPerson(s, 4, 0, 'reindeer');
  Object.assign(deer, { state: 'waiting', x: 340, replan: 100 });
  s.seed = seedFor((rnd) => rnd() < config.PERSON_KINDS.reindeer.floorPooRate * 0.05 && rnd() < 0.4);
  advance(s, 0.05);
  assert.equal(s.reindeerGifts.length, 1);
  const gift = s.reindeerGifts[0];
  const manager = s.crew[0];
  const janitor = s.crew.find((c) => c.role === 'janitor');
  const action = { intent: { type: 'openGift', id: gift.id } };
  assert.equal(sim.performAction(s, janitor.id, action), false);
  Object.assign(manager, { floor: 4, x: 300 });
  const money = s.money;
  assert.equal(sim.performAction(s, manager.id, action), true);
  advance(s, 0.05);
  assert.equal(s.money, money);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 2);
  advance(loaded, 2);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  assert.equal(s.money, money + gift.money);
  assert.equal(s.reindeerGifts.length, 0);
  assert.equal(sim.performAction(s, manager.id, action), false);
  assert.equal(s.money, money + gift.money);
});

test('old saves migrate holiday fields without RNG changes and malformed holiday saves are rejected', () => {
  const state = sim.createState(102);
  const old = JSON.parse(sim.serialize(state));
  delete old.holidayRollDay;
  delete old.reindeerGifts;
  delete old.cryingChildren;
  old.furniture.forEach((f) => delete f.stolen);
  const loaded = sim.deserialize(JSON.stringify(old));
  assert.equal(loaded.seed, state.seed);
  assert.equal(loaded.holidayRollDay, loaded.day);
  for (const edit of [
    (s) => { s.holidayRollDay = 100; },
    (s) => { s.reindeerGifts = [{ id: s.nextId++, floor: 4, x: 340, money: -5 }]; },
    (s) => { s.furniture[0].stolen = true; },
    (s) => { s.cryingChildren = [{ floor: 2, x: 340, remaining: 31, shpT: 0 }]; },
  ]) {
    const invalid = JSON.parse(sim.serialize(state));
    edit(invalid);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  }
  for (const [type, field, value] of [
    ['santa', 'anticT', 4], ['santa', 'mischiefT', -1], ['santa', 'strikeT', 9],
    ['grinch', 'stealT', 3], ['grinch', 'fleeT', 6], ['grinch', 'loot', -1],
  ]) {
    const invalid = sim.createState(102);
    const npc = sim.addIncident(invalid, type, 4, 340);
    npc[field] = value;
    assert.throws(() => sim.deserialize(sim.serialize(invalid)));
  }
});

test('Santa has distinct animated sprite actions; reindeer, gifts, theft and crying are visible', () => {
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
    const s = sim.createState(103);
    const santa = sim.addIncident(s, 'santa', 4, 70);
    const grinch = sim.addIncident(s, 'grinch', 4, 330, { mode: 'stealing', loot: 1 });
    const deer = sim.spawnPerson(s, 4, 0, 'reindeer');
    deer.x = 45;
    s.reindeerGifts.push({ id: s.nextId++, floor: 4, x: 90, money: 25 });
    s.cryingChildren.push({ floor: 2, x: 350, remaining: 30, shpT: 0 });
    const renderer = render.create({ width: 1000, height: 800, getContext: () => context() });
    const feet = renderer.feetY(4);
    const snapshots = [];
    for (const [mode, antic, strikeT] of [
      ['roaming', null, 0], ['harassing', null, 0], ['roaming', 'pee', 0],
      ['roaming', 'vomit', 0], ['harassing', null, 0.6],
    ]) {
      Object.assign(santa, { mode, antic, anticT: antic ? 3 : 0, strikeT });
      const before = sim.serialize(s);
      rectangles.length = 0;
      renderer.draw(s, 0, 0);
      const pose = rectangles.filter((r) => r.x >= 55 && r.x <= 86 && r.y > feet - 32 && r.y <= feet);
      snapshots.push(JSON.stringify(pose));
      rectangles.length = 0;
      renderer.draw(s, 0.18, 0);
      const animated = rectangles.filter((r) => r.x >= 55 && r.x <= 86 && r.y > feet - 32 && r.y <= feet);
      assert.notDeepEqual(animated, pose, mode + '/' + antic + ' must animate');
      assert.equal(sim.serialize(s), before);
    }
    assert.equal(new Set(snapshots).size, 5, 'each Santa action has a visibly different pose');
    assert.ok(rectangles.some((r) => r.color === '#81c34a'), 'Grinch skin is visible');
    assert.ok(rectangles.some((r) => r.color === '#d6bd8b'), 'reindeer antlers are visible');
    assert.equal(rectangles.filter((r) => r.color === '#357aaf').length, 1, 'a cash gift is drawn once, not once per furniture item');
    assert.ok(rectangles.some((r) => r.color === '#79dfff'), 'children shed animated tears');
    grinch.knockoutT = 28;
    santa.knockoutT = 29;
    assert.doesNotThrow(() => renderer.draw(s, 1, 0));
  } finally {
    globalThis.document = previous;
  }
});

test('new actions and festive events translate to Polish without losing cash amounts or names', () => {
  const previous = locale.getLanguage();
  try {
    locale.setLanguage('pl');
    assert.equal(locale.t('Open reindeer present'), 'Otwórz prezent od renifera');
    assert.equal(locale.t('You (Manager) opened a reindeer present: +$45!'), 'Ty (Kierownik) otwiera prezent od renifera: +$45!');
    assert.equal(locale.t('Drunken Santa knocked out Janek for 30 seconds!'), 'Pijany Mikołaj nokautuje: Janek na 30 sekund!');
    assert.equal(locale.t('Knock out Grinch (-25 stamina)'), 'Znokautuj: Grinch (-25 wytrzymałości)');
    assert.equal(locale.t('Catch Rudolph the reindeer (+7 XP)'), 'Złap renifera: Rudolph (+7 PD)');
  } finally {
    locale.setLanguage(previous);
  }
});
