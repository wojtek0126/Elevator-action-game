const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };

function killCrew(s) {
  const crew = s.crew.find((c) => c.role === 'medic');
  Object.assign(crew, { hp: 0, state: 'down', floor: 4, x: 200 });
  const injury = sim.addIncident(s, 'injury', 4, 200, {
    severity: 'serious', crewVictim: crew.id, victim: crew.name,
  });
  injury.timer = 0.01;
  sim.advance(s, 0.05, quiet);
  return crew;
}

test('deaths queue tiered ghosts until an earned nighttime milestone, even after SHP falls', () => {
  const s = sim.createState(44);
  const crew = killCrew(s);
  assert.equal(s.casualties.length, 1);
  assert.equal(s.casualties[0].name, crew.name);
  assert.equal(s.casualties[0].tier, 3);
  assert.equal(s.casualties[0].ghost, 'pending');
  sim.shitHappens(s, 3000, 'test');
  assert.equal(s.ghostCredits, 3);
  s.divineShpOffset += s.shp - 10;
  s.shp = 10;
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(s.casualties[0].ghost, 'pending');
  s.minutes = 18 * 60;
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(s.casualties[0].ghost, 'spawned');
  assert.equal(s.ghostCredits, 2);
  assert.ok(s.incidents.some((inc) => inc.type === 'ghost' && inc.tier === 3));
  sim.step(s, 0, { noPeople: true, noIncidents: true });
  assert.deepEqual(sim.deserialize(sim.serialize(s)).casualties, s.casualties);
});

test('casualty ghosts wait until midnight, survive saves and fade at 06:00', () => {
  let s = sim.createState(44);
  killCrew(s);
  sim.shitHappens(s, 1000, 'test');
  s.minutes = 18 * 60 - 0.2;
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(s.casualties[0].ghost, 'pending');
  sim.advance(s, 0.05, { noPeople: true });
  const ghostId = s.casualties[0].ghostId;
  assert.ok(s.incidents.some((inc) => inc.id === ghostId));
  s = sim.deserialize(sim.serialize(s));
  s.minutes = config.TUNING.shiftMinutes - 0.2;
  sim.advance(s, 0.05, quiet);
  assert.ok(s.incidents.some((inc) => inc.id === ghostId));
  sim.advance(s, 0.05, quiet);
  assert.equal(s.dayEnded, true);
  assert.ok(!s.incidents.some((inc) => inc.id === ghostId));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  sim.nextDay(s);
  assert.ok(!s.incidents.some((inc) => inc.id === ghostId));
});

test('dawn removes basement ghosts and releases victims without a resolution reward', () => {
  const s = sim.createState(44);
  s.day = config.TUNING.basementShift;
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 1 });
  const person = sim.spawnPerson(s, 4, 8, 'regular');
  Object.assign(person, { state: 'waiting', frozenBy: ghost.id, freezeT: 1, scared: 1 });
  s.minutes = config.TUNING.shiftMinutes - 0.1;
  const resolved = s.stats.resolved;
  sim.advance(s, 0.05, quiet);
  assert.ok(!s.incidents.includes(ghost));
  assert.equal(person.frozenBy, null);
  assert.equal(person.freezeT, 0);
  assert.equal(s.stats.resolved, resolved);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('third-shift encounter waits for midnight and rolls once', () => {
  const s = sim.createState(42);
  s.day = 3;
  s.minutes = 17 * 60;
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(s.ghostEncounterDay, 0);
  s.minutes = 18 * 60;
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(s.ghostEncounterDay, 3);
});

test('visitor deaths are recorded once, with a tier-one ghost and reusable name', () => {
  const s = sim.createState(42);
  const person = sim.spawnPerson(s, 4, 8, 'regular');
  const injury = sim.addIncident(s, 'injury', 4, person.x, {
    severity: 'serious', personVictim: person.id, victim: person.name,
  });
  Object.assign(person, { state: 'injured', injury: injury.id });
  injury.timer = 0.01;
  sim.advance(s, 0.05, quiet);
  assert.equal(s.casualties.length, 1);
  assert.equal(s.casualties[0].tier, 1);
  assert.equal(s.casualties[0].cause, 'Untreated injury');
  assert.equal(s.casualties[0].name, person.name);
  assert.equal(s.ghostCredits, 3);
});

test('a third-shift encounter rolls once at night with the correct tier range', () => {
  for (const [day, maxTier] of [[3, 1], [6, 1], [9, 2], [12, 2], [15, 3], [18, 3], [21, 4]]) {
    const seen = new Set();
    let misses = 0;
    for (let seed = 0; seed < 100; seed++) {
      const s = sim.createState(seed);
      s.day = day;
      s.minutes = 18 * 60;
      s.holidayRollDay = day;
      s.porkArrivalDay = day;
      s.porkLunchDay = day;
      sim.advance(s, 0.05, { noPeople: true });
      const ghosts = s.incidents.filter((inc) => inc.type === 'ghost' && !inc.slimeyGooGhost);
      if (!ghosts.length) misses++;
      ghosts.forEach((ghost) => {
        assert.ok(ghost.tier >= 1 && ghost.tier <= maxTier);
        seen.add(ghost.tier);
      });
      assert.equal(s.ghostEncounterDay, day);
      sim.advance(s, 0.05, { noPeople: true });
      assert.equal(s.incidents.filter((inc) => inc.type === 'ghost' && !inc.slimeyGooGhost).length, ghosts.length);
    }
    assert.ok(misses > 0 && misses < 100);
    assert.deepEqual([...seen].sort(), Array.from({ length: maxTier }, (_, i) => i + 1));
  }
});

test('old saves initialise an empty casualty history and retain earned milestones', () => {
  const s = sim.createState(9);
  s.shp = 2400;
  delete s.casualties;
  delete s.ghostMilestones;
  delete s.ghostCredits;
  delete s.ghostEncounterDay;
  const loaded = sim.deserialize(JSON.stringify(s));
  assert.deepEqual(loaded.casualties, []);
  assert.equal(loaded.ghostMilestones, 2);
  assert.equal(loaded.ghostCredits, 2);
});

test('a paid purge prevents a pending ghost, preserves credits and persists across shifts', () => {
  let s = sim.createState(44);
  killCrew(s);
  sim.shitHappens(s, 3000, 'test');
  s.money = 10000;
  const credits = s.ghostCredits;
  assert.equal(sim.purgeCoffin(s, 0).ok, true);
  assert.equal(s.money, 0);
  assert.equal(s.casualties[0].ghost, 'purged');
  assert.equal(sim.purgeCoffin(s, 0).ok, false);
  s = sim.deserialize(sim.serialize(s));
  s.minutes = 18 * 60;
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(s.ghostCredits, credits);
  assert.ok(!s.incidents.some((inc) => inc.type === 'ghost'));
  sim.nextDay(s);
  assert.equal(s.casualties[0].ghost, 'purged');
});

test('purging removes only the selected death ghost and releases its frozen victim', () => {
  let s = sim.createState(44);
  killCrew(s);
  sim.shitHappens(s, 1000, 'test');
  s.minutes = 18 * 60;
  sim.advance(s, 0.05, { noPeople: true });
  const unrelated = sim.addIncident(s, 'ghost', 6, 150, { tier: 1, haunting: false });
  const person = sim.spawnPerson(s, 4, 8, 'regular');
  const ghostId = s.casualties[0].ghostId;
  s.money = 10000;
  s = sim.deserialize(sim.serialize(s));
  const frozen = s.people.find((p) => p.id === person.id);
  frozen.frozenBy = ghostId;
  frozen.freezeT = 0;
  assert.equal(sim.purgeCoffin(s, 0).ok, true);
  assert.ok(!s.incidents.some((inc) => inc.id === ghostId));
  assert.ok(s.incidents.some((inc) => inc.id === unrelated.id));
  assert.equal(s.people.find((p) => p.id === person.id).frozenBy, null);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('purge rejects missing targets, insufficient funds and inactive shifts without charging', () => {
  const s = sim.createState(44);
  killCrew(s);
  s.money = 9999;
  assert.equal(sim.purgeCoffin(s, 0).ok, false);
  assert.equal(sim.purgeCoffin(s, -1).ok, false);
  assert.equal(sim.purgeCoffin(s, '0').ok, false);
  assert.equal(s.money, 9999);
  assert.equal(s.casualties[0].ghost, 'pending');
  s.money = 10000;
  s.dayEnded = true;
  assert.equal(sim.purgeCoffin(s, 0).ok, false);
  assert.equal(s.money, 10000);
});

test('old released ghosts are not guessed, and malformed ghost links are rejected', () => {
  const s = sim.createState(44);
  killCrew(s);
  s.casualties[0].ghost = 'spawned';
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 3, haunting: false });
  s.money = 10000;
  const result = sim.purgeCoffin(s, 0);
  assert.equal(result.ok, true);
  assert.match(result.msg, /older save/);
  assert.ok(s.incidents.includes(ghost));
  const malformed = JSON.parse(sim.serialize(s));
  malformed.casualties[0].ghostId = -1;
  assert.throws(() => sim.deserialize(JSON.stringify(malformed)));
});

test('Endless Night ghost cycle respawns unpurged graves at a bounded rate', () => {
  const s = sim.createState(44);
  killCrew(s);
  s.casualties.push({ ...s.casualties[0], name: 'Another casualty' });
  const cycle = sim.createEndlessGhostCycle();
  const credits = s.ghostCredits;
  sim.updateEndlessGhostCycle(s, cycle, 9.9);
  assert.equal(s.incidents.filter((inc) => inc.type === 'ghost').length, 0);
  sim.updateEndlessGhostCycle(s, cycle, 0.1);
  const firstId = s.casualties[0].ghostId;
  assert.ok(s.incidents.some((inc) => inc.id === firstId));
  sim.updateEndlessGhostCycle(s, cycle, 10);
  assert.notEqual(s.casualties[1].ghostId, firstId);
  sim.updateEndlessGhostCycle(s, cycle, 10);
  assert.equal(s.incidents.filter((inc) => inc.type === 'ghost').length, 2);
  s.incidents = s.incidents.filter((inc) => inc.id !== firstId);
  sim.updateEndlessGhostCycle(s, cycle, 10);
  assert.notEqual(s.casualties[0].ghostId, firstId);
  assert.equal(s.ghostCredits, credits);
  assert.equal(s.casualties[0].ghost, 'spawned');
});

test('Endless Night cycle respects purges and safely handles old unlinked ghosts', () => {
  const s = sim.createState(44);
  killCrew(s);
  s.casualties[0].ghost = 'spawned';
  const oldGhost = sim.addIncident(s, 'ghost', 4, 200, { tier: 3, haunting: false });
  const cycle = sim.createEndlessGhostCycle();
  sim.updateEndlessGhostCycle(s, cycle, 10);
  assert.equal(s.casualties[0].ghostId, undefined);
  assert.ok(s.incidents.includes(oldGhost));
  s.incidents = s.incidents.filter((inc) => inc.id !== oldGhost.id);
  sim.updateEndlessGhostCycle(s, cycle, 10);
  assert.ok(s.incidents.some((inc) => inc.id === s.casualties[0].ghostId));
  s.money = 10000;
  assert.equal(sim.purgeCoffin(s, 0).ok, true);
  sim.updateEndlessGhostCycle(s, cycle, 10);
  assert.equal(s.casualties[0].ghost, 'purged');
  assert.equal(s.incidents.filter((inc) => inc.type === 'ghost').length, 0);
});

test('Endless Night cycle limits concurrent ghosts and preserves a JSON-round-tripped timer', () => {
  const s = sim.createState(44);
  killCrew(s);
  for (let i = 0; i < 8; i++) sim.addIncident(s, 'ghost', 4, 200, { tier: 1 });
  let cycle = sim.createEndlessGhostCycle();
  sim.updateEndlessGhostCycle(s, cycle, 4);
  cycle = JSON.parse(JSON.stringify(cycle));
  sim.updateEndlessGhostCycle(s, cycle, 6);
  assert.equal(s.casualties[0].ghost, 'pending');
  s.incidents.pop();
  sim.updateEndlessGhostCycle(s, cycle, 9.9);
  assert.equal(s.casualties[0].ghost, 'pending');
  sim.updateEndlessGhostCycle(s, cycle, 0.1);
  assert.equal(s.casualties[0].ghost, 'spawned');
  assert.throws(() => sim.updateEndlessGhostCycle(s, { remaining: -1, cursor: 0 }, 1));
});

test('Endless Night freezes time while graves respawn and can be purged with no cash', () => {
  let s = sim.createState(44);
  killCrew(s);
  s.day = config.TUNING.lastDay;
  s.minutes = config.TUNING.shiftMinutes - 0.01;
  sim.advance(s, 0.05, quiet);
  assert.equal(sim.continueToEndlessNight(s).ok, true);
  s.money = 0;
  assert.equal(sim.purgeCoffin(s, 0).ok, false);
  s.minutes = 1140 - 0.1;
  sim.advance(s, 0.05, { noPeople: true });
  s = sim.deserialize(sim.serialize(s));
  sim.advance(s, 10.1, { noPeople: true });
  assert.equal(s.minutes, 1140);
  assert.ok(s.incidents.some((inc) => inc.id === s.casualties[0].ghostId));
  assert.equal(sim.coffinPurgePrice(s), 0);
  s.money = 0;
  assert.equal(sim.purgeCoffin(s, 0).ok, true);
  assert.equal(s.money, 0);
  assert.equal(s.casualties[0].ghost, 'purged');
  sim.advance(s, 20, { noPeople: true });
  assert.ok(!s.incidents.some((inc) => inc.id === s.casualties[0].ghostId));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});
