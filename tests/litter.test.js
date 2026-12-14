const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/render.js');
const { sim, config: C, render } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function setup(carrier = false) {
  const s = sim.createState(2301);
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  const c = s.crew.find((worker) => worker.role === 'janitor');
  Object.assign(c, { state: 'idle', floor: -1, x: C.BIN_X });
  if (carrier) s.upgrades.litterCarrier = true;
  return { s, c, bin: s.bins.find((b) => b.floor === -1) };
}

function dispatch(s, c, bin, action) {
  const choice = sim.crewActions(s, c.id, bin.floor, bin.x).find((a) => a.intent?.type === 'litter' && a.intent.action === action);
  assert.ok(choice?.useful);
  assert.ok(sim.performAction(s, c.id, choice));
}

function until(s, predicate, limit = 180) {
  for (let i = 0; i < limit && !predicate(); i++) advance(s, 1);
  assert.ok(predicate(), 'litter job did not finish in time');
}

test('a janitor empties one bin and automatically sends its bag to the collector', () => {
  const { s, c, bin } = setup();
  bin.fill = C.BIN_CAPACITY;
  dispatch(s, c, bin, 'empty');
  advance(s, 1);
  const loaded = sim.deserialize(sim.serialize(s));
  until(loaded, () => loaded.waste.bags > 0);
  assert.equal(loaded.bins.find((b) => b.floor === -1).fill, 0);
  assert.equal(loaded.crew.find((worker) => worker.id === c.id).litterLoad, 0);
  until(loaded, () => loaded.waste.phase === 'idle' && loaded.waste.bags === 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(loaded)));
});

test('a janitor steps off the waste lift before it descends, including across saves', () => {
  const { s, c, bin } = setup();
  bin.fill = C.BIN_CAPACITY;
  dispatch(s, c, bin, 'empty');
  until(s, () => s.waste.phase === 'disembarking');
  assert.equal(s.waste.exitCrew, c.id);
  assert.equal(s.waste.bags, 1);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.waste.phase, 'disembarking');
  assert.equal(loaded.waste.exitCrew, c.id);
  advance(loaded, 0.5);
  assert.equal(loaded.waste.phase, 'disembarking');
  until(loaded, () => loaded.waste.phase === 'descending');
  assert.ok(loaded.waste.progress < 1.5);
  assert.equal(loaded.waste.bags, 1);
});

test('the carrier batches full bins and interrupted orders preserve collected bags', () => {
  const { s, c, bin } = setup(true);
  bin.fill = C.BIN_CAPACITY;
  s.bins.find((b) => b.floor === -2).fill = C.BIN_CAPACITY;
  dispatch(s, c, bin, 'empty');
  until(s, () => c.litterLoad === 1);
  const loaded = sim.deserialize(sim.serialize(s));
  const worker = loaded.crew.find((item) => item.id === c.id);
  assert.equal(worker.goal.intent.action, 'empty');
  until(loaded, () => worker.litterLoad === 2);
  assert.ok(sim.commandCrew(loaded, worker.id, worker.floor, worker.x, null));
  assert.equal(worker.litterLoad, 2);
  until(loaded, () => loaded.waste.bags === 2);
});

test('cleaning a dirty bin removes one SHP without emptying it', () => {
  const { s, c, bin } = setup();
  s.shp = 10;
  bin.dirty = true;
  bin.fill = 2;
  dispatch(s, c, bin, 'clean');
  until(s, () => !bin.dirty);
  assert.equal(bin.fill, 2);
  assert.equal(s.shp, 9);
});

test('a full cart delivers after its ninth bag instead of collecting a tenth', () => {
  const { s, c, bin } = setup(true);
  c.litterLoad = 8;
  bin.fill = C.BIN_CAPACITY;
  const other = s.bins.find((b) => b.floor === -2);
  other.fill = C.BIN_CAPACITY;
  dispatch(s, c, bin, 'empty');
  until(s, () => c.litterLoad === 9);
  assert.equal(c.goal.intent.action, 'deliver');
  assert.equal(other.fill, C.BIN_CAPACITY);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  until(s, () => s.waste.bags === 9);
});

test('the truck arrives only after the lift descends and visibly throws every cart bag', () => {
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
    const { s, c } = setup(true);
    c.litterLoad = 9;
    assert.ok(sim.commandCrew(s, c.id, -1, C.LITTER_LIFT_X,
      { type: 'litter', action: 'deliver', stage: 'travel', progress: 0 }));
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const draw = () => { rectangles.length = 0; renderer.draw(s, 0, 0); };
    const truckVisible = () => rectangles.some((r) => r.color === '#688c61' && r.width === 18 && r.height === 7);
    until(s, () => s.waste.phase === 'disembarking');
    draw();
    assert.equal(truckVisible(), false);
    until(s, () => s.waste.phase === 'descending');
    draw();
    assert.equal(truckVisible(), false);
    until(s, () => s.waste.phase === 'arriving');
    assert.equal(s.waste.bags, 9);
    const restored = sim.deserialize(sim.serialize(s));
    assert.equal(restored.waste.phase, 'arriving');
    advance(s, 2);
    draw();
    assert.equal(truckVisible(), true);
    until(s, () => s.waste.phase === 'collecting');
    advance(s, C.WASTE_BAG_SECONDS * 0.775 - s.waste.progress);
    for (let i = 0; i < 9; i++) {
      assert.equal(s.waste.phase, 'collecting');
      assert.equal(Math.floor(s.waste.progress / C.WASTE_BAG_SECONDS), i);
      draw();
      assert.ok(rectangles.some((r) => r.color === '#263c32' && r.x === 457 &&
        r.width === 4 && r.height === 5), 'bag ' + (i + 1) + ' is visibly thrown');
      if (i < 8) advance(s, C.WASTE_BAG_SECONDS);
    }
    until(s, () => s.waste.phase === 'ascending');
    assert.equal(s.waste.bags, 0);
  } finally {
    globalThis.document = previous;
  }
});

test('bags delivered during collection wait for the next lift trip', () => {
  const { s, c } = setup();
  Object.assign(s.waste, { phase: 'collecting', progress: 0, bags: 1 });
  c.litterLoad = 1;
  assert.ok(sim.commandCrew(s, c.id, -1, C.LITTER_LIFT_X,
    { type: 'litter', action: 'deliver', stage: 'travel', progress: 0 }));
  until(s, () => s.waste.queued === 1);
  const loaded = sim.deserialize(sim.serialize(s));
  until(loaded, () => loaded.waste.phase === 'descending' && loaded.waste.bags === 1);
  until(loaded, () => loaded.waste.phase === 'idle' && loaded.waste.bags === 0);
});

test('the collector handles every bag across saves and preserves the next trip', () => {
  const { s } = setup();
  Object.assign(s.waste, { phase: 'collecting', progress: 0, bags: 12, porkBags: 1, queued: 1, porkQueued: 1 });
  advance(s, 17);
  assert.equal(s.waste.phase, 'collecting');
  const loaded = sim.deserialize(sim.serialize(s));
  assert.ok(loaded.waste.progress > 16);
  advance(loaded, 78);
  assert.equal(loaded.waste.phase, 'collecting');
  assert.equal(loaded.waste.bags, 12);
  assert.equal(loaded.waste.queued, 1);
  until(loaded, () => loaded.waste.phase === 'ascending');
  assert.equal(loaded.waste.bags, 0);
  assert.equal(loaded.waste.queued, 1);
  assert.equal(loaded.events.filter((event) => event.text === 'The rubbish collector collected Porkhead.').length, 1);
  until(loaded, () => loaded.waste.phase === 'idle' && loaded.waste.bags === 0);
  assert.equal(loaded.events.filter((event) => event.text === 'The rubbish collector collected Porkhead.').length, 2);
});

test('passing visitors fill bins and leave litter when the bin is full', () => {
  const { s } = setup();
  const bin = s.bins.find((b) => b.floor === 0);
  const person = sim.spawnPerson(s, 0, 3, 'regular');
  for (let i = 0; i < 5000 && !s.incidents.some((inc) => inc.kind === 'litter'); i++) {
    Object.assign(person, { state: 'walkIn', floor: 0, x: C.BIN_X, tx: sim.HALL_X });
    advance(s, 0.05);
  }
  assert.equal(bin.fill, C.BIN_CAPACITY);
  assert.ok(s.incidents.some((inc) => inc.kind === 'litter' && inc.floor === 0));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('visitors near the original upper-floor doors can still use the bins', () => {
  const { s } = setup();
  const bin = s.bins.find((b) => b.floor === 5);
  const person = sim.spawnPerson(s, 5, 0, 'regular');
  for (let i = 0; i < 5000 && !bin.fill; i++) {
    Object.assign(person, { state: 'walkIn', floor: 5, x: 352, tx: sim.HALL_X });
    advance(s, 0.05);
  }
  assert.ok(bin.fill > 0);
});

test('older saves reroute visitors leaving through the removed door', () => {
  const { s } = setup();
  const person = sim.spawnPerson(s, 0, 5, 'regular');
  Object.assign(person, { floor: 5, state: 'walkOut', x: 410, tx: 455, dining: null });
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.people.find((p) => p.id === person.id).tx, 352);
});

test('scumbags can ignite litter in a nearby bin', () => {
  const { s } = setup();
  const bin = s.bins.find((b) => b.floor === 4);
  bin.fill = 1;
  const scumbag = sim.addIncident(s, 'scumbag', 4, bin.x);
  scumbag.fireT = 70;
  advance(s, 0.05);
  assert.ok(s.incidents.some((inc) => inc.type === 'fire' && inc.floor === 4 && inc.x === bin.x));
});

test('Santa walks to the bin and soils it, including after a saved trip', () => {
  const { s } = setup();
  const santa = sim.addIncident(s, 'santa', 0, C.BIN_X - 20);
  santa.binVisit = true;
  const restored = sim.deserialize(sim.serialize(s));
  const loadedSanta = restored.incidents.find((inc) => inc.id === santa.id);
  until(restored, () => loadedSanta.antic === 'binPoo');
  assert.equal(loadedSanta.x, C.BIN_X);
  assert.equal(restored.bins.find((b) => b.floor === 0).dirty, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(restored)));
});

test('old saves gain empty bins and malformed waste state is rejected', () => {
  const { s } = setup();
  const old = JSON.parse(sim.serialize(s));
  delete old.bins;
  delete old.waste;
  const restored = sim.deserialize(JSON.stringify(old));
  assert.equal(restored.bins.length, C.FLOORS - C.MIN_FLOOR);
  assert.ok(restored.bins.every((b) => b.fill === 0 && !b.dirty));
  restored.bins[0].fill = C.BIN_CAPACITY + 1;
  assert.throws(() => sim.deserialize(sim.serialize(restored)), /Invalid/);
});
