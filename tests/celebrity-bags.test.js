const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config, locale } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };

function setup(seed) {
  const s = sim.createState(seed);
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { floor: 3, x: 300 });
  const bag = { id: s.nextId++, floor: 3, x: 300, age: 0 };
  s.celebrityBags.push(bag);
  return { s, manager, bag };
}

test('celebrity visits may carry and drop one bag, with deterministic save continuation', () => {
  const s = sim.createState(11);
  sim.superEvent(s, 'celebrity');
  const person = s.people.find((p) => p.kind === 'celebrity');
  assert.equal(person.carryingBag, true);
  const loaded = sim.deserialize(sim.serialize(s));
  sim.advance(s, 25, opts);
  sim.advance(loaded, 25, opts);
  assert.deepEqual(JSON.parse(sim.serialize(s)), JSON.parse(sim.serialize(loaded)));
  assert.equal(s.celebrityBags.length, 1);
  assert.equal(person.carryingBag, false);
  const noBag = sim.createState(3);
  sim.superEvent(noBag, 'celebrity');
  assert.equal(noBag.people.find((p) => p.kind === 'celebrity').carryingBag, false);
});

test('manager collects either cash above tip maximum or XP exactly once', () => {
  for (const [seed, reward] of [[1, 'money'], [3, 'xp']]) {
    const { s, manager, bag } = setup(seed);
    const money = s.money, xp = manager.xp, joy = s.joyTotal;
    const action = sim.crewActions(s, manager.id, bag.floor, bag.x)
      .find((a) => a.intent?.type === 'collectCelebrityBag');
    assert.ok(action);
    assert.equal(sim.performAction(s, manager.id, action), true);
    sim.advance(s, 0.2, opts);
    assert.equal(s.celebrityBags.length, 0);
    if (reward === 'money') {
      assert.ok(s.money - money >= 60 && s.money - money <= 120);
      assert.equal(manager.xp, xp);
      assert.equal(s.stats.moneyDay, s.money - money);
    } else {
      assert.equal(s.money, money);
      assert.equal(manager.xp - xp, 3);
    }
    assert.equal(s.joyTotal - joy, config.TUNING.positiveTaskJoy);
    assert.equal(sim.performAction(s, manager.id, action), false);
    sim.advance(s, 0.2, opts);
    assert.equal(manager.xp - xp, reward === 'xp' ? 3 : 0);
  }
});

test('invalid, expired and stale bag orders cannot award a reward', () => {
  const { s, manager, bag } = setup(3);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  const action = { intent: { type: 'collectCelebrityBag', id: bag.id } };
  assert.equal(sim.performAction(s, janitor.id, action), false);
  assert.equal(s.celebrityBags.length, 1);
  bag.age = config.TUNING.celebrityBagSeconds - 0.01;
  assert.equal(sim.performAction(s, manager.id, action), true);
  const money = s.money, xp = manager.xp;
  sim.advance(s, 0.2, opts);
  assert.equal(s.celebrityBags.length, 0);
  assert.equal(s.money, money);
  assert.equal(manager.xp, xp);
  assert.equal(sim.performAction(s, manager.id, action), false);
});

test('arrival rechecks distance and role for forged orders', () => {
  const { s, manager, bag } = setup(8);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { floor: 3, x: 300 });
  assert.equal(sim.commandCrew(s, janitor.id, 3, 300, { type: 'collectCelebrityBag', id: bag.id }), true);
  sim.advance(s, 0.1, opts);
  assert.equal(s.celebrityBags.length, 1);
  assert.equal(sim.commandCrew(s, manager.id, 3, 350, { type: 'collectCelebrityBag', id: bag.id }), true);
  sim.advance(s, 4, opts);
  assert.equal(s.celebrityBags.length, 1);
});

test('bag saves migrate, validate and preserve outstanding orders', () => {
  const { s, manager, bag } = setup(2);
  assert.equal(sim.performAction(s, manager.id, { intent: { type: 'collectCelebrityBag', id: bag.id } }), true);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.celebrityBags, s.celebrityBags);
  assert.equal(loaded.crew.find((c) => c.id === manager.id).goal.intent.id, bag.id);
  sim.advance(s, 0.2, opts);
  sim.advance(loaded, 0.2, opts);
  assert.deepEqual(JSON.parse(sim.serialize(loaded)), JSON.parse(sim.serialize(s)));
  const old = JSON.parse(sim.serialize(sim.createState(7)));
  delete old.celebrityBags;
  assert.deepEqual(sim.deserialize(JSON.stringify(old)).celebrityBags, []);
  for (const mutate of [
    (v) => { v.celebrityBags[0].age = config.TUNING.celebrityBagSeconds; },
    (v) => { v.celebrityBags[0].floor = -1; },
    (v) => { v.celebrityBags.push({ ...v.celebrityBags[0] }); },
    (v) => { v.celebrityBags[0].id = v.nextId; },
  ]) {
    const invalid = JSON.parse(sim.serialize(setup(2).s));
    mutate(invalid);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid or incompatible save file/);
  }
  const visitor = sim.createState(11);
  sim.superEvent(visitor, 'celebrity');
  visitor.people.find((p) => p.kind === 'celebrity').carryingBag = 'yes';
  assert.throws(() => sim.deserialize(sim.serialize(visitor)), /Invalid or incompatible save file/);
});

test('celebrity bag text is localized', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('Collect celebrity bag'), 'Podnieś torbę celebryty');
  assert.match(locale.t('Ada collected a celebrity bag: +3 XP!'), /3 PD/);
  locale.setLanguage('en');
});
