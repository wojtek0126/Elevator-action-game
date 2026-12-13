const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

function setup(role = 'manager') {
  const s = sim.createState(44);
  s.money = 100000;
  if (role === 'security') {
    s.day = 3;
    s.upgrades.cctv = true;
    s.upgrades.securityBooth = true;
  }
  const c = role === 'security' ? sim.hire(s, role).crew : s.crew.find((member) => member.role === role);
  for (const other of s.crew) if (other !== c) Object.assign(other, {
    state: 'hidden', floor: config.STAFF_HIDEOUT_FLOOR, x: config.STAFF_HIDEOUT_X,
  });
  Object.assign(c, { state: 'idle', floor: 4, x: 200, goal: null, task: null, patrol: false });
  return { s, c };
}
const train = (s, c, tier) => {
  for (let i = 1; i <= tier; i++) assert.equal(sim.buyUpgrade(s, 'multitasking' + i, c.id).ok, true);
};
const move = (s, c, x, floor = 4) => sim.queueCrewAction(s, c.id, { floor, x });

test('all five roles buy tiers independently, in order, and failures cost nothing', () => {
  const { s } = setup();
  s.day = 3;
  s.upgrades.cctv = true;
  s.upgrades.securityBooth = true;
  const guard = sim.hire(s, 'security').crew;
  const crew = s.crew.filter((c) => c !== guard).concat(guard);
  for (const c of crew) {
    const before = s.money;
    assert.equal(sim.buyUpgrade(s, 'multitasking2', c.id).ok, false);
    assert.equal(s.money, before);
    for (let i = 1; i <= 3; i++) {
      const price = sim.improvementPrice(s, config.UPGRADES['multitasking' + i].price);
      const reward = s.achievements.unlocked['upgrade:multitasking' + i] ? 0 :
        sim.ACHIEVEMENTS.find((a) => a.id === 'upgrade:multitasking' + i).reward;
      const balance = s.money;
      assert.equal(sim.buyUpgrade(s, 'multitasking' + i, c.id).ok, true);
      assert.equal(s.money, balance - price + reward);
      assert.equal(c.multitasking, i);
      assert.equal(c.multitaskingOn, true);
      const after = s.money;
      assert.equal(sim.buyUpgrade(s, 'multitasking' + i, c.id).ok, false);
      assert.equal(s.money, after);
    }
  }
  assert.deepEqual(new Set(crew.map((c) => c.role)), new Set(['manager', 'janitor', 'technician', 'medic', 'security']));
  const { s: poor, c } = setup();
  poor.money = 0;
  assert.equal(sim.buyUpgrade(poor, 'multitasking1', c.id).ok, false);
  assert.equal(poor.money, 0);
});

for (const tier of [1, 2, 3]) test(`tier ${tier} capacity counts the current order`, () => {
  const { s, c } = setup();
  assert.equal(move(s, c, 250).ok, false);
  train(s, c, tier);
  for (let i = 0; i < tier * 3; i++) assert.equal(move(s, c, 250 + i).ok, true);
  assert.equal(c.goalQueue.length, tier * 3 - 1);
  assert.match(move(s, c, 350).msg, /full/i);
});

test('FIFO moves finish before automatic looting, and replacement and toggle clear only pending orders', () => {
  const { s, c } = setup();
  train(s, c, 1);
  sim.buyUpgrade(s, 'lootLust', c.id);
  s.cashTips.push({ id: s.nextId++, floor: 4, x: 390, money: 20, age: 0 });
  assert.equal(move(s, c, 220).ok, true);
  assert.equal(move(s, c, 240).ok, true);
  assert.equal(move(s, c, 260).ok, true);
  while (c.goal?.x === 220) advance(s, 0.05);
  assert.equal(c.goal.x, 240);
  assert.equal(c.goalQueue[0].x, 260);
  while (c.goal?.x === 240) advance(s, 0.05);
  assert.equal(c.goal.x, 260);
  assert.equal(c.goalQueue.length, 0);
  assert.equal(move(s, c, 280).ok, true);
  assert.equal(sim.setMultitasking(s, c.id, false).ok, true);
  assert.equal(c.goal.x, 260);
  assert.equal(c.goalQueue.length, 0);
  assert.equal(move(s, c, 300).ok, false);
  assert.equal(sim.setMultitasking(s, c.id, true).ok, true);
  assert.equal(move(s, c, 280).ok, true);
  assert.equal(sim.performAction(s, c.id, { floor: 4, x: 150, intent: null }), true);
  assert.equal(c.goal.x, 150);
  assert.equal(c.goalQueue.length, 0);
  assert.equal(move(s, c, 280).ok, true);
  assert.equal(sim.commandCrew(s, c.id, 4, 170), true);
  assert.equal(c.goalQueue.length, 0);
});

test('queued incidents are validated, not reserved, and finish before following moves', () => {
  const { s, c } = setup('janitor');
  train(s, c, 1);
  const inc = sim.addIncident(s, 'mess', 4, 250, { kind: 'vomit' });
  const action = sim.crewActions(s, c.id, 4, 250).find((a) => a.intent?.type === 'incident' && a.intent.id === inc.id);
  assert.ok(action);
  assert.equal(move(s, c, 220).ok, true);
  assert.equal(sim.queueCrewAction(s, c.id, action).ok, true);
  assert.equal(move(s, c, 300).ok, true);
  assert.notEqual(c.follow, inc.id);
  advance(s, 1);
  assert.equal(c.goal?.intent?.id, inc.id);
  advance(s, 25);
  assert.equal(s.incidents.includes(inc), false);
  assert.equal(c.goalQueue.length, 0);
  assert.ok(Math.abs(c.x - 300) < 1);
});

test('expired targets are skipped with feedback and the next order starts', () => {
  const { s, c } = setup();
  train(s, c, 1);
  const tip = { id: s.nextId++, floor: 4, x: 280, money: 20, age: 0 };
  s.cashTips.push(tip);
  const action = sim.crewActions(s, c.id, 4, 280).find((a) => a.intent?.type === 'collectTip');
  move(s, c, 220);
  assert.equal(sim.queueCrewAction(s, c.id, action).ok, true);
  move(s, c, 300);
  s.cashTips.length = 0;
  advance(s, 1);
  assert.ok(s.events.some((event) => event.kind === 'info' && /skipped a queued order/.test(event.text)));
  assert.equal(c.goal.x, 300);
  assert.equal(c.goalQueue.length, 0);
});

test('moving targets are revalidated at their new location and unsupported staff cannot queue them', () => {
  const { s, c } = setup();
  train(s, c, 1);
  const tip = { id: s.nextId++, floor: 4, x: 280, money: 20, age: 0 };
  s.cashTips.push(tip);
  const action = sim.crewActions(s, c.id, 4, 280).find((a) => a.intent?.type === 'collectTip');
  move(s, c, 220);
  assert.equal(sim.queueCrewAction(s, c.id, action).ok, true);
  tip.x = 330;
  advance(s, 1);
  assert.equal(c.goal.intent.type, 'collectTip');
  assert.equal(c.goal.x, 330);

  const janitor = s.crew.find((member) => member.role === 'janitor');
  Object.assign(janitor, { state: 'idle', floor: 4, x: 200 });
  train(s, janitor, 1);
  assert.equal(sim.queueCrewAction(s, janitor.id, action).ok, false);
});

test('automatic recovery preserves the queue and resumes the active order first', () => {
  const { s, c } = setup();
  train(s, c, 1);
  move(s, c, 350);
  move(s, c, 400);
  s.upgrades.autoRecovery = true;
  c.stamina = 20;
  advance(s, 0.05);
  assert.equal(c.autoRecovery.resume.x, 350);
  assert.equal(c.goalQueue[0].x, 400);
  const seat = config.REST_CHAIRS[0];
  c.autoRecovery.stage = 'chair';
  Object.assign(c, { state: 'seated', floor: seat.floor, x: seat.x, seat, goal: null, stamina: 90 });
  advance(s, 0.05);
  assert.equal(c.goal.x, 350);
  assert.equal(c.goalQueue[0].x, 400);
});

test('stairs and elevator travel retain queued orders', () => {
  for (const stairs of [true, false]) {
    const { s, c } = setup();
    train(s, c, 1);
    if (stairs) s.elevators.forEach((e) => { e.held = true; e.manualStop = true; });
    move(s, c, 300, 6);
    move(s, c, 350, 6);
    for (let i = 0; i < 1000 && c.state !== (stairs ? 'stairs' : 'riding'); i++) advance(s, 0.05);
    assert.equal(c.state, stairs ? 'stairs' : 'riding');
    assert.equal(c.goalQueue[0].x, 350);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('saves round-trip and migrate, rejecting malformed training and descriptors', () => {
  const { s, c } = setup();
  train(s, c, 1);
  move(s, c, 250);
  move(s, c, 300);
  const saved = JSON.parse(sim.serialize(s));
  assert.deepEqual(sim.deserialize(JSON.stringify(saved)).crew[0].goalQueue, c.goalQueue);
  for (const mutate of [
    (v) => { v.crew[0].multitasking = 4; },
    (v) => { v.crew[0].multitaskingOn = 'yes'; },
    (v) => { v.crew[0].multitaskingOn = false; },
    (v) => { v.crew[0].goalQueue[0].floor = 100; },
    (v) => { v.crew[0].goalQueue[0].intent = { type: 'arbitrary' }; },
    (v) => { v.crew[0].goalQueue[0].intent = { type: 'incident', id: 'bad' }; },
  ]) {
    const bad = structuredClone(saved);
    mutate(bad);
    assert.throws(() => sim.deserialize(JSON.stringify(bad)), /Invalid/);
  }
  delete saved.crew[0].multitasking;
  delete saved.crew[0].multitaskingOn;
  delete saved.crew[0].goalQueue;
  const old = sim.deserialize(JSON.stringify(saved)).crew[0];
  assert.equal(old.multitasking, 0);
  assert.equal(old.multitaskingOn, false);
  assert.deepEqual(old.goalQueue, []);
});

test('the queue survives shift boundaries and is discarded on death', () => {
  const { s, c } = setup();
  train(s, c, 1);
  move(s, c, 300);
  move(s, c, 350);
  s.minutes = config.TUNING.shiftMinutes - 0.001;
  advance(s, 0.05);
  assert.equal(s.dayEnded, true);
  assert.equal(c.goalQueue.length, 1);
  sim.nextDay(s);
  assert.equal(c.goalQueue.length, 1);
  c.hp = 0;
  advance(s, 0.05);
  assert.deepEqual(c.goalQueue, []);
});
