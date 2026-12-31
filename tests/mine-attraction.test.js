const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };

function encounter(kind) {
  let s, a;
  for (let seed = 1; seed < 100; seed++) {
    s = sim.createState(seed);
    if (kind === 'grumpol') {
      s.day = 2;
      sim.superEvent(s, 'golden');
    } else if (kind === 'suckodoodler') {
      s.day = 4;
      s.curiousBusTriggered = true;
      s.divineShpOffset = 7777;
      s.alienWaveMilestone = 2;
      sim.step(s, 0, { noPeople: true });
    } else {
      s.day = kind === 'perveesaurus' ? 6 : 3;
      s.shp = 3000;
      sim.step(s, 0, { noPeople: true });
    }
    a = s.invasion?.aliens.find((alien) =>
      kind === 'rap-companion' ? alien.rapLeader && alien.type === 'scoorvol' : alien.type === kind);
    if (a) break;
  }
  assert.ok(a, 'encounter for ' + kind);
  s.invasion.phase = 'roam';
  for (const other of s.invasion.aliens) {
    if (other !== a && other.id !== a.rapLeader) other.state = 'arrested';
    else if (other !== a) Object.assign(other, { mode: 'wander', dropT: 0, floor: 15, x: 200 });
  }
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  Object.assign(a, { state: 'active', mode: 'wander', dropT: 0, floor: 4, x: 120 });
  return { s, a };
}

function mine(s, floor = 4, x = 200, source = 'vale') {
  const charge = { id: s.nextId++, type: 'mine', floor, x, remaining: 300, armed: true, sniffT: 0 };
  if (source === 'vale') s.valeExplosives.push(charge);
  else {
    s.upgrades.starPatrol = true;
    Object.assign(s.crew[0], { state: 'idle', floor: 0, x: 60, hp: 100, goal: null, task: null });
    assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
    s.invasion.patrol.phase = 'hunt';
    s.invasion.patrol.members.forEach((member) => Object.assign(member, { floor: 15, x: 300 }));
    charge.owner = s.invasion.patrol.members[0].id;
    s.invasion.explosives.push(charge);
  }
  return charge;
}

test('scripted alien types investigate both mine sources and resume their scenes after removal', () => {
  for (const kind of ['perveesaurus', 'suckodoodler', 'raperozaurus', 'rap-companion', 'peselosaurus', 'grumpol']) {
    for (const source of ['vale', 'patrol']) {
      const { s, a } = encounter(kind);
      const phase = a.hostage?.phase || a.cards?.phase || a.rap?.phase || a.pesel?.phase || a.grumpol?.phase;
      const charge = mine(s, 4, 200, source);
      sim.advance(s, 0.5, quiet);
      assert.ok(a.x > 120, kind + ' approaches ' + source);
      assert.equal(a.hostage?.phase || a.cards?.phase || a.rap?.phase || a.pesel?.phase || a.grumpol?.phase,
        phase, kind + ' keeps its scene');
      const restored = sim.deserialize(sim.serialize(s));
      sim.advance(s, 0.5, quiet);
      sim.advance(restored, 0.5, quiet);
      assert.equal(sim.serialize(restored), sim.serialize(s), kind + ' save during approach');
      const charges = source === 'vale' ? s.valeExplosives : s.invasion.explosives;
      charges.splice(charges.indexOf(charge), 1);
      const before = a.x;
      sim.advance(s, 0.5, quiet);
      assert.notEqual(a.x, before, kind + ' resumes moving');
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)), kind);
    }
  }
});

test('scripted aliens reach a mine three floors away, sniff for three seconds, and trigger its damage', () => {
  for (const source of ['vale', 'patrol']) {
    const { s, a } = encounter('grumpol');
    const charge = mine(s, 7, 200, source);
    for (let i = 0; i < 2000 && a.mineSniffing !== charge.id; i++) sim.step(s, 0.05, quiet);
    assert.equal(a.floor, 7, source);
    assert.equal(a.mineSniffing, charge.id, source);
    assert.equal(charge.sniffT, 0, source);
    const restored = sim.deserialize(sim.serialize(s));
    const bad = JSON.parse(sim.serialize(s));
    bad.invasion.aliens.find((alien) => alien.id === a.id).mineSniffing = -1;
    assert.throws(() => sim.deserialize(JSON.stringify(bad)), /Invalid or incompatible save file/);
    sim.advance(s, 2, quiet);
    sim.advance(restored, 2, quiet);
    assert.equal(sim.serialize(restored), sim.serialize(s));
    assert.ok(charge.sniffT > 1.9 && charge.sniffT < 3);
    sim.advance(s, 1.2, quiet);
    sim.advance(restored, 1.2, quiet);
    assert.equal(a.hp, 165, source);
    assert.equal(sim.serialize(restored), sim.serialize(s));
  }
});

test('out-of-range and locked scenes cannot lure aliens or trigger mines', () => {
  const { s, a } = encounter('perveesaurus');
  const charge = mine(s, 8, 200);
  sim.advance(s, 0.2, quiet);
  assert.notEqual(a.x, 120, 'normal scene continues outside lure range');
  assert.equal(a.mineSniffing, undefined);
  const spot = sim.toiletLocations(s)[0];
  delete a.lift;
  Object.assign(a, { floor: spot.floor, x: spot.x });
  Object.assign(charge, { floor: spot.floor, x: spot.x });
  sim.advance(s, 0.1, quiet);
  assert.equal(a.mineSniffing, charge.id);
  Object.assign(a.hostage, { phase: 'locked', toiletIndex: 0 });
  charge.sniffT = 2.9;
  const remaining = a.hostage.remaining;
  sim.advance(s, 1, quiet);
  assert.equal(a.hostage.phase, 'locked');
  assert.ok(a.hostage.remaining < remaining, 'hostage timer keeps running');
  assert.equal(a.mineSniffing, undefined);
  assert.equal(charge.sniffT, 0);
  assert.ok(s.valeExplosives.includes(charge));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('aliens using a shared toilet finish their visit before investigating a mine', () => {
  for (const kind of ['suckodoodler', 'peselosaurus', 'grumpol']) {
    const { s, a } = encounter(kind);
    const spot = sim.toiletLocations(s)[0];
    Object.assign(a, { floor: spot.floor, x: spot.x });
    const scene = a.cards || a.pesel || a.grumpol;
    Object.assign(scene, { phase: 'using', toilet: 0, t: 1 });
    const charge = mine(s, spot.floor, spot.x);
    sim.advance(s, 0.5, quiet);
    assert.equal(scene.phase, 'using', kind);
    assert.equal(a.mineSniffing, undefined, kind);
    assert.equal(charge.sniffT, 0, kind);
    assert.ok(scene.t < 1, kind);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)), kind);
  }
});

test('a lured alien sniffs only its nearest mine and stops when the mine disappears', () => {
  const { s, a } = encounter('grumpol');
  a.x = 200;
  const far = mine(s, 4, 208);
  const near = mine(s, 4, 201);
  sim.advance(s, 1, quiet);
  assert.equal(a.mineSniffing, near.id);
  assert.ok(near.sniffT > 0);
  assert.equal(far.sniffT, 0);
  s.valeExplosives.splice(s.valeExplosives.indexOf(near), 1);
  s.valeExplosives.splice(s.valeExplosives.indexOf(far), 1);
  sim.step(s, 0.05, quiet);
  assert.equal(a.mineSniffing, undefined);
  assert.equal(a.sniffing, false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('waiting for an elevator and returning to a rocket take priority over a mine', () => {
  const { s, a } = encounter('peselosaurus');
  const charge = mine(s, 4, 200);
  const cab = s.elevators[0];
  a.pesel.phase = 'canteen';
  a.lift = { id: cab.id, leg: C.CANTEEN.floor, phase: 'waiting', wait: 0 };
  sim.advance(s, 0.2, quiet);
  assert.ok(a.lift, 'existing elevator journey is not redirected');
  assert.equal(a.mineSniffing, undefined);
  delete a.lift;
  Object.assign(a.pesel, { phase: 'return', t: 0 });
  a.x = charge.x;
  sim.advance(s, 0.2, quiet);
  assert.equal(a.mineSniffing, undefined);
  assert.equal(charge.sniffT, 0);
  assert.equal(a.pesel.phase, 'return');
});
