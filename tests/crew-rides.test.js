const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

function prepareRide(floor = 0, elevator = 'F', destination = 29) {
  const s = sim.createState(80);
  const e = s.elevators.find((lift) => lift.id === elevator);
  Object.assign(e, { pos: floor, phase: 'open', doorT: 1, timer: 2 });
  Object.keys(e.parts).forEach((part) => { e.parts[part] = 100; });
  const pair = [s.crew[1], s.crew[2]];
  for (const c of pair) {
    Object.assign(c, { floor, x: sim.doorX(e.idx), hp: 40, stamina: 40, hurt: 3 });
    assert.equal(sim.setCrewElevator(s, c.id, elevator).ok, true);
    assert.equal(sim.commandCrew(s, c.id, destination, 340), true);
  }
  advance(s, 0.05);
  assert.ok(pair.every((c) => e.riders.includes(c.id)));
  return { s, e, pair };
}

function seedForRoll(predicate) {
  for (let seed = 0; seed < 100000; seed++) {
    if (predicate(sim._rnd({ seed }))) return seed;
  }
  throw new Error('No deterministic seed found');
}

function depart(s, e, seed) {
  while (e.phase !== 'idle') advance(s, 0.05);
  s.seed = seed;
  advance(s, 0.05);
  assert.equal(e.phase, 'moving');
}

test('all cabins enforce six total occupants, crew board together and impatient tenants cannot squeeze in', () => {
  for (const model of Object.keys(C.MODELS)) {
    const s = sim.createState(81);
    const e = s.elevators[5];
    Object.assign(e, { model, phase: 'open', doorT: 1, timer: 50 });
    for (const c of s.crew) {
      Object.assign(c, { floor: 0, x: sim.doorX(e.idx) });
      sim.setCrewElevator(s, c.id, e.id);
      sim.commandCrew(s, c.id, 29, 340);
    }
    for (let i = 0; i < 5; i++) {
      const p = sim.spawnPerson(s, 0, 29, 'ceo');
      Object.assign(p, { state: 'waiting', elev: e.id, leg: 29, x: sim.doorX(e.idx), patience: 70, replan: 100 });
    }
    advance(s, 0.1);
    assert.equal(e.riders.length, 6);
    assert.ok(s.crew.every((c) => e.riders.includes(c.id)));
    assert.equal(s.people.filter((p) => p.state === 'waiting').length, 3);
    assert.equal(sim.overload(e), 0);
    assert.equal(sim._capacity(s.elevators[6]), 6);
  }
});

test('six staff can share the service cab while the seventh waits', () => {
  const s = sim.createState(82);
  s.money = 100000;
  for (const role of ['janitor', 'medic', 'technician']) assert.equal(sim.hire(s, role).ok, true);
  const e = s.elevators[6];
  Object.assign(e, { phase: 'open', doorT: 1, timer: 50 });
  for (const c of s.crew) {
    Object.assign(c, { floor: 0, x: sim.doorX(e.idx) });
    sim.commandCrew(s, c.id, 29, 340);
  }
  advance(s, 0.1);
  assert.equal(e.riders.length, 6);
  assert.equal(s.crew.filter((c) => c.state === 'waitLift').length, 1);
});

test('staff use the service elevator for adjacent floors, including underground, and complete their orders', () => {
  for (const [from, to] of [[0, 1], [1, 0], [-2, -1], [5, 6]]) {
    const s = sim.createState(820);
    const c = s.crew[0];
    const e = s.elevators.find((lift) => lift.id === 'S');
    Object.assign(e, { pos: from, phase: 'open', doorT: 1, timer: 2 });
    Object.assign(c, { floor: from, x: sim.doorX(e.idx) });
    assert.ok(sim.commandCrew(s, c.id, to, 320));
    assert.equal(c.via, 'lift');
    assert.equal(c.liftId, 'S');
    advance(s, 0.1);
    assert.equal(c.state, 'riding');
    const loaded = sim.deserialize(sim.serialize(s));
    advance(loaded, 20);
    const worker = loaded.crew.find((crew) => crew.id === c.id);
    assert.equal(worker.floor, to);
    assert.equal(worker.state, 'idle');
  }
});

test('staff fall back to stairs when the service elevator is unavailable or stops while waiting', () => {
  for (const condition of ['broken', 'oos', 'manualStop', 'fire', 'blackout']) {
    const s = sim.createState(821);
    const c = s.crew[0];
    const e = s.elevators.find((lift) => lift.id === 'S');
    c.floor = 0;
    if (condition === 'fire') sim.addIncident(s, 'fire', 4, 320);
    else if (condition === 'blackout') s.blackout = 10;
    else e[condition] = true;
    sim.commandCrew(s, c.id, 1, 320);
    assert.equal(c.via, 'stairs', condition);
  }
  const s = sim.createState(822);
  const c = s.crew[0];
  const e = s.elevators.find((lift) => lift.id === 'S');
  Object.assign(c, { floor: 0, x: sim.doorX(e.idx) });
  Object.assign(e, { pos: 5, phase: 'idle' });
  sim.commandCrew(s, c.id, 1, 320);
  advance(s, 0.05);
  assert.equal(c.state, 'waitLift');
  e.manualStop = true;
  advance(s, 0.05);
  assert.equal(c.via, 'stairs');
  assert.equal(c.state, 'walk');
});

test('crew leave a shared ride to tackle their separate top-floor incidents', () => {
  const { s, e, pair } = prepareRide(1);
  const mess = sim.addIncident(s, 'mess', 29, 330);
  const heat = sim.addIncident(s, 'overheat', 29, 80);
  for (const [c, inc] of [[pair[0], mess], [s.crew[3], heat]]) {
    if (c.state !== 'riding') {
      Object.assign(c, { floor: 1, x: sim.doorX(e.idx) });
      sim.setCrewElevator(s, c.id, e.id);
    }
    sim.commandCrew(s, c.id, inc.floor, inc.x, { type: 'incident', id: inc.id });
  }
  advance(s, 0.1);
  assert.ok(e.riders.includes(pair[0].id) && e.riders.includes(s.crew[3].id));
  advance(s, 35);
  assert.ok(!s.incidents.includes(mess));
  assert.ok(!s.incidents.includes(heat));
  assert.equal(pair[0].floor, 29);
  assert.equal(s.crew[3].floor, 29);
});

test('sheltering staff stay aboard, survive nearby hazards and leave on a manual order', () => {
  const s = sim.createState(83);
  const c = s.crew[1];
  const e = s.elevators[5];
  Object.assign(c, { x: sim.doorX(e.idx), hp: 75, patrol: true });
  assert.equal(sim.occupyCrewElevator(s, c.id, e.id).ok, true);
  advance(s, 2);
  assert.equal(c.state, 'riding');
  assert.equal(c.goal, null);
  assert.equal(c.patrol, false);
  const shadow = sim.addIncident(s, 'shadow', 0, c.x);
  shadow.home = c.x;
  const ghost = sim.addIncident(s, 'ghost', 0, c.x);
  ghost.home = c.x;
  const disruptor = sim.spawnRandomIncident(s, 'disruptor');
  Object.assign(disruptor, { x: c.x, targetX: c.x });
  const hp = c.hp;
  const stamina = c.stamina;
  advance(s, 1);
  assert.equal(c.state, 'riding');
  assert.ok(c.hp >= hp);
  assert.ok(c.stamina > stamina - 1);
  assert.equal(c.terrified, 0);
  assert.equal(c.awaitingOrders, false);
  assert.equal(sim.staffAccident(s, c), false);
  s.incidents = [];
  sim.commandCrew(s, c.id, 5, 340);
  advance(s, 8);
  assert.equal(c.floor, 5);
  assert.equal(c.state, 'idle');
  assert.ok(!e.riders.includes(c.id));
});

test('elevator shaft actions select the clicked cabin and board from the crew member’s current floor', () => {
  const s = sim.createState(181);
  const c = s.crew[1];
  const e = s.elevators[5];
  Object.assign(c, { floor: 5, x: sim.doorX(e.idx), patrol: true });
  Object.assign(e, { pos: 5, phase: 'idle' });
  const actions = sim.crewActions(s, c.id, 12, sim.doorX(e.idx));
  const board = actions.find((action) => action.boardElev);
  assert.equal(board.boardElev, 'F');
  assert.match(board.label, /current floor/);
  assert.ok(actions.some((action) => action.label.startsWith('Walk here')));
  assert.equal(sim.occupyCrewElevator(s, c.id, board.boardElev).ok, true);
  assert.equal(c.patrol, false);
  advance(s, 2);
  assert.equal(c.state, 'riding');
  assert.ok(e.riders.includes(c.id));
  assert.ok(!sim.crewActions(s, c.id, 5, sim.doorX(e.idx)).some((action) => action.boardElev));
});

test('shaft boarding offers only the clicked elevator and retains normal unavailable and full errors', () => {
  const s = sim.createState(182);
  const c = s.crew[0];
  const e = s.elevators[0];
  const find = (x) => sim.crewActions(s, c.id, 0, x).filter((action) => action.boardElev);
  assert.deepEqual(find(sim.doorX(e.idx)).map((action) => action.boardElev), ['A']);
  assert.equal(find(C.SHAFT_X0 - 1).length, 0);
  e.oos = true;
  assert.match(sim.occupyCrewElevator(s, c.id, find(sim.doorX(e.idx))[0].boardElev).msg, /cannot board/);
  e.oos = false;
  e.riders = [100, 101, 102, 103, 104, 105];
  assert.match(sim.occupyCrewElevator(s, c.id, 'A').msg, /six people/);
  c.state = 'stairs';
  assert.equal(find(sim.doorX(e.idx)).length, 0);
});

test('leave control stops at a served floor and unsupported new destinations continue by stairs', () => {
  const { s, e, pair } = prepareRide(0, 'C');
  advance(s, 4);
  assert.equal(sim.occupyCrewElevator(s, pair[0].id, 'C').ok, true);
  sim.commandCrew(s, pair[1].id, 5, 340);
  advance(s, 80);
  assert.ok(e.floors.includes(pair[0].floor));
  assert.ok(!e.riders.includes(pair[0].id));
  assert.equal(pair[1].floor, 5);
  assert.equal(pair[1].state, 'idle');
});

test('unserved routes use stairs; invalid and unavailable boarding fails explicitly', () => {
  const s = sim.createState(84);
  const c = s.crew[0];
  assert.equal(sim.setCrewElevator(s, c.id, 'A').ok, true);
  sim.commandCrew(s, c.id, 29, 340);
  assert.equal(c.via, 'stairs');
  assert.equal(sim.setCrewElevator(s, c.id, 'missing').ok, false);
  c.floor = 20;
  assert.equal(sim.occupyCrewElevator(s, c.id, 'A').ok, false);
  c.state = 'hidden';
  assert.equal(sim.occupyCrewElevator(s, c.id, 'F').ok, false);
});

test('love rolls exactly at the 15% boundary from lobby or floor 1, restores level maxima and does not reroll', () => {
  const below = seedForRoll((r) => r >= 0.1499 && r < 0.15);
  const above = seedForRoll((r) => r >= 0.15 && r < 0.1501);
  for (const floor of [0, 1]) {
    for (const [seed, success] of [[below, true], [above, false]]) {
      const { s, e, pair } = prepareRide(floor);
      Object.assign(pair[0], { level: 4, xp: C.TUNING.crewXpThresholds[3], terrified: 2 });
      assert.equal(e.lovePairs.length, 1);
      advance(s, 0.5);
      assert.equal(e.lovePairs.length, 1);
      depart(s, e, seed);
      assert.equal(e.loveT > 0, success);
      assert.equal(e.lovePairs.length, 0);
      assert.equal(s.events.filter((ev) => ev.text && ev.text.startsWith('Love in elevator')).length, success ? 1 : 0);
      assert.equal(s.superBar, success ? 10 : 0);
      if (success) {
        for (const c of pair) {
          assert.equal(c.hp, sim.crewMax(c));
          assert.equal(c.stamina, sim.crewMax(c));
          assert.equal(c.hurt, 0);
          assert.equal(c.terrified, 0);
        }
      }
      advance(s, 7);
      assert.equal(e.loveT, 0);
      assert.equal(s.events.filter((ev) => ev.text && ev.text.startsWith('Love in elevator')).length, success ? 1 : 0);
    }
  }
});

test('love excludes same-gender pairs, other starting floors and non-top destinations', () => {
  for (const [floor, destination, sameGender] of [[0, 29, true], [5, 29, false], [0, 28, false]]) {
    const { s, e, pair } = prepareRide(floor, 'F', destination);
    if (sameGender) {
      pair[1].gender = pair[0].gender;
      // Reboard so eligibility is evaluated using the changed gender.
      e.riders = [];
      e.lovePairs = [];
      for (const c of pair) c.state = 'waitLift';
      advance(s, 0.05);
    }
    assert.equal(e.lovePairs.length, 0);
    depart(s, e, seedForRoll((r) => r < 0.15));
    assert.equal(e.loveT, 0);
  }
});

test('saved pending romance, animation and shelter occupants resume deterministically; old crew saves migrate', () => {
  const { s, e } = prepareRide(1);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.elevators[5].lovePairs, e.lovePairs);
  const seed = seedForRoll((r) => r < 0.15);
  depart(s, e, seed);
  depart(loaded, loaded.elevators[5], seed);
  assert.deepEqual(JSON.parse(sim.serialize(s)), JSON.parse(sim.serialize(loaded)));
  const animation = sim.deserialize(sim.serialize(s));
  assert.equal(animation.elevators[5].loveT, C.TUNING.crewLoveSeconds);
  const shelter = sim.createState(85);
  sim.occupyCrewElevator(shelter, shelter.crew[0].id, 'F');
  advance(shelter, 5);
  const sheltered = sim.deserialize(sim.serialize(shelter));
  advance(sheltered, 2);
  assert.equal(sheltered.crew[0].state, 'riding');
  const legacy = sim.createState(86);
  legacy.crew.forEach((c) => { delete c.preferredLift; delete c.liftId; });
  legacy.elevators.forEach((lift) => { delete lift.lovePairs; delete lift.loveT; });
  assert.equal(sim.deserialize(JSON.stringify(legacy)).crew[0].preferredLift, 'S');
  animation.elevators[5].loveT = -1;
  assert.throws(() => sim.deserialize(JSON.stringify(animation)), /Invalid/);
});

test('missile and meteorite impacts spare healthy occupied cabins but snap critically worn cables and end the game', () => {
  for (const kind of ['missile', 'meteorite']) {
    for (const cable of [10, 100]) {
      const s = sim.createState(87);
      s.day = 25;
      const c = s.crew[0];
      const e = s.elevators[5];
      Object.assign(c, { state: 'riding', liftId: e.id });
      Object.assign(e, { riders: [c.id], pos: 20 });
      e.parts.cable = cable;
      sim.startRoofStrike(s, kind);
      advance(s, 1.6);
      assert.equal(e.falling, cable === 10);
      assert.equal(c.hp, sim.crewMax(c));
      if (cable === 10) {
        advance(s, 5);
        assert.equal(s.over.reason, 'fall');
      } else {
        assert.equal(s.over, null);
        assert.equal(e.parts.cable, 80);
      }
    }
  }
});

test('older overloaded saves release extra riders with an explicit migration warning', () => {
  const s = sim.createState(88);
  const e = s.elevators[5];
  for (let i = 0; i < 8; i++) {
    const p = sim.spawnPerson(s, 0, 29, 'regular');
    p.state = 'riding';
    e.riders.push(p.id);
  }
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.elevators[5].riders.length, 6);
  assert.equal(loaded.people.filter((p) => p.state === 'walkIn').length, 2);
  assert.ok(loaded.events.some((ev) => ev.text && ev.text.startsWith('Older save:')));
  advance(loaded, 2);
  assert.ok(loaded.elevators.every((lift) => lift.riders.length <= 6));
});
