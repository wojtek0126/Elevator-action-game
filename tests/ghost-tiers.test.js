const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/render.js');
require('../js/locale.js');
const { sim, config, render, locale } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function encounter(tier, basement = false) {
  const s = sim.createState(950);
  s.money = 100000;
  if (basement) s.day = config.TUNING.basementShift;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier });
  if (basement) Object.assign(ghost, { floor: 4, x: 200, hidden: false, mode: 'idle', moveT: 100 });
  assert.equal(sim.callService(s, 'ghostbusters').ok, true);
  const cleaner = s.responders[0];
  Object.assign(cleaner, { phase: 'work', floor: 4, x: 200 });
  return { s, ghost, cleaner };
}

test('new ghosts spawn across all four tiers, while old ghosts migrate without changing seeded randomness', () => {
  const tiers = new Set();
  for (let seed = 0; seed < 100; seed++) {
    const s = sim.createState(seed);
    s.day = 12;
    s.shp = 2000;
    const ghost = sim.addIncident(s, 'ghost', 4, 200);
    tiers.add(ghost.tier);
    const saved = sim.serialize(s);
    assert.equal(sim.serialize(sim.deserialize(saved)), saved);
    const legacy = JSON.parse(saved);
    delete legacy.incidents[0].tier;
    const loaded = sim.deserialize(JSON.stringify(legacy));
    assert.equal(loaded.incidents[0].tier, 1);
    assert.equal(loaded.seed, legacy.seed);
    for (const tier of [0, 5, 1.5, '2', null]) {
      const invalid = JSON.parse(saved);
      invalid.incidents[0].tier = tier;
      assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid/);
    }
  }
  assert.deepEqual([...tiers].sort(), [1, 2, 3, 4]);
});

test('natural ghost tiers require their shift and cumulative SHP thresholds', () => {
  for (const [day, shp, allowed] of [
    [1, 0, [1]], [3, 3000, [1]],
    [4, 0, [1, 2]], [7, 3000, [1, 2]],
    [8, 1999, [1, 2]], [8, 2000, [1, 2, 3]],
    [11, 3000, [1, 2, 3]], [12, 1999, [1, 2]],
    [12, 2000, [1, 2, 3, 4]], [16, 2000, [1, 2, 3, 4]],
  ]) {
    const seen = new Set();
    for (let seed = 0; seed < 100; seed++) {
      const s = sim.createState(seed);
      s.day = day;
      s.shp = shp;
      s.stats.shpDay = 0;
      const ghost = sim.addIncident(s, 'ghost', 4, 200);
      seen.add(ghost.tier);
      assert.ok(allowed.includes(ghost.tier), 'shift ' + day + ', SHP ' + shp + ', tier ' + ghost.tier);
      if (day === 16) assert.equal(ghost.basement, true);
    }
    assert.deepEqual([...seen].sort(), allowed, 'all eligible tiers can appear');
  }
});

test('cleaners use exact 100%, 75%, 50% and 30% seeded contact outcomes without per-frame rerolls', () => {
  for (const [tier, chance] of [[1, 1], [2, 0.75], [3, 0.5], [4, 0.3]]) {
    let successes = 0;
    for (let seed = 0; seed < 200; seed++) {
      const { s, ghost, cleaner } = encounter(tier);
      s.seed = seed;
      const expected = chance === 1 || sim._rnd({ seed }) < chance;
      advance(s, 0.05);
      assert.equal(cleaner.phase === 'work', expected, 'tier ' + tier + ', seed ' + seed);
      assert.equal(cleaner.ghostFight, ghost.id);
      assert.ok(s.incidents.includes(ghost), 'successful fights still take four seconds');
      if (expected) {
        successes++;
        const afterContact = s.seed;
        advance(s, 0.5);
        assert.equal(s.seed, afterContact, 'one roll per ghost, not per frame');
        assert.equal(cleaner.phase, 'work');
        assert.equal(ghost.responder, cleaner.id);
      } else {
        assert.equal(cleaner.phase, 'leaving');
        assert.equal(cleaner.scared, true);
        assert.equal(ghost.responder, null);
      }
    }
    assert.ok(Math.abs(successes / 200 - chance) < 0.08);
  }
});

test('a defeated team runs away, leaves frightened visitors frozen and needs a new paid call', () => {
  const { s, ghost, cleaner } = encounter(4, true);
  const person = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(person, { floor: 4, x: 200, state: 'waiting', replan: 100 });
  s.seed = 1;
  advance(s, 0.05);
  assert.equal(cleaner.phase, 'leaving');
  assert.equal(person.frozenBy, ghost.id);
  const loaded = sim.deserialize(sim.serialize(s));
  const x = cleaner.x;
  advance(s, 0.05);
  advance(loaded, 0.05);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.ok(Math.abs(cleaner.x - x) > config.TUNING.walkSpeed * 1.2 * 0.05);
  assert.ok(s.events.some((event) => event.text?.includes('fled in terror')));
  const before = s.money;
  assert.equal(sim.callService(s, 'ghostbusters').ok, true);
  assert.equal(s.money, before - sim.servicePrice(s, 'ghostbusters'));
  const replacement = s.responders.find((r) => r !== cleaner);
  assert.equal(ghost.responder, replacement.id);
  Object.assign(replacement, { phase: 'work', floor: 4, x: ghost.x });
  s.seed = 7; // Seeded contact roll is below the super ghost's 30% threshold.
  advance(s, 0.05);
  assert.equal(replacement.phase, 'work');
  const savedFight = sim.deserialize(sim.serialize(s));
  advance(s, 3.95);
  advance(savedFight, 3.95);
  assert.equal(sim.serialize(savedFight), sim.serialize(s));
  assert.ok(!s.incidents.includes(ghost));
  assert.equal(person.frozenBy, null);
  assert.equal(cleaner.scared, true, 'the first team never returns to work');
});

test('successful teams roll separately for the next ghost and never clear it remotely', () => {
  const { s, ghost: first, cleaner } = encounter(1);
  const second = sim.addIncident(s, 'ghost', 4, 200, { tier: 4 });
  advance(s, 4);
  assert.ok(!s.incidents.includes(first));
  assert.ok(s.incidents.includes(second));
  assert.equal(cleaner.phase, 'box');
  Object.assign(cleaner, { floor: -2, x: [32, 68, 308, 346][cleaner.id % 4], state: 'idle', goal: null });
  advance(s, 0.05);
  advance(s, 0.05);
  Object.assign(cleaner, { floor: second.floor, x: second.x, state: 'idle', goal: null });
  s.seed = 1;
  advance(s, 0.05);
  assert.equal(cleaner.ghostFight, second.id);
  assert.equal(cleaner.phase, 'leaving');
  assert.equal(second.responder, null);
  const save = JSON.parse(sim.serialize(s));
  save.responders[0].phase = 'work';
  assert.throws(() => sim.deserialize(JSON.stringify(save)), /Invalid/);
});

test('battle rolls wait for physical contact and a successful roll survives separation and loading', () => {
  const { s, ghost, cleaner } = encounter(2);
  cleaner.x = 100;
  s.seed = 7;
  advance(s, 0.05);
  assert.equal(cleaner.ghostFight, undefined);
  assert.equal(cleaner.work, 0);
  assert.equal(s.seed, 7);
  cleaner.x = ghost.x;
  advance(s, 0.05);
  assert.equal(cleaner.ghostFight, ghost.id);
  assert.equal(cleaner.phase, 'work');
  cleaner.x = 100;
  advance(s, 0.05);
  assert.equal(cleaner.work, 0);
  const loaded = sim.deserialize(sim.serialize(s));
  for (const state of [s, loaded]) {
    state.seed = 4; // This roll would fail tier 2, but the prior victory is retained.
    state.responders[0].x = state.incidents[0].x;
    advance(state, 4);
    assert.equal(state.incidents.length, 0);
    assert.equal(state.seed, 4);
    assert.notEqual(state.responders[0].scared, true);
  }
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

test('defeated cleaners physically descend and exit without automatically retrying', () => {
  const { s, ghost, cleaner } = encounter(4);
  s.elevators.forEach((e) => { e.oos = true; });
  s.seed = 1;
  advance(s, 0.05);
  assert.equal(cleaner.phase, 'leaving');
  assert.equal(cleaner.floor, 4);
  let usedStairs = false;
  for (let t = 0; t < 120 && s.responders.includes(cleaner); t += 0.05) {
    advance(s, 0.05);
    usedStairs ||= cleaner.state === 'stairs';
    assert.ok(s.incidents.includes(ghost));
    assert.equal(ghost.responder, null);
    assert.ok(['leaving', 'departing'].includes(cleaner.phase));
  }
  assert.ok(usedStairs);
  assert.ok(!s.responders.includes(cleaner));
  assert.equal(cleaner.floor, -2);
  assert.equal(cleaner.x, [32, 68, 308, 346][cleaner.id % 4]);
  advance(s, 10);
  assert.equal(s.responders.length, 0);
  assert.ok(s.incidents.includes(ghost));
});

test('ghost tiers keep holy water and exorcists effective', () => {
  for (const tier of [1, 2, 3, 4]) {
    const { s, ghost, cleaner } = encounter(tier);
    const manager = s.crew[0];
    Object.assign(manager, { state: 'idle', floor: 4, x: 200, item: { type: 'holywater', uses: 1 } });
    assert.equal(sim.applyItem(s, manager, { inc: ghost.id }), true);
    assert.ok(!s.incidents.includes(ghost));
    advance(s, 0.05);
    assert.equal(cleaner.phase, 'leaving');
    const other = sim.addIncident(s, 'ghost', 4, 200, { tier });
    assert.equal(sim.callService(s, 'exorcist').ok, true);
    const exorcist = s.responders.find((r) => r.kind === 'exorcist');
    Object.assign(exorcist, { phase: 'work', floor: 4, x: 200 });
    advance(s, 4.1);
    assert.ok(!s.incidents.includes(other));
  }
});

test('ghosts have distinct silhouettes, palettes and faces, and knocked-out ghosts retain their colors', () => {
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
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const silhouettes = [];
    for (const tier of [1, 2, 3, 4]) {
      const { s, ghost } = encounter(tier);
      const style = config.GHOST_TIERS[tier];
      rectangles.length = 0;
      const before = sim.serialize(s);
      renderer.draw(s, 0, 0);
      assert.equal(sim.serialize(s), before);
      const body = rectangles.filter((r) => r.color === style.color && r.x > 180 && r.x < 220);
      assert.ok(body.some((r) => r.width === style.width));
      silhouettes.push(body.map(({ x, y, width, height }) => [x, y, width, height]));
      ghost.knockoutT = 30;
      rectangles.length = 0;
      renderer.draw(s, 0, 0);
      assert.ok(rectangles.some((r) => r.color === style.color && r.width === style.width && r.height === 3));
    }
    assert.equal(new Set(silhouettes.map(JSON.stringify)).size, 4);
  } finally {
    globalThis.document = previous;
  }
});

test('ghost names, odds and spectral defeat messages translate to Polish', () => {
  locale.setLanguage('pl');
  try {
    assert.equal(locale.t('Super Ghost'), 'Superduch');
    assert.equal(locale.t('Ghost tier 4 · Cleanup success: 30%'), 'Poziom ducha 4 · Szansa sprzątaczy: 30%');
    const message = locale.t('The Spectral Cleanup Crew lost to Super Ghost (tier 4) and fled in terror. Call them again.');
    assert.match(message, /Superduch.*poziom 4/);
    assert.match(message, /Wezwij.*ponownie/);
  } finally {
    locale.setLanguage('en');
  }
});
