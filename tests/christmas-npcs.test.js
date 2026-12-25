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

test('Santa and Grinch each get an independent seeded 50% chance per shift, preserved across saves and pauses', () => {
  for (const arrives of [true, false]) for (const grinchArrives of [true, false]) {
    const s = sim.createState(90);
    s.seed = seedFor((rnd) => (rnd() < 0.5) === arrives && (rnd() < 0.5) === grinchArrives);
    const before = sim.deserialize(sim.serialize(s));
    sim.advance(s, 0.05, { noPeople: true });
    sim.advance(before, 0.05, { noPeople: true });
    assert.equal(sim.serialize(before), sim.serialize(s));
    assert.equal(s.incidents.filter((inc) => inc.type === 'santa').length, arrives ? 1 : 0);
    assert.equal(s.incidents.filter((inc) => inc.type === 'grinch').length, grinchArrives ? 1 : 0);
    assert.equal(s.holidayRollDay, 1);
    const loaded = sim.deserialize(sim.serialize(s));
    sim.advance(loaded, 0.1, { noPeople: true });
    assert.equal(loaded.incidents.filter((inc) => inc.type === 'santa').length, arrives ? 1 : 0);
    assert.equal(loaded.incidents.filter((inc) => inc.type === 'grinch').length, grinchArrives ? 1 : 0);
    loaded.incidents = loaded.incidents.filter((inc) => inc.type !== 'grinch');
    sim.advance(loaded, 0.1, { noPeople: true });
    assert.equal(loaded.incidents.filter((inc) => inc.type === 'grinch').length, 0);
    s.dayEnded = true;
    const saved = sim.serialize(s);
    sim.advance(s, 5);
    assert.equal(sim.serialize(s), saved);
    sim.nextDay(s);
    s.incidents = s.incidents.filter((inc) => !['santa', 'grinch'].includes(inc.type));
    s.seed = seedFor((rnd) => rnd() < 0.5 && rnd() < 0.5);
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

test('Santa spray stains anyone in his tile or the tile ahead, never someone behind him', () => {
  const { s, santa, victim } = santaEncounter();
  const ahead = sim.spawnPerson(s, 4, 0, 'regular');
  const behind = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(victim, { floor: 4, x: santa.x, state: 'waiting' });
  Object.assign(ahead, { floor: 4, x: santa.x + 16, state: 'waiting' });
  Object.assign(behind, { floor: 4, x: santa.x - 16, state: 'waiting' });
  santa.face = 1;
  santa.mischiefT = config.TUNING.santaMischiefSeconds - 0.05;
  advance(s, 0.05);
  assert.ok(victim.stains?.pee || victim.stains?.vomit);
  assert.ok(ahead.stains?.pee || ahead.stains?.vomit);
  assert.equal(behind.stains, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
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

test('police and the Grinch have equal knockout outcomes; unconscious loot is dropped and dragged', () => {
  for (const officerWins of [true, false]) {
    const s = sim.createState(114);
    s.money = 10000;
    const grinch = sim.addIncident(s, 'grinch', 20, 200);
    grinch.presents = [42];
    grinch.loot = 1;
    assert.equal(sim.callService(s, 'police').ok, true);
    const officer = s.responders[0];
    Object.assign(officer, { phase: 'work', floor: 20, x: 200, state: 'idle',
      work: config.TUNING.policeCatchSeconds - 0.05 });
    s.seed = seedFor((rnd) => (rnd() < 0.5) === officerWins);
    advance(s, 0.05);
    if (officerWins) {
      assert.equal(officer.phase, 'escort');
      assert.equal(officer.dragging, true);
      assert.equal(grinch.knockoutCause, 'police');
      assert.equal(grinch.knockoutT, 30);
      assert.equal(grinch.loot, 0);
      assert.equal(s.reindeerGifts[0].money, 42);
      const loaded = sim.deserialize(sim.serialize(s));
      advance(s, 2);
      advance(loaded, 2);
      assert.equal(sim.serialize(s), sim.serialize(loaded));
      assert.equal(officer.dragging, true);
      assert.equal(grinch.escortedBy, officer.id);
      grinch.knockoutT = 0.05;
      advance(s, 0.05);
      assert.equal(officer.dragging, undefined);
      assert.equal(grinch.knockoutT, undefined);
      assert.equal(grinch.escortedBy, officer.id);
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    } else {
      assert.equal(officer.phase, 'knockedOut');
      assert.equal(officer.knockoutT, 30);
      assert.equal(grinch.knockoutT, undefined);
      const loaded = sim.deserialize(sim.serialize(s));
      advance(s, 5);
      advance(loaded, 5);
      assert.equal(sim.serialize(s), sim.serialize(loaded));
      assert.equal(officer.phase, 'knockedOut');
      advance(s, 25.05);
      assert.notEqual(officer.phase, 'knockedOut');
      assert.ok(s.events.some((event) => event.text === 'The police officer recovered and resumed the search.'));
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
  }
});

test('police drag an already knocked-out Grinch without another fight', () => {
  const s = sim.createState(115);
  const grinch = sim.addIncident(s, 'grinch', 4, 200);
  grinch.knockoutT = 25;
  grinch.knockoutCause = 'crew';
  assert.equal(sim.callService(s, 'police').ok, true);
  const officer = s.responders[0];
  Object.assign(officer, { phase: 'travel', floor: 4, x: 200, state: 'idle' });
  advance(s, 0.05);
  assert.equal(officer.phase, 'escort');
  assert.equal(officer.dragging, true);
  assert.equal(grinch.escortedBy, officer.id);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Grinch heads to the exit when no presents remain, even with police assigned', () => {
  const s = sim.createState(112);
  for (const gift of s.furniture.filter((item) => item.kind === 'present')) gift.stolen = true;
  const grinch = sim.addIncident(s, 'grinch', 2, sim.STAIRS_CX);
  assert.equal(sim.callService(s, 'police').ok, true);
  advance(s, 1);
  assert.equal(grinch.exiting, true);
  assert.equal(grinch.mode, 'stairs');
  s.reindeerGifts.push({ id: s.nextId++, floor: 2, x: sim.STAIRS_CX, money: 25 });
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 22);
  advance(loaded, 22);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  assert.ok(!s.incidents.includes(grinch));
  assert.equal(s.reindeerGifts.length, 1);
  assert.ok(s.events.some((event) => event.text && event.text.includes('left after finding no presents')));
});

test('an airborne present still counts as a remaining present for the Grinch', () => {
  const s = sim.createState(113);
  const presents = s.furniture.filter((item) => item.kind === 'present');
  presents.forEach((item) => { item.stolen = true; });
  const gift = presents.find((item) => item.floor === 2);
  Object.assign(gift, { stolen: false, spent: true, flight: { from: gift.x, to: gift.x - 20, elapsed: 0, tick: 0 } });
  const grinch = sim.addIncident(s, 'grinch', 2, 200);
  advance(s, 0.05);
  assert.equal(grinch.exiting, false);
  assert.equal(grinch.mode, 'roaming');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  advance(s, 2);
  assert.equal(gift.flight, null);
  assert.equal(grinch.exiting, false);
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
  const joy = s.joyTotal;
  const dailyJoy = s.stats.joyDay;
  assert.equal(sim.performAction(s, manager.id, action), true);
  advance(s, 0.05);
  assert.equal(s.money, money);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 2);
  advance(loaded, 2);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  assert.equal(s.money, money + gift.money);
  assert.equal(s.joyTotal, joy + config.TUNING.positiveTaskJoy);
  assert.equal(s.stats.joyDay, dailyJoy + config.TUNING.positiveTaskJoy);
  assert.equal(s.reindeerGifts.length, 0);
  assert.equal(sim.performAction(s, manager.id, action), false);
  assert.equal(s.money, money + gift.money);
  assert.equal(s.joyTotal, joy + config.TUNING.positiveTaskJoy);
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
  const images = [];
  function context() {
    let transform = { x: 0, y: 0, sx: 1, sy: 1 };
    const stack = [];
    return new Proxy({
      save() { stack.push({ ...transform }); },
      restore() { transform = stack.pop(); },
      translate(x, y) { transform.x += x * transform.sx; transform.y += y * transform.sy; },
      scale(x, y) { transform.sx *= x; transform.sy *= y; },
      fillRect(x, y, width, height) {
        rectangles.push({
          x: transform.x + x * transform.sx, y: transform.y + y * transform.sy,
          width: width * transform.sx, height: height * transform.sy, color: this.fillStyle,
        });
      },
      drawImage(image, x, y) {
        images.push({ x: transform.x + x * transform.sx, y: transform.y + y * transform.sy, image });
      },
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
      images.length = 0;
      renderer.draw(s, 0, 0);
      const pose = rectangles.filter((r) => r.x >= 48 && r.x <= 105 && r.y > feet - 24 && r.y <= feet);
      const santaParts = rectangles.filter((r) => r.x >= 55 && r.x <= 105 && r.y >= feet - 35 && r.y <= feet &&
        ['#cb283b', '#e13d49', '#e5b094', '#fff6e3', '#a32e32', '#c7e472', '#ffe480', '#ffdba4'].includes(r.color));
      assert.ok(santaParts.some((r) => r.color === '#cb283b'));
      assert.ok(santaParts.every((r) => r.y >= feet - 22), 'Santa and action text stay below the ceiling');
      const indicator = images.find((image) => image.x === 81 && image.image.width === 10);
      assert.ok(indicator && indicator.y >= feet - 22, 'Santa indicator stays below the ceiling');
      snapshots.push(JSON.stringify(pose));
      rectangles.length = 0;
      renderer.draw(s, 0.18, 0);
      const animated = rectangles.filter((r) => r.x >= 48 && r.x <= 105 && r.y > feet - 24 && r.y <= feet);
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

test('Santa pee and vomit leave visibly different colored pools', () => {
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
    const s = sim.createState(111);
    sim.addIncident(s, 'mess', 4, 160, { kind: 'Santa pee', foul: true });
    sim.addIncident(s, 'mess', 4, 220, { kind: 'Santa vomit', foul: true });
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    renderer.draw(s, 0, 0);
    const y = render.feetY(4);
    assert.ok(rectangles.some((r) => r.x === 155 && r.y === y - 2 && r.color === '#fdd835'));
    assert.ok(rectangles.some((r) => r.x === 215 && r.y === y - 2 && r.color === '#91a34e'));
    assert.ok(!rectangles.some((r) => r.x === 155 && r.y === y - 2 && r.color === '#91a34e'));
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

test('only the manager opens tree presents once, for $10 to $100, including after saving en route', () => {
  for (let seed = 0; seed < 30; seed++) {
    const s = sim.createState(seed);
    const gift = s.furniture.find((item) => item.floor === 2 && item.kind === 'present');
    const index = s.furniture.indexOf(gift);
    const manager = s.crew[0];
    const janitor = s.crew.find((c) => c.role === 'janitor');
    const action = { intent: { type: 'openTreeGift', index } };
    assert.equal(sim.performAction(s, janitor.id, action), false);
    Object.assign(manager, { floor: 2, x: 340 });
    s.superBoostT = 30;
    assert.ok(sim.crewActions(s, manager.id, 2, gift.x).some((a) => a.intent?.type === 'openTreeGift'));
    assert.equal(sim.performAction(s, manager.id, action), true);
    const loaded = sim.deserialize(sim.serialize(s));
    const money = s.money;
    const joy = s.joyTotal;
    const dailyJoy = s.stats.joyDay;
    advance(s, 3);
    advance(loaded, 3);
    assert.equal(sim.serialize(s), sim.serialize(loaded));
    assert.ok(s.money - money >= 10 && s.money - money <= 100);
    assert.equal(s.joyTotal, joy + 4 * config.TUNING.positiveTaskJoy);
    assert.equal(s.stats.joyDay, dailyJoy + 4 * config.TUNING.positiveTaskJoy);
    assert.equal(gift.stolen, true);
    assert.equal(sim.performAction(s, manager.id, action), false);
    assert.equal(s.joyTotal, joy + 4 * config.TUNING.positiveTaskJoy);
  }
});

test('Grinch steals loose gifts and drops their original values with tree loot when knocked out', () => {
  const s = sim.createState(107);
  const grinch = sim.addIncident(s, 'grinch', 4, 250);
  const gift = { id: s.nextId++, floor: 4, x: 250, money: 57 };
  s.reindeerGifts.push(gift);
  advance(s, 3);
  assert.equal(s.reindeerGifts.length, 0);
  assert.deepEqual(grinch.presents, [57]);
  assert.equal(s.cryingChildren[0].state, 'chasing');
  // Another stolen present must also be recovered without losing its value.
  grinch.presents.push(100);
  grinch.loot++;
  const manager = s.crew[0];
  Object.assign(manager, { level: 5, xp: config.TUNING.crewXpThresholds[4], stamina: 100, floor: 4, x: grinch.x });
  assert.equal(sim.performAction(s, manager.id, { intent: { type: 'knockout', id: grinch.id } }), true);
  advance(s, 0.05);
  assert.equal(grinch.loot, 0);
  assert.deepEqual(s.reindeerGifts.map((item) => item.money), [57, 100]);
  assert.ok(s.reindeerGifts.every((item) => item.source === 'recovered'));
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
});

test('children pursue the Grinch and either KO him or themselves, preserving the outcome across saves', () => {
  for (const succeeds of [true, false]) {
    const s = sim.createState(108);
    const grinch = sim.addIncident(s, 'grinch', 4, 250);
    s.reindeerGifts.push({ id: s.nextId++, floor: 4, x: 250, money: 31 });
    advance(s, 3);
    const child = s.cryingChildren[0];
    child.x = grinch.x;
    s.seed = seedFor((rnd) => (rnd() < 0.25) === succeeds);
    advance(s, 0.05);
    assert.equal(child.state, 'scuffling');
    assert.equal(child.scuffleWin, succeeds);
    const grinchX = grinch.x;
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, 1);
    advance(loaded, 1);
    assert.equal(sim.serialize(s), sim.serialize(loaded));
    assert.equal(child.state, 'scuffling');
    assert.equal(grinch.x, grinchX, 'Grinch remains in contact during the scuffle');
    advance(s, 1);
    advance(loaded, 1);
    assert.equal(sim.serialize(s), sim.serialize(loaded));
    assert.equal(child.state, succeeds ? 'crying' : 'knockedOut');
    if (succeeds) {
      assert.equal(grinch.knockoutCause, 'children');
      assert.ok(grinch.knockoutT > 29);
      assert.equal(s.reindeerGifts[0].money, 31);
    } else {
      assert.equal(child.knockoutT, 30);
      assert.equal(grinch.loot, 1);
    }
    advance(s, 2);
    advance(loaded, 2);
    assert.equal(sim.serialize(s), sim.serialize(loaded));
  }
});

test('children follow the Grinch up stairs instead of teleporting to another floor', () => {
  const s = sim.createState(109);
  const grinch = sim.addIncident(s, 'grinch', 5, 200);
  const child = { floor: 4, x: 8, remaining: 30, shpT: 0, state: 'chasing', stairsT: 0, stairsDir: 0 };
  s.cryingChildren.push(child);
  advance(s, 0.05);
  assert.equal(child.floor, 4);
  assert.equal(child.stairsDir, 1);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, config.TUNING.stairsSecondsPerFloor + 0.1);
  advance(loaded, config.TUNING.stairsSecondsPerFloor + 0.1);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  assert.equal(child.floor, 5);
});

test('a scuffle can be interrupted and never starts after the children stop crying', () => {
  const s = sim.createState(225);
  const grinch = sim.addIncident(s, 'grinch', 4, 250);
  s.reindeerGifts.push({ id: s.nextId++, floor: 4, x: 250, money: 25 });
  const child = { floor: 4, x: 250, remaining: 0.01, shpT: 0, state: 'chasing', stairsT: 0, stairsDir: 0 };
  s.cryingChildren.push(child);
  advance(s, 0.05);
  assert.equal(s.cryingChildren.length, 0);
  assert.equal(grinch.knockoutT, undefined);
  Object.assign(child, { remaining: 10, x: grinch.x });
  s.cryingChildren.push(child);
  advance(s, 0.05);
  assert.equal(child.state, 'scuffling');
  grinch.knockoutT = 30;
  grinch.knockoutCause = 'crew';
  advance(s, 0.05);
  assert.equal(child.state, 'crying');
  assert.equal(child.scuffleT, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('children and Grinch scuffle visibly and a knocked-out child falls over', () => {
  const previous = globalThis.document;
  const rectangles = [];
  const rotations = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      rotate(angle) { rotations.push(angle); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const s = sim.createState(226);
    const grinch = sim.addIncident(s, 'grinch', 4, 250);
    s.reindeerGifts.push({ id: s.nextId++, floor: 4, x: 250, money: 25 });
    const child = { floor: 4, x: 250, remaining: 10, shpT: 0, state: 'chasing', stairsT: 0, stairsDir: 0 };
    s.cryingChildren.push(child);
    s.seed = seedFor((rnd) => rnd() >= 0.25);
    advance(s, 0.05);
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const before = sim.serialize(s);
    const y = render.feetY(4);
    const snapshot = (time) => {
      rectangles.length = 0;
      renderer.draw(s, time, 0);
      return rectangles.filter((r) => r.x >= 225 && r.x <= 270 && r.y >= y - 18 && r.y <= y);
    };
    const first = snapshot(0);
    const second = snapshot(0.13);
    assert.ok(first.some((r) => r.color === '#ffb357'), 'a visible impact appears between them');
    assert.notDeepEqual(first, second, 'the scuffle changes pose');
    assert.equal(sim.serialize(s), before);
    advance(s, 2.2);
    assert.equal(child.state, 'knockedOut');
    rotations.length = 0;
    renderer.draw(s, 1, 0);
    assert.ok(rotations.some((angle) => angle < -0.1 && angle > -Math.PI / 2), 'children visibly fall');
  } finally {
    globalThis.document = previous;
  }
});

test('children have shorter outlined sprites and fallen children and visitors retain detailed poses', () => {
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
    const s = sim.createState(227);
    const p = sim.spawnPerson(s, 4, 0, 'regular');
    Object.assign(p, { x: 200, state: 'knockedOut', knockoutState: 'waiting', knockoutT: 25 });
    const child = { floor: 4, x: 300, remaining: 20, shpT: 0, state: 'crying', stairsT: 0, stairsDir: 0 };
    s.cryingChildren.push(child);
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const y = render.feetY(4);
    renderer.draw(s, 0, 0);
    assert.ok(rectangles.some((r) => r.color === '#171c28' && r.x === 297 && r.y === y - 10 && r.height === 5));
    assert.ok(rectangles.some((r) => r.color === '#171c28' && r.x === 297 && r.y === y - 6 && r.height === 4));
    assert.ok(rectangles.some((r) => r.color === '#171c28' && r.x === 193 && r.y === y - 5 && r.width === 5));
    const skin = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524'][p.look[0] % 4];
    assert.ok(rectangles.some((r) => r.color === skin && r.x === 200 && r.y === y - 1));

    Object.assign(child, { state: 'knockedOut', knockoutT: 25, koId: s.nextId++,
      childStains: [{ pee: true, vomit: true }, { pee: true, vomit: true }] });
    rectangles.length = 0;
    renderer.draw(s, 1, 0);
    for (const x of [300, 288]) {
      assert.ok(rectangles.some((r) => r.color === '#171c28' && r.x === x - 7 && r.y === y - 4 && r.width === 5));
      assert.ok(rectangles.some((r) => r.color === '#efc39a' && r.x === x && r.y === y - 1));
      assert.ok(rectangles.some((r) => r.color === '#fdd835' && r.x === x - 2 && r.y === y - 2));
      assert.ok(rectangles.some((r) => r.color === '#91a34e' && r.x === x - 1 && r.y === y - 2));
    }
  } finally {
    globalThis.document = previous;
  }
});

test('Santa leaves occasional manager-only cash presents and saves his gift timer', () => {
  const s = sim.createState(110);
  const santa = sim.addIncident(s, 'santa', 4, 200);
  santa.giftT = config.TUNING.santaGiftSeconds - 0.05;
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 0.05);
  advance(loaded, 0.05);
  assert.equal(sim.serialize(s), sim.serialize(loaded));
  assert.equal(s.reindeerGifts.length, 1);
  const gift = s.reindeerGifts[0];
  assert.equal(gift.source, 'santa');
  assert.ok(gift.money >= 10 && gift.money <= 100);
  const manager = s.crew[0];
  Object.assign(manager, { floor: gift.floor, x: gift.x });
  const before = s.money;
  assert.equal(sim.performAction(s, manager.id, { intent: { type: 'openGift', id: gift.id } }), true);
  advance(s, 0.05);
  assert.equal(s.money, before + gift.money);
});

test('Santa occasionally shouts his catchphrase and the speech survives saving', () => {
  const { s, santa } = santaEncounter();
  santa.age = 44.95;
  advance(s, 0.05);
  assert.equal(santa.shoutT, 3);
  assert.ok(s.events.some((event) => event.text === 'Drunken Santa shouts: "HO HO STUPID HO"!'));
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 2);
  advance(loaded, 2);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  advance(s, 1.1);
  assert.equal(santa.shoutT, undefined);
});

test('Santa physically visits every tree, leaves a present there and resumes his route after saving', () => {
  const s = sim.createState(215);
  const santa = sim.addIncident(s, 'santa', 0, 30);
  const trees = s.furniture.map((tree, index) => ({ tree, index })).filter(({ tree }) => tree.kind === 'tree');
  for (let i = 0; i < 20; i++) {
    s.reindeerGifts.push({ id: s.nextId++, floor: 3, x: 100 + i, money: 25 });
  }
  let elapsed = 0;
  while (elapsed < 250 && santa.visitedTrees.length === 0) {
    advance(s, 1);
    elapsed++;
  }
  assert.ok(santa.visitedTrees.length > 0 && santa.visitedTrees.length < trees.length);
  const loaded = sim.deserialize(sim.serialize(s));
  for (; elapsed < 4000 && santa.visitedTrees.length < trees.length; elapsed++) {
    if (s.dayEnded) {
      sim.nextDay(s);
      sim.nextDay(loaded);
    }
    advance(s, 1);
    advance(loaded, 1);
    assert.equal(sim.serialize(loaded), sim.serialize(s));
  }
  assert.deepEqual(new Set(santa.visitedTrees), new Set(trees.map(({ index }) => index)));
  assert.deepEqual(new Set(santa.visitedToilets), new Set(config.TOILETS.map((toilet) => toilet.floor)));
  const deliveries = s.events.filter((e) => e.text === 'Drunken Santa left a present by a Christmas tree!');
  assert.equal(deliveries.length, trees.length);
  for (const { tree } of trees) {
    assert.equal(deliveries.filter((e) => e.floor === tree.floor && e.x === tree.x).length, 1);
    assert.ok(s.reindeerGifts.some((gift) => gift.source === 'santa' && gift.floor === tree.floor && gift.x === tree.x &&
      gift.money >= 10 && gift.money <= 100));
  }
  advance(s, 0.05);
  assert.ok(s.incidents.includes(santa), 'Santa stays after completing the route');
});

test('Santa keeps roaming indefinitely, including after knockout and across shifts', () => {
  const s = sim.createState(235);
  const santa = sim.addIncident(s, 'santa', 4, 200);
  santa.visitedTrees = s.furniture.map((tree, index) => tree.kind === 'tree' ? index : -1).filter((index) => index >= 0);
  santa.visitedToilets = config.TOILETS.map((toilet) => toilet.floor);
  santa.age = config.TUNING.holidayVisitSeconds + 500;
  santa.knockoutT = 0.1;
  santa.knockoutCause = 'crew';
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.ok(s.incidents.includes(santa));
  assert.equal(santa.knockoutT, undefined);
  const start = { floor: santa.floor, x: santa.x };
  advance(s, 12);
  assert.ok(s.incidents.includes(santa));
  assert.ok(santa.floor !== start.floor || santa.x !== start.x);
  sim.nextDay(s);
  assert.ok(s.incidents.includes(santa));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('knocked-out children stop crying and recover after 30 seconds or a medic revives them', () => {
  for (const revive of [false, true]) {
    const s = sim.createState(236);
    const grinch = sim.addIncident(s, 'grinch', 4, 250);
    const children = { floor: 4, x: 250, remaining: 12, shpT: 4,
      state: 'scuffling', scuffleT: 0.05, scuffleGrinch: grinch.id, scuffleWin: false, stairsT: 0, stairsDir: 0 };
    s.cryingChildren.push(children);
    advance(s, 0.05);
    assert.equal(children.state, 'knockedOut');
    assert.equal(children.knockoutT, 30);
    assert.equal(children.remaining, 12);
    const shp = s.shp;
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, 5);
    advance(loaded, 5);
    assert.equal(sim.serialize(loaded), sim.serialize(s));
    assert.equal(s.shp, shp);
    assert.equal(children.remaining, 12);
    if (revive) {
      const medic = s.crew.find((worker) => worker.role === 'medic');
      Object.assign(medic, { floor: 4, x: 220, state: 'idle' });
      const action = sim.crewActions(s, medic.id, 4, 250).find((item) => item.intent?.type === 'reviveChildren');
      assert.ok(action);
      const xp = medic.xp;
      assert.equal(sim.performAction(s, medic.id, action), true);
      assert.equal(children.state, 'knockedOut', 'revival requires physical contact');
      const enRoute = sim.deserialize(sim.serialize(s));
      advance(s, 6);
      advance(enRoute, 6);
      assert.equal(sim.serialize(enRoute), sim.serialize(s));
      assert.equal(children.state, 'crying');
      assert.equal(children.knockoutT, undefined);
      assert.equal(children.koId, undefined);
      assert.ok(medic.xp > xp);
    } else {
      advance(s, 24.9);
      assert.equal(children.state, 'knockedOut');
      advance(s, 0.1);
      assert.equal(children.state, 'crying');
      assert.ok(s.cryingChildren.includes(children));
      assert.equal(children.remaining, 12);
      assert.equal(children.knockoutT, undefined);
    }
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('children recovering naturally cancel an en-route revival, and malformed KO saves are rejected', () => {
  const s = sim.createState(238);
  const grinch = sim.addIncident(s, 'grinch', 4, 250);
  const children = { floor: 4, x: 250, remaining: 10, shpT: 0,
    state: 'scuffling', scuffleT: 0.05, scuffleGrinch: grinch.id, scuffleWin: false, stairsT: 0, stairsDir: 0 };
  s.cryingChildren.push(children);
  advance(s, 0.05);
  children.knockoutT = 0.1;
  const medic = s.crew.find((worker) => worker.role === 'medic');
  Object.assign(medic, { floor: 0, x: 100, state: 'idle' });
  const action = sim.crewActions(s, medic.id, 4, 250).find((item) => item.intent?.type === 'reviveChildren');
  assert.equal(sim.performAction(s, medic.id, action), true);
  const saved = JSON.parse(sim.serialize(s));
  saved.cryingChildren[0].knockoutT = -1;
  assert.throws(() => sim.deserialize(JSON.stringify(saved)));
  advance(s, 0.1);
  assert.equal(children.state, 'crying');
  assert.equal(medic.goal, null);
});

test('old knocked-out children saves migrate their recovery and persist across shifts', () => {
  const s = sim.createState(237);
  s.cryingChildren.push({ floor: 4, x: 250, remaining: 13, shpT: 2, state: 'knockedOut', stairsT: 0, stairsDir: 0 });
  const old = sim.deserialize(sim.serialize(s));
  const children = old.cryingChildren[0];
  assert.equal(children.knockoutT, 13);
  assert.equal(children.remaining, config.TUNING.childrenCrySeconds);
  assert.equal(old.seed, s.seed);
  sim.nextDay(old);
  assert.equal(old.cryingChildren[0], children);
  advance(old, 13);
  assert.equal(children.state, 'crying');
  assert.ok(old.cryingChildren.includes(children));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(old)));
});

test('Santa occupies a WC, leaves visible cleanable dirt, and resumes identically after saving', () => {
  const s = sim.createState(230);
  const toilet = config.TOILETS.find((spot) => spot.floor === 4);
  const santa = sim.addIncident(s, 'santa', toilet.floor, toilet.x);
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  advance(s, 0.05);
  assert.equal(santa.santaWcT, config.WC.seconds);
  assert.equal(sim.toiletOccupancy(s, toilet.floor), 1);
  advance(s, 4);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 11);
  advance(loaded, 11);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.equal(sim.toiletOccupancy(s, toilet.floor), 0);
  assert.deepEqual(santa.visitedToilets, [toilet.floor]);
  const mess = s.incidents.find((inc) => inc.kind === 'dirty toilet' && inc.floor === toilet.floor);
  assert.ok(mess && Object.values(mess.dirt).some((amount) => amount > 50));
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: toilet.floor, x: toilet.x });
  advance(s, config.INCIDENTS.mess.work + 0.1);
  assert.ok(!s.incidents.includes(mess));
});

test('Santa skips unavailable WCs and interruptions release occupancy without leaving dirt', () => {
  for (const interruption of ['jam', 'knockout', 'security']) {
    const s = sim.createState(231);
    const toilet = config.TOILETS.find((spot) => spot.floor === 4);
    const santa = sim.addIncident(s, 'santa', toilet.floor, toilet.x);
    advance(s, 0.05);
    assert.equal(santa.santaWcT, config.WC.seconds);
    if (interruption === 'jam') sim.addIncident(s, 'toiletjam', toilet.floor, toilet.x);
    if (interruption === 'knockout') {
      santa.knockoutT = 10;
      santa.knockoutCause = 'crew';
    }
    if (interruption === 'security') {
      s.day = 20;
      s.money = 100000;
      s.upgrades.cctv = true;
      s.upgrades.securityBooth = true;
      const guard = sim.hire(s, 'security').crew;
      Object.assign(guard, { floor: toilet.floor, x: toilet.x, patrol: false, state: 'idle' });
    }
    advance(s, 0.05);
    assert.equal(santa.santaWcT, 0, interruption);
    assert.equal(sim.toiletOccupancy(s, toilet.floor), 0, interruption);
    assert.deepEqual(santa.visitedToilets, []);
    assert.ok(!s.incidents.some((inc) => inc.kind === 'dirty toilet'));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
  const s = sim.createState(232);
  const toilet = config.TOILETS.find((spot) => spot.floor === 4);
  sim.addIncident(s, 'toiletjam', toilet.floor, toilet.x);
  const santa = sim.addIncident(s, 'santa', toilet.floor, toilet.x);
  advance(s, 0.05);
  assert.equal(santa.santaWcT, 0);
  const full = sim.createState(233);
  for (let i = 0; i < config.WC.capacity; i++) {
    const person = sim.spawnPerson(full, 2, 8, 'regular');
    assert.equal(sim.visitCanteen(full, person), true);
    Object.assign(person, { floor: toilet.floor, x: toilet.x, state: 'dining' });
    Object.assign(person.dining, { phase: 'using', toilet: toilet.floor, timer: 10 });
  }
  const waitingSanta = sim.addIncident(full, 'santa', toilet.floor, toilet.x);
  advance(full, 0.05);
  assert.equal(waitingSanta.santaWcT, 0);
  assert.equal(sim.toiletOccupancy(full, toilet.floor), config.WC.capacity);
});

test('police interrupt Santa inside the WC as soon as they make contact', () => {
  const s = sim.createState(234);
  const toilet = config.TOILETS.find((spot) => spot.floor === 4);
  const santa = sim.addIncident(s, 'santa', toilet.floor, toilet.x);
  advance(s, 0.05);
  assert.equal(santa.santaWcT, config.WC.seconds);
  assert.equal(sim.callService(s, 'police').ok, true);
  const police = s.responders[0];
  Object.assign(police, { phase: 'travel', floor: toilet.floor, x: toilet.x, state: 'idle' });
  advance(s, 0.05);
  assert.equal(police.phase, 'work');
  assert.equal(santa.santaWcT, 0);
  assert.equal(sim.toiletOccupancy(s, toilet.floor), 0);
  assert.deepEqual(santa.visitedToilets, []);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('security escorts Santa down the stairs and out of the lobby, including after saving', () => {
  const s = sim.createState(235);
  s.day = 3;
  s.money = 10000;
  Object.assign(s.upgrades, { cctv: true, securityBooth: true });
  const guard = sim.hire(s, 'security').crew;
  Object.assign(guard, { floor: 4, x: 340, patrol: false });
  const santa = sim.addIncident(s, 'santa', 4, 340);
  assert.equal(sim.callService(s, 'police').ok, true);
  advance(s, 5.2);
  assert.equal(santa.securityEscort, guard.id);
  assert.equal(santa.detained, true);
  assert.equal(guard.goal.intent.type, 'escortSanta');
  assert.equal(santa.responder, null);
  assert.equal(sim.callService(s, 'police').ok, false, 'Santa does not receive a second responder');
  const capturedAt = santa.x;
  advance(s, 1);
  assert.ok(santa.x < capturedAt);
  assert.equal(santa.floor, guard.floor);
  assert.ok(s.incidents.includes(santa));
  for (let i = 0; i < 500 && guard.state !== 'stairs'; i++) advance(s, 0.2);
  assert.equal(guard.state, 'stairs');
  advance(s, 0.2);
  assert.equal(santa.mode, 'stairs');
  assert.equal(santa.stairsT, guard.stairsT);
  const loaded = sim.deserialize(sim.serialize(s));
  for (let i = 0; i < 1000 && s.incidents.includes(santa); i++) {
    advance(s, 0.2);
    advance(loaded, 0.2);
  }
  assert.ok(!s.incidents.includes(santa), 'Santa leaves only after reaching the lobby exit');
  assert.equal(guard.floor, 0);
  assert.equal(guard.x, 6);
  assert.ok(!loaded.incidents.some((inc) => inc.id === santa.id));
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

test('a new order interrupts the guard escort and releases Santa', () => {
  const s = sim.createState(236);
  s.day = 3;
  s.money = 10000;
  Object.assign(s.upgrades, { cctv: true, securityBooth: true });
  const guard = sim.hire(s, 'security').crew;
  Object.assign(guard, { floor: 4, x: 340, patrol: false });
  const santa = sim.addIncident(s, 'santa', 4, 340);
  advance(s, 5.2);
  assert.equal(santa.securityEscort, guard.id);
  assert.equal(sim.commandCrew(s, guard.id, 4, 500), true);
  assert.equal(santa.securityEscort, undefined);
  assert.equal(santa.detained, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  advance(s, 1);
  assert.ok(s.incidents.includes(santa));
});

test('an incapacitated escort releases Santa instead of leaving him detained', () => {
  const s = sim.createState(237);
  s.day = 3;
  s.money = 10000;
  Object.assign(s.upgrades, { cctv: true, securityBooth: true });
  const guard = sim.hire(s, 'security').crew;
  Object.assign(guard, { floor: 4, x: 340, patrol: false });
  const santa = sim.addIncident(s, 'santa', 4, 340);
  advance(s, 5.2);
  assert.equal(santa.securityEscort, guard.id);
  guard.hp = 0;
  advance(s, 0.05);
  assert.equal(santa.securityEscort, undefined);
  assert.equal(santa.detained, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.equal(sim.callService(s, 'police').ok, true);
});

test('Santa resumes his tree mission after a knockout and old saves migrate route state', () => {
  const s = sim.createState(216);
  const santa = sim.addIncident(s, 'santa', 0, 368);
  advance(s, 0.05);
  assert.equal(santa.visitedTrees.length, 1);
  const saved = JSON.parse(sim.serialize(s));
  delete saved.incidents.find((i) => i.id === santa.id).visitedTrees;
  delete saved.incidents.find((i) => i.id === santa.id).visitedToilets;
  delete saved.incidents.find((i) => i.id === santa.id).santaWcT;
  delete saved.incidents.find((i) => i.id === santa.id).ignoredVictim;
  const old = sim.deserialize(JSON.stringify(saved));
  assert.equal(old.seed, s.seed);
  assert.deepEqual(old.incidents.find((i) => i.id === santa.id).visitedTrees, []);
  assert.deepEqual(old.incidents.find((i) => i.id === santa.id).visitedToilets, []);
  assert.equal(old.incidents.find((i) => i.id === santa.id).santaWcT, 0);
  santa.age = config.TUNING.holidayVisitSeconds;
  santa.knockoutT = 0.1;
  advance(s, 0.15);
  assert.ok(s.incidents.includes(santa), 'the three-minute timeout does not cancel an unfinished route');
  assert.equal(santa.knockoutT, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const invalid = JSON.parse(sim.serialize(s));
  invalid.incidents.find((i) => i.id === santa.id).visitedTrees.push(santa.visitedTrees[0]);
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
});

test('Santa tree-progress bar follows directly above his head on floors and stairs', () => {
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
    const s = sim.createState(217);
    const santa = sim.addIncident(s, 'santa', 4, 200);
    santa.visitedTrees = [s.furniture.findIndex((f) => f.kind === 'tree')];
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    for (const stairs of [false, true]) {
      if (stairs) Object.assign(santa, { mode: 'stairs', targetFloor: 5, stairsT: 1.1 });
      rectangles.length = 0;
      renderer.draw(s, 0, 0);
      const x = stairs ? 8 : santa.x;
      const y = render.feetY(4) - (stairs ? 12 : 0);
      assert.ok(rectangles.some((r) => r.color === '#382615' && r.x === x - 8 && r.y === y - 21 && r.width === 16));
      assert.ok(rectangles.some((r) => r.color === '#ffb74d' && r.x === x - 8 && r.y === y - 21 && r.width === 2));
    }
  } finally {
    globalThis.document = previous;
  }
});
