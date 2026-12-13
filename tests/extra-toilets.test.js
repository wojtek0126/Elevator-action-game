const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim, config: C } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };
const advance = (s, dt) => sim.advance(s, dt, opts);

function installToilet(s, upgrade, floor) {
  const result = sim.buyUpgrade(s, upgrade);
  assert.equal(result.ok, true, result.msg);
  assert.equal(s.construction.type, 'toilet');
  assert.equal(s.construction.upgrade, upgrade);
  assert.equal(s.construction.floor, floor);
  assert.equal(sim.toiletLocations(s).some((spot) => spot.floor === floor), false);
  advance(s, C.CONSTRUCTION.arrival + C.CONSTRUCTION.setup + C.CONSTRUCTION.work + 0.2);
  assert.equal(s.construction.phase, 'done');
  assert.equal(sim.toiletLocations(s).some((spot) => spot.floor === floor && spot.x === 354), true);
}

test('tier 1 unlocks on shift 12 and adds a working toilet on floor 26 after builders finish', () => {
  const s = sim.createState(910);
  s.money = 1000000;
  s.day = 11;
  assert.equal(sim.buyUpgrade(s, 'extraToiletTier1').ok, false);
  assert.equal(s.upgrades.extraToiletTier1, undefined);
  s.day = 12;

  installToilet(s, 'extraToiletTier1', 26);
  assert.equal(sim.buyUpgrade(s, 'extraToiletTier1').ok, false);
  const saved = sim.deserialize(sim.serialize(s));
  assert.ok(sim.toiletLocations(saved).some((spot) => spot.floor === 26));
  assert.equal(sim.toiletLocations(saved).length, C.TOILETS.length + 1);
});

test('tier 2 requires tier 1, unlocks on shift 18 and adds a working toilet on floor 11', () => {
  const s = sim.createState(911);
  s.money = 1000000;
  s.day = 18;
  assert.equal(sim.buyUpgrade(s, 'extraToiletTier2').ok, false);

  s.day = 12;
  installToilet(s, 'extraToiletTier1', 26);
  s.day = 17;
  assert.equal(sim.buyUpgrade(s, 'extraToiletTier2').ok, false);
  s.day = 18;
  installToilet(s, 'extraToiletTier2', 11);

  assert.deepEqual(sim.toiletLocations(s).map((spot) => spot.floor).sort((a, b) => a - b), [0, 4, 11, 17, 22, 26]);
  const restored = sim.deserialize(sim.serialize(s));
  assert.deepEqual(restored.construction, s.construction);
  assert.equal(sim.toiletLocations(restored).length, C.TOILETS.length + 2);
});

test('a toilet project waits for another building project and does not charge on rejection', () => {
  const s = sim.createState(912);
  s.money = 1000000;
  s.day = 16;
  assert.equal(sim.buyUpgrade(s, 'extraElevatorStop').ok, true);
  const elevator = s.elevators.find((lift) => !lift.service && !lift.floors.includes(29));
  assert.ok(elevator);
  assert.equal(sim.startElevatorConstruction(s, elevator.idx, 29).ok, true);
  const money = s.money;
  s.day = 18;
  assert.equal(sim.buyUpgrade(s, 'extraToiletTier1').ok, false);
  assert.equal(s.upgrades.extraToiletTier1, undefined);
  assert.equal(s.money, money);
  assert.equal(s.construction.type, undefined);
});

test('new toilet serves staff and dirty-toilet incidents through the existing WC systems', () => {
  const s = sim.createState(913);
  s.money = 1000000;
  s.day = 12;
  installToilet(s, 'extraToiletTier1', 26);
  const crew = s.crew[0];
  assert.equal(sim.visitToilet(s, crew.id, 26).ok, true);
  const jam = sim.addIncident(s, 'toiletjam', 26, 354);
  assert.equal(sim.toiletOccupancy(s, 26), 0);
  const saved = sim.deserialize(sim.serialize(s));
  assert.ok(saved.incidents.some((incident) => incident.id === jam.id));
});

test('save restoration keeps a pending toilet project unavailable until completion', () => {
  const s = sim.createState(914);
  s.money = 1000000;
  s.day = 12;
  assert.equal(sim.buyUpgrade(s, 'extraToiletTier1').ok, true);
  advance(s, C.CONSTRUCTION.arrival + C.CONSTRUCTION.setup + 3);

  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.construction.phase, 'working');
  assert.equal(sim.toiletLocations(restored).some((spot) => spot.floor === 26), false);
  advance(restored, C.CONSTRUCTION.work);
  assert.equal(restored.construction.phase, 'done');
  assert.equal(sim.toiletLocations(restored).some((spot) => spot.floor === 26), true);
});
