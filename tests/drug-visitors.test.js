const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function visitor(seed = 1) {
  const s = sim.createState(seed);
  s.day = 11;
  s.money = 10000;
  const p = sim.spawnPerson(s, 5, 0, 'drugvisitor');
  Object.assign(p, { state: 'waiting', x: 320, elev: null });
  const inc = s.incidents.find((i) => i.type === 'drugvisitor');
  Object.assign(inc, { floor: p.floor, x: p.x, activityT: 999 });
  return { s, p, inc };
}

function overdose(s, p, inc) {
  Object.assign(inc, { overdoseT: 0, mode: 'seeking', spotX: p.x });
  p.state = 'visitorSpot';
  advance(s, 0.05);
}

test('drug-affected visitors are rare, unlock on shift 11 and do not spawn another while one is active', () => {
  let count = 0;
  for (let seed = 0; seed < 2000; seed++) {
    const locked = sim.createState(seed);
    locked.day = 10;
    assert.notEqual(sim.spawnPerson(locked, 0, 5).kind, 'drugvisitor');
    const unlocked = sim.createState(seed);
    unlocked.day = 11;
    if (sim.spawnPerson(unlocked, 0, 5).kind === 'drugvisitor') count++;
  }
  assert.ok(count > 0 && count < 30, 'rare sampling produced ' + count + ' visitors in 2000 arrivals');
  const { s } = visitor();
  for (let i = 0; i < 300; i++) assert.notEqual(sim.spawnPerson(s, 0, 5).kind, 'drugvisitor');
  assert.equal(s.people.filter((p) => p.kind === 'drugvisitor').length, 1);
});

test('each 500 cumulative SHP rolls independent extra bum and junkie visits from shift 1', () => {
  const counts = { bum: 0, junkie: 0, both: 0, neither: 0 };
  for (let seed = 1; seed <= 300; seed++) {
    const s = sim.createState(seed);
    s.porkArrivalDay = 1;
    s.holidayRollDay = s.day;
    s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: globalThis.KOE.config.STAFF_HIDEOUT_X }));
    s.shp = 499;
    sim.step(s, 0, { noPeople: true });
    assert.equal(s.streetVisitorMilestone, 0);
    assert.equal(s.incidents.length, 0);
    s.shp = 500;
    sim.step(s, 0, { noPeople: true });
    const bum = s.incidents.some((inc) => inc.type === 'bum');
    const junkie = s.people.some((p) => p.kind === 'drugvisitor');
    if (bum) counts.bum++;
    if (junkie) counts.junkie++;
    if (bum && junkie) counts.both++;
    if (!bum && !junkie) counts.neither++;
    assert.equal(s.streetVisitorMilestone, 1);
    sim.step(s, 0, { noPeople: true });
    assert.equal(s.incidents.filter((inc) => inc.type === 'bum').length, Number(bum));
    assert.equal(s.people.filter((p) => p.kind === 'drugvisitor').length, Number(junkie));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
  assert.ok(counts.bum >= 50 && counts.bum <= 100, JSON.stringify(counts));
  assert.ok(counts.junkie >= 60 && counts.junkie <= 120, JSON.stringify(counts));
  assert.ok(counts.both > 0 && counts.neither > 0, 'rolls must be independent');
});

test('visitor milestones persist, consume each crossed threshold and do not reroll after SHP relief', () => {
  let s = sim.createState(31);
  s.shp = 1500;
  s.holidayRollDay = s.day;
  s.danielMilestone = Math.floor(s.shp / globalThis.KOE.config.TUNING.danielMilestone);
  s.marauderMilestone = Math.floor(s.shp / globalThis.KOE.config.TUNING.marauderMilestone);
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: globalThis.KOE.config.STAFF_HIDEOUT_X }));
  for (let i = 1; i <= 3; i++) {
    sim.step(s, 0, { noPeople: true });
    assert.equal(s.streetVisitorMilestone, i);
  }
  assert.ok(s.incidents.filter((inc) => inc.type === 'bum').length <= 1);
  assert.ok(s.people.filter((p) => p.kind === 'drugvisitor').length <= 1);
  s = sim.deserialize(sim.serialize(s));
  const total = s.shp + s.divineShpOffset;
  sim.positiveTask(s, 1000);
  assert.equal(s.shp + s.divineShpOffset, total);
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.streetVisitorMilestone, 3);
  const legacy = JSON.parse(sim.serialize(s));
  delete legacy.streetVisitorMilestone;
  assert.equal(sim.deserialize(JSON.stringify(legacy)).streetVisitorMilestone, Math.floor(total / 500));
  const invalid = JSON.parse(sim.serialize(s));
  invalid.streetVisitorMilestone = 999;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
});

test('visitors generate small recurring SHP without attacking, and can leave litter or sit quietly', () => {
  const { s, p, inc } = visitor();
  inc.overdoseT = 200;
  const shp = s.shp;
  const hp = s.crew.map((c) => c.hp);
  advance(s, 14.95);
  assert.equal(s.shp, shp);
  advance(s, 0.05);
  assert.equal(s.shp, shp + 1);
  assert.deepEqual(s.crew.map((c) => c.hp), hp);
  const activities = new Set();
  for (let seed = 1; seed <= 20; seed++) {
    const current = visitor(seed);
    current.inc.activityT = 0;
    advance(current.s, 0.05);
    if (current.p.state === 'sitting') {
      activities.add('sitting');
      const before = current.p.x;
      advance(current.s, 1);
      assert.equal(current.p.x, before);
      assert.equal(current.p.state, 'sitting');
    }
    if (current.s.incidents.some((i) => i.type === 'mess')) activities.add('mess');
    assert.ok(!current.s.events.some((e) => e.text && /fight|shoved|attacked/.test(e.text)));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(current.s)));
  }
  assert.deepEqual([...activities].sort(), ['mess', 'sitting']);
  assert.equal(p.kind, 'drugvisitor');
});

test('police wait for a visitor to alight, catch them and escort them out before overdose', () => {
  const { s, p, inc } = visitor();
  const e = s.elevators[0];
  Object.assign(e, { pos: 5, riders: [p.id] });
  Object.assign(p, { state: 'riding', x: sim.doorX(e.idx) });
  Object.assign(inc, { x: p.x });
  const money = s.money;
  assert.equal(sim.callService(s, 'police').ok, true);
  assert.equal(s.money, money - sim.servicePrice(s, 'police') + 100);
  Object.assign(s.responders[0], { phase: 'work', floor: p.floor, x: p.x });
  advance(s, 0.05);
  assert.ok(s.people.includes(p), 'officers cannot reach through elevator walls');
  e.riders = [];
  Object.assign(p, { state: 'sitting', floor: 5, x: sim.doorX(e.idx) });
  advance(s, 3.05);
  assert.equal(s.responders[0].phase, 'escort');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let t = 0; t < 90 && s.people.includes(p); t++) advance(s, 1);
  assert.ok(!s.people.includes(p));
  assert.ok(!s.incidents.includes(inc));
  assert.ok(!e.riders.includes(p.id));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('overdose seeks a quiet corner, becomes serious, cancels late police and requires medical treatment', () => {
  const { s, p, inc } = visitor();
  inc.overdoseT = 0;
  advance(s, 0.05);
  assert.equal(p.state, 'visitorSpot');
  assert.equal(inc.mode, 'seeking');
  assert.equal(inc.type, 'drugvisitor');
  assert.equal(sim.callService(s, 'police').ok, true);
  const police = s.responders[0];
  Object.assign(police, { phase: 'work', floor: p.floor, x: p.x });
  inc.spotX = p.x;
  advance(s, 0.05);
  assert.equal(inc.type, 'injury');
  assert.equal(inc.severity, 'serious');
  assert.equal(inc.personVictim, p.id);
  assert.equal(p.state, 'injured');
  assert.ok(inc.timer > 89 && inc.timer <= 90);
  assert.equal(police.phase, 'leaving');
  assert.equal(inc.responder, null);
  assert.equal(sim.callService(s, 'police').ok, false);
  const medic = s.crew.find((c) => c.role === 'medic');
  Object.assign(medic, { floor: p.floor, x: p.x, item: { type: 'medkit', uses: 1 } });
  assert.equal(sim.applyItem(s, medic, { inc: inc.id }), true);
  assert.equal(p.state, 'injured');
  assert.equal(sim.callService(s, 'ambulance').ok, true);
  const ambulance = s.responders.find((r) => r.kind === 'ambulance');
  Object.assign(ambulance, { phase: 'work', floor: p.floor, x: p.x });
  advance(s, 2.1);
  assert.equal(ambulance.phase, 'escort');
  Object.assign(ambulance, { floor: -2, x: [32, 68, 308, 346][ambulance.id % 4], state: 'idle', goal: null });
  advance(s, 0.05);
  assert.ok(!s.people.includes(p));
  assert.ok(!s.incidents.includes(inc));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('untreated overdose has the same fatal deadline as other serious injuries', () => {
  const { s, p, inc } = visitor();
  overdose(s, p, inc);
  assert.equal(s.over, null);
  advance(s, 91);
  assert.equal(s.over, null);
  assert.ok(s.incidents.some((body) => body.visitorDeath && body.victim === p.name));
  assert.ok(s.events.some((event) => event.text && event.text.includes(p.name + ' died')));
});

test('sitting, seeking and overdose progress remain deterministic across saves and shifts', () => {
  const { s, p, inc } = visitor();
  Object.assign(inc, { mode: 'sitting', sitT: 10 });
  p.state = 'sitting';
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.deepEqual(JSON.parse(sim.serialize(s)), JSON.parse(sim.serialize(loaded)));
  sim.nextDay(s);
  assert.ok(Math.abs(inc.sitT - 9) < 1e-8);
  overdose(s, p, inc);
  const medical = sim.deserialize(sim.serialize(s));
  assert.equal(medical.people[0].state, 'injured');
  assert.equal(medical.incidents[0].severity, 'serious');
  const malformed = JSON.parse(sim.serialize(loaded));
  malformed.incidents.find((i) => i.type === 'drugvisitor').person = 999999;
  assert.throws(() => sim.deserialize(JSON.stringify(malformed)), /Invalid or incompatible/);
});
