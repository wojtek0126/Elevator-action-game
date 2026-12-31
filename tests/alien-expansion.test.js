const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const T = config.TUNING;
const opts = { noPeople: true, noIncidents: true };
const advance = (s, seconds) => sim.advance(s, seconds, opts);

function state(day = 4, seed = 41) {
  const s = sim.createState(seed);
  s.day = day;
  s.money = 100000;
  s.holidayRollDay = day;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  Object.assign(s.crew[0], { state: 'idle', floor: 0, x: 60 });
  return s;
}

function bus() {
  const s = state();
  s.minutes = T.invasionStartSeconds * T.gameMinutesPerSecond;
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.invasion.aliens.length, 6);
  for (const a of s.invasion.aliens) Object.assign(a, { state: 'arrested', mode: 'wander', dropT: 0 });
  s.invasion.phase = 'roam';
  return s;
}

function curious(kind, index = 0) {
  const s = bus();
  const a = s.invasion.aliens[0];
  const spot = kind === 'canteen' ? { floor: 2, x: 43 } :
    kind === 'tree' ? s.furniture.filter((item) => item.kind === 'tree')[index] :
    kind === 'dispenser' ? s.dispensers[index] :
    kind === 'bin' ? s.bins[index] :
    kind === 'server' ? { floor: index === 0 ? 3 : 13, x: 54 } :
    { floor: 4, x: sim.doorX(index) };
  Object.assign(a, { state: 'active', floor: spot.floor, x: spot.x,
    curiosity: { kind, index, phase: 'inspect', t: T.curiousInspectSeconds - 0.01 } });
  return { s, a, spot };
}

function patrol(s) {
  s.upgrades.starPatrol = true;
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  const p = s.invasion.patrol;
  p.phase = 'hunt';
  p.members.forEach((m, i) => Object.assign(m, { floor: 4, x: 180 + i * 8 }));
  return p;
}

function fight() {
  const s = bus();
  s.invasion.aliens.slice(0, 3).forEach((a, i) => Object.assign(a, {
    state: 'ko', koT: 120, floor: 4, x: 200 + i * 90,
  }));
  const p = patrol(s);
  return { s, p, m: p.members[0], a: s.invasion.aliens[0] };
}

function tuning(values, run) {
  const before = Object.fromEntries(Object.keys(values).map((key) => [key, T[key]]));
  Object.assign(T, values);
  try { return run(); } finally { Object.assign(T, before); }
}

test('level-3 CQC execution chases, holds and fires exactly nine shots before crediting the kill', () => {
  const { s, p, a } = fight();
  const m = p.members[1];
  assert.equal(sim.patrolCommand(s, m.id, { type: 'execution', target: a.id }).ok, false);
  Object.assign(m, { level: 3, xp: 25, maxHp: 140, hp: 140, maxStamina: 140, stamina: 140, floor: 4, x: 120 });
  s.patrolXp.slim = 25;
  Object.assign(a, { state: 'ko', koT: 120, floor: 4, x: 220 });
  assert.equal(sim.patrolCommand(s, m.id, { type: 'execution', target: a.id }).ok, true);
  advance(s, 0.1);
  assert.notEqual(a.heldBy, m.id, 'member must travel before contact');
  for (let i = 0; i < 500 && !a.heldBy; i++) advance(s, 0.05);
  assert.equal(a.heldBy, m.id);
  assert.equal(m.order.shots, 1);
  let blood = s.events.filter((e) => e.kind === 'blood');
  assert.equal(blood.length, 1);
  assert.deepEqual({ floor: blood[0].floor, x: blood[0].x, dir: blood[0].dir, big: blood[0].big },
    { floor: a.floor, x: a.x, dir: m.face, big: true });
  const before = m.xp;
  advance(s, 0.6);
  assert.ok(m.order.shots < 9 && a.state !== 'dead');
  const loaded = sim.deserialize(sim.serialize(s));
  const start = s.events.filter((e) => e.sfx === 'gunfire').length;
  const shotsAlready = m.order.shots;
  advance(s, 2);
  advance(loaded, 2);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.equal(shotsAlready + s.events.filter((e) => e.sfx === 'gunfire').length - start, 9);
  blood = s.events.filter((e) => e.kind === 'blood');
  assert.equal(blood.length, 9);
  assert.ok(blood.every((e) => e.big && e.floor === a.floor && e.dir === m.face));
  assert.equal(a.state, 'dead');
  assert.equal(m.xp, before + 5);
  assert.equal(p.members[0].say, 'tepy chuj');
  assert.ok(s.achievements.unlocked['alienKill:cqc']);
  assert.ok(s.achievements.unlocked['alienKill:patrolGun']);
});

test('CQC execution respects cease-fire, locks, interruption and member level', () => {
  const { s, p, a } = fight();
  const m = p.members[0];
  Object.assign(m, { level: 3, xp: 25, maxHp: 240, hp: 240, maxStamina: 240, stamina: 240, x: 195 });
  s.patrolXp.captain = 25;
  Object.assign(a, { state: 'active', floor: 4, x: 200 });
  p.holdFire = true;
  assert.equal(sim.patrolCommand(s, m.id, { type: 'execution', target: a.id }).ok, false);
  p.holdFire = false;
  a.heldBy = p.members[1].id;
  assert.equal(sim.patrolCommand(s, m.id, { type: 'execution', target: a.id }).ok, false);
  a.heldBy = null;
  a.state = 'ko';
  assert.equal(sim.patrolCommand(s, m.id, { type: 'execution', target: a.id }).ok, true);
  sim.step(s, 0, opts);
  assert.equal(a.heldBy, m.id);
  assert.equal(sim.patrolCommand(s, m.id, { type: 'move', floor: 4, x: 260 }).ok, true);
  assert.equal(a.heldBy, null);
  assert.equal(a.state, 'ko');
  advance(s, 2);
  assert.notEqual(a.state, 'dead');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('milestone waves begin on shift 3, roll once and preserve existing invasion actors', () => {
  tuning({ alienWaveChance: 1 }, () => {
    const early = state(2);
    early.shp = 9000;
    sim.step(early, 0, { noPeople: true });
    assert.equal(early.invasion, null);
    const s = state(3);
    s.shp = 3000;
    sim.step(s, 0, { noPeople: true });
    assert.ok(s.invasion.aliens.length >= 1 && s.invasion.aliens.length <= 3);
    const ids = s.invasion.aliens.map((a) => a.id);
    const p = patrol(s);
    s.shp = 6000;
    sim.step(s, 0, { noPeople: true });
    assert.equal(s.alienWaveMilestone, 2);
    assert.equal(s.invasion.patrol, p);
    ids.forEach((id) => assert.ok(s.invasion.aliens.some((a) => a.id === id)));
    const count = s.invasion.aliens.length;
    const loaded = sim.deserialize(sim.serialize(s));
    sim.step(loaded, 0, { noPeople: true });
    assert.equal(loaded.invasion.aliens.length, count);
    assert.equal(loaded.alienWaveMilestone, 2);
  });
});

test('failed milestone rolls are consumed, including across relief and save/load', () => {
  tuning({ alienWaveChance: 0 }, () => {
    const s = state(3);
    s.shp = 3000;
    sim.step(s, 0, { noPeople: true });
    assert.equal(s.invasion, null);
    assert.equal(s.alienWaveMilestone, 1);
    sim.positiveTask(s, 2);
    const loaded = sim.deserialize(sim.serialize(s));
    tuning({ alienWaveChance: 1 }, () => sim.step(loaded, 0, { noPeople: true }));
    assert.equal(loaded.invasion, null);
  });
});

test('seeded milestone trials produce both outcomes and all permitted wave sizes', () => {
  let arrivals = 0;
  const counts = new Set();
  const types = new Set();
  for (let seed = 0; seed < 100; seed++) {
    const s = state(3, seed);
    s.shp = 3000;
    sim.step(s, 0, { noPeople: true });
    if (!s.invasion) continue;
    arrivals++;
    counts.add(s.invasion.aliens.length);
    s.invasion.aliens.forEach((a) => types.add(a.type));
  }
  assert.ok(arrivals > 30 && arrivals < 70);
  assert.deepEqual([...counts].sort(), [1, 2, 3]);
  assert.ok(types.has('doodlosaur'));
});

test('the six-alien bus lands at shift 4 minute one and repeats at successful 10000-SHP milestones', () => {
  const s = state();
  s.minutes = T.invasionStartSeconds * T.gameMinutesPerSecond - 0.1;
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.invasion, null);
  s.minutes += 0.1;
  sim.step(s, 0, { noPeople: true });
  assert.equal(s.curiousBusTriggered, true);
  assert.equal(s.invasion.shipKind, 'bus');
  assert.equal(s.invasion.aliens.length, 6);
  assert.ok(s.invasion.aliens.every((a) => a.type === 'doodlosaur' && a.hp === 50));
  const ids = s.invasion.aliens.map((a) => a.id);
  tuning({ alienWaveChance: 1 }, () => {
    s.shp = 10000;
    s.alienWaveMilestone = 3;
    s.macaoWaveMilestone = 1;
    sim.step(s, 0, { noPeople: true });
  });
  assert.equal(s.invasion.aliens.length, 12);
  assert.equal(s.curiousWaveMilestone, 1);
  assert.equal(s.invasion.shipT, 0);
  ids.forEach((id) => assert.ok(s.invasion.aliens.some((a) => a.id === id)));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Doodlosaur first visits the left canteen and never harasses nearby visitors', () => {
  const s = bus();
  const a = s.invasion.aliens[0];
  Object.assign(a, { state: 'active', floor: 2, x: 43 });
  const person = sim.spawnPerson(s, 2, 9, 'regular');
  Object.assign(person, { x: 43, state: 'waiting', replan: 100, mood: 90 });
  advance(s, 0.1);
  assert.equal(a.curiosity.phase, 'sit');
  assert.equal(a.curiosity.kind, 'canteen');
  assert.equal(a.say, 'drogi pamiętniczku...');
  assert.deepEqual(a.seen, []);
  assert.equal(person.state, 'waiting');
  assert.equal(person.injury, undefined);
  const b = s.invasion.aliens[1];
  Object.assign(b, { state: 'active', mode: 'wander', floor: 2, x: 43 });
  b.curiosity = { kind: 'canteen', index: 0, phase: 'sit', t: 0 };
  advance(s, 3);
  assert.ok([a, b].every((alien) => alien.canteenSeat?.seat != null && alien.x === alien.canteenSeat.seat));
  assert.notEqual(a.x, b.x);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  b.floor = 3;
  advance(s, 0.1);
  assert.equal(b.curiosity.phase, 'travel');
  assert.equal(b.canteenSeat, undefined);
});

test('tree visits soil presents and create SHP, with distinct fire and self-knockout outcomes', () => {
  for (const fire of [true, false]) {
    tuning({ curiousTreeFireChance: fire ? 1 : 0, curiousTreeKoChance: fire ? 0 : 1, curiousAccidentChance: 0 }, () => {
      const { s, a } = curious('tree');
      const shp = s.shp;
      advance(s, 0.05);
      assert.ok(s.shp >= shp + 5);
      assert.ok(s.furniture.some((item) => item.kind === 'present' && item.floor === a.floor && item.soiled));
      assert.equal(s.incidents.some((inc) => inc.type === 'fire' && inc.floor === a.floor), fire);
      assert.equal(a.state, fire ? 'active' : 'ko');
    });
  }
});

test('curious bin and server visits leave repairable messes and overheating without attacking people', () => {
  const binVisit = curious('bin');
  advance(binVisit.s, 0.05);
  assert.equal(binVisit.spot.dirty, true);
  const serverVisit = curious('server');
  advance(serverVisit.s, 0.05);
  assert.ok(serverVisit.s.incidents.some((inc) => inc.type === 'overheat' && inc.floor === 3));
});

test('curiosity accidents remove exactly 5 HP and cannot create duplicate deaths', () => {
  tuning({ curiousAccidentChance: 1, curiousDispenserBreakChance: 0 }, () => {
    const { s, a } = curious('dispenser');
    advance(s, 0.05);
    assert.equal(a.hp, 45);
    assert.equal(s.achievements.unlocked['alienDefeat:doodlosaur'], undefined);
    assert.equal(s.achievements.unlocked['alienKill:accident'], undefined);
    assert.ok(a.accidentT > 0);
    a.hp = 5;
    a.curiosity = { kind: 'bin', index: 0, phase: 'inspect', t: T.curiousInspectSeconds };
    a.floor = s.bins[0].floor;
    a.x = s.bins[0].x;
    advance(s, 0.05);
    assert.equal(a.state, 'dead');
    assert.equal(a.hp, 0);
    assert.equal(s.achievements.unlocked['alienDefeat:doodlosaur'], true);
    assert.equal(s.achievements.unlocked['alienKill:accident'], true);
    const count = s.incidents.filter((inc) => inc.type === 'corpse' && inc.victim === 'Doodlosaur').length;
    advance(s, 0.2);
    assert.equal(s.incidents.filter((inc) => inc.type === 'corpse' && inc.victim === 'Doodlosaur').length, count);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  });
});

test('broken dispensers reject purchases until a technician finishes the repair', () => {
  tuning({ curiousDispenserBreakChance: 1, curiousAccidentChance: 0 }, () => {
    const { s, a, spot } = curious('dispenser');
    advance(s, 0.05);
    assert.equal(spot.broken, true);
    Object.assign(s.crew[0], { floor: spot.floor, x: spot.x });
    assert.equal(sim.buyItem(s, s.crew[0].id, 0, 'coffee').ok, false);
    const inc = s.incidents.find((item) => item.type === 'dispenserfault');
    const tech = s.crew.find((c) => c.role === 'technician');
    Object.assign(tech, { state: 'idle', floor: spot.floor, x: spot.x, level: 3,
      xp: T.crewXpThresholds[2], vendingTraining: true });
    a.state = 'arrested';
    advance(s, 8);
    assert.equal(s.incidents.includes(inc), false);
    assert.equal(spot.broken, false);
    assert.equal(sim.buyItem(s, s.crew[0].id, 0, 'coffee').ok, true);
  });
});

test('BIOS update halves alien dispenser breakdown probability and survives a save', () => {
  tuning({ curiousAccidentChance: 0 }, () => {
    const { s } = curious('dispenser');
    assert.equal(sim.buyUpgrade(s, 'dispenserBios').ok, true);
    assert.equal(sim.deserialize(sim.serialize(s)).upgrades.dispenserBios, true);
    const template = sim.serialize(s);
    const counts = [0, 0];
    for (let seed = 1; seed <= 1000; seed++) {
      for (let upgraded = 0; upgraded < 2; upgraded++) {
        const trial = sim.deserialize(template);
        trial.upgrades.dispenserBios = !!upgraded;
        trial.seed = seed;
        sim.step(trial, 0.05, opts);
        if (trial.dispensers[0].broken) counts[upgraded]++;
      }
    }
    assert.ok(counts[0] > 450 && counts[0] < 550, `baseline: ${counts[0]}`);
    assert.ok(counts[1] > 200 && counts[1] < 300, `BIOS: ${counts[1]}`);
  });
});

test('a stuck curious alien causes complaints, blocks combat and needs rescue before the trick', () => {
  tuning({ curiousAccidentChance: 0 }, () => {
    const { s, a } = curious('elevator');
    const e = s.elevators[0];
    Object.assign(e, { pos: 4, phase: 'idle', riders: [], stops: [] });
    const person = sim.spawnPerson(s, 4, 9, 'regular');
    Object.assign(person, { state: 'riding', elev: e.id });
    e.riders.push(person.id);
    advance(s, 0.05);
    assert.equal(e.broken, true);
    assert.equal(a.lift.phase, 'riding');
    const p = patrol(s);
    const cap = p.members[0];
    advance(s, 0.05);
    assert.ok(a.cabinSayT > 0);
    assert.equal(sim.patrolCommand(s, cap.id, { type: 'shoot', target: a.id }).ok, false);
    assert.equal(sim.patrolCommand(s, cap.id, { type: 'trick' }).ok, false);
    const hp = a.hp;
    advance(s, 9);
    assert.equal(a.hp, hp);
    assert.equal(a.lift.phase, 'riding');
    assert.equal(sim.callService(s, 'rescue').ok, true);
    for (let i = 0; i < 1600 && a.lift; i++) advance(s, 0.25);
    assert.equal(a.lift, undefined);
    assert.equal(a.rescued, true);
    advance(s, 0.05);
    assert.equal(p.holdFire, true);
    assert.equal(sim.patrolCommand(s, cap.id, { type: 'trick' }).ok, true);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  });
});

test('grenades and bombs use exact fuses and award kill XP and joy only once', () => {
  for (const [type, upgrade, fuse] of [['grenade', 'patrolGrenades', 3], ['bomb', 'patrolBomb', 6]]) {
    const { s, m, a } = fight();
    s.upgrades[upgrade] = true;
    m.x = a.x - 10;
    a.hp = 25;
    const joy = s.joyTotal;
    assert.equal(sim.patrolCommand(s, m.id, { type, target: a.id }).ok, true);
    advance(s, 0.05);
    assert.equal(s.invasion.explosives.length, 1);
    advance(s, fuse - 0.1);
    assert.notEqual(a.state, 'dead');
    advance(s, 0.2);
    assert.equal(a.state, 'dead');
    assert.equal(s.achievements.unlocked['alienDefeat:doodlosaur'], true);
    assert.equal(s.achievements.unlocked['alienKill:' + type], true);
    assert.equal(m.xp, 5);
    assert.equal(s.joyTotal, joy + T.positiveTaskJoy);
    advance(s, 0.5);
    assert.equal(m.xp, 5);
    assert.equal(s.joyTotal, joy + T.positiveTaskJoy);
  }
});

test('all Patrol explosives throw nearby actors and produce blood fountains', () => {
  for (const type of ['grenade', 'bomb', 'dynamite', 'mine']) {
    const { s, m, a } = fight();
    Object.assign(a, { state: 'active', mode: 'wander', floor: 4, x: 200 });
    Object.assign(m, { floor: 4, x: 198 });
    if (type === 'dynamite') a.dynamite = { remaining: 0, owner: m.id };
    else {
      const charge = { id: s.nextId++, type, floor: 4, x: 200,
        remaining: type === 'mine' ? 300 : 0, owner: m.id, armed: type === 'mine', sniffT: 0 };
      s.invasion.explosives.push(charge);
      if (type === 'mine') {
        sim.step(s, 0.05, opts);
        charge.sniffT = 3;
      }
    }
    s.events = [];
    sim.step(s, 0, opts);
    assert.equal(a.blastRagT, 0.6, type);
    assert.equal(m.blastRagT, 0.6, type);
    const blood = s.events.filter((event) => event.kind === 'blood' && event.big);
    assert.ok(blood.some((event) => event.dir === -1) && blood.some((event) => event.dir === 1), type);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)), type);
  }
});

test('grenade flight and bomb placement advance visibly without extending their fuses', () => {
  for (const [type, upgrade, duration] of [['grenade', 'patrolGrenades', 0.65], ['bomb', 'patrolBomb', 0.6]]) {
    const { s, m, a } = fight();
    s.upgrades[upgrade] = true;
    m.x = a.x - 10;
    assert.ok(sim.patrolCommand(s, m.id, { type, target: a.id }).ok);
    advance(s, 0.05);
    const charge = s.invasion.explosives[0];
    assert.deepEqual(charge.motion, { fromX: m.x, elapsed: 0, duration });
    const fuse = charge.remaining;
    advance(s, duration / 2);
    assert.ok(charge.motion.elapsed > 0 && charge.motion.elapsed < duration);
    assert.ok(Math.abs(charge.remaining - (fuse - duration / 2)) < 1e-6);
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, duration);
    advance(loaded, duration);
    assert.ok(charge.motion.elapsed >= duration);
    assert.equal(sim.serialize(loaded), sim.serialize(s));
  }
});

test('aliens sometimes pick up a landed grenade, keep its fuse, say the coin line and explode', () => {
  const outcomes = new Set();
  for (const seed of [1, 0x12345678]) {
    const { s, p, m, a } = fight();
    Object.assign(a, { state: 'active', mode: 'wander', floor: 4, x: 200, ragT: 0 });
    p.members.forEach((member) => { member.floor = 8; });
    const charge = { id: s.nextId++, type: 'grenade', floor: 4, x: 200,
      remaining: 1.9, owner: m.id, armed: false, sniffT: 0,
      motion: { fromX: 140, elapsed: 0.64, duration: 0.65 } };
    s.invasion.explosives.push(charge);
    sim.step(s, 0, opts);
    assert.equal(charge.pickupChecked, undefined, 'cannot catch it before landing');
    charge.motion.elapsed = 0.65;
    s.seed = seed;
    sim.step(s, 0, opts);
    assert.equal(charge.pickupChecked, true);
    outcomes.add(charge.carrier !== undefined);
    if (charge.carrier === undefined) {
      sim.step(s, 0, opts);
      assert.equal(charge.carrier, undefined, 'do not reroll pickup every frame');
      continue;
    }
    assert.equal(charge.carrier, a.id);
    assert.equal(a.say, 'o, pieniążek');
    assert.equal(charge.remaining, 1.9);
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, 1.8);
    assert.notEqual(a.state, 'dead');
    assert.ok(a.sayT > 0);
    advance(s, 0.2);
    advance(loaded, 1.8);
    advance(loaded, 0.2);
    assert.equal(a.state, 'dead', 'holding the grenade is lethal even above 25 HP');
    assert.equal(s.invasion.explosives.length, 0);
    assert.ok(s.events.some((event) => event.kind === 'alienExplosion' && event.dismember));
    assert.ok(s.events.some((event) => event.kind === 'blood' && event.big));
    assert.equal(s.achievements.unlocked['alienKill:grenade'], true);
    assert.equal(sim.serialize(loaded), sim.serialize(s));
  }
  assert.deepEqual(outcomes, new Set([true, false]));
});

test('grenade carriers drop their charge if knocked out and do not reset its timer', () => {
  const { s, m, a } = fight();
  const charge = { id: s.nextId++, type: 'grenade', floor: 4, x: a.x, remaining: 1,
    owner: m.id, armed: false, sniffT: 0, carrier: a.id, pickupChecked: true };
  s.invasion.explosives.push(charge);
  sim.step(s, 0.05, opts);
  assert.equal(charge.carrier, undefined);
  assert.ok(Math.abs(charge.remaining - 0.95) < 1e-6);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('explosive saves reject malformed flight paths and grenade carriers', () => {
  for (const mutate of [
    (charge) => { charge.motion.fromX = -1; },
    (charge) => { charge.motion.elapsed = 10; },
    (charge) => { charge.motion.duration = 0; },
    (charge) => { charge.carrier = 999999; charge.pickupChecked = true; },
    (charge) => { charge.carrier = 1; charge.pickupChecked = false; },
  ]) {
    const { s, m, a } = fight();
    const charge = { id: s.nextId++, type: 'grenade', floor: 4, x: a.x, remaining: 2,
      owner: m.id, armed: false, sniffT: 0, motion: { fromX: m.x, elapsed: 0.3, duration: 0.65 } };
    s.invasion.explosives.push(charge);
    mutate(charge);
    assert.throws(() => sim.deserialize(sim.serialize(s)), /Invalid or incompatible save file/);
  }
});

test('grenades render at the throwing hand, along an arc and on the floor; bombs lower into place', () => {
  require('../js/locale.js');
  require('../js/render.js');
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
    for (const [type, duration, color, width, height] of [
      ['grenade', 0.65, '#526b3e', 6, 5], ['bomb', 0.6, '#313440', 8, 7],
    ]) {
      const { s, m } = fight();
      const charge = { id: s.nextId++, type, floor: 4, x: 200, remaining: 2,
        owner: m.id, armed: false, sniffT: 0, motion: { fromX: 140, elapsed: 0, duration } };
      s.invasion.explosives.push(charge);
      const renderer = globalThis.KOE.render.create({ width: 800, height: 600, getContext: () => context() });
      const samples = [];
      for (const elapsed of [0, duration / 2, duration]) {
        charge.motion.elapsed = elapsed;
        const before = sim.serialize(s);
        rectangles.length = 0;
        renderer.draw(s, 0, 0);
        assert.equal(sim.serialize(s), before);
        const sprite = rectangles.find((r) => r.color === color && r.width === width && r.height === height);
        assert.ok(sprite, type + ' must be visible before detonation');
        samples.push(sprite);
      }
      assert.equal(samples[0].x + width / 2, 140);
      assert.equal(samples[1].x + width / 2, 170);
      assert.equal(samples[2].x + width / 2, 200);
      if (type === 'grenade') assert.ok(samples[1].y < samples[0].y, 'visible upward arc');
      else assert.ok(samples[0].y < samples[1].y && samples[1].y < samples[2].y, 'visible lowering motion');
      assert.equal(samples[2].y, renderer.feetY(4) - height);
    }
  } finally { globalThis.document = previous; }
});

test('explosion fire uses a 3% roll and stays small until extinguished', () => {
  for (const [seed, expected] of [[366654, true], [273912, false]]) {
    const { s, p } = fight();
    for (const a of s.invasion.aliens) Object.assign(a, { floor: 8, x: 300 });
    for (const m of p.members) Object.assign(m, { floor: 8, x: 300 });
    s.seed = seed;
    s.invasion.explosives.push({ id: s.nextId++, type: 'grenade', floor: 4, x: 200,
      remaining: 0, owner: p.members[0].id, armed: false, sniffT: 0 });
    sim.step(s, 0, opts);
    const fire = s.incidents.find((inc) => inc.type === 'fire' && inc.source === 'explosion');
    assert.equal(!!fire, expected);
    if (!fire) continue;
    assert.equal(sim.fireRadius(fire), 4);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    advance(s, T.fireSpreadSeconds + 1);
    assert.equal(fire.intensity, 1);
    assert.equal(s.incidents.filter((inc) => inc.type === 'fire').length, 1);
    s.upgrades.fireSystems = true;
    assert.equal(sim.useFireSystems(s).ok, true);
    assert.equal(s.incidents.includes(fire), false);
  }
});

test('dynamite requires contact and a valid fuse, survives saves, counts down and explodes on schedule', () => {
  const { s, p, m, a } = fight();
  s.upgrades.patrolDynamite = true;
  for (const fuse of [2, 121, 3.5, '3', NaN]) {
    const stamina = m.stamina;
    assert.equal(sim.patrolCommand(s, m.id, { type: 'dynamite', target: a.id, fuse }).ok, false);
    assert.equal(m.stamina, stamina);
  }
  assert.equal(sim.patrolCommand(s, m.id, { type: 'dynamite', target: a.id, fuse: 4 }).ok, true);
  advance(s, 0.05);
  assert.equal(a.dynamite, undefined, 'must approach within 14 pixels');
  advance(s, 1);
  assert.ok(a.dynamite);
  const remaining = a.dynamite.remaining;
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, remaining - 0.1);
  advance(loaded, remaining - 0.1);
  assert.notEqual(a.state, 'dead');
  assert.ok(p.members.every((member) => member.coverEarsT > 0));
  assert.match(p.members[0].say, /1/);
  advance(s, 0.2);
  advance(loaded, 0.2);
  assert.equal(a.state, 'dead');
  assert.equal(a.dynamite, undefined);
  assert.equal(s.achievements.unlocked['alienKill:dynamite'], true);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

test('an artificial poo mine attracts an active alien and detonates only after sniffing', () => {
  const { s, p, m, a } = fight();
  s.upgrades.patrolPooMine = true;
  Object.assign(a, { state: 'active', floor: 4, x: m.x + 45, mode: 'wander', hp: 25 });
  assert.equal(sim.patrolCommand(s, m.id, { type: 'mine', floor: m.floor, x: m.x }).ok, true);
  advance(s, 1);
  assert.equal(a.state, 'active');
  assert.ok(a.x < m.x + 45);
  advance(s, 5);
  assert.equal(a.state, 'dead');
  assert.equal(s.achievements.unlocked['alienKill:mine'], true);
  assert.equal(s.invasion.explosives.length, 0);
  assert.equal(p.members[0].say, 'tepe chuje');
});

test('a Patrol member travels to a chosen mine location and can save on the way', () => {
  const { s, m } = fight();
  s.upgrades.patrolPooMine = true;
  m.stairsOnly = true;
  assert.equal(sim.patrolCommand(s, m.id, { type: 'mine', floor: 5, x: 260 }).ok, true);
  assert.equal(s.invasion.explosives.length, 0);
  advance(s, 0.1);
  const restored = sim.deserialize(sim.serialize(s));
  advance(s, 30);
  advance(restored, 30);
  assert.equal(s.invasion.explosives.length, 1);
  assert.equal(s.invasion.explosives[0].x, 260);
  assert.equal(s.invasion.explosives[0].floor, 5);
  assert.equal(sim.serialize(restored), sim.serialize(s));
  assert.equal(sim.patrolCommand(s, m.id, { type: 'mine', floor: -99, x: 50 }).ok, false);
});

test('a mine planting order can be replaced before arrival', () => {
  const { s, m } = fight();
  s.upgrades.patrolPooMine = true;
  assert.equal(sim.patrolCommand(s, m.id, { type: 'mine', floor: 4, x: 260 }).ok, true);
  assert.equal(sim.patrolCommand(s, m.id, { type: 'move', floor: 4, x: 100 }).ok, true);
  advance(s, 4);
  assert.equal(s.invasion.explosives.length, 0);
  assert.equal(m.cooldowns.mine, 0);
});

test('Patrol ranks cap at nine and preserve XP and increased HP and stamina across deployments', () => {
  const { s, m, a } = fight();
  s.upgrades.patrolBomb = true;
  s.patrolXp.captain = m.xp = 245;
  m.level = 8;
  m.maxHp = m.maxStamina = m.hp = m.stamina = 340;
  Object.assign(a, { x: m.x + 10, hp: 25 });
  assert.equal(sim.patrolCommand(s, m.id, { type: 'bomb', target: a.id }).ok, true);
  advance(s, 7);
  assert.equal(m.level, 9);
  assert.equal(m.xp, 250);
  assert.equal(m.maxHp, 360);
  assert.equal(m.maxStamina, 360);
  assert.equal(s.patrolXp.captain, 250);
  const loaded = sim.deserialize(sim.serialize(s));
  loaded.invasion.patrol = null;
  assert.equal(sim.callStarPatrol(loaded, loaded.crew[0].id).ok, true);
  const returning = loaded.invasion.patrol.members[0];
  assert.equal(returning.level, 9);
  assert.equal(returning.maxHp, 360);
  assert.equal(returning.maxStamina, 360);
});

test('new alien save data validates timers, types, training and variable-size waves', () => {
  const { s } = fight();
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (const change of [
    (v) => { v.invasion.aliens[0].curiosity.kind = 'cash'; },
    (v) => { v.invasion.aliens[0].curiosity.index = -1; },
    (v) => { v.invasion.aliens[0].hp = 51; },
    (v) => { v.invasion.patrol.members[0].level = 10; },
    (v) => { v.invasion.patrol.members[0].cooldowns.mine = -1; },
    (v) => { v.curiousWaveMilestone = -1; },
  ]) {
    const invalid = JSON.parse(sim.serialize(s));
    change(invalid);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid/);
  }
});
