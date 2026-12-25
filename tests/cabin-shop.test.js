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

test('models unlock through the campaign and tuning crews service upgrades at the lobby', () => {
  const unlocks = Array.from({ length: 12 }, (_, i) => config.MODELS['campaign' + (i + 1)].unlock);
  assert.ok(unlocks.every((day, i) => i === 0 || day > unlocks[i - 1]));
  assert.ok(unlocks[11] <= config.TUNING.lastDay - 6, 'best cabin must arrive well before the final shift');
  const s = sim.createState(14);
  s.money = 100000;
  assert.equal(sim.buyModel(s, 'campaign1', 0).ok, false);
  s.day = 3;
  assert.equal(sim.buyModel(s, 'campaign1', 0).ok, true);
  const e = s.elevators[0];
  const waitForTuning = (tier) => {
    for (let i = 0; i < 10000; i++) {
      if (e.tuning.motor === tier && !s.responders.some((r) => r.kind === 'elevatorTuning')) return;
      advance(s, 0.05);
    }
    assert.fail('tuning crew did not finish');
  };
  for (let i = 1; i <= 3; i++) {
    const before = s.money;
    const cost = sim.improvementPrice(s, config.TUNING_PRICES.motor * i);
    assert.equal(sim.tuneElevator(s, 0, 'motor').ok, true);
    assert.equal(s.money, before - cost);
    assert.equal(e.tuning.motor, i - 1, 'upgrade applies after service');
    assert.equal(e.oos, true, 'cabin is reserved while the crew works');
    assert.equal(sim.tuneElevator(s, 0, 'speed').ok, false, 'only one tuning crew can work at a time');
    waitForTuning(i);
    assert.equal(e.oos, false, 'cabin returns to service after tuning');
    assert.ok(e.parts.motor >= sim.durabilityCap(s) - 1, 'part tuning repairs the tuned component');
  }
  assert.equal(sim.deserialize(sim.serialize(s)).elevators[0].tuning.motor, 3);
  passenger(s, e);
  assert.equal(sim.tuneElevator(s, 0, 'speed').ok, false);
});

test('tuning reserves an empty elevator, brings it to the lobby and blocks passenger boarding', () => {
  const s = sim.createState(24);
  s.money = 100000;
  const e = s.elevators[0];
  e.pos = 5;
  const p = sim.spawnPerson(s, 0, 5, 'regular');
  Object.assign(p, { floor: 0, x: sim.doorX(e.idx), state: 'waiting', elev: e.id, leg: 5, dest: 5 });
  assert.equal(sim.tuneElevator(s, e.idx, 'speed').ok, true);
  assert.equal(e.autoReturn, 'tuning');
  assert.equal(e.summon, 0);
  assert.equal(sim.summon(s, e.idx, 5), false);
  assert.equal(sim.setOutOfService(s, e.idx, false), false);
  assert.equal(sim.buyModel(s, 'steady', e.idx).ok, false);
  assert.equal(sim.buyMysteryElevator(s, e.idx, 'motor').ok, false);
  for (const [role, type] of [['janitor', 'clean'], ['technician', 'maint']]) {
    const worker = s.crew.find((member) => member.role === role);
    assert.equal(sim.performAction(s, worker.id, { floor: 5, x: sim.doorX(e.idx), intent: { type, elev: e.id } }), false);
  }
  assert.equal(e.autoReturn, 'tuning');
  assert.equal(e.summon, 0);
  for (let i = 0; i < 10000 && !s.responders.some((r) => r.kind === 'elevatorTuning' && r.phase === 'work'); i++) {
    advance(s, 0.05);
    assert.equal(e.riders.includes(p.id), false, 'passengers never board the reserved elevator');
  }
  const crew = s.responders.find((r) => r.kind === 'elevatorTuning');
  assert.ok(crew && crew.phase === 'work', 'crew reaches the stopped lobby elevator');
  assert.equal(e.pos, 0);
  assert.equal(e.riders.includes(p.id), false);
  const restored = sim.deserialize(sim.serialize(s));
  assert.equal(restored.responders.find((r) => r.kind === 'elevatorTuning').phase, 'work');
  assert.equal(restored.elevators[e.idx].autoReturn, 'tuning');
  advance(restored, config.ELEVATOR_TUNING_SECONDS);
  assert.equal(restored.elevators[e.idx].tuning.speed, 1);
  assert.equal(restored.elevators[e.idx].oos, false);
  assert.equal(restored.elevators[e.idx].riders.includes(p.id), false);
});

test('tuning refunds its fee if the reserved cabin breaks before service', () => {
  const s = sim.createState(25);
  s.money = 100000;
  const e = s.elevators[0];
  const before = s.money;
  assert.equal(sim.tuneElevator(s, e.idx, 'speed').ok, true);
  sim.breakdown(s, e, 0);
  const afterBreakdown = s.money;
  advance(s, 0.05);
  assert.equal(s.money, afterBreakdown + sim.improvementPrice(s, config.TUNING_PRICES.speed));
  assert.ok(s.money >= before, 'the tuning fee is refunded');
  assert.equal(e.autoReturn, false);
  assert.equal(e.oos, false);
  assert.ok(s.events.some((event) => event.text?.includes('tuning fee has been refunded')));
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

test('new abilities are drawn only by ultra-rare and legendary cabins and persist across saves', () => {
  const found = { 2: new Set(), 3: new Set() };
  const extra = config.CABIN_ABILITIES.filter((ability) => !config.RARE_CABIN_ABILITIES.includes(ability) && ability !== 'unbreacable');
  for (let seed = 1; seed <= 4000; seed++) {
    const s = sim.createState(seed);
    s.money = 100000;
    s.seed = seed;
    assert.equal(sim.buyMysteryElevator(s, 0, 'motor').ok, true);
    const e = s.elevators[0];
    if (e.abilities.length < 3) assert.ok(!e.abilities.includes('unbreacable'));
    if (e.abilities.length === 1) assert.ok(e.abilities.every((ability) => config.RARE_CABIN_ABILITIES.includes(ability)));
    else e.abilities.filter((ability) => extra.includes(ability)).forEach((ability) => found[e.abilities.length].add(ability));
    if (e.abilities.some((ability) => extra.includes(ability))) {
      assert.deepEqual(sim.deserialize(sim.serialize(s)).elevators[0].abilities, e.abilities);
    }
    if ([2, 3].every((rarity) => extra.every((ability) => found[rarity].has(ability)))) break;
  }
  for (const rarity of [2, 3]) for (const ability of extra) assert.ok(found[rarity].has(ability), rarity + ': ' + ability);
});

test('legendary Unbrea-cable is drawable and protects worn cables while preserving other failures', () => {
  let drawn;
  for (let seed = 1; seed <= 4000 && !drawn; seed++) {
    const s = sim.createState(seed);
    s.money = 100000;
    s.seed = seed;
    sim.buyMysteryElevator(s, 0, 'motor');
    if (s.elevators[0].abilities.includes('unbreacable')) drawn = s;
  }
  assert.ok(drawn);
  const e = drawn.elevators[0];
  assert.equal(e.abilities.length, 3);
  assert.equal(sim.deserialize(sim.serialize(drawn)).elevators[0].abilities.includes('unbreacable'), true);
  e.parts.cable = 0;
  sim.startFall(drawn, e);
  assert.equal(e.falling, false);
  Object.assign(e, { pos: 0.1, phase: 'moving', dir: 1, stops: [5] });
  advance(drawn, 1);
  assert.equal(e.falling, false);
  assert.ok(e.pos > 0.1);
  sim.breakdown(drawn, e, e.pos);
  assert.equal(e.broken, true);
  assert.equal(e.falling, false);
});

test('cable-snap falls enter a slower cemetery dig before the existing game-over', () => {
  const s = sim.createState(22);
  const e = s.elevators[0];
  e.pos = 5;
  sim.startFall(s, e);
  assert.ok(s.events.some((event) => event.elevatorFall === e.id));
  for (let i = 0; i < 100 && e.pos > config.MIN_FLOOR - 0.5; i++) advance(s, 0.05);
  assert.equal(e.pos, config.MIN_FLOOR - 0.5);
  assert.equal(s.over, null);
  assert.ok(s.events.some((event) => event.impact && /digging/.test(event.text)));
  advance(s, 0.5);
  assert.ok(e.pos < config.MIN_FLOOR - 0.5 && e.pos > config.MIN_FLOOR - 2);
  assert.equal(s.over, null);
  const restored = sim.deserialize(sim.serialize(s));
  advance(restored, 3);
  assert.equal(restored.over.reason, 'fall');
});

test('unjammable cabins avoid breakdowns but still wear and can fall if their cable fails', () => {
  const original = config.TUNING.baseBreakChance;
  try {
    config.TUNING.baseBreakChance = 100;
    const s = sim.createState(25);
    const e = s.elevators[0];
    e.abilities = ['unjammable'];
    Object.assign(e, { pos: 0, dir: 1, phase: 'moving', stops: [5] });
    const cable = e.parts.cable;
    advance(s, 3);
    assert.equal(e.broken, false);
    assert.ok(e.parts.cable < cable);
    e.parts.cable = 0.001;
    Object.assign(e, { pos: 0.1, dir: 1, phase: 'moving', stops: [5] });
    advance(s, 3);
    assert.equal(e.falling, true);
  } finally {
    config.TUNING.baseBreakChance = original;
  }
});

test('fire and cold immunity prevent temperature hazards without overriding fire lockdown', () => {
  const s = sim.createState(26);
  const e = s.elevators[0];
  e.abilities = ['fire'];
  e.pos = 5;
  sim.startFire(s, 'spread', 5, 340);
  advance(s, 10);
  assert.ok(e.temperature <= 21);
  sim.startFire(s, 'spread', 6, 340);
  advance(s, 0.1);
  assert.equal(s.fireLockdown, true);
  s.incidents = s.incidents.filter((inc) => inc.type !== 'fire');
  e.abilities = ['cold'];
  passenger(s, e);
  sim.breakdown(s, e, 5);
  e.temperature = 0;
  advance(s, 10);
  assert.ok(e.temperature > 0);
  assert.equal(s.people.find((p) => p.name === 'Passenger').cabinExposure, undefined);
});

test('friendly cabins protect only their matching passengers from oxygen, freezing and entrapment', () => {
  for (const [ability, name, kind] of [['grandpa', 'Grandpa Edek', 'regular'], ['claustro', 'Passenger', 'claustro']]) {
    const s = sim.createState(27);
    const e = s.elevators[0];
    e.abilities = [ability];
    const protectedPerson = passenger(s, e, name);
    protectedPerson.kind = kind;
    const other = passenger(s, e, ability === 'grandpa' ? 'Other' : 'Grandpa Edek');
    const mood = protectedPerson.mood;
    sim.breakdown(s, e, 5);
    e.oxygen = 0;
    e.temperature = 0;
    advance(s, 40);
    assert.equal(s.over, null);
    assert.equal(protectedPerson.mood, mood);
    assert.equal(protectedPerson.cabinExposure, undefined);
    assert.ok(e.riders.includes(protectedPerson.id));
    assert.ok(other.cabinExposure);
    assert.ok(other.mood < mood);
    const restored = sim.deserialize(sim.serialize(s));
    assert.ok(restored.elevators[0].abilities.includes(ability));
  }
});

test('friendly passengers are skipped by the general trapped-cabin faint event', () => {
  const s = sim.createState(29);
  const e = s.elevators[0];
  e.abilities = ['grandpa'];
  s.upgrades.roofFans1 = true;
  const protectedPerson = passenger(s, e, 'Grandpa Edek');
  const other = passenger(s, e, 'Other');
  sim.breakdown(s, e, 5);
  advance(s, config.TUNING.trappedFaintAfter + 1);
  assert.ok(e.riders.includes(protectedPerson.id));
  assert.ok(!e.riders.includes(other.id));
  assert.ok(s.incidents.some((inc) => inc.type === 'injury' && inc.victim.includes('Other')));
});

test('seraphim model and mystery glass protect only the installed cabins from possession', () => {
  const s = sim.createState(28);
  s.day = 18;
  s.money = 100000;
  assert.equal(sim.buyModel(s, 'seraphim', 0).ok, true);
  s.elevators[1].abilities = ['seraphim'];
  for (const e of s.elevators.slice(3)) e.oos = true;
  const inc = sim.spawnRandomIncident(s, 'possessed');
  assert.equal(inc.elev, s.elevators[2].id);
  assert.equal(s.elevators[0].possessed, false);
  assert.equal(s.elevators[1].possessed, false);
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
