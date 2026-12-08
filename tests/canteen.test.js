const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

function setup(seed = 70) {
  const s = sim.createState(seed);
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  return s;
}

function diner(s, kind = 'regular', destination = 8) {
  const p = sim.spawnPerson(s, 2, destination, kind);
  assert.equal(sim.visitCanteen(s, p), true);
  Object.assign(p, { x: config.CANTEEN.x, state: 'dining' });
  Object.assign(p.dining, { phase: 'eating', timer: config.CANTEEN.mealSeconds });
  return p;
}

function until(s, predicate, limit = 180) {
  for (let seconds = 0; seconds < limit && !predicate(); seconds += 0.1) advance(s, 0.1);
  assert.equal(s.over, null);
  assert.ok(predicate(), 'expected the visitor to finish the current activity');
}

test('ordinary visitors eat, use a toilet, then complete their original trip without double rewards', () => {
  const jamChance = config.CANTEEN.jamChance;
  config.CANTEEN.jamChance = 0;
  try {
    const s = setup();
    const p = sim.spawnPerson(s, 0, 8, 'regular');
    assert.equal(sim.visitCanteen(s, p), true);
    assert.equal(p.dest, 2);
    until(s, () => p.dining?.phase === 'eating');
    assert.equal(s.stats.delivered, 0);
    until(s, () => p.dining?.phase === 'using');
    assert.ok(config.TOILETS.some((spot) => spot.floor === p.floor));
    assert.equal(s.stats.delivered, 0);
    until(s, () => p.dining === null);
    assert.equal(p.dest, 8);
    until(s, () => !s.people.includes(p));
    assert.equal(s.stats.delivered, 1);
  } finally {
    config.CANTEEN.jamChance = jamChance;
  }
});

test('canteen visits exclude animals, special visitors, lovers and passengers already riding', () => {
  const s = setup();
  for (const kind of ['dog', 'chicken', 'ceo', 'bigot', 'drunk', 'drugvisitor']) {
    const p = sim.spawnPerson(s, 0, 5, kind);
    assert.equal(sim.visitCanteen(s, p), false, kind);
    assert.equal(p.dining, undefined);
  }
  const p = sim.spawnPerson(s, 0, 5, 'regular');
  p.state = 'riding';
  assert.equal(sim.visitCanteen(s, p), false);
  p.state = 'walkIn';
  s.lovers = { ids: [p.id] };
  assert.equal(sim.visitCanteen(s, p), false);
});

test('natural passenger spawns sometimes choose the canteen without diverting special kinds', () => {
  const chance = config.CANTEEN.visitChance;
  try {
    for (const visitChance of [0, 1]) {
      config.CANTEEN.visitChance = visitChance;
      const s = setup(80);
      s.spawnAcc = 25;
      sim.advance(s, 0.05, { noIncidents: true });
      const ordinary = s.people.filter((p) => ['regular', 'staff', 'claustro'].includes(p.kind));
      assert.ok(ordinary.length > 0);
      assert.ok(ordinary.every((p) => visitChance ? !!p.dining :
        !p.dining || p.floor === 2 || p.dining.returnDest === 2));
      assert.ok(s.people.filter((p) => !ordinary.includes(p)).every((p) => !p.dining));
    }
  } finally {
    config.CANTEEN.visitChance = chance;
  }
});

test('full diners select toilets along their onward route, making all four facilities useful', () => {
  for (const [destination, floor] of [[0, 0], [8, 4], [19, 17], [29, 22]]) {
    const s = setup();
    const p = diner(s, 'regular', destination);
    p.dining.timer = 0;
    advance(s, 0.05);
    assert.equal(p.dining.toilet, floor);
    assert.equal(p.dest, floor);
  }
});

test('toilets admit one visitor at a time and can jam after use on every configured floor', () => {
  const chance = config.CANTEEN.jamChance;
  config.CANTEEN.jamChance = 1;
  try {
    for (const toilet of config.TOILETS) {
      const s = setup();
      const a = diner(s);
      const b = diner(s, 'staff');
      for (const p of [a, b]) {
        Object.assign(p, { floor: toilet.floor, dest: toilet.floor, x: toilet.x });
        Object.assign(p.dining, { phase: 'queue', toilet: toilet.floor });
      }
      advance(s, 0.05);
      assert.equal(s.people.filter((p) => p.dining?.phase === 'using').length, 1);
      advance(s, config.CANTEEN.toiletSeconds + 0.1);
      assert.equal(s.incidents.filter((inc) => inc.type === 'toiletjam').length, 1);
      assert.ok(s.incidents.some((inc) => inc.type === 'toiletjam' && inc.floor === toilet.floor));
      assert.ok(s.people.some((p) => p.dining?.phase === 'cab'));
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
  } finally {
    config.CANTEEN.jamChance = chance;
  }
});

test('janitors can repair toilet jams through incident actions, clearing assignments and earning XP', () => {
  const s = setup();
  const toilet = config.TOILETS.find((spot) => spot.floor === 17);
  const jam = sim.addIncident(s, 'toiletjam', toilet.floor, toilet.x);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: toilet.floor, x: toilet.x });
  assert.equal(sim.canHelp(janitor, jam), true);
  const action = sim.crewActions(s, janitor.id, toilet.floor, toilet.x)
    .find((option) => option.intent?.id === jam.id);
  assert.ok(action);
  assert.equal(sim.performAction(s, janitor.id, action), true);
  until(s, () => !s.incidents.includes(jam), 10);
  assert.equal(janitor.xp, 10);
  assert.equal(janitor.task, null);
  assert.equal(janitor.follow, null);
  assert.equal(janitor.goal, null);
  const p = diner(s);
  Object.assign(p, { floor: 17, dest: 17, x: toilet.x });
  Object.assign(p.dining, { phase: 'queue', toilet: 17 });
  advance(s, 0.05);
  assert.equal(p.dining.phase, 'using');
});

test('blocked-toilet visitors enter nearby passenger or service cabs, soil them and alight', () => {
  const found = new Set();
  for (const service of [false, true]) {
    for (let seed = 1; seed <= 12; seed += 1) {
      const s = setup(seed);
      const p = diner(s);
      const cab = s.elevators.find((e) => e.service === service || (!service && !e.service));
      s.elevators.forEach((e) => Object.assign(e, { oos: e !== cab, stops: [], riders: [] }));
      Object.assign(cab, { pos: 4, phase: 'open', doorT: 1, timer: 10 });
      Object.assign(p, { floor: 4, dest: 4, x: sim.doorX(cab.idx) });
      Object.assign(p.dining, { phase: 'queue', toilet: 4 });
      sim.addIncident(s, 'toiletjam', 4, 354);
      advance(s, 0.1);
      assert.ok(cab.riders.includes(p.id));
      assert.equal(p.state, 'riding');
      assert.ok(['pee', 'poo'].includes(cab.soiled));
      found.add(cab.soiled);
      assert.ok(cab.dirt >= 30);
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
      until(s, () => p.dining === null, 50);
      assert.ok(!cab.riders.includes(p.id));
      assert.equal(p.dest, 8);
    }
  }
  assert.deepEqual([...found].sort(), ['pee', 'poo']);
});

test('full, unavailable or fire-locked cabs never admit desperate visitors or overflow capacity', () => {
  for (const condition of ['full', 'oos', 'manualStop', 'blackout', 'fire']) {
    const s = setup();
    const p = diner(s);
    Object.assign(p, { floor: 4, dest: 4, x: 200 });
    Object.assign(p.dining, { phase: 'cab', toilet: 4, timer: 0 });
    for (const e of s.elevators) {
      Object.assign(e, { pos: 4, phase: 'open', doorT: 1, timer: 10 });
      if (condition === 'oos') e.oos = true;
      if (condition === 'manualStop') {
        e.manualStop = true;
        const c = s.crew[0];
        Object.assign(c, { state: 'riding', liftTarget: null });
        e.riders = [c.id];
      }
      if (condition === 'full') {
        e.riders = Array.from({ length: 6 }, () => {
          const passenger = sim.spawnPerson(s, 4, 8, 'regular');
          Object.assign(passenger, { state: 'riding', leg: 8 });
          return passenger.id;
        });
      }
    }
    if (condition === 'blackout') s.blackout = 30;
    if (condition === 'fire') {
      sim.startFire(s, 'server', 3, 60);
      sim.startFire(s, 'server', 13, 60);
    }
    advance(s, 0.1);
    assert.ok(s.elevators.every((e) => !e.riders.includes(p.id) && e.riders.length <= 6), condition);
  }
});

test('poisoning rolls once at each exact 500 SHP milestone, with both deterministic outcomes', () => {
  for (const [seed, poisoned] of [[7, true], [1, false]]) {
    const s = setup();
    const a = diner(s);
    const b = diner(s, 'staff');
    const offsite = sim.spawnPerson(s, 8, 0, 'regular');
    const animal = sim.spawnPerson(s, 2, 0, 'dog');
    const special = sim.spawnPerson(s, 2, 0, 'ceo');
    s.shp = 499;
    advance(s, 0.05);
    assert.equal(s.poisoningMilestone, 0);
    s.shp = 500;
    s.seed = seed;
    advance(s, 0.05);
    assert.equal(s.poisoningMilestone, 1);
    assert.equal(a.dining.sick, poisoned);
    assert.equal(b.dining.sick, poisoned);
    assert.equal(offsite.dining, undefined);
    assert.equal(animal.dining, undefined);
    assert.equal(special.dining, undefined);
    const reports = () => s.events.filter((event) => /^Canteen (inspection|food poisoning) at /.test(event.text));
    assert.equal(reports().length, 1);
    advance(s, 0.1);
    assert.equal(reports().length, 1);
    s.shp = 1500;
    advance(s, 0.05);
    assert.equal(s.poisoningMilestone, 3);
    assert.equal(reports().length, 3, 'crossing multiple milestones consumes each exactly once');
  }
});

test('poisoned diners visit toilets and leave the building while leaving both kinds of mess', () => {
  const jamChance = config.CANTEEN.jamChance;
  config.CANTEEN.jamChance = 0;
  try {
    const s = setup();
    const p = diner(s);
    s.seed = 7;
    s.shp = 500;
    advance(s, 0.05);
    assert.equal(p.dining.phase, 'toilet');
    assert.equal(p.dining.sick, true);
    until(s, () => p.dining.phase === 'using');
    assert.ok(config.TOILETS.some((spot) => spot.floor === p.floor));
    until(s, () => p.dining.phase === 'leaving');
    until(s, () => !s.people.includes(p));
    assert.ok(s.incidents.some((inc) => inc.type === 'mess' && inc.kind === 'canteen vomit' && inc.foul));
    assert.ok(s.incidents.some((inc) => inc.type === 'mess' && inc.kind === 'canteen poo' && inc.foul));
    assert.equal(s.stats.delivered, 0, 'a sick evacuation does not award a happy completed trip');
  } finally {
    config.CANTEEN.jamChance = jamChance;
  }
});

test('canteen journeys use stairs rather than ending the game when every passenger lift is unavailable', () => {
  const s = setup();
  const p = diner(s);
  p.dining.sick = true;
  Object.assign(p.dining, { phase: 'toilet', toilet: 0 });
  Object.assign(p, { state: 'waiting', dest: 0, elev: null, patience: 39 });
  s.elevators.forEach((e) => { e.oos = true; });
  until(s, () => p.dining.phase === 'using');
  assert.equal(p.floor, 0);
  until(s, () => !s.people.includes(p));
});

test('poisoned visitors still leave after a blocked toilet and unavailable elevator fallback', () => {
  const s = setup();
  const p = diner(s);
  sim.addIncident(s, 'toiletjam', 0, 354);
  p.dining.sick = true;
  Object.assign(p.dining, { phase: 'queue', toilet: 0 });
  Object.assign(p, { floor: 0, dest: 0, x: 354 });
  s.elevators.forEach((e) => { e.oos = true; });
  advance(s, 0.05);
  assert.equal(p.dining.phase, 'cab');
  until(s, () => p.dining.phase === 'leaving', 30);
  assert.ok(s.events.some((event) => /corridor accident/.test(event.text)));
  until(s, () => !s.people.includes(p));
});

test('canteen saves preserve itineraries and consumed rolls, and old saves do not replay past milestones', () => {
  const s = setup();
  diner(s);
  s.shp = 1500;
  s.seed = 7;
  advance(s, 0.05);
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.poisoningMilestone, 3);
  assert.deepEqual(restored.people[0].dining, s.people[0].dining);
  advance(s, 3);
  advance(restored, 3);
  assert.equal(sim.serialize(restored), sim.serialize(s));

  const legacy = JSON.parse(sim.serialize(sim.createState(4)));
  delete legacy.poisoningMilestone;
  legacy.shp = 1740;
  const migrated = sim.deserialize(JSON.stringify(legacy));
  assert.equal(migrated.poisoningMilestone, 3);
  advance(migrated, 0.05);
  assert.equal(migrated.events.some((event) => /Canteen (inspection|food poisoning)/.test(event.text)), false);
});

test('invalid dining phases, toilet locations, timers and poisoning counters are rejected on load', () => {
  const s = setup();
  diner(s);
  for (const update of [
    (save) => { save.people[0].dining.phase = 'unknown'; },
    (save) => { save.people[0].dining.toilet = 9; },
    (save) => { save.people[0].dining.timer = -1; },
    (save) => { save.people[0].dining.messT = 'soon'; },
    (save) => { save.people[0].dining.phase = 'using'; save.people[0].dining.toilet = 4; },
    (save) => { save.people[0].kind = 'dog'; },
    (save) => { save.poisoningMilestone = 1; },
  ]) {
    const save = JSON.parse(sim.serialize(s));
    update(save);
    assert.throws(() => sim.deserialize(JSON.stringify(save)), /Invalid/);
  }
});
