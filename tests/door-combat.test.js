const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
require('../js/render.js');
const { sim, config: C, render } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };
const reload = (s) => sim.deserialize(sim.serialize(s));

function setup() {
  const s = sim.createState(44);
  s.day = 2;
  s.money = 100000;
  s.upgrades.starPatrol = true;
  s.minutes = C.TUNING.invasionStartSeconds * C.TUNING.gameMinutesPerSecond;
  sim.step(s, 0, { noPeople: true });
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  const p = s.invasion.patrol;
  p.phase = 'hunt';
  p.members.forEach((m, i) => Object.assign(m, { floor: 4, x: 54 + i * 20 }));
  s.invasion.aliens.forEach((a) => Object.assign(a, { floor: 8, x: 200, mode: 'wander', dropT: 0 }));
  return { s, p, m: p.members[0] };
}

function cover(s, a, kind = 'door', x = 54) {
  a.floor = 4;
  a.x = x;
  assert.equal(sim.buyDoorCombat(s, a.id).ok, true);
  assert.equal(sim.orderDoorCover(s, a.id, { kind, floor: 4, x }).ok, true);
  sim.step(s, 0.01, quiet);
  assert.equal(a.doorCover?.kind, kind);
}

test('Door Combat is individual, costs exactly $1000 and survives old and current saves', () => {
  const { s, m, p } = setup();
  assert.equal(sim.orderDoorCover(s, m.id, { kind: 'door', floor: 4, x: 54 }).ok, false);
  const before = s.money;
  cover(s, m);
  assert.equal(s.money, before - 1000);
  assert.equal(sim.buyDoorCombat(s, m.id).ok, false);
  assert.equal(sim.orderDoorCover(s, p.members[1].id, { kind: 'door', floor: 4, x: 300 }).ok, false);
  const loaded = reload(s);
  assert.deepEqual(loaded.invasion.patrol.members[0].doorCover, m.doorCover);
  assert.equal(loaded.doorCombatTraining.captain, true);
  const legacy = sim.createState(30);
  delete legacy.doorCombatTraining;
  assert.deepEqual(reload(legacy).doorCombatTraining, { captain: false, slim: false, fat: false, vale: false });
});

test('automatic cover chooses the nearest available room and reserves it for the traveller', () => {
  const { s, p } = setup();
  const [first, second] = p.members;
  Object.assign(first, { floor: 4, x: 80 });
  Object.assign(second, { floor: 4, x: 80 });
  assert.equal(sim.buyDoorCombat(s, first.id).ok, true);
  assert.equal(sim.buyDoorCombat(s, second.id).ok, true);
  assert.equal(sim.orderNearestDoorCover(s, first.id).ok, true);
  assert.equal(first.coverOrder.x, 78);
  assert.equal(sim.orderNearestDoorCover(s, second.id).ok, true);
  assert.notDeepEqual(second.coverOrder, first.coverOrder);
  assert.doesNotThrow(() => reload(s));
});

test('cover travel saves, loses blocked destinations safely, and a new move leaves cover', () => {
  const { s, m } = setup();
  assert.equal(sim.buyDoorCombat(s, m.id).ok, true);
  assert.equal(sim.orderDoorCover(s, m.id, { kind: 'door', floor: 4, x: 300 }).ok, true);
  sim.step(s, 0.1, quiet);
  assert.ok(m.coverOrder);
  assert.ok(reload(s).invasion.patrol.members[0].coverOrder);
  sim.startFire(s, 'explosion', 4, 300);
  sim.step(s, 0.1, quiet);
  assert.equal(m.coverOrder, undefined);
  s.incidents = s.incidents.filter((inc) => inc.type !== 'fire');
  assert.equal(sim.orderDoorCover(s, m.id, { kind: 'door', floor: 4, x: m.x === 54 ? 54 : 300 }).ok, true);
  m.x = m.coverOrder.x;
  sim.step(s, 0.01, quiet);
  assert.ok(m.doorCover);
  assert.equal(sim.patrolCommand(s, m.id, { type: 'move', floor: 4, x: 200 }).ok, true);
  sim.step(s, 0.05, quiet);
  assert.equal(m.doorCover, undefined);
  assert.equal(sim.exitDoorCover(s, m.id).ok, false);
});

test('cover travel can cross floors without cancelling at the stairs', () => {
  const { s, m } = setup();
  Object.assign(m, { floor: 3, x: 8, stairsOnly: true });
  assert.equal(sim.buyDoorCombat(s, m.id).ok, true);
  assert.equal(sim.orderDoorCover(s, m.id, { kind: 'door', floor: 4, x: 54 }).ok, true);
  sim.advance(s, 0.5, quiet);
  const loaded = reload(s);
  sim.advance(loaded, 10, quiet);
  assert.equal(loaded.invasion.patrol.members[0].doorCover?.x, 54);
  assert.equal(loaded.invasion.patrol.members[0].floor, 4);
});

test('WC capacity includes covered members and full rooms reject new orders without charging', () => {
  const { s, p } = setup();
  for (const m of p.members) cover(s, m, 'wc', 354);
  assert.equal(sim.toiletOccupancy(s, 4), C.WC.capacity);
  assert.ok(p.members.every((m) => m.doorCover));
  assert.doesNotThrow(() => reload(s));
  s.valeUnlocked = true;
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  assert.equal(sim.buyDoorCombat(s, s.vale.id).ok, true);
  const money = s.money;
  assert.equal(sim.orderDoorCover(s, s.vale.id, { kind: 'wc', floor: 4, x: 354 }).ok, false);
  assert.equal(s.money, money);
  assert.equal(s.vale.coverOrder, undefined);
  assert.equal(sim.exitDoorCover(s, p.members[0].id).ok, true);
  assert.equal(sim.toiletOccupancy(s, 4), 2);
  assert.equal(sim.orderDoorCover(s, p.members[0].id, { kind: 'wc', floor: 4, x: 354 }).ok, true);
});

test('Marcus remains stationary and uses his handgun in cover even with rocket selected', () => {
  const { s } = setup();
  s.valeUnlocked = true;
  s.slimeyTriggered = true;
  s.slimeyLastDay = 0;
  s.upgrades.valeRocket = true;
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  const m = s.vale;
  m.weapon = 'rocket';
  cover(s, m);
  const enemy = s.invasion.aliens[0];
  Object.assign(enemy, { floor: 4, x: 75, tf: 4, tx: 75 });
  delete enemy.lift;
  const hp = enemy.hp;
  sim.advance(s, 1, quiet);
  assert.equal(m.x, 54);
  assert.equal(m.rockets.length, 0);
  assert.ok(enemy.hp < hp);
  assert.ok(m.doorCover);
  assert.doesNotThrow(() => reload(s));
  assert.equal(sim.exitDoorCover(s, m.id).ok, true);
});

test('delayed shotgun hits cannot damage an actor who reached cover', () => {
  const { s, m } = setup();
  cover(s, m);
  const hp = m.hp;
  s.bastardShots.push({ floor: 4, ox: 150, x: 54, target: m.id, name: 'Test shooter', remaining: 0.01, hit: true });
  sim.step(s, 0.05, quiet);
  assert.equal(m.hp, hp);
  assert.equal(s.bastardShots.length, 0);
  assert.ok(m.doorCover);
});

test('grenade return is rolled once per occupant and saved before and after either outcome', () => {
  const { s, m } = setup();
  cover(s, m);
  s.valeGrenades.push({ floor: 4, x: 54, fromX: 200, remaining: 2.4 });
  const initial = sim.serialize(s);
  const outcomes = new Map();
  for (let seed = 1; seed <= 100 && outcomes.size < 2; seed++) {
    const current = sim.deserialize(initial);
    current.seed = seed;
    sim.step(current, 0.01, quiet);
    const grenade = current.valeGrenades[0];
    outcomes.set(!!grenade.roomReturned, current);
  }
  assert.equal(outcomes.size, 2);
  for (const [returned, current] of outcomes) {
    const grenade = current.valeGrenades[0];
    assert.deepEqual(grenade.roomRolls, [m.id]);
    assert.equal(grenade.x, returned ? 200 : 54);
    const saved = reload(current);
    sim.advance(saved, 0.3, quiet);
    assert.deepEqual(saved.valeGrenades[0].roomRolls, [m.id]);
    assert.equal(!!saved.valeGrenades[0].roomReturned, returned);
    sim.advance(saved, 2.1, quiet);
    const occupant = saved.invasion.patrol.members[0];
    assert.equal(!!occupant.doorCover, returned);
    if (!returned) {
      assert.ok(occupant.hp < m.hp);
      assert.ok(occupant.doorKoT > 0);
      assert.notEqual(occupant.x, 54);
      assert.doesNotThrow(() => reload(saved));
      sim.advance(saved, 3.1, quiet);
      assert.equal(occupant.doorKoT, undefined);
    }
  }
});

test('goo ejects every WC occupant, keeps collateral damage and resumes after knockout', () => {
  const { s, p } = setup();
  p.members.forEach((m) => cover(s, m, 'wc', 354));
  const worker = s.crew[0];
  Object.assign(worker, { state: 'idle', floor: 4, x: 360, hp: 100 });
  s.slimeyGrenades.push({ id: s.nextId++, floor: 4, x: 354, remaining: 0.01 });
  sim.step(s, 0.05, quiet);
  assert.equal(sim.toiletOccupancy(s, 4), 0);
  assert.ok(p.members.every((m) => !m.doorCover && m.doorKoT === 3 && m.hp < m.maxHp && m.slimeyGoo));
  assert.ok(worker.hp < 100);
  const saved = reload(s);
  sim.advance(saved, 3.1, quiet);
  assert.ok(saved.invasion.patrol.members.every((m) => !m.doorKoT));
});

test('enemy cover blocks Marcus bullets but a WC blast ejects and soils the enemy', () => {
  const { s } = setup();
  const enemy = s.invasion.aliens[0];
  Object.assign(enemy, { floor: 4, x: 354, doorCover: { kind: 'wc', floor: 4, x: 354, t: 0 } });
  delete enemy.lift;
  const hp = enemy.hp;
  s.valeShots.push({ floor: 4, x: 354, ox: 200, target: enemy.id, remaining: 0.01, hit: true, yOff: 7 });
  sim.step(s, 0.05, quiet);
  assert.equal(enemy.hp, hp);
  assert.ok(enemy.doorCover);
  s.slimeyGrenades.push({ id: s.nextId++, floor: 4, x: 354, remaining: 0.01 });
  sim.step(s, 0.05, quiet);
  assert.equal(enemy.doorCover, undefined);
  assert.equal(enemy.doorKoT, 3);
  assert.equal(enemy.stains.poo, true);
  assert.doesNotThrow(() => reload(s));
});

test('enemy grenade returns use the rare chance and never reroll after saving', () => {
  const { s } = setup();
  const enemy = s.invasion.aliens[0];
  Object.assign(enemy, { floor: 4, x: 354, doorCover: { kind: 'wc', floor: 4, x: 354, t: 0 } });
  delete enemy.lift;
  s.valeGrenades.push({ floor: 4, x: 354, fromX: 200, remaining: 2.4 });
  const initial = sim.serialize(s);
  const outcomes = new Map();
  for (let seed = 1; seed < 300 && outcomes.size < 2; seed++) {
    const current = sim.deserialize(initial);
    current.seed = seed;
    sim.step(current, 0.01, quiet);
    outcomes.set(!!current.valeGrenades[0].roomReturned, current);
  }
  assert.equal(outcomes.size, 2, 'both enemy return outcomes must be reachable');
  for (const [returned, current] of outcomes) {
    assert.deepEqual(current.valeGrenades[0].roomRolls, [enemy.id]);
    const saved = reload(current);
    sim.advance(saved, 0.3, quiet);
    assert.equal(!!saved.valeGrenades[0].roomReturned, returned);
    assert.deepEqual(saved.valeGrenades[0].roomRolls, [enemy.id]);
  }
});

test('a room blast can down a covered Voss boss but never skips his finishing action', () => {
  const s = sim.createState(733);
  s.day = 33;
  s.minutes = C.BASTARD_WAVE.arrivalMinute;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  sim.step(s, 0, { noPeople: true });
  const bastards = s.incidents.filter((inc) => inc.type === 'bastard');
  const boss = bastards.at(-1);
  s.bastardWave.phase = 'active';
  bastards.forEach((b) => Object.assign(b.bastard, { phase: 'floorWait', waitT: 60 }));
  Object.assign(boss, { floor: 4, x: 54, hp: 20, doorCover: { kind: 'door', floor: 4, x: 54, t: 0 } });
  boss.bastard.phase = 'roam';
  assert.doesNotThrow(() => reload(s));
  s.valeExplosives.push({ id: s.nextId++, type: 'bomb', floor: 4, x: 54, remaining: 0.01, armed: false, sniffT: 0 });
  sim.step(s, 0.05, quiet);
  assert.equal(boss.hp, 0);
  assert.equal(boss.doorCover, undefined);
  assert.ok(boss.bastard.downT > 0);
  assert.ok(s.incidents.includes(boss));
  assert.notEqual(s.bastardWave.phase, 'complete');
  assert.doesNotThrow(() => reload(s));
});

test('hostile in-flight grenades return from cover or eject the occupant with normal damage', () => {
  const { s, m } = setup();
  cover(s, m);
  s.day = 13;
  s.minutes = C.BASTARD_WAVE.arrivalMinute;
  sim.step(s, 0, { noPeople: true });
  s.bastardWave.phase = 'active';
  s.incidents.filter((inc) => inc.type === 'bastard').forEach((b) =>
    Object.assign(b.bastard, { phase: 'floorWait', waitT: 60 }));
  const total = C.BASTARD_WAVE.grenadeFuseSeconds;
  s.bastardWave.shells.push({ kind: 'grenade', floor: 4, ox: 200, x: 54,
    total, remaining: total - 0.6, soiled: false });
  const initial = sim.serialize(s);
  const outcomes = new Map();
  for (let seed = 1; seed < 100 && outcomes.size < 2; seed++) {
    const current = sim.deserialize(initial);
    current.seed = seed;
    sim.step(current, 0.01, quiet);
    outcomes.set(!!current.bastardWave.shells[0].roomReturned, current);
  }
  assert.equal(outcomes.size, 2);
  for (const [returned, current] of outcomes) {
    const saved = reload(current);
    assert.equal(saved.bastardWave.shells[0].x, returned ? 200 : 54);
    sim.advance(saved, total, quiet);
    const occupant = saved.invasion.patrol.members[0];
    assert.equal(!!occupant.doorCover, returned);
    if (!returned) assert.ok(occupant.hp < m.hp && occupant.doorKoT > 0);
    assert.doesNotThrow(() => reload(saved));
  }
});

test('enemy cover expires safely and does not interrupt scripted meals', () => {
  const { s } = setup();
  s.doorCombatTraining.captain = true;
  const enemy = s.invasion.aliens[0];
  Object.assign(enemy, { floor: 4, x: 54, tf: 4, tx: 54, doorCover: { kind: 'door', floor: 4, x: 54, t: 11.99 } });
  delete enemy.lift;
  sim.step(s, 0.05, quiet);
  assert.equal(enemy.doorCover, undefined);
  const scripted = s.invasion.aliens[1];
  Object.assign(scripted, { floor: 4, x: 54, doorCover: { kind: 'door', floor: 4, x: 54, t: 0 },
    alienMeal: { phase: 'eating', nextDue: 100, timer: 10, x: 320 } });
  delete scripted.lift;
  sim.step(s, 0.05, quiet);
  assert.equal(scripted.doorCover, undefined);
});

test('eligible enemies sometimes choose nearby cover after training is enabled', () => {
  const { s } = setup();
  s.doorCombatTraining.captain = true;
  const enemy = s.invasion.aliens[0];
  Object.assign(enemy, { floor: 4, x: 54, tf: 4, tx: 54 });
  delete enemy.lift;
  const snapshot = sim.serialize(s);
  let covered;
  let unhidden;
  for (let seed = 1; seed < 300 && (!covered || !unhidden); seed++) {
    const current = sim.deserialize(snapshot);
    current.seed = seed;
    sim.step(current, 1, quiet);
    const actor = current.invasion.aliens[0];
    if (actor.doorCover) covered = current;
    else unhidden = current;
  }
  assert.ok(covered && unhidden);
  assert.doesNotThrow(() => reload(covered));
  assert.equal(covered.invasion.aliens[0].doorCover.x, 54);
});

test('malformed room state and duplicate grenade-return histories are rejected', () => {
  const { s, m } = setup();
  cover(s, m);
  for (const edit of [
    (current) => { current.invasion.patrol.members[0].doorCover.x = 999; },
    (current) => { current.invasion.patrol.members[0].doorCover.t = -1; },
    (current) => { current.doorCombatTraining.captain = false; },
    (current) => { current.invasion.patrol.members[0].doorKoT = 2; },
    (current) => { current.valeGrenades.push({ floor: 4, x: 54, fromX: 100, remaining: 2, roomRolls: [m.id, m.id] }); },
  ]) {
    const current = JSON.parse(sim.serialize(s));
    edit(current);
    assert.throws(() => sim.deserialize(JSON.stringify(current)), /Invalid/);
  }
});

test('crouched Patrol and Marcus bodies fit entirely inside normal doors and shared WCs', () => {
  const rectangles = [];
  const context = () => new Proxy({
    fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: context }) };
  try {
    const renderer = render.create({ width: 800, height: 600, getContext: context });
    const { s, p } = setup();
    s.crew = [];
    s.invasion.aliens = [];
    s.vale = { id: s.nextId++, floor: 4, x: 54, hp: 200, maxHp: 200, phase: 'active',
      rockets: [], doorCover: { kind: 'door', floor: 4, x: 54, t: 0 } };
    for (const kind of ['door', 'wc']) {
      const x = kind === 'door' ? 54 : 354;
      s.vale = null;
      p.members.forEach((m) => {
        Object.assign(m, { floor: 4, x, doorCover: { kind, floor: 4, x, t: 0 } });
      });
      for (const m of p.members) {
        const others = p.members;
        if (kind === 'door') p.members = [m];
        rectangles.length = 0;
        renderer.draw(s, 1, 0);
        const y = renderer.feetY(4);
        const bodies = rectangles.filter((r) => ['#f4f4f8', '#4f8f3a', '#d9a07a'].includes(r.color) &&
          Math.abs(r.x - x) < 10 && r.y >= y - 16 && r.y <= y);
        assert.ok(bodies.length);
        const half = kind === 'door' ? 4 : 7;
        assert.ok(bodies.every((r) => r.x >= x - half && r.x + r.width <= x + half &&
          r.y >= y - 15 && r.y + r.height <= y), `${m.rank} clips the ${kind}`);
        p.members = others;
      }
    }
    s.invasion.patrol = null;
    s.vale = { id: s.nextId++, floor: 4, x: 54, hp: 200, maxHp: 200, phase: 'active',
      rockets: [], doorCover: { kind: 'door', floor: 4, x: 54, t: 0 } };
    rectangles.length = 0;
    renderer.draw(s, 1, 0);
    const body = rectangles.find((r) => r.color === '#245475');
    assert.ok(body && body.x >= 50 && body.x + body.width <= 58);
  } finally { globalThis.document = previous; }
});
