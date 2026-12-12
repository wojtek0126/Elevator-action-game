const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

function passenger(s, e, name = 'Passenger') {
  const p = sim.spawnPerson(s, 0, 5, 'regular');
  Object.assign(p, { name, floor: 0, state: 'riding', elev: e.id, leg: 5 });
  e.riders.push(p.id);
  return p;
}

test('roof fans enforce their oxygen floors even in a broken occupied cabin', () => {
  for (const [upgrade, floor] of [[null, 0], ['roofFans1', 25], ['roofFans2', 35], ['roofFans3', 45]]) {
    const s = sim.createState(11);
    const e = s.elevators[0];
    passenger(s, e);
    if (upgrade) s.upgrades[upgrade] = true;
    sim.breakdown(s, e, 0);
    e.oxygen = floor;
    advance(s, 2);
    assert.equal(e.oxygen, floor);
  }
});

test('a trapped grandfather stays inside until rescue, then receives the recorded injury', () => {
  const s = sim.createState(12);
  s.money = 100000;
  const e = s.elevators[0];
  const p = passenger(s, e, 'Grandpa Edek');
  sim.breakdown(s, e, 5);
  e.oxygen = 0;
  advance(s, 1);
  assert.ok(e.riders.includes(p.id));
  assert.ok(['light', 'medium', 'serious'].includes(p.cabinExposure.injury));
  const severity = p.cabinExposure.injury;
  assert.equal(s.incidents.some((inc) => inc.personVictim === p.id), false);
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.people.find((person) => person.id === p.id).cabinExposure.injury, p.cabinExposure.injury);
  assert.equal(sim.callService(s, 'rescue').ok, true);
  for (let i = 0; i < 5000 && e.riders.includes(p.id); i++) advance(s, 0.05);
  assert.equal(e.riders.includes(p.id), false);
  assert.equal(p.state, 'injured');
  assert.ok(s.incidents.some((inc) => inc.personVictim === p.id && inc.severity === severity));
});

test('fire heats the affected cabin and empty service cooling restores it', () => {
  const s = sim.createState(13);
  const e = s.elevators[0];
  e.pos = 5;
  sim.startFire(s, 'spread', 5, 340);
  advance(s, 15);
  assert.ok(e.temperature > 30);
  s.incidents = s.incidents.filter((inc) => inc.type !== 'fire');
  e.oos = true;
  advance(s, 10);
  assert.ok(e.temperature <= 30);
});

test('a freezing passenger exits blue and a cold injury is delayed until evacuation', () => {
  const s = sim.createState(20);
  s.money = 100000;
  const e = s.elevators[0];
  const p = passenger(s, e);
  sim.breakdown(s, e, 5);
  e.temperature = 0;
  advance(s, 0.1);
  assert.equal(p.cabinExposure.cold, true);
  const injury = p.cabinExposure.injury;
  assert.equal(s.incidents.some((inc) => inc.personVictim === p.id), false);
  assert.equal(sim.callService(s, 'rescue').ok, true);
  for (let i = 0; i < 5000 && e.riders.includes(p.id); i++) advance(s, 0.05);
  assert.ok(p.coldT > 0);
  if (injury) assert.ok(s.incidents.some((inc) => inc.personVictim === p.id && inc.severity === injury));
});

test('technicians can service an overheated cabin even when its parts are pristine', () => {
  const s = sim.createState(21);
  const e = s.elevators[0];
  config.PARTS.forEach((part) => { e.parts[part] = sim.durabilityCap(s); });
  e.temperature = 60;
  const tech = s.crew.find((c) => c.role === 'technician');
  Object.assign(tech, { floor: 0, x: sim.doorX(e.idx), state: 'idle', goal: null, task: null });
  assert.equal(sim.dispatchElevatorTechnician(s, e.idx).ok, true);
  advance(s, 30);
  assert.ok(e.temperature <= 30);
  assert.ok(!e.autoReturn);
});

test('mystery abilities slowly regenerate oxygen, regulate heat, clean and repair the selected part', () => {
  const s = sim.createState(22);
  const e = s.elevators[0];
  Object.assign(e, { oxygen: 50, temperature: 50, dirt: 30, abilities: ['oxygen', 'temperature', 'clean'], repairPart: 'cable' });
  advance(s, 2);
  assert.ok(e.oxygen > 50);
  assert.ok(e.temperature < 50);
  assert.ok(e.dirt < 30);
  e.abilities = ['repair'];
  e.parts.cable = 50;
  e.parts.motor = 40;
  advance(s, 2);
  assert.ok(e.parts.cable > 50);
  assert.equal(e.parts.motor, 40);
});

test('a well-maintained cabin earns more joy for the same completed trip', () => {
  function rideWithDurability(durability) {
    const s = sim.createState(23);
    const e = s.elevators[0];
    config.PARTS.forEach((part) => { e.parts[part] = durability; });
    const p = passenger(s, e);
    Object.assign(p, { floor: 5, dest: 5, leg: 5, lastModel: e.model, lastElev: e.id, mood: 80 });
    Object.assign(e, { pos: 5, phase: 'open', doorT: 1, stops: [5] });
    advance(s, 30);
    assert.equal(s.stats.delivered, 1);
    return s.stats.joyDay;
  }
  assert.ok(rideWithDurability(100) > rideWithDurability(20));
});

test('models unlock every three shifts and tuning is paid, capped, and persisted', () => {
  const s = sim.createState(14);
  s.money = 100000;
  assert.equal(sim.buyModel(s, 'campaign1', 0).ok, false);
  s.day = 3;
  assert.equal(sim.buyModel(s, 'campaign1', 0).ok, true);
  const e = s.elevators[0];
  for (let i = 1; i <= 3; i++) {
    const before = s.money;
    const cost = sim.improvementPrice(s, config.TUNING_PRICES.motor * i);
    assert.equal(sim.tuneElevator(s, 0, 'motor').ok, true);
    assert.equal(s.money, before - cost);
  }
  assert.equal(sim.tuneElevator(s, 0, 'motor').ok, false);
  assert.equal(sim.deserialize(sim.serialize(s)).elevators[0].tuning.motor, 3);
  passenger(s, e);
  assert.equal(sim.tuneElevator(s, 0, 'speed').ok, false);
});

test('mystery cabins improve the selected model and draw unique abilities at all rarities', () => {
  for (const [min, max, expected] of [[0.25, 1, 1], [0.05, 0.25, 2], [0, 0.05, 3]]) {
    const s = sim.createState(15);
    s.money = 100000;
    s.day = 18;
    assert.equal(sim.buyModel(s, 'seraphim', 0).ok, true);
    const current = config.MODELS[s.elevators[0].model];
    for (let seed = 1; ; seed++) {
      s.seed = seed;
      const roll = sim._rnd(s);
      if (roll >= min && roll < max) { s.seed = seed; break; }
    }
    assert.equal(sim.buyMysteryElevator(s, 0, 'cable').ok, true);
    const e = s.elevators[0];
    const upgraded = config.MODELS[e.model];
    assert.ok(upgraded.speed > current.speed && upgraded.wear < current.wear && upgraded.breaks < current.breaks && upgraded.joy > current.joy);
    assert.equal(e.abilities.length, expected);
    assert.equal(new Set(e.abilities).size, expected);
    assert.ok(config.MYSTERY_NAMES[expected].includes(e.cabinTitle));
    const restored = sim.deserialize(sim.serialize(s)).elevators[0];
    assert.equal(restored.repairPart, 'cable');
    assert.equal(restored.cabinTitle, e.cabinTitle);
  }
});

test('old saves get cabin defaults and malformed new cabin fields are rejected', () => {
  const s = sim.createState(16);
  for (const e of s.elevators) for (const key of ['oxygen', 'temperature', 'cabinHazardT', 'tuning', 'abilities', 'cabinTitle', 'repairPart']) delete e[key];
  const loaded = sim.deserialize(JSON.stringify(s));
  assert.equal(loaded.elevators[0].oxygen, 100);
  assert.equal(loaded.elevators[0].temperature, 21);
  for (const mutate of [
    (e) => { e.oxygen = 101; },
    (e) => { e.temperature = -9; },
    (e) => { e.tuning.speed = 4; },
    (e) => { e.abilities = ['joy', 'joy']; },
    (e) => { e.repairPart = 'unknown'; },
  ]) {
    const invalid = sim.createState(17);
    mutate(invalid.elevators[0]);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid or incompatible save file/);
  }
});
