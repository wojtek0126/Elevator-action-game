const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function setup() {
  const s = sim.createState(199);
  s.money = 10000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  const worker = s.crew[0];
  const other = s.crew[1];
  const shaft = sim.doorX(config.ELEVATORS.findIndex((e) => e.service));
  Object.assign(worker, { state: 'idle', floor: config.FLOORS - 1, x: shaft });
  Object.assign(other, { state: 'idle', floor: config.FLOORS - 1, x: shaft });
  const corpse = sim.addIncident(s, 'corpse', config.MIN_FLOOR, shaft,
    { victim: 'Porkhead', crewVictim: null, sceneVictim: true, timer: null, shaftDropper: worker.id });
  return { s, worker, other, corpse };
}

test('trained dropper can launch once, follow the flight through a save, and earn joy and cash', () => {
  let { s, worker, other, corpse } = setup();
  const action = () => sim.crewActions(s, worker.id, corpse.floor, corpse.x).find((a) => a.intent?.type === 'dumpAPoo');
  assert.equal(action(), undefined);
  const money = s.money;
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  assert.equal(s.money, money - 150 + 200);
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', other.id).ok);
  assert.equal(sim.crewActions(s, other.id, corpse.floor, corpse.x).some((a) => a.intent?.type === 'dumpAPoo'), false);
  assert.ok(sim.performAction(s, worker.id, action()));
  advance(s, 0.1);
  assert.ok(corpse.dumpFlight);
  assert.ok(worker.dumpSitT > 0);
  assert.ok(s.events.some((event) => event.dumpFocus === corpse.id));
  assert.equal(sim.callService(s, 'coroner').ok, false);
  s = sim.deserialize(sim.serialize(s));
  worker = s.crew.find((c) => c.id === worker.id);
  corpse = s.incidents.find((inc) => inc.id === corpse.id);
  const beforeJoy = s.joyTotal;
  const beforeMoney = s.money;
  advance(s, 4);
  assert.equal(s.joyTotal, beforeJoy + 1000);
  assert.equal(s.money, beforeMoney + 300);
  assert.equal(s.achievements.unlocked['event:dumpAPoo'], true);
  assert.equal(corpse.dumpDone, true);
  assert.ok(s.events.some((event) => event.dumpLanded === corpse.id));
  assert.equal(action(), undefined);
  assert.equal(sim.performAction(s, worker.id, { intent: { type: 'dumpAPoo', id: corpse.id } }), false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.ok(sim.callService(s, 'coroner').ok);
});

test('a moving corpse cancels the falling load without joy or an achievement', () => {
  const { s, worker, corpse } = setup();
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  const action = sim.crewActions(s, worker.id, corpse.floor, corpse.x).find((a) => a.intent?.type === 'dumpAPoo');
  assert.ok(sim.performAction(s, worker.id, action));
  advance(s, 0.1);
  const joy = s.joyTotal;
  corpse.x += 20;
  advance(s, 0.1);
  assert.equal(corpse.dumpFlight, undefined);
  assert.equal(corpse.dumpDone, undefined);
  assert.equal(s.joyTotal, joy);
  assert.equal(s.achievements.unlocked['event:dumpAPoo'], undefined);
});

test('multitasking can queue the action without sending survival-trained staff to B2', () => {
  const { s, worker, corpse } = setup();
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  assert.ok(sim.buyUpgrade(s, 'survivalInstinct', worker.id).ok);
  assert.ok(sim.buyUpgrade(s, 'multitasking1', worker.id).ok);
  const action = sim.crewActions(s, worker.id, corpse.floor, corpse.x).find((a) => a.intent?.type === 'dumpAPoo');
  assert.ok(sim.queueCrewAction(s, worker.id, action).ok);
  advance(s, 0.1);
  assert.ok(corpse.dumpFlight);
  assert.equal(worker.floor, config.FLOORS - 1);
});

test('the achievement pays only on the first successful impact', () => {
  const { s, worker, corpse } = setup();
  assert.ok(sim.buyUpgrade(s, 'dumpAPoo', worker.id).ok);
  const launch = (target) => {
    const action = sim.crewActions(s, worker.id, target.floor, target.x)
      .find((a) => a.intent?.type === 'dumpAPoo' && a.intent.id === target.id);
    assert.ok(sim.performAction(s, worker.id, action));
    advance(s, 4.2);
  };
  launch(corpse);
  const money = s.money;
  const joy = s.joyTotal;
  const second = sim.addIncident(s, 'corpse', config.MIN_FLOOR, corpse.x,
    { victim: 'Scorecarder', crewVictim: null, sceneVictim: true, timer: null, shaftDropper: worker.id });
  launch(second);
  assert.equal(s.money, money);
  assert.equal(s.joyTotal, joy + 1000);
});
