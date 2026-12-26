const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };
const advance = (s, seconds) => sim.advance(s, seconds, opts);

function encounter() {
  const s = sim.createState(2);
  s.day = 3;
  s.shp = 3000;
  s.holidayRollDay = 3;
  sim.step(s, 0, { noPeople: true });
  s.crew.forEach((c) => Object.assign(c, {
    state: 'hidden', floor: C.STAFF_HIDEOUT_FLOOR, x: C.STAFF_HIDEOUT_X, goal: null,
  }));
  return s;
}

test('a shift-3 wave brings an allied pair and records the spotting achievement', () => {
  const early = sim.createState(2);
  early.day = 2;
  early.shp = 3000;
  sim.step(early, 0, { noPeople: true });
  assert.ok(!early.invasion?.aliens.some((a) => a.type === 'peselosaurus'));
  const s = encounter();
  assert.equal(s.invasion.shipKind, 'peselRocket');
  assert.deepEqual(s.invasion.aliens.map((a) => [a.type, a.hp, a.pesel.female]), [
    ['peselosaurus', 120, false], ['peselosaurus', 120, true],
  ]);
  assert.equal(s.achievements.unlocked['alien:peselosaurus'], true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('both visitors overheat each server, dine, use the WC and depart, including after saves', () => {
  const s = encounter();
  const phases = s.invasion.aliens.map(() => new Set());
  const overheats = new Set();
  const money = s.money;
  for (let i = 0; i < 1800 && s.invasion.aliens.some((a) => a.state === 'active'); i++) {
    advance(s, 0.25);
    for (const inc of s.incidents) if (inc.type === 'overheat') overheats.add(inc.floor);
    // Simulate prompt repairs so overheating cannot turn into a building-wide fire.
    s.incidents = s.incidents.filter((inc) => inc.type !== 'overheat' && inc.type !== 'fire');
    s.invasion.aliens.forEach((a, index) => {
      if (!phases[index].has(a.pesel.phase)) {
        phases[index].add(a.pesel.phase);
        assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)), a.pesel.phase);
      }
    });
  }
  assert.deepEqual([...overheats].sort((a, b) => a - b),
    C.FLOOR_TYPES.flatMap((type, floor) => type === 'servers' ? [floor] : []));
  for (const seen of phases) assert.deepEqual([...seen],
    ['servers', 'canteen', 'eating', 'toilet', 'using', 'return', 'pickup']);
  assert.ok(s.invasion.aliens.every((a) => a.state === 'departed'));
  assert.ok(s.money >= money + 40);
  assert.equal(s.events.filter((event) => event.text === 'Peselosaurus left $20 for the tower!').length, 2);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('a toilet visit occupies and releases shared WC capacity', () => {
  const s = encounter();
  const [a, partner] = s.invasion.aliens;
  partner.state = 'arrested';
  const spot = sim.toiletLocations(s)[0];
  Object.assign(a, { mode: 'wander', dropT: 0, floor: spot.floor, x: spot.x });
  a.pesel.phase = 'toilet';
  a.pesel.toilet = 0;
  advance(s, 0.1);
  assert.equal(a.pesel.phase, 'using');
  assert.equal(sim.toiletOccupancy(s, spot.floor), 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  advance(s, 15.1);
  assert.equal(sim.toiletOccupancy(s, spot.floor), 0);
  assert.equal(a.pesel.phase, 'return');
});

test('Poo-tion sends both diners to a stained rocket and awards joy only once after arrival', () => {
  let s = encounter();
  s.money = 100000;
  s.upgrades.shower10 = true;
  s.showers.push({ floor: 10, dirt: {} });
  assert.equal(sim.buyUpgrade(s, 'canteenConnection').ok, true);
  assert.equal(sim.buyUpgrade(s, 'pooPotion').ok, true);
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: C.CANTEEN.floor, x: 318, goal: null, task: null });
  s.invasion.phase = 'roam';
  s.invasion.aliens.forEach((a, i) => {
    Object.assign(a, { mode: 'wander', dropT: 0, floor: C.CANTEEN.floor, x: 318 + i * 12 });
    a.pesel.phase = 'eating';
    a.pesel.t = 60;
    a.canteenSeat = { order: s.nextId++, seat: a.x, side: 'right' };
  });
  const [first, second] = s.invasion.aliens;
  const joy = s.joyTotal;
  const action = sim.crewActions(s, manager.id, first.floor, first.x)
    .find((item) => item.intent?.type === 'pooPotion' && item.intent.id === first.id);
  assert.ok(action);
  assert.equal(sim.performAction(s, manager.id, action), true);
  assert.equal(s.joyTotal, joy);
  assert.ok(s.invasion.aliens.every((a) => a.pesel.phase === 'return' && a.pesel.poo));
  s = sim.deserialize(sim.serialize(s));
  Object.assign(s.invasion.aliens[0], { floor: C.FLOORS - 1, x: 250 });
  advance(s, 0.1);
  assert.equal(s.joyTotal, joy + 2000);
  assert.equal(s.invasion.aliens[0].pesel.phase, 'pickup');
  s = sim.deserialize(sim.serialize(s));
  Object.assign(s.invasion.aliens[1], { floor: C.FLOORS - 1, x: 250 });
  advance(s, 5);
  assert.equal(s.joyTotal, joy + 2000);
  assert.ok(s.invasion.aliens.every((a) => a.state === 'departed' && a.pesel.poo));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Star Patrol does not automatically attack allies, but a manual kill adds SHP without joy', () => {
  const s = encounter();
  s.money = 10000;
  s.upgrades.starPatrol = true;
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 0, x: 60 });
  assert.equal(sim.callStarPatrol(s, manager.id).ok, true);
  const p = s.invasion.patrol;
  p.phase = 'hunt';
  const a = s.invasion.aliens[0];
  Object.assign(a, { mode: 'wander', dropT: 0, floor: 5, x: 240 });
  const m = p.members[0];
  Object.assign(m, { floor: 5, x: 220 });
  assert.equal(sim.patrolCommand(s, m.id, { type: 'autoAttack', enabled: true }).ok, true);
  advance(s, 1);
  assert.equal(a.hp, 120);
  assert.notEqual(m.order?.target, a.id);
  assert.equal(p.holdFire, false);
  a.hp = 5;
  assert.equal(sim.patrolCommand(s, m.id, { type: 'shoot', target: a.id }).ok, true);
  const joy = s.joyTotal, shp = s.shp;
  for (let i = 0; i < 100 && a.state !== 'dead'; i++) advance(s, 0.1);
  assert.equal(a.state, 'dead');
  assert.ok(s.shp >= shp + 500);
  assert.equal(s.joyTotal, joy);
  assert.equal(s.achievements.unlocked['alienDefeat:peselosaurus'], true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const survivor = s.invasion.aliens[1];
  Object.assign(survivor, { mode: 'wander', dropT: 0, floor: C.FLOORS - 1, x: 250 });
  survivor.pesel.phase = 'return';
  advance(s, 4.5);
  assert.equal(survivor.state, 'departed');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('automatic fire chooses hostile aliens over a closer allied visitor', () => {
  const s = encounter();
  const other = sim.createState(68);
  other.day = 3;
  other.shp = 3000;
  other.holidayRollDay = 3;
  sim.step(other, 0, { noPeople: true });
  const template = other.invasion.aliens.find((a) => a.type === 'scoorvol');
  for (let i = 0; i < 2; i++) {
    const hostile = structuredClone(template);
    Object.assign(hostile, { id: s.nextId++, floor: 5, x: 260 + i * 10, mode: 'wander', dropT: 0 });
    delete hostile.rapLeader;
    delete hostile.rapOffset;
    s.invasion.aliens.push(hostile);
  }
  s.money = 10000;
  s.upgrades.starPatrol = true;
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 0, x: 60 });
  assert.equal(sim.callStarPatrol(s, manager.id).ok, true);
  const patrol = s.invasion.patrol;
  patrol.phase = 'hunt';
  const ally = s.invasion.aliens[0];
  Object.assign(ally, { mode: 'wander', dropT: 0, floor: 5, x: 225 });
  const member = patrol.members[0];
  Object.assign(member, { floor: 5, x: 220 });
  assert.equal(sim.patrolCommand(s, member.id, { type: 'autoAttack', enabled: true }).ok, true);
  advance(s, 0.1);
  assert.equal(ally.hp, 120);
  assert.ok(s.invasion.aliens.some((a) => a.type === 'scoorvol' && a.id === member.order?.target));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});
