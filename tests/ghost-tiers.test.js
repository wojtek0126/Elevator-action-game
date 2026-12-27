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
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier, haunting: false });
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

test('general nighttime activity runs from 22:00 through 05:59 and ends at 06:00', () => {
  const s = sim.createState(951);
  for (const [hour, expected] of [[21.99, false], [22, true], [5.99, true], [6, false]]) {
    s.minutes = ((hour - config.TUNING.shiftStartHour + 24) % 24) * 60;
    assert.equal(sim.isNight(s), expected, hour + ':00');
  }
});

test('cleaners use exact 90%, 80%, 65% and 30% seeded contact outcomes without per-frame rerolls', () => {
  for (const [tier, chance] of [[1, 0.9], [2, 0.8], [3, 0.65], [4, 0.3]]) {
    let successes = 0;
    for (let seed = 0; seed < 200; seed++) {
      const { s, ghost, cleaner } = encounter(tier);
      s.seed = seed;
      const expected = sim._rnd({ seed }) < chance;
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
  s.seed = 7;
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

test('spectral improvements add up to four fighters to one paid call and one vehicle', () => {
  const s = sim.createState(960);
  s.money = 100000;
  assert.equal(sim.buyUpgrade(s, 'spectralCrew3').ok, false);
  assert.ok(sim.buyUpgrade(s, 'spectralCrew2').ok);
  assert.equal(sim.buyUpgrade(s, 'spectralCrew4').ok, false);
  assert.ok(sim.buyUpgrade(s, 'spectralCrew3').ok);
  assert.ok(sim.buyUpgrade(s, 'spectralCrew4').ok);
  assert.ok(sim.buyUpgrade(s, 'spectralTraining1').ok);
  for (let i = 0; i < 4; i++) sim.addIncident(s, 'ghost', 4 + i, 200, { tier: 1 });
  const price = sim.servicePrice(s, 'ghostbusters');
  const money = s.money;
  assert.ok(sim.callService(s, 'ghostbusters').ok);
  assert.equal(s.money, money - price + 100);
  assert.equal(s.responders.length, 4);
  assert.equal(new Set(s.responders.map((r) => r.team)).size, 1);
  assert.equal(new Set(s.responders.map((r) => r.x)).size, 1);
  assert.equal(new Set(s.responders.map((r) => r.inc)).size, 4);
  for (const fighter of s.responders) {
    const ghost = s.incidents.find((inc) => inc.id === fighter.inc);
    assert.equal(ghost.responder, fighter.id);
    Object.assign(fighter, { phase: 'work', floor: ghost.floor, x: ghost.x });
  }
  advance(s, 2);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 2);
  advance(loaded, 2);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.equal(s.incidents.filter((inc) => inc.type === 'ghost').length, 0);
  assert.ok(s.responders.every((r) => r.phase === 'box' && r.boxTier === 1));
});

test('fighters distribute across ghosts and wait for the full group before attacking', () => {
  const s = sim.createState(966);
  s.money = 100000;
  for (const key of ['spectralCrew2', 'spectralCrew3', 'spectralCrew4']) assert.ok(sim.buyUpgrade(s, key).ok);
  const ghosts = [sim.addIncident(s, 'ghost', 4, 200, { tier: 1 }), sim.addIncident(s, 'ghost', 5, 200, { tier: 1 })];
  assert.ok(sim.callService(s, 'ghostbusters').ok);
  for (const ghost of ghosts) assert.equal(s.responders.filter((r) => r.inc === ghost.id).length, 2);
  const group = s.responders.filter((r) => r.inc === ghosts[0].id);
  Object.assign(group[0], { phase: 'work', floor: 4, x: 200 });
  Object.assign(group[1], { phase: 'travel', floor: 4, x: 100, state: 'idle' });
  const seed = s.seed;
  advance(s, 0.05);
  assert.equal(s.seed, seed);
  assert.ok(group.every((r) => r.ghostFight === undefined && r.work === 0));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  Object.assign(group[0], { floor: 4, x: ghosts[0].x, state: 'idle' });
  Object.assign(group[1], { floor: 4, x: ghosts[0].x, state: 'idle' });
  s.seed = 7;
  advance(s, 4);
  assert.ok(!s.incidents.includes(ghosts[0]));
  assert.equal(group.filter((r) => r.phase === 'box').length, 1);
});

test('group and training bonuses use exact seeded odds and crossover probabilities', () => {
  const seenCrossovers = new Set();
  for (const count of [1, 2, 3, 4]) {
    for (const training of [0, 1, 2, 3]) {
      for (const [tier, base] of [[1, 0.9], [2, 0.8], [3, 0.65], [4, 0.3]]) {
        const chance = Math.min(1, base + 0.1 * (count - 1 + training));
        for (let seed = 0; seed < 80; seed++) {
          const s = sim.createState(967);
          s.minutes = 18 * 60;
          s.money = 100000;
          s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
          for (let i = 2; i <= count; i++) s.upgrades['spectralCrew' + i] = true;
          for (let i = 1; i <= training; i++) s.upgrades['spectralTraining' + i] = true;
          const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier });
          assert.ok(sim.callService(s, 'ghostbusters').ok);
          for (const r of s.responders) Object.assign(r, { phase: 'work', floor: 4, x: 200 });
          const expected = { seed };
          const crossover = count > 1 && sim._rnd(expected) < 0.05 * (count - 1);
          const spawnedTier = crossover ? (sim._rnd(expected) < 0.5 ? 3 : 4) : null;
          if (crossover) sim._rnd(expected);
          const wins = chance === 1 || sim._rnd(expected) < chance;
          s.seed = seed;
          advance(s, 0.05);
          assert.ok(s.responders.every((r) => (r.phase === 'work') === wins), `count=${count} training=${training} tier=${tier} seed=${seed}`);
          const flash = s.events.find((event) => event.crossover);
          assert.equal(!!flash, crossover);
          const spawned = s.incidents.find((inc) => inc.type === 'ghost' && inc.id !== ghost.id);
          if (crossover) {
            assert.equal(spawned.tier, spawnedTier);
            assert.equal(spawned.floor, config.FLOORS - 1);
            seenCrossovers.add(spawned.tier);
          } else assert.equal(spawned, undefined);
        }
      }
    }
  }
  assert.deepEqual([...seenCrossovers].sort(), [3, 4]);
});

test('spectral training purchases are sequential and persist', () => {
  const s = sim.createState(968);
  s.money = 100000;
  assert.equal(sim.buyUpgrade(s, 'spectralTraining2').ok, false);
  assert.ok(sim.buyUpgrade(s, 'spectralTraining1').ok);
  assert.equal(sim.buyUpgrade(s, 'spectralTraining3').ok, false);
  assert.ok(sim.buyUpgrade(s, 'spectralTraining2').ok);
  assert.ok(sim.buyUpgrade(s, 'spectralTraining3').ok);
  assert.ok(Math.abs(sim.spectralChance(s, 4, 1) - 0.6) < 1e-10);
  assert.equal(sim.spectralChance(sim.deserialize(sim.serialize(s)), 3, 4), 1);
});

test('a failed group flees together and the retreat survives saving', () => {
  const s = sim.createState(969);
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  assert.ok(sim.buyUpgrade(s, 'spectralCrew2').ok);
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 4 });
  assert.ok(sim.callService(s, 'ghostbusters').ok);
  s.responders.forEach((r) => Object.assign(r, { phase: 'work', floor: 4, x: 200 }));
  let seed = 0;
  while (true) {
    const roll = { seed };
    if (sim._rnd(roll) >= 0.05 && sim._rnd(roll) >= 0.4) break;
    seed++;
  }
  s.seed = seed;
  advance(s, 0.05);
  assert.ok(s.responders.every((r) => r.scared && r.phase === 'leaving'));
  assert.equal(ghost.responder, null);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 2);
  advance(loaded, 2);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

test('crossed rays spawn a visible top-floor ghost during basement hauntings', () => {
  const s = sim.createState(970);
  s.day = config.TUNING.basementShift;
  s.minutes = 18 * 60;
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  assert.ok(sim.buyUpgrade(s, 'spectralCrew2').ok);
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 1 });
  Object.assign(ghost, { floor: 4, x: 200, hidden: false, mode: 'idle', moveT: 100 });
  assert.ok(sim.callService(s, 'ghostbusters').ok);
  s.responders.forEach((r) => Object.assign(r, { phase: 'work', floor: 4, x: 200 }));
  let seed = 0;
  while (sim._rnd({ seed }) >= 0.05) seed++;
  s.seed = seed;
  advance(s, 0.05);
  const spawned = s.incidents.find((inc) => inc.type === 'ghost' && inc !== ghost);
  assert.ok(spawned && [3, 4].includes(spawned.tier));
  assert.equal(spawned.floor, config.FLOORS - 1);
  assert.equal(spawned.hidden, false);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

test('crossed rays do not summon a ghost outside ghost hours', () => {
  const s = sim.createState(970);
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  assert.ok(sim.buyUpgrade(s, 'spectralCrew2').ok);
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 1 });
  assert.ok(sim.callService(s, 'ghostbusters').ok);
  s.responders.forEach((r) => Object.assign(r, { phase: 'work', floor: 4, x: 200 }));
  let seed = 0;
  while (sim._rnd({ seed }) >= 0.05) seed++;
  s.seed = seed;
  advance(s, 0.05);
  assert.deepEqual(s.incidents.filter((inc) => inc.type === 'ghost'), [ghost]);
});

test('fighters flee independently while another fighter can retry the failed ghost', () => {
  const s = sim.createState(961);
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  assert.ok(sim.buyUpgrade(s, 'spectralCrew2').ok);
  const lost = sim.addIncident(s, 'ghost', 4, 200, { tier: 4 });
  const caught = sim.addIncident(s, 'ghost', 5, 200, { tier: 1 });
  assert.ok(sim.callService(s, 'ghostbusters').ok);
  const scared = s.responders.find((r) => r.inc === lost.id);
  const brave = s.responders.find((r) => r.inc === caught.id);
  for (const r of s.responders) {
    const ghost = s.incidents.find((inc) => inc.id === r.inc);
    Object.assign(r, { phase: 'work', floor: ghost.floor, x: ghost.x });
  }
  s.seed = 2;
  advance(s, 0.05);
  assert.equal(scared.phase, 'leaving');
  assert.equal(scared.scared, true);
  assert.equal(lost.responder, null);
  assert.equal(brave.phase, 'work');
  Object.assign(scared, { floor: -2, x: [32, 68, 308, 346][scared.team % 4], state: 'idle', goal: null });
  advance(s, 0.05);
  assert.equal(scared.phase, 'standby');
  assert.equal(brave.phase, 'work');
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 4);
  advance(loaded, 4);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.ok(!s.incidents.includes(caught));
  assert.ok(s.incidents.includes(lost));
  assert.equal(brave.phase, 'box');
  Object.assign(brave, { floor: -2, x: [32, 68, 308, 346][brave.team % 4], state: 'idle', goal: null });
  advance(s, 0.1);
  assert.equal(brave.inc, lost.id);
  assert.equal(lost.responder, brave.id);
  assert.equal(scared.phase, 'standby');
  Object.assign(brave, { floor: lost.floor, x: lost.x, state: 'idle', goal: null });
  s.seed = 7;
  advance(s, 4);
  assert.ok(!s.incidents.includes(lost));
  assert.equal(brave.phase, 'box');
});

test('a team of frightened fighters leaves together and a new call can retry', () => {
  const s = sim.createState(962);
  s.money = 100000;
  assert.ok(sim.buyUpgrade(s, 'spectralCrew2').ok);
  for (let i = 0; i < 2; i++) sim.addIncident(s, 'ghost', 4 + i, 200, { tier: 4 });
  assert.ok(sim.callService(s, 'ghostbusters').ok);
  for (const r of s.responders) {
    const ghost = s.incidents.find((inc) => inc.id === r.inc);
    Object.assign(r, { phase: 'work', floor: ghost.floor, x: ghost.x });
  }
  // Both of these sequential seeded rolls are above the tier-4 success threshold.
  s.seed = 2;
  advance(s, 0.05);
  assert.ok(s.responders.every((r) => r.scared && r.phase === 'leaving'));
  for (const r of s.responders) {
    Object.assign(r, { floor: -2, x: [32, 68, 308, 346][r.team % 4], state: 'idle', goal: null });
  }
  advance(s, 0.05);
  assert.ok(s.responders.every((r) => r.phase === 'departing' && r.t === 2));
  assert.ok(s.events.some((event) => event.text === 'All spectral fighters fled. Call the cleanup crew again.'));
  assert.ok(sim.callService(s, 'ghostbusters').ok);
  assert.equal(s.responders.filter((r) => r.phase === 'arriving').length, 2);
});

test('extra fighters wait for new ghosts and departed teams survive saving', () => {
  const s = sim.createState(963);
  s.money = 100000;
  assert.ok(sim.buyUpgrade(s, 'spectralCrew2').ok);
  const first = sim.addIncident(s, 'ghost', 4, 200, { tier: 1 });
  assert.ok(sim.callService(s, 'ghostbusters').ok);
  const busy = s.responders.find((r) => r.id === first.responder);
  const waiting = s.responders.find((r) => r !== busy);
  Object.assign(waiting, { phase: 'standby', inc: null, t: 0, state: 'idle' });
  Object.assign(busy, { phase: 'work', floor: 4, x: 200, ghostFight: first.id });
  advance(s, 0.05);
  assert.equal(waiting.phase, 'standby');
  const saved = sim.deserialize(sim.serialize(s));
  const next = sim.addIncident(s, 'ghost', 5, 220, { tier: 1 });
  sim.addIncident(saved, 'ghost', 5, 220, { tier: 1 });
  advance(s, 0.05);
  advance(saved, 0.05);
  assert.equal(waiting.inc, next.id);
  assert.equal(next.responder, waiting.id);
  assert.equal(sim.serialize(saved), sim.serialize(s));
});

test('an upgraded crew completes a real journey and leaves in the shared vehicle', () => {
  const s = sim.createState(964);
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  assert.ok(sim.buyUpgrade(s, 'spectralCrew2').ok);
  assert.ok(sim.buyUpgrade(s, 'spectralTraining1').ok);
  sim.addIncident(s, 'ghost', 3, 80, { tier: 1 });
  sim.addIncident(s, 'ghost', 5, 320, { tier: 1 });
  assert.ok(sim.callService(s, 'ghostbusters').ok);
  const team = s.responders.map((r) => r.id);
  let observedBoxes = false;
  for (let t = 0; t < 500 && s.responders.some((r) => team.includes(r.id)); t++) {
    advance(s, 1);
    observedBoxes ||= s.responders.some((r) => r.phase === 'box');
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
  assert.ok(observedBoxes);
  assert.ok(!s.incidents.some((inc) => inc.type === 'ghost'));
  assert.ok(!s.responders.some((r) => team.includes(r.id)));
});

test('spectral fighters visibly carry traps and fire a ray while sharing one vehicle', () => {
  const previous = globalThis.document;
  const rectangles = [];
  const strokes = [];
  const scales = [];
  function context() {
    return new Proxy({
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      stroke() { strokes.push(this.strokeStyle); },
      scale(x, y) { scales.push([x, y]); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const s = sim.createState(965);
    s.money = 100000;
    assert.ok(sim.buyUpgrade(s, 'spectralCrew2').ok);
    const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 1 });
    assert.ok(sim.callService(s, 'ghostbusters').ok);
    const fighter = s.responders.find((r) => r.inc === ghost.id);
    Object.assign(fighter, { phase: 'work', floor: 4, x: ghost.x - 10, ghostFight: ghost.id, work: 2 });
    const other = s.responders.find((r) => r !== fighter);
    Object.assign(other, { phase: 'travel', floor: 3, x: 200 });
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    renderer.draw(s, 0, 0);
    assert.equal(rectangles.filter((r) => r.color === '#d9cfb4' && r.width === 30 && r.height === 7).length, 1);
    assert.ok(rectangles.filter((r) => r.color === '#d7bd75' && r.width === 7 && r.height === 8).length >= 2);
    assert.ok(strokes.includes('#f5bcff'));
    const sparks = rectangles.filter((r) => r.color === '#fff8ff');
    assert.ok(sparks.length >= 6, 'spectral combat shows sparks around the ghost');
    rectangles.length = 0;
    renderer.draw(s, 0.2, 0);
    assert.notDeepEqual(rectangles.filter((r) => r.color === '#fff8ff'), sparks, 'sparks animate over time');
    assert.ok(scales.some(([x, y]) => x === 0.625 && y === 0.625));
  } finally {
    globalThis.document = previous;
  }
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

function calmWithHolyWater(s, manager, ghost) {
  for (let i = 0; i < 200 && !(ghost.calmT > 0); i++) {
    manager.item = { type: 'holywater', uses: 1 };
    assert.equal(sim.applyItem(s, manager, { inc: ghost.id }), true);
  }
  assert.ok(ghost.calmT > 0);
}

test('holy water calms ghosts by tier, exorcists still banish them and spectral crews catch calmed ghosts', () => {
  for (const tier of [1, 2, 3, 4]) {
    const { s, ghost } = encounter(tier);
    const manager = s.crew[0];
    Object.assign(manager, { state: 'idle', floor: 4, x: 200 });
    calmWithHolyWater(s, manager, ghost);
    assert.ok(s.incidents.includes(ghost));
    assert.ok(ghost.calmT > 0 && ghost.calmT <= config.TUNING.ghostCalmSeconds);
    if (tier <= 2) {
      const first = encounter(tier);
      Object.assign(first.s.crew[0], { state: 'idle', floor: 4, x: 200, item: { type: 'holywater', uses: 1 } });
      assert.equal(sim.applyItem(first.s, first.s.crew[0], { inc: first.ghost.id }), true);
      assert.ok(first.ghost.calmT > 0, 'tier ' + tier + ' holy water is always successful');
    }
    const other = sim.addIncident(s, 'ghost', 4, 200, { tier });
    assert.equal(sim.callService(s, 'exorcist').ok, true);
    const exorcist = s.responders.find((r) => r.kind === 'exorcist');
    Object.assign(exorcist, { phase: 'work', floor: 4, x: 200 });
    advance(s, 4.1);
    assert.ok(!s.incidents.includes(other));
  }
  assert.deepEqual([1, 2, 3, 4].map((tier) => config.GHOST_TIERS[tier].holyWaterChance), [1, 1, 0.75, 0.55]);
  assert.deepEqual([1, 2, 3, 4].map((tier) => config.GHOST_TIERS[tier].managerCalmChance), [0.5, 0.25, 0.1, 0.03]);
});

test('calmed ghosts are harmless, drift to B1, are trapped without a fight and roam again after three minutes', () => {
  const { s, ghost } = encounter(4);
  s.crew.forEach((c) => Object.assign(c, { state: 'idle', floor: 4, x: 200 }));
  s.responders.length = 0;
  ghost.responder = null;
  const manager = s.crew[0];
  calmWithHolyWater(s, manager, ghost);
  assert.equal(sim.canHelp(manager, ghost), false);
  advance(s, 30);
  assert.equal(ghost.floor, -1);
  assert.ok(Math.abs(ghost.calmT - (config.TUNING.ghostCalmSeconds - 30)) < 1e-6);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const restored = sim.deserialize(sim.serialize(s));
  advance(s, 2);
  advance(restored, 2);
  assert.equal(sim.serialize(restored), sim.serialize(s));
  advance(s, config.TUNING.ghostCalmSeconds);
  assert.equal(ghost.calmT, undefined);
  assert.equal(ghost.floor, 4);

  const trapped = encounter(1);
  const holder = trapped.s.crew[0];
  Object.assign(holder, { state: 'idle', floor: 4, x: 200, item: { type: 'ghosttrap', uses: 1 } });
  assert.equal(sim.applyItem(trapped.s, holder, { inc: trapped.ghost.id }), false);
  assert.ok(trapped.s.incidents.includes(trapped.ghost));
  Object.assign(trapped.ghost, { calmT: 100, calmStepT: 0, calmFrom: { floor: 4, x: 200, hidden: false } });
  holder.item = { type: 'ghosttrap', uses: 1 };
  assert.equal(sim.applyItem(trapped.s, holder, { inc: trapped.ghost.id }), true);
  assert.ok(!trapped.s.incidents.includes(trapped.ghost));
});

test('spectral crews catch calmed ghosts without a fight', () => {
  const { s, ghost, cleaner } = encounter(4);
  Object.assign(ghost, { calmT: 100, calmStepT: 0, calmFrom: { floor: 4, x: 200, hidden: false } });
  for (let i = 0; i < 100 && s.incidents.includes(ghost); i++) advance(s, 1);
  assert.ok(!s.incidents.includes(ghost));
  assert.equal(cleaner.scared, undefined);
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
      ghost.knockoutT = 29;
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

test('spectral responders travel in a detailed van rather than the standard car', () => {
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
    const { s, cleaner } = encounter(1);
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const x = sim.responderCarX(cleaner), y = render.feetY(config.MIN_FLOOR);
    renderer.draw(s, 0, 0);
    assert.ok(rectangles.some((r) => r.color === '#d9cfb4' && r.x === x - 12 && r.y === y - 16 && r.width === 24 && r.height === 6));
    assert.ok(rectangles.some((r) => r.color === '#9ca7a9' && r.x === x - 10 && r.y === y - 3));
    assert.ok(rectangles.some((r) => r.color === '#b7484b' && r.x === x + 5 && r.y === y - 7));
  } finally {
    globalThis.document = previous;
  }
});
