const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };
const advance = (s, n) => sim.advance(s, n, quiet);

function encounter() {
  const s = sim.createState(1);
  s.day = 2;
  sim.superEvent(s, 'golden');
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: C.STAFF_HIDEOUT_FLOOR, x: C.STAFF_HIDEOUT_X, goal: null }));
  return s;
}

test('Grumpol arrives from shift two on a successful SUPER roll', () => {
  const early = sim.createState(1);
  sim.superEvent(early, 'golden');
  assert.ok(!early.invasion);
  const s = encounter();
  assert.equal(s.invasion.shipKind, 'grumpolRocket');
  assert.equal(s.invasion.aliens[0].hp, 200);
  assert.equal(s.achievements.unlocked['alien:grumpol'], true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  s.minutes = C.TUNING.invasionStartSeconds * C.TUNING.gameMinutesPerSecond;
  sim.step(s, 0, { noPeople: true });
  assert.ok(s.invasion.aliens.some((a) => a.type === 'curvinox'));
  assert.equal(s.grumpolBeforeInvasion, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('filling the SUPER meter can bring Grumpol without spawning duplicates', () => {
  const s = sim.createState(17);
  s.day = 2;
  s.upgrades.superCharger = true;
  s.superBar = 99.99;
  sim.step(s, 0.01, quiet);
  assert.equal(s.superBar, 0);
  assert.equal(s.invasion.aliens.filter((a) => a.type === 'grumpol').length, 1);
  sim.superEvent(s, 'golden');
  assert.equal(s.invasion.aliens.filter((a) => a.type === 'grumpol').length, 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Grumpol eats, uses shared toilets and leaves money', () => {
  const s = encounter();
  const a = s.invasion.aliens[0], phases = new Set();
  const money = s.money;
  for (let i = 0; i < 1600 && a.state === 'active'; i++) {
    advance(s, 0.25);
    if (!phases.has(a.grumpol.phase)) {
      phases.add(a.grumpol.phase);
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)), a.grumpol.phase);
    }
  }
  assert.deepEqual([...phases], ['canteen', 'eating', 'toilet', 'using', 'return', 'pickup']);
  assert.equal(a.state, 'departed');
  assert.equal(s.money, money + 20);
});

test('Poo-tion makes Grumpol burst and leave money while returning', () => {
  let s = encounter();
  s.money = 100000;
  s.upgrades.shower10 = true;
  s.showers.push({ floor: 10, dirt: {} });
  assert.equal(sim.buyUpgrade(s, 'canteenConnection').ok, true);
  assert.equal(sim.buyUpgrade(s, 'pooPotion').ok, true);
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: C.CANTEEN.floor, x: 318, goal: null, task: null });
  const a = s.invasion.aliens[0];
  s.invasion.phase = 'roam';
  Object.assign(a, { mode: 'wander', dropT: 0, floor: C.CANTEEN.floor, x: 318 });
  a.grumpol.phase = 'eating';
  a.grumpol.t = 10;
  a.canteenSeat = { order: s.nextId++, seat: 318, side: 'right' };
  const action = sim.crewActions(s, manager.id, a.floor, a.x)
    .find((item) => item.intent?.type === 'pooPotion' && item.intent.id === a.id);
  assert.ok(action);
  assert.equal(sim.performAction(s, manager.id, action), true);
  s = sim.deserialize(sim.serialize(s));
  const money = s.money;
  advance(s, 0.1);
  assert.equal(s.invasion.aliens[0].grumpol.phase, 'return');
  assert.ok(s.events.some((event) => event.kind === 'alienExplosion' && event.poo));
  assert.equal(s.money, money + 20);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('attacks provoke Grumpol to shoot the attacker and depart when they go down', () => {
  const s = encounter();
  s.money = 10000;
  s.upgrades.starPatrol = true;
  const manager = s.crew[0];
  Object.assign(manager, { state: 'idle', floor: 0, x: 60 });
  assert.equal(sim.callStarPatrol(s, manager.id).ok, true);
  const patrol = s.invasion.patrol;
  patrol.phase = 'hunt';
  const m = patrol.members[0], a = s.invasion.aliens[0];
  Object.assign(m, { floor: 5, x: 220 });
  Object.assign(a, { mode: 'wander', dropT: 0, floor: 5, x: 240 });
  assert.equal(sim.patrolCommand(s, m.id, { type: 'autoAttack', enabled: true }).ok, true);
  advance(s, 1);
  assert.equal(a.hp, 200);
  assert.equal(a.grumpol.angry, false);
  assert.equal(sim.patrolCommand(s, m.id, { type: 'shoot', target: a.id }).ok, true);
  advance(s, 0.1);
  assert.equal(a.grumpol.angry, true);
  assert.equal(a.grumpol.target, m.id);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  m.hp = 0;
  advance(s, 0.1);
  assert.equal(a.grumpol.phase, 'return');
  assert.equal(a.say, 'Whaaa bitch');
});

test('Grumpol lasers hit for seven damage about 30 percent of the time', () => {
  const s = encounter();
  s.money = 10000;
  s.upgrades.starPatrol = true;
  Object.assign(s.crew[0], { state: 'idle', floor: 0, x: 60 });
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  const patrol = s.invasion.patrol;
  patrol.phase = 'hunt';
  const m = patrol.members[0], a = s.invasion.aliens[0];
  Object.assign(m, { floor: 5, x: 220 });
  Object.assign(a, { mode: 'wander', dropT: 0, floor: 5, x: 240 });
  Object.assign(a.grumpol, { angry: true, target: m.id });
  let hits = 0;
  for (let i = 0; i < 1000; i++) {
    m.hp = m.maxHp;
    a.grumpol.shotT = 0;
    sim.step(s, 0, quiet);
    if (m.hp < m.maxHp) {
      assert.equal(m.hp, m.maxHp - 7);
      hits++;
    }
  }
  assert.ok(hits > 250 && hits < 350, `observed ${hits} hits`);
});
