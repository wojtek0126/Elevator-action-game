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

test('emptying each bin grants 7 XP and removes up to 50 SHP once', () => {
  for (const shp of [12, 1000]) {
    let { s, c, bin } = setup();
    s.shp = shp;
    bin.fill = 1;
    dispatch(s, c, bin, 'empty');
    advance(s, 1);
    s = sim.deserialize(sim.serialize(s));
    c = s.crew.find((worker) => worker.id === c.id);
    bin = s.bins.find((item) => item.floor === -1);
    const xp = c.xp;
    until(s, () => bin.fill === 0);
    assert.equal(c.xp, xp + 7);
    assert.equal(s.shp, Math.max(0, shp - 50));
    advance(s, 2);
    assert.equal(c.xp, xp + 7);
  }
});

test('a janitor steps left and presses the button before the waste lift descends, including across saves', () => {
  const { s, c } = setup();
  Object.assign(c, { x: C.LITTER_LIFT_X, litterLoad: 1 });
  assert.ok(sim.commandCrew(s, c.id, -1, C.LITTER_LIFT_X,
    { type: 'litter', action: 'deliver', stage: 'travel', progress: 0 }));
  advance(s, 0.05);
  assert.equal(s.waste.exitCrew, c.id);
  assert.equal(s.waste.bags, 1);
  advance(s, 0.2);
  assert.ok(c.x < C.LITTER_LIFT_X && c.x > C.LITTER_LIFT_X - 16);
  assert.equal(s.waste.progress, 0);
  const loaded = sim.deserialize(sim.serialize(s));
  const worker = loaded.crew.find((person) => person.id === c.id);
  assert.equal(loaded.waste.phase, 'disembarking');
  assert.equal(loaded.waste.exitCrew, c.id);
  until(loaded, () => loaded.waste.progress > 0, 3);
  assert.equal(worker.x, C.LITTER_LIFT_X - 16);
  assert.equal(worker.face, 1);
  assert.equal(loaded.waste.phase, 'disembarking');
  const pressing = sim.deserialize(sim.serialize(loaded));
  assert.equal(pressing.crew.find((person) => person.id === c.id).x, C.LITTER_LIFT_X - 16);
  assert.equal(pressing.waste.progress, loaded.waste.progress);
  until(loaded, () => loaded.waste.phase === 'descending');
  assert.equal(worker.x, C.LITTER_LIFT_X - 16);
  assert.equal(loaded.waste.bags, 1);
});

test('the lift waits for a janitor if its operator becomes unavailable', () => {
  const { s, c } = setup();
  Object.assign(c, { x: C.LITTER_LIFT_X, litterLoad: 1 });
  assert.ok(sim.commandCrew(s, c.id, -1, C.LITTER_LIFT_X,
    { type: 'litter', action: 'deliver', stage: 'travel', progress: 0 }));
  advance(s, 0.05);
  Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X });
  advance(s, 3);
  assert.equal(s.waste.phase, 'disembarking');
  assert.equal(s.waste.operatorMissing, true);
  assert.equal(s.events.filter((event) => /needs a janitor on B1/.test(event.text)).length, 1);
  const loaded = sim.deserialize(sim.serialize(s));
  const worker = loaded.crew.find((person) => person.id === c.id);
  Object.assign(worker, { state: 'idle', floor: -1, x: C.LITTER_LIFT_X });
  until(loaded, () => loaded.waste.phase === 'descending');
  assert.equal(worker.x, C.LITTER_LIFT_X - 16);
  assert.equal(loaded.waste.operatorMissing, undefined);
});

test('a replacement janitor can activate the lift and new orders wait until the button is pressed', () => {
  const { s, c } = setup();
  s.money = 10000;
  const replacement = sim.hire(s, 'janitor').crew;
  Object.assign(replacement, { state: 'idle', floor: -1, x: C.LITTER_LIFT_X - 40 });
  Object.assign(c, { x: C.LITTER_LIFT_X, litterLoad: 1 });
  assert.ok(sim.commandCrew(s, c.id, -1, C.LITTER_LIFT_X,
    { type: 'litter', action: 'deliver', stage: 'travel', progress: 0 }));
  advance(s, 0.05);
  Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X });
  advance(s, 0.05);
  assert.equal(s.waste.exitCrew, replacement.id);
  assert.ok(sim.commandCrew(s, replacement.id, -1, 200));
  for (let i = 0; i < 200 && s.waste.phase === 'disembarking'; i++) advance(s, 0.05);
  assert.equal(s.waste.phase, 'descending');
  assert.ok(replacement.x >= C.LITTER_LIFT_X - 18 && replacement.x <= C.LITTER_LIFT_X - 16);
  assert.equal(replacement.goal.x, 200);
  advance(s, 0.5);
  assert.ok(replacement.x < C.LITTER_LIFT_X - 16);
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
    until(s, () => s.waste.progress > 0);
    draw();
    assert.ok(rectangles.some((r) => r.color === '#f5dd75' && r.x === C.LITTER_LIFT_X - 10 &&
      r.y === render.feetY(-1) - 10 && r.width === 1 && r.height === 2));
    assert.ok(rectangles.some((r) => r.color === '#d6aa83' && r.x === c.x + 3 &&
      r.y === render.feetY(-1) - 10 && r.width === 4 && r.height === 2));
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
