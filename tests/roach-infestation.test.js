const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config: C, locale } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };

function state(seed = 1) {
  const s = sim.createState(seed);
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  return s;
}

test('bum rides require 75% dirt and roll 30%, without duplicating infested cabs', () => {
  let hits = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const s = state(seed);
    const cab = s.elevators[0];
    s.elevators.forEach((e, i) => { if (i) e.falling = true; });
    cab.floors = [0];
    cab.dirt = 75;
    const bum = sim.addIncident(s, 'bum', 0, 20, { hopT: 0 });
    sim.step(s, 0, quiet);
    if (s.incidents.some((inc) => inc.type === 'roaches')) {
      hits++;
      bum.hopT = 0;
      sim.step(s, 0, quiet);
      assert.equal(s.incidents.filter((inc) => inc.type === 'roaches' && inc.elev === cab.id).length, 1);
    }
    const clean = state(seed);
    clean.elevators.forEach((e, i) => { if (i) e.falling = true; });
    clean.elevators[0].floors = [0];
    clean.elevators[0].dirt = 74.99;
    sim.addIncident(clean, 'bum', 0, 20, { hopT: 0 });
    sim.step(clean, 0, quiet);
    assert.equal(clean.incidents.some((inc) => inc.type === 'roaches'), false);
  }
  assert.ok(hits >= 40 && hits <= 80, '30% seeded roll: ' + hits + '/200');
});

test('bum interaction with a full bin starts a floor infestation, not a clean bin', () => {
  const s = state();
  s.elevators.forEach((e, i) => { if (i) e.falling = true; });
  s.elevators[0].floors = [0];
  const bin = s.bins.find((b) => b.floor === 0);
  bin.fill = C.BIN_CAPACITY;
  const bum = sim.addIncident(s, 'bum', 0, 20, { hopT: 0 });
  sim.step(s, 0, quiet);
  assert.equal(bum.x, bin.x);
  assert.ok(s.incidents.some((inc) => inc.type === 'roaches' && !inc.elev && inc.x === bin.x));
  bin.fill = 0;
  bum.hopT = 0;
  sim.step(s, 0, quiet);
  assert.equal(s.incidents.filter((inc) => inc.type === 'roaches').length, 1);
});

test('infestations persist, raise SHP and spread only after three minutes', () => {
  let s = state();
  sim.addIncident(s, 'roaches', 0, 220);
  sim.advance(s, 179, quiet);
  assert.equal(s.incidents.filter((inc) => inc.type === 'roaches').length, 1);
  assert.ok(s.shp >= 15 + 17 * 3);
  s = sim.deserialize(sim.serialize(s));
  sim.advance(s, 1.1, quiet);
  assert.equal(s.incidents.filter((inc) => inc.type === 'roaches').length, 2);
  assert.ok(s.incidents.some((inc) => inc.type === 'roaches' && inc.x === 244));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const invalid = JSON.parse(sim.serialize(s));
  invalid.incidents.find((inc) => inc.type === 'roaches').spreadT = -1;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
});

test('infested floor tiles disgust and sicken passing visitors, with bounded repeat reactions', () => {
  const s = state();
  const p = sim.spawnPerson(s, 0, 1, 'regular');
  Object.assign(p, { x: 220, state: 'waiting', mood: 100 });
  sim.addIncident(s, 'roaches', 0, 220);
  sim.step(s, 0.05, quiet);
  assert.ok(p.vomitT > 0 && p.coldT > 0);
  assert.ok(p.mood <= 85);
  assert.ok(p.roachReactionT > 0);
  assert.ok(s.incidents.some((inc) => inc.kind === 'roach infestation vomit'));
  const mood = p.mood;
  sim.step(s, 0.05, quiet);
  assert.ok(p.mood >= mood - 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('infested rides carry sickness to exit and sometimes cause a recoverable faint', () => {
  let fainted = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const s = state(seed);
    const cab = s.elevators[0];
    const p = sim.spawnPerson(s, 0, 1, 'regular');
    Object.assign(p, { state: 'riding', elev: cab.id, dest: 1, leg: 1 });
    cab.riders.push(p.id);
    Object.assign(cab, { pos: 0.5, stops: [1], dir: 1, phase: 'moving' });
    sim.addIncident(s, 'roaches', 0, 100, { elev: cab.id });
    sim.step(s, 0.05, quiet);
    assert.equal(p.cabinExposure.roaches, true);
    if (p.cabinExposure.fainted) fainted++;
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    sim.advance(s, 10, quiet);
    assert.ok(p.coldT > 0);
    assert.ok(s.incidents.some((inc) => inc.kind === 'roach infestation vomit'));
  }
  assert.ok(fainted > 0 && fainted < 30);
});

test('paid Bug Patrol clears areas sequentially, awards completion achievements and preserves work on save', () => {
  let s = state();
  s.money = 1000;
  s.shp = 500;
  const first = sim.addIncident(s, 'roaches', C.MIN_FLOOR, 220);
  sim.addIncident(s, 'roaches', C.MIN_FLOOR, 244);
  const fee = sim.servicePrice(s, 'bugpatrol');
  assert.equal(fee, 150);
  const money = s.money;
  assert.equal(sim.callService(s, 'bugpatrol').ok, true);
  assert.equal(s.money, money - fee + 100);
  assert.equal(sim.callService(s, 'bugpatrol').ok, false);
  const r = s.responders.find((actor) => actor.kind === 'bugpatrol');
  Object.assign(r, { floor: first.floor, x: first.x, phase: 'work', state: 'idle', t: 0 });
  sim.advance(s, 2, quiet);
  assert.ok(r.work > 1.9 && r.work < 2.1);
  assert.equal(s.achievements.unlocked['roach:clear'], undefined);
  s = sim.deserialize(sim.serialize(s));
  sim.advance(s, 2.1, quiet);
  assert.equal(s.incidents.filter((inc) => inc.type === 'roaches').length, 1);
  assert.equal(s.achievements.unlocked['roach:clear'], true);
  assert.equal(s.achievements.unlocked['roach:building'], undefined);
  assert.ok(s.shp < 480);
  sim.advance(s, 10, quiet);
  assert.equal(s.incidents.filter((inc) => inc.type === 'roaches').length, 0);
  assert.equal(s.achievements.unlocked['roach:building'], true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.equal(sim.callService(s, 'bugpatrol').ok, false);
  for (const language of ['en', 'pl']) {
    locale.setLanguage(language);
    for (const id of ['incident:roaches', 'service:bugpatrol', 'roach:clear', 'roach:building']) {
      assert.ok(locale.achievementDescription(sim.ACHIEVEMENTS.find((a) => a.id === id)).length > 30);
    }
  }
  locale.setLanguage('en');
});

test('Bug Patrol holds a stopped cab while spraying, then releases it to resume service', () => {
  const s = state();
  s.money = 1000;
  const cab = s.elevators[0];
  cab.pos = 0;
  const inc = sim.addIncident(s, 'roaches', 0, C.SHAFT_X0 + C.SHAFT_W / 2, { elev: cab.id });
  assert.equal(sim.callService(s, 'bugpatrol').ok, true);
  const r = s.responders.find((actor) => actor.kind === 'bugpatrol');
  Object.assign(r, { floor: 0, x: inc.x, phase: 'work', state: 'idle', t: 0 });
  cab.stops = [2];
  sim.advance(s, 3, quiet);
  assert.equal(cab.pos, 0);
  assert.ok(s.incidents.includes(inc));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  sim.advance(s, 3, quiet);
  assert.equal(s.incidents.includes(inc), false);
  assert.ok(cab.pos > 0);
});
