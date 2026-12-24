const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;

function atHour(hour, day = 1) {
  const s = sim.createState(230);
  s.day = day;
  s.minutes = ((hour - config.TUNING.shiftStartHour + 24) % 24) * 60;
  return s;
}

test('workday passenger arrivals increase on every shift with distinct 08:00 and 17:00 peaks', () => {
  for (const day of [1, 18, 36]) {
    function arrivalRate(hour) {
      const s = atHour(hour, day);
      sim.advance(s, 0.05, { noIncidents: true });
      return s.spawnAcc;
    }
    const evening = arrivalRate(20);
    const night = arrivalRate(2);
    for (let hour = 9; hour < 17; hour++) {
      assert.ok(arrivalRate(hour) > evening * 1.7, `shift ${day}, ${hour}:00 must be busier than the evening`);
      assert.ok(arrivalRate(hour) > night * 5, `shift ${day}, ${hour}:00 must be busier than the night`);
    }
    assert.ok(arrivalRate(8) > arrivalRate(9) * 1.6);
    assert.ok(arrivalRate(17) > arrivalRate(16) * 1.6);
    assert.ok(arrivalRate(8) > arrivalRate(7));
    assert.ok(arrivalRate(17) > arrivalRate(18));
  }
});

test('ordinary arrivals are 15% lower than the original rate', () => {
  const s = atHour(8);
  sim.advance(s, 0.05, { noIncidents: true });
  const original = sim.population(1) * 3 / (config.TUNING.shiftMinutes / config.TUNING.gameMinutesPerSecond) * 3 * 0.05;
  assert.ok(Math.abs(s.spawnAcc - original * 0.85) < 1e-10);
});

test('morning and evening peaks predominantly travel in the correct office direction', () => {
  function trips(hour) {
    const all = [];
    for (let seed = 230; seed < 240; seed++) {
      const s = atHour(hour);
      s.scorecarderSpawned = true;
      s.seed = seed;
      s.spawnAcc = 100;
      sim.advance(s, 0.05, { noIncidents: true });
      const ambient = s.people.filter((p) => !p.staffId);
      assert.equal(ambient.length, config.MAX_AMBIENT_PEOPLE);
      all.push(...ambient);
    }
    return all;
  }
  const destination = (p) => p.dining ? p.dining.returnDest : p.dest;
  const arrivals = trips(8).filter((p) => p.floor === 0 && config.FLOOR_TYPES[destination(p)] === 'office');
  const departures = trips(17).filter((p) => config.FLOOR_TYPES[p.floor] === 'office' && destination(p) === 0);
  assert.ok(arrivals.length >= config.MAX_AMBIENT_PEOPLE * 10 * 0.6, `only ${arrivals.length} morning office arrivals`);
  assert.ok(departures.length >= config.MAX_AMBIENT_PEOPLE * 10 * 0.6, `only ${departures.length} evening office departures`);
});

test('rush hours visibly produce larger passenger crowds during normal spawning', () => {
  function crowd(hour) {
    const s = atHour(hour);
    sim.advance(s, 15, { noIncidents: true });
    return s.people.filter((p) => !p.staffId).length;
  }
  const night = crowd(2);
  const workday = crowd(10);
  assert.ok(workday > night);
  assert.ok(crowd(8) > workday);
  assert.ok(crowd(17) > workday);
});

test('traffic and trip generation continue deterministically after saving during a peak', () => {
  const s = atHour(8);
  s.spawnAcc = 0.9;
  const loaded = sim.deserialize(sim.serialize(s));
  sim.advance(s, 2, { noIncidents: true });
  sim.advance(loaded, 2, { noIncidents: true });
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

function setHour(s, hour) {
  s.minutes = (hour - config.TUNING.shiftStartHour) * 60;
  sim.advance(s, 0.05, { noIncidents: true });
}

function reachWork(s, p) {
  const member = s.staff.find((m) => m.id === p.staffId);
  Object.assign(p, { floor: member.workFloor, dest: member.workFloor, x: member.workX,
    staffTargetX: member.workX, staffActivity: 'work', state: 'walkOut', dining: null });
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
}

test('passengers leave a shared elevator with visible spacing in either walking direction', () => {
  for (const index of [0, 5]) {
    const s = sim.createState(230);
    const e = s.elevators[index];
    const floor = 5;
    const passengers = Array.from({ length: config.TUNING.elevatorCapacity }, () => {
      const p = sim.spawnPerson(s, 0, floor, 'regular');
      Object.assign(p, { floor, x: sim.doorX(e.idx), state: 'riding', elev: e.id, leg: floor,
        lastElev: e.id, chatted: true });
      return p;
    });
    Object.assign(e, { pos: floor, phase: 'open', doorT: 1, timer: 1, stops: [],
      riders: passengers.map((p) => p.id) });
    let walkers = 0;
    let restored;
    for (let t = 0; t < 10 && walkers < passengers.length; t += 0.05) {
      sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
      if (restored) sim.advance(restored, 0.05, { noPeople: true, noIncidents: true });
      else restored = sim.deserialize(sim.serialize(s));
      const outside = passengers.filter((p) => p.state === 'walkOut');
      for (let i = 0; i < outside.length; i++) {
        for (let j = i + 1; j < outside.length; j++) {
          assert.ok(Math.abs(outside[i].x - outside[j].x) >= 12,
            'passengers walking away from the same door must not overlap');
        }
      }
      walkers = outside.length;
      if (e.riders.length) assert.equal(e.phase, 'open', 'doors must wait for remaining passengers');
    }
    assert.equal(walkers, passengers.length);
    assert.equal(e.riders.length, 0);
    assert.deepEqual([...new Set(passengers.map((p) => Math.sign(p.tx - sim.doorX(e.idx))))].sort(), [-1, 1]);
    sim.advance(s, 2, { noPeople: true, noIncidents: true });
    sim.advance(restored, 2, { noPeople: true, noIncidents: true });
    assert.equal(e.phase, 'idle', 'doors must close once the passengers have left');
    assert.equal(sim.serialize(restored), sim.serialize(s));
  }
});

test('an incapacitated passenger outside the door does not strand riders in the cabin', () => {
  const s = sim.createState(230);
  const e = s.elevators[0];
  const passengers = Array.from({ length: 2 }, () => {
    const p = sim.spawnPerson(s, 0, 5, 'regular');
    Object.assign(p, { floor: 5, state: 'riding', elev: e.id, leg: 5, lastElev: e.id, chatted: true });
    return p;
  });
  Object.assign(e, { pos: 5, phase: 'open', doorT: 1, timer: 1, stops: [], riders: passengers.map((p) => p.id) });
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  const outside = passengers.find((p) => p.state === 'walkOut');
  assert.ok(outside);
  outside.blastKoT = 30;
  sim.advance(s, 2, { noPeople: true, noIncidents: true });
  assert.equal(e.riders.length, 0);
  assert.equal(e.phase, 'idle');
});

test('the finite staff roster has all 56 employees in their assigned professions and workplaces', () => {
  const s = sim.createState(230);
  const counts = Object.fromEntries(Object.keys(config.STAFF_PROFESSIONS)
    .map((key) => [key, s.staff.filter((m) => m.profession === key).length]));
  assert.deepEqual(counts, { board: 6, leader: 6, developer: 6, tester: 6, devops: 2,
    designer: 3, cybersecurity: 3, serviceDesk: 8, backup: 2, receptionist: 2, secretary: 4, serverService: 4,
    canteenService: 4 });
  assert.equal(new Set(s.staff.map((m) => m.id)).size, 56);
  assert.equal(new Set(s.staff.map((m) => m.name)).size, 56);
  for (const m of s.staff) {
    assert.ok(config.STAFF_PROFESSIONS[m.profession].floors.includes(m.workFloor));
  }
});

test('employees approach in two staggered shifts, without duplicating arrivals or ambient staff', () => {
  const s = atHour(8);
  sim.advance(s, 0.05, { noIncidents: true });
  assert.equal(s.people.filter((p) => p.staffId).length, 0);
  setHour(s, 9);
  const opening = s.people.filter((p) => p.staffId).length;
  assert.ok(opening > 0 && opening < 29);
  setHour(s, 9.75);
  assert.equal(s.people.filter((p) => p.staffId).length, 26);
  setHour(s, 15);
  assert.ok(s.people.filter((p) => p.staffId).length < 56);
  setHour(s, 15.75);
  assert.equal(s.people.filter((p) => p.staffId).length, 50);
  for (let i = 0; i < 10; i++) sim.advance(s, 0.05, { noIncidents: true });
  const ids = s.people.filter((p) => p.staffId).map((p) => p.staffId);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!s.people.some((p) => !p.staffId && ['staff', 'ceo'].includes(p.kind)));
});

test('off-duty staff rotate between days without changing the roster or interrupting existing staff', () => {
  let s = atHour(15.75);
  sim.advance(s, 0.05, { noIncidents: true });
  const absent = () => s.staff.filter((m) => !s.people.some((p) => p.staffId === m.id));
  const firstDay = absent().map((m) => m.id);
  assert.equal(firstDay.length, 6);
  assert.ok(absent().every((m) => !['receptionist', 'canteenService'].includes(m.profession)));
  const loaded = sim.deserialize(sim.serialize(s));
  sim.advance(s, 1, { noIncidents: true });
  sim.advance(loaded, 1, { noIncidents: true });
  assert.equal(sim.serialize(loaded), sim.serialize(s));

  s = atHour(15.75, 2);
  sim.advance(s, 0.05, { noIncidents: true });
  const secondDay = absent().map((m) => m.id);
  assert.equal(s.staff.length, 56);
  assert.equal(secondDay.length, 6);
  assert.notDeepEqual(secondDay, firstDay);

  const existing = s.people.find((p) => firstDay.includes(p.staffId));
  assert.ok(existing);
  s.day = 1;
  s.staffScheduleMinute = -1;
  sim.advance(s, 0.05, { noIncidents: true });
  assert.ok(s.people.includes(existing));
});

test('normal spawning cannot exceed the ambient cap even with a large saved spawn accumulator', () => {
  const s = atHour(15.75, 36);
  s.spawnAcc = 10000;
  sim.advance(s, 0.05, { noIncidents: true });
  assert.equal(s.people.filter((p) => !p.staffId).length, 28);
  assert.equal(s.people.filter((p) => p.staffId).length, 50);
  sim.advance(s, 1, { noIncidents: true });
  assert.ok(s.people.length <= 78);
  assert.ok(s.spawnAcc < 1);
});

test('canteen service staff cover every regular meal window and take staggered meals', () => {
  const s = atHour(9);
  sim.advance(s, 0.05, { noIncidents: true });
  const serving = () => s.people.filter((p) => p.staffId?.startsWith('canteenService:') &&
    p.floor === 2 && p.staffActivity === 'work' && p.state === 'visitorSpot' && !p.dining);
  assert.equal(serving().length, 2);
  for (const hour of [10, 13, 17, 20]) {
    setHour(s, hour);
    for (let i = 0; i < 20; i++) {
      sim.advance(s, 1, { noIncidents: true });
      assert.ok(serving().length >= 1, 'coverage at ' + hour + ':' + i * 3);
    }
  }
  const meal = atHour(9);
  sim.advance(meal, 0.05, { noIncidents: true });
  setHour(meal, 11.75);
  const first = meal.people.find((p) => p.staffId === 'canteenService:1');
  const second = meal.people.find((p) => p.staffId === 'canteenService:3');
  assert.equal(first.dining?.phase, 'canteen');
  assert.equal(second.state, 'visitorSpot');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(meal)));
  const alone = atHour(9);
  sim.advance(alone, 0.05, { noIncidents: true });
  const covering = alone.people.find((p) => p.staffId === 'canteenService:3');
  Object.assign(covering, { state: 'knockedOut', knockoutT: 30, knockoutState: 'visitorSpot' });
  setHour(alone, 11.75);
  assert.equal(alone.people.find((p) => p.staffId === 'canteenService:1').dining, undefined);
});

test('employees remain at work between trips, and second-shift departure starts at 23:45', () => {
  const s = atHour(15.75);
  sim.advance(s, 0.05, { noIncidents: true });
  const p = s.people.find((p) => p.staffId === 'serverService:2');
  s.people = [p];
  s.elevators.forEach((e) => { e.riders = []; });
  reachWork(s, p);
  assert.equal(p.state, 'visitorSpot');
  assert.equal(p.floor, 3);
  const delivered = s.stats.delivered;
  sim.advance(s, 12, { noPeople: true, noIncidents: true });
  assert.ok(s.people.includes(p));
  assert.equal(s.stats.delivered, delivered, 'on-floor work must not farm trip rewards');
  setHour(s, 23);
  assert.equal(p.staffActivity, 'work');
  setHour(s, 23.75);
  assert.equal(p.staffActivity, 'leaving');
  assert.equal(p.dest, 0);
  Object.assign(p, { floor: 0, x: 10, state: 'walkOut' });
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.ok(!s.people.includes(p));
  setHour(s, 23.5);
  assert.ok(!s.people.some((q) => q.staffId === p.staffId));
});

test('both shifts take scheduled canteen breaks during the requested meal windows and preserve their identities', () => {
  for (const hour of [10, 13, 17, 20]) {
    const s = atHour(hour < 15 ? 9.75 : 15.75);
    sim.advance(s, 0.05, { noIncidents: true });
    const p = s.people.find((p) => p.staffId && s.staff.find((member) =>
      member.id === p.staffId && member.shift === (hour < 15 ? 0 : 1) && member.profession === 'board'));
    reachWork(s, p);
    setHour(s, hour + 0.75);
    assert.equal(p.dining?.phase, 'canteen', 'meal at ' + hour);
    assert.equal(p.dest, 2);
    assert.equal(p.dining.returnDest, s.staff.find((member) => member.id === p.staffId).workFloor);
    const loaded = sim.deserialize(sim.serialize(s));
    assert.equal(loaded.people.find((q) => q.staffId === p.staffId).dining.phase, 'canteen');
  }
});

test('the 10:00 meal has its own record and coffee remains available afterward', () => {
  const s = atHour(9.75);
  sim.advance(s, 0.05, { noIncidents: true });
  const p = s.people.find((p) => p.staffId === 'receptionist:1');
  reachWork(s, p);
  setHour(s, 10.25);
  assert.equal(p.dining?.phase, 'canteen');
  assert.ok(p.staffBreaks.includes('meal:10'));
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.people.find((q) => q.staffId === p.staffId).staffBreaks, p.staffBreaks);
  reachWork(s, p);
  sim.advance(s, 0.5, { noIncidents: true });
  assert.equal(p.staffActivity, 'coffee');
  assert.ok(p.staffBreaks.includes(10));
});

test('coffee breaks return employees to their profession floor and receptionists work in the lobby', () => {
  const s = atHour(9.75);
  sim.advance(s, 0.05, { noIncidents: true });
  const p = s.people.find((p) => p.staffId === 'receptionist:1');
  reachWork(s, p);
  assert.equal(p.floor, 0);
  assert.ok(p.x >= 300 && p.x <= 350);
  p.staffBreaks.push('meal:10');
  setHour(s, 10.75);
  assert.equal(p.staffActivity, 'coffee');
  Object.assign(p, { floor: 0, x: 374, state: 'walkOut' });
  sim.advance(s, 5, { noPeople: true, noIncidents: true });
  assert.equal(p.staffActivity, 'work');
  assert.equal(p.dest, 0);
  assert.ok(s.coffeeMachines[0].cooldown > 0);
});

test('only the final death within a profession ends the game, including across saved games', () => {
  for (const [profession, count] of [['devops', 2], ['developer', 6]]) {
    let s = atHour(15.75);
    sim.advance(s, 0.05, { noIncidents: true });
    for (let index = 1; index <= count; index++) {
      const p = s.people.find((p) => p.staffId === profession + ':' + index);
      const inc = sim.addIncident(s, 'injury', p.floor, p.x,
        { severity: 'serious', personVictim: p.id, victim: p.name });
      Object.assign(p, { state: 'injured', injury: inc.id });
      inc.timer = 0.01;
      sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
      assert.equal(s.staff.find((m) => m.id === p.staffId).dead, true);
      assert.ok(!s.people.includes(p));
      assert.ok(s.incidents.some((i) => i.type === 'corpse' && i.staffId === p.staffId));
      if (index < count) {
        assert.equal(s.over, null);
        s = sim.deserialize(sim.serialize(s));
        if (index === 1) {
          sim.nextDay(s);
          setHour(s, 15.75);
          assert.ok(!s.people.some((q) => q.staffId === p.staffId), 'deceased staff must never respawn');
        }
      } else {
        assert.equal(s.over.reason, 'death');
        assert.ok(s.over.text.includes('No ' + config.STAFF_PROFESSIONS[profession].name + ' remain'));
        assert.ok(sim.deserialize(sim.serialize(s)).over);
      }
    }
  }
});

test('staff survival and identities persist across days and legacy saves get a finite roster', () => {
  const s = atHour(9.75);
  sim.advance(s, 0.05, { noIncidents: true });
  const before = s.staff.map((m) => m.id);
  sim.nextDay(s);
  const loaded = sim.deserialize(sim.serialize(s));
  setHour(loaded, 9.75);
  assert.deepEqual(loaded.staff.map((m) => m.id), before);
  const ids = loaded.people.filter((p) => p.staffId).map((p) => p.staffId);
  assert.equal(new Set(ids).size, ids.length);
  const legacy = sim.createState(230);
  delete legacy.staff;
  delete legacy.staffScheduleMinute;
  assert.equal(sim.deserialize(JSON.stringify(legacy)).staff.length, 56);
  const prior = JSON.parse(sim.serialize(s));
  prior.staff = prior.staff.filter((m) => m.profession !== 'canteenService');
  prior.people = prior.people.filter((p) => !p.staffId?.startsWith('canteenService:'));
  const absent = prior.staff.find((member) => !prior.people.some((p) => p.staffId === member.id));
  absent.dead = true;
  const migrated = sim.deserialize(JSON.stringify(prior));
  assert.equal(migrated.staff.length, 56);
  assert.equal(migrated.staff.find((member) => member.id === absent.id).dead, true);
});

test('invalid rosters, duplicate staff and unknown professions cannot enter through a save', () => {
  for (const mutate of [
    (s) => { s.staff.pop(); },
    (s) => { s.staff[0].profession = 'unknown'; },
    (s) => { s.staff[0].dead = 'yes'; },
    (s) => { s.staffScheduleMinute = 100000; },
    (s) => { s.people.push({ ...s.people.find((p) => p.staffId), id: s.nextId++ }); },
    (s) => { s.people.find((p) => p.staffId).staffId = 'unknown:1'; },
  ]) {
    const s = atHour(9.75);
    sim.advance(s, 0.05, { noIncidents: true });
    mutate(s);
    assert.throws(() => sim.deserialize(JSON.stringify(s)), /Invalid or incompatible save file/);
  }
});
