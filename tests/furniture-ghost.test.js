const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
require('../js/render.js');
const { sim, config, render } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function encounter(seed = 17) {
  const s = sim.createState(seed);
  s.day = 4;
  const p = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(p, { floor: 4, x: 354, state: 'waiting', replan: 100, patience: 100 });
  const ghost = sim.addIncident(s, 'ghost', 4, 350, { tier: 2, haunting: false });
  ghost.age = config.TUNING.furnitureThrowSeconds - 0.05;
  advance(s, 0.05);
  const chair = s.furniture.find((f) => f.floor === 4 && f.flight);
  assert.ok(chair);
  return { s, p, chair };
}

test('tier 2 ghosts throw furniture, rolling exactly once per exposed NPC per second', () => {
  for (const shouldHit of [true, false]) {
    const { s, p, chair } = encounter();
    const seed = Array.from({ length: 100 }, (_, i) => i)
      .find((i) => (sim._rnd({ seed: i }) < config.TUNING.furnitureHitChance) === shouldHit);
    s.seed = seed;
    advance(s, 0.9);
    assert.equal(p.hp, 100);
    const expectedSeed = { seed };
    sim._rnd(expectedSeed);
    advance(s, 0.05);
    assert.equal(s.seed, expectedSeed.seed, 'one random roll at the one-second boundary');
    assert.equal(p.hp, shouldHit ? 80 : 100);
    assert.equal(!!p.hitT, shouldHit);
    assert.ok(chair.flight);
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, 1.1);
    advance(loaded, 1.1);
    assert.equal(sim.serialize(loaded), sim.serialize(s));
    assert.equal(chair.flight, null);
    assert.notEqual(chair.x, chair.homeX);
    const health = p.hp;
    advance(s, 1);
    assert.equal(p.hp, health, 'landed furniture no longer causes damage');
    sim.nextDay(s);
    assert.equal(s.furniture.find((f) => f.floor === 4 && f.homeX === chair.homeX).x, chair.homeX);
  }
});

test('furniture attacks cause serious injury at zero HP and older saves migrate safely', () => {
  const { s, p } = encounter();
  p.hp = 20;
  s.seed = Array.from({ length: 100 }, (_, i) => i).find((i) => sim._rnd({ seed: i }) < 0.3);
  advance(s, 0.95);
  assert.equal(p.hp, 0);
  assert.equal(p.state, 'injured');
  assert.equal(s.incidents.find((inc) => inc.id === p.injury).severity, 'serious');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const old = JSON.parse(sim.serialize(sim.createState(20)));
  delete old.furniture;
  old.people.forEach((person) => { delete person.hp; });
  assert.equal(sim.deserialize(JSON.stringify(old)).furniture.length, config.FURNITURE.length);
});

test('ghosts can throw Christmas trees and presents, and both remain where they land', () => {
  for (const kind of ['tree', 'present']) {
    const s = sim.createState(44);
    s.day = 4;
    const p = sim.spawnPerson(s, 5, 0, 'regular');
    Object.assign(p, { floor: 5, x: 360, state: 'waiting', replan: 100, patience: 100 });
    const ghost = sim.addIncident(s, 'ghost', 5, 360, { tier: 2, haunting: false });
    ghost.age = config.TUNING.furnitureThrowSeconds - 0.05;
    s.seed = Array.from({ length: 100 }, (_, i) => i)
      .find((i) => (sim._rnd({ seed: i }) < 0.5) === (kind === 'tree'));
    advance(s, 0.05);
    const object = s.furniture.find((item) => item.floor === 5 && item.kind === kind);
    assert.ok(object.flight, kind + ' should be thrown');
    assert.ok(s.events.some((event) => event.text && event.text.includes(kind === 'tree' ? 'Christmas tree' : 'present')));
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, 2);
    advance(loaded, 2);
    assert.equal(sim.serialize(loaded), sim.serialize(s));
    assert.equal(object.flight, null);
    assert.equal(object.x, 360);
    advance(s, 3);
    assert.equal(object.x, 360);
    sim.nextDay(s);
    assert.equal(s.furniture.find((item) => item.floor === 5 && item.kind === kind).x, object.homeX);
  }
});

test('an injured special visitor resumes their visit after ambulance treatment', () => {
  const s = sim.createState(53);
  s.day = 11;
  const p = sim.spawnPerson(s, 4, 0, 'drugvisitor');
  Object.assign(p, { floor: 4, x: 354, state: 'waiting', replan: 100, patience: 100, hp: 20 });
  const ghost = sim.addIncident(s, 'ghost', 4, 350, { tier: 2, haunting: false });
  ghost.age = config.TUNING.furnitureThrowSeconds - 0.05;
  advance(s, 0.05);
  s.seed = Array.from({ length: 100 }, (_, i) => i).find((i) => sim._rnd({ seed: i }) < 0.3);
  advance(s, 0.95);
  assert.equal(p.state, 'injured');
  const injury = s.incidents.find((inc) => inc.id === p.injury);
  const medic = s.crew.find((c) => c.role === 'medic');
  Object.assign(medic, { floor: injury.floor, x: injury.x, item: { type: 'medkit', uses: 1 } });
  assert.equal(sim.applyItem(s, medic, { inc: injury.id }), true);
  assert.equal(sim.callService(s, 'ambulance').ok, true);
  const ambulance = s.responders.find((r) => r.kind === 'ambulance');
  Object.assign(ambulance, { phase: 'work', floor: injury.floor, x: injury.x });
  advance(s, 2.1);
  assert.equal(ambulance.phase, 'escort');
  Object.assign(ambulance, { floor: -2, x: [32, 68, 308, 346][ambulance.id % 4], state: 'idle', goal: null });
  advance(s, 0.05);
  assert.ok(s.people.includes(p));
  assert.equal(p.hp, 70);
  assert.notEqual(p.state, 'injured');
  assert.ok(s.incidents.some((inc) => inc.type === 'drugvisitor' && inc.person === p.id));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('flying furniture and hit reactions are visibly animated without changing state', () => {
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
    const { s, p, chair } = encounter();
    p.hitT = 0.6;
    p.hp = 80;
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const before = sim.serialize(s);
    renderer.draw(s, 0, 0);
    assert.equal(sim.serialize(s), before);
    assert.ok(rectangles.some((r) => r.color === '#b78251' && r.x === Math.round(chair.x) - 4));
    assert.ok(rectangles.some((r) => r.color === '#ff7043' && r.x === p.x - 1));
    assert.ok(rectangles.some((r) => r.color === '#297a46'), 'Christmas trees are rendered');
    assert.ok(rectangles.some((r) => r.color === '#d44a56'), 'presents are rendered');
    assert.ok(rectangles.some((r) => r.color === '#ffec9c' && r.y === config.ROOF_H - 27), 'billboard lettering is rendered');
    const firstSnow = rectangles.filter((r) => r.color === '#f4fbff' && r.y < config.ROOF_H);
    rectangles.length = 0;
    renderer.draw(s, 1, 0);
    const secondSnow = rectangles.filter((r) => r.color === '#f4fbff' && r.y < config.ROOF_H);
    assert.ok(firstSnow.length && secondSnow.length);
    assert.notDeepEqual(firstSnow, secondSnow, 'snow moves over time');
  } finally {
    globalThis.document = previous;
  }
});

test('landed objects cannot be rethrown until the next shift', () => {
  const { s, p, chair } = encounter();
  advance(s, 2);
  const landedAt = chair.x;
  const ghost = s.incidents.find((inc) => inc.type === 'ghost');
  Object.assign(p, { floor: 4, x: landedAt, state: 'waiting', replan: 100 });
  ghost.age = config.TUNING.furnitureThrowSeconds * 2 - 0.05;
  advance(s, 0.05);
  assert.equal(chair.flight, null);
  assert.equal(chair.x, landedAt);
  assert.equal(chair.spent, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('each exposed visitor receives an independent hit roll; tier 1 ghosts cannot throw', () => {
  const { s, p } = encounter();
  const other = sim.spawnPerson(s, 4, 0, 'regular');
  Object.assign(other, { floor: 4, x: 355, state: 'waiting', replan: 100, patience: 100 });
  s.seed = 123;
  const random = { seed: 123 };
  const expected = [sim._rnd(random), sim._rnd(random)];
  advance(s, 0.95);
  assert.equal(p.hp, expected[0] < 0.3 ? 80 : 100);
  assert.equal(other.hp, expected[1] < 0.3 ? 80 : 100);
  assert.equal(s.seed, random.seed);

  const weak = sim.createState(61);
  const victim = sim.spawnPerson(weak, 4, 0, 'regular');
  Object.assign(victim, { floor: 4, x: 354, state: 'waiting', replan: 100 });
  const ghost = sim.addIncident(weak, 'ghost', 4, 350, { tier: 1 });
  ghost.age = config.TUNING.furnitureThrowSeconds - 0.05;
  advance(weak, 0.05);
  assert.ok(weak.furniture.every((item) => !item.flight));
});
