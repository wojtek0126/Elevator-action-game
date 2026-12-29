const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });
const fire = (s, floor, x = 320) => sim.addIncident(s, 'fire', floor, x);
function crewForRole(s, role) {
  if (role !== 'security') return s.crew.find((person) => person.role === role);
  s.day = 3;
  s.money = 10000;
  Object.assign(s.upgrades, { cctv: true, securityBooth: true });
  const c = sim.hire(s, role).crew;
  c.patrol = false;
  return c;
}

test('Fire Switch sends a non-manager to B1 and calls the normal Fire Brigade after loading', () => {
  let s = sim.createState(110);
  s.money = 1000;
  assert.equal(sim.buyUpgrade(s, 'fireSwitch').ok, true);
  assert.equal(C.UPGRADES.fireSwitch.price, 1000);
  assert.ok(s.money < 1000);
  s.money = 1000;
  const c = s.crew.find((member) => member.role === 'janitor');
  s.achievements.unlocked['service:firebrigade'] = true;
  Object.assign(c, { floor: C.ENGINE_PANEL.floor, x: C.ENGINE_PANEL.x - 30 });
  fire(s, 5);
  const action = sim.crewActions(s, c.id, C.ENGINE_PANEL.floor, C.ENGINE_PANEL.x)
    .find((item) => item.intent?.type === 'fireSwitch');
  assert.ok(action);
  assert.equal(sim.performAction(s, c.id, action), true);
  assert.equal(s.responders.length, 0);
  s = sim.deserialize(sim.serialize(s));
  s.money = 1000;
  advance(s, 5);
  assert.ok(s.responders.some((r) => r.kind === 'firebrigade'));
  assert.equal(s.money, 1000 - C.SERVICES.firebrigade.price);
  const money = s.money;
  assert.equal(sim.performAction(s, c.id, action), true);
  advance(s, 1);
  assert.equal(s.money, money);
});

test('Fire Switch is locked before purchase and rejects calls without fires or cash', () => {
  const s = sim.createState(111);
  const c = s.crew.find((member) => member.role === 'medic');
  const action = { intent: { type: 'fireSwitch' } };
  Object.assign(c, { floor: C.ENGINE_PANEL.floor, x: C.ENGINE_PANEL.x });
  assert.equal(sim.performAction(s, c.id, action), false);
  s.upgrades.fireSwitch = true;
  assert.equal(sim.performAction(s, c.id, action), true);
  advance(s, 1);
  assert.equal(s.responders.length, 0);
  assert.ok(s.events.some((ev) => ev.kind === 'alarm'));
  fire(s, 5);
  s.money = 0;
  assert.equal(sim.performAction(s, c.id, action), true);
  advance(s, 1);
  assert.equal(s.responders.length, 0);
  assert.equal(s.money, 0);
});

test('two burning floors freeze every cabin, doors and riders until all fires are out', () => {
  const s = sim.createState(110);
  const manager = s.crew[0];
  Object.assign(manager, { state: 'riding', liftId: 'S', liftTarget: 29, goal: { floor: 29, x: 340, intent: null } });
  s.elevators[6].riders.push(manager.id);
  const tenant = sim.spawnPerson(s, 0, 5, 'regular');
  tenant.state = 'riding';
  s.elevators[0].riders.push(tenant.id);
  for (const e of s.elevators) Object.assign(e, { phase: 'moving', dir: 1, stops: [29], doorT: 0 });
  fire(s, 5);
  advance(s, 0.1);
  assert.equal(s.fireLockdown, false);
  assert.ok(s.elevators[0].pos > 0);
  const server = fire(s, 3);
  assert.equal(s.fireLockdown, true);
  const before = s.elevators.map((e) => ({ pos: e.pos, phase: e.phase, doorT: e.doorT, riders: e.riders.slice() }));
  advance(s, 0.5);
  assert.deepEqual(s.elevators.map((e) => ({ pos: e.pos, phase: e.phase, doorT: e.doorT, riders: e.riders.slice() })), before);
  assert.equal(manager.state, 'riding');
  assert.equal(tenant.state, 'riding');
  assert.equal(sim.occupyCrewElevator(s, manager.id, 'S').ok, false);
  s.upgrades.fireSystems = true;
  assert.equal(sim.useFireSystems(s).ok, true);
  assert.ok(s.incidents.includes(server));
  assert.equal(s.fireLockdown, true);
  const technician = s.crew[3];
  Object.assign(technician, { floor: 3, x: 256, item: { type: 'extinguisher', uses: 3 } });
  assert.equal(sim.applyItem(s, technician, { inc: server.id }), true);
  advance(s, 3);
  assert.equal(s.fireLockdown, false);
  advance(s, 0.1);
  assert.ok(s.elevators.some((e, i) => e.pos !== before[i].pos));
});

test('one fire redirects walking and waiting crew to stairs and prevents manual boarding until extinguished', () => {
  const s = sim.createState(210);
  const [manager, janitor, medic, tech] = s.crew;
  for (const c of s.crew) Object.assign(c, { floor: 2, x: 200 });
  assert.equal(sim.commandCrew(s, manager.id, 8, 320), true);
  assert.equal(manager.via, 'lift');
  Object.assign(janitor, { state: 'waitLift', liftId: 'S', liftFloor: 2, liftTarget: 8,
    goal: { floor: 8, x: 320, intent: null } });
  assert.equal(sim.occupyCrewElevator(s, medic.id, 'S').ok, true);
  fire(s, 12);
  assert.match(sim.occupyCrewElevator(s, tech.id, 'S').msg, /stairs/);
  assert.equal(sim.commandCrew(s, tech.id, 8, 320), true);
  assert.equal(tech.via, 'stairs');
  advance(s, 0.1);
  assert.equal(manager.via, 'stairs');
  assert.equal(janitor.via, 'stairs');
  assert.equal(janitor.state, 'walk');
  assert.equal(medic.state, 'idle');
  assert.equal(medic.goal, null);
  assert.equal(manager.goal.floor, 8);
  assert.equal(janitor.goal.floor, 8);
  s.upgrades.fireSystems = true;
  assert.equal(sim.useFireSystems(s).ok, true);
  assert.equal(sim.commandCrew(s, tech.id, 9, 320), true);
  assert.equal(tech.via, 'lift');
});

test('riding staff exit on a safe served floor and continue by stairs during a single fire', () => {
  const s = sim.createState(211);
  const e = s.elevators.find((lift) => lift.service);
  const c = s.crew[0];
  Object.assign(c, { floor: 5, state: 'riding', liftId: e.id, liftTarget: 15, goal: { floor: 15, x: 320, intent: null } });
  Object.assign(e, { pos: 5.4, phase: 'idle', manualStop: true, dir: 1, doorT: 0, stops: [15], riders: [c.id] });
  fire(s, 5);
  for (let i = 0; i < 100 && c.state === 'riding'; i++) advance(s, 0.05);
  assert.notEqual(c.state, 'riding');
  assert.equal(c.floor, 6);
  assert.equal(c.goal.floor, 15);
  assert.equal(c.via, 'stairs');
  assert.equal(e.manualStop, false);
});

test('a moving cabin evacuates all staff at the nearest safe floor while a broken cabin stays trapped', () => {
  const s = sim.createState(212);
  const e = s.elevators.find((lift) => lift.service);
  const [first, second, trapped] = s.crew;
  for (const c of [first, second]) {
    Object.assign(c, { floor: 6, state: 'riding', liftId: e.id, liftTarget: 15,
      goal: { floor: 15, x: 320, intent: null } });
  }
  Object.assign(e, { pos: 5.4, phase: 'moving', dir: 1, doorT: 0, stops: [15], riders: [first.id, second.id] });
  const broken = s.elevators[0];
  Object.assign(broken, { pos: 8, broken: true, riders: [trapped.id] });
  Object.assign(trapped, { floor: 8, state: 'riding', liftId: broken.id, liftTarget: 12 });
  fire(s, 12);
  for (let i = 0; i < 100 && (first.state === 'riding' || second.state === 'riding'); i++) advance(s, 0.05);
  assert.equal(first.floor, 5);
  assert.equal(second.floor, 5);
  assert.equal(first.via, 'stairs');
  assert.equal(second.via, 'stairs');
  assert.equal(trapped.state, 'riding');
  assert.ok(broken.riders.includes(trapped.id));
});

test('uncontrolled flames grow at 20-second boundaries and spread to an adjoining floor at 30 seconds', () => {
  const s = sim.createState(111);
  const first = fire(s, 5);
  const radius = sim.fireRadius(first);
  advance(s, 19.95);
  assert.equal(first.intensity, 1);
  advance(s, 0.05);
  assert.equal(first.intensity, 2);
  assert.ok(sim.fireRadius(first) > radius);
  advance(s, 9.95);
  assert.equal(s.incidents.filter((inc) => inc.type === 'fire').length, 1);
  advance(s, 0.05);
  const spread = s.incidents.find((inc) => inc.type === 'fire' && inc !== first);
  assert.equal(Math.abs(spread.floor - first.floor), 1);
  assert.equal(spread.source, 'spread');
  assert.equal(s.fireLockdown, true);
  advance(s, 10);
  assert.equal(first.intensity, 3);
  assert.ok(s.events.some((ev) => ev.text && ev.text.includes('grew to stage 3')));
});

test('flame exposure damages all staff roles at 1 HP per second regardless of stage and leaves cabin riders safe', () => {
  for (const role of Object.keys(C.ROLES)) {
    for (const intensity of [1, 3]) {
      const s = sim.createState(112);
      const c = crewForRole(s, role);
      Object.assign(c, { floor: 5, x: 320, hp: 80, hurt: 1 });
      const burning = fire(s, 5);
      burning.intensity = intensity;
      advance(s, 0.5);
      assert.ok(Math.abs(c.hp - 79.5) < 1e-6);
      assert.equal(c.burned, true);
      c.state = 'riding';
      c.liftId = 'F';
      const e = s.elevators[5];
      Object.assign(e, { pos: 5, riders: [c.id] });
      const hp = c.hp;
      advance(s, 0.5);
      assert.equal(c.hp, hp);
    }
  }
});

test('NPCs avoid flames without burn injuries and resume walking after the fire is out', () => {
  for (const kind of ['regular', 'drunk', 'drugvisitor']) {
    const s = sim.createState(113);
    s.day = 11;
    const p = sim.spawnPerson(s, 5, 0, kind);
    Object.assign(p, { floor: 5, dest: 5, x: 240, state: 'walkOut', tx: 340 });
    const burning = fire(s, 5, 300);
    burning.intensity = 3;
    advance(s, 2);
    assert.ok(p.x < burning.x - sim.fireRadius(burning));
    assert.notEqual(p.state, 'injured');
    assert.ok(!s.incidents.some((inc) => inc.personVictim === p.id));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    s.incidents = s.incidents.filter((inc) => inc !== burning);
    const x = p.x;
    advance(s, 0.5);
    if (kind === 'regular') assert.ok(p.x > x);
  }
});

test('all roles get five fire-unit charges consumed only after three seconds of spraying', () => {
  for (const role of Object.keys(C.ROLES)) {
    const s = sim.createState(114);
    const c = crewForRole(s, role);
    Object.assign(c, { floor: 0, x: 24 });
    const money = s.money;
    assert.equal(sim.pickFireExtinguisher(s, c.id, 0).ok, true);
    advance(s, 0.05);
    assert.deepEqual(c.item, { type: 'extinguisher', uses: 5 });
    assert.equal(s.money, money);
    assert.equal(s.fireExtinguishers[0].stock, 0);
    Object.assign(c, { floor: 3, x: 256 });
    for (const uses of [4, 3, 2, 1, 0]) {
      const burning = fire(s, 3, 320);
      assert.equal(sim.applyItem(s, c, { inc: burning.id }), true);
      advance(s, 2.95);
      assert.ok(s.incidents.includes(burning));
      assert.equal(c.item.uses, uses + 1);
      assert.ok(c.goal.intent.progress > 2.9);
      advance(s, 0.05);
      assert.ok(!s.incidents.includes(burning));
      if (uses) {
        assert.equal(c.item.uses, uses);
      } else {
        assert.equal(c.item, null);
      }
    }
  }
});

test('spraying resumes from saved progress, reduces one fire stage, and cancelled work spends no charge', () => {
  const s = sim.createState(121);
  const c = s.crew[0];
  const burning = fire(s, 3, 320);
  burning.intensity = 3;
  Object.assign(c, { floor: 3, x: 256, item: { type: 'extinguisher', uses: 5 } });
  assert.equal(sim.applyItem(s, c, { inc: burning.id }), true);
  advance(s, 1.5);
  const restored = sim.deserialize(sim.serialize(s));
  advance(restored, 1.5);
  assert.equal(restored.incidents.find((inc) => inc.id === burning.id).intensity, 2);
  assert.equal(restored.crew[0].item.uses, 4);
  assert.equal(restored.crew[0].goal, null);
  sim.commandCrew(s, c.id, 3, 200);
  advance(s, 2);
  assert.equal(c.item.uses, 5);
  assert.equal(burning.intensity, 3);
  Object.assign(c, { state: 'idle', goal: null, x: 256 });
  sim.applyItem(s, c, { inc: burning.id });
  s.incidents = s.incidents.filter((inc) => inc !== burning);
  advance(s, 3);
  assert.equal(c.item.uses, 5);
  assert.equal(c.goal, null);
});

test('staff extinguish blocking flames before approaching an inner fire', () => {
  const s = sim.createState(122);
  const c = s.crew[1];
  const edge = fire(s, 5, 230);
  const inner = fire(s, 5, 270);
  Object.assign(c, { floor: 5, x: 180, item: { type: 'extinguisher', uses: 5 } });
  assert.equal(sim.fightFire(s, c.id, inner.id).ok, true);
  assert.ok(c.goal.x < edge.x - sim.fireRadius(edge));
  assert.equal(c.goal.intent.inc, edge.id);
  for (let t = 0; t < 10 && c.goal?.intent?.progress === undefined; t += 0.05) advance(s, 0.05);
  assert.equal(c.goal.intent.progress, 0);
  assert.ok(Math.abs(c.x - edge.x) > sim.fireRadius(edge));
  const hp = c.hp;
  advance(s, 1);
  assert.equal(c.hp, hp);
  assert.equal(c.burned, false);
  advance(s, 2);
  assert.ok(s.incidents.includes(inner));
  assert.ok(!s.incidents.includes(edge));
  assert.equal(c.item.uses, 4);
});

test('NPC fire exposure drains HP gradually and survives saves before a serious injury', () => {
  const s = sim.createState(123);
  const p = sim.spawnPerson(s, 5, 0, 'regular');
  Object.assign(p, { x: 300, state: 'knockedOut', knockoutT: 10, knockoutState: 'walkOut' });
  fire(s, 5, 300);
  advance(s, 4.95);
  assert.equal(p.state, 'knockedOut');
  assert.equal(p.burned, true);
  assert.ok(!s.incidents.some((inc) => inc.personVictim === p.id));
  const restored = sim.deserialize(sim.serialize(s));
  advance(restored, 0.05);
  const victim = restored.people.find((person) => person.id === p.id);
  const injury = restored.incidents.find((inc) => inc.personVictim === p.id);
  assert.equal(victim.state, 'knockedOut');
  assert.ok(Math.abs(victim.hp - 60) < 1e-7);
  assert.equal(injury, undefined);
  advance(restored, 8);
  const serious = restored.incidents.find((inc) => inc.personVictim === p.id);
  assert.equal(victim.state, 'injured');
  assert.equal(serious.severity, 'serious');
  assert.equal(restored.incidents.filter((inc) => inc.personVictim === p.id).length, 1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(restored)));
});

test('NPCs retreat from new flames but an ignited casualty still needs foam after escaping', () => {
  const s = sim.createState(124);
  const p = sim.spawnPerson(s, 5, 0, 'regular');
  Object.assign(p, { x: 300, state: 'waiting' });
  fire(s, 5, 300);
  sim.igniteActor(s, 'person', p.id);
  advance(s, 0.5);
  assert.notEqual(p.x, 300);
  assert.equal(p.burned, true);
  assert.ok(p.hp < 100);
  advance(s, 1.5);
  assert.equal(p.burning, true);
  assert.notEqual(p.state, 'injured');
});

test('every external service avoids a flame barrier; firefighters spray from outside it', () => {
  for (const kind of Object.keys(C.SERVICES)) {
    if (kind === 'vending' || kind === 'cleaning') continue;
    const s = sim.createState(125);
    s.money = 10000;
    const type = C.SERVICES[kind].handles[0];
    const barrier = fire(s, 5, 250);
    if (kind !== 'firebrigade') sim.addIncident(s, type, 5, 320, {
      elev: 'A', severity: 'serious', stabilized: true, victim: 'Patient',
    });
    const result = sim.callService(s, kind);
    assert.equal(result.ok, true, kind + ': ' + result.msg);
    const r = s.responders[0];
    Object.assign(r, { phase: 'travel', floor: 5, x: 180, state: 'idle', goal: null });
    advance(s, 3);
    if (kind === 'firebrigade') {
      assert.ok(r.x < barrier.x - sim.fireRadius(barrier));
      assert.equal(r.phase, 'work');
      assert.ok(r.work > 0);
    }
    else {
      assert.ok(r.x < barrier.x - sim.fireRadius(barrier), kind);
      assert.equal(r.work, 0, kind);
    }
  }
});

test('the professional cleaner cannot cross flames to reach a mess', () => {
  const s = sim.createState(126);
  s.money = 10000;
  s.upgrades.cleaningCrew1 = true;
  const barrier = fire(s, 5, 250);
  sim.addIncident(s, 'mess', 5, 320, { kind: 'vomit' });
  assert.equal(sim.callCleaningCrew(s).ok, true);
  const cleaner = s.responders[0];
  Object.assign(cleaner, { phase: 'travel', floor: 5, x: 180, state: 'idle', goal: null });
  advance(s, 3);
  assert.ok(cleaner.x < barrier.x - sim.fireRadius(barrier));
  assert.equal(cleaner.work, 0);
});

test('cabinet pickup is first-arrival wins, refuses occupied hands and refills next shift', () => {
  const s = sim.createState(115);
  const [first, second] = s.crew;
  first.x = second.x = 24;
  first.floor = second.floor = 0;
  assert.equal(sim.pickFireExtinguisher(s, first.id, 0).ok, true);
  assert.equal(sim.pickFireExtinguisher(s, second.id, 0).ok, true);
  advance(s, 0.05);
  assert.equal(first.item.type, 'extinguisher');
  assert.equal(second.item, null);
  assert.ok(s.events.some((ev) => ev.text === 'That extinguisher cabinet is empty or your hands are full.'));
  assert.equal(sim.pickFireExtinguisher(s, first.id).ok, false);
  assert.equal(sim.pickFireExtinguisher(s, second.id, 0).ok, false);
  sim.nextDay(s);
  assert.equal(s.fireExtinguishers[0].stock, 1);
  assert.equal(first.item.uses, 5);
});

test('foam dispatch approaches from outside the flames, works on server fires and handles failed targets without consuming charges', () => {
  const s = sim.createState(116);
  const c = s.crew[1];
  Object.assign(c, { floor: 3, x: 200, item: { type: 'extinguisher', uses: 3 } });
  const burning = sim.startFire(s, 'server', 3, 320);
  assert.equal(sim.fightFire(s, c.id, burning.id).ok, true);
  assert.ok(Math.abs(c.goal.x - burning.x) > sim.fireRadius(burning));
  for (let t = 0; t < 10 && c.goal?.intent?.progress === undefined; t += 0.05) advance(s, 0.05);
  assert.equal(c.goal.intent.progress, 0);
  advance(s, 3);
  assert.ok(!s.incidents.includes(burning));
  assert.equal(c.item.uses, 2);
  assert.equal(c.hp, sim.crewMax(c));
  assert.equal(sim.fightFire(s, c.id).ok, false);
  assert.equal(c.item.uses, 2);
  assert.equal(sim.applyItem(s, c, { inc: -1 }), false);
  assert.equal(c.item.uses, 2);
});

test('shift-1 Fire Systems clears all non-server fires, preserves server fires and spends only successful activations', () => {
  const s = sim.createState(117);
  assert.equal(sim.useFireSystems(s).ok, false);
  s.money = 2000;
  assert.equal(sim.buyUpgrade(s, 'fireSystems').ok, true);
  assert.equal(sim.useFireSystems(s).ok, false);
  assert.equal(s.sprinklerDay, 0);
  const server = fire(s, 3);
  assert.equal(sim.useFireSystems(s).ok, false);
  fire(s, 0);
  fire(s, 5);
  assert.equal(sim.useFireSystems(s).ok, true);
  assert.deepEqual(s.incidents.filter((inc) => inc.type === 'fire'), [server]);
  assert.equal(s.sprayT, 6);
  assert.equal(s.sprinklerDay, 1);
  fire(s, 10);
  assert.equal(sim.useFireSystems(s).ok, false);
  assert.ok(s.incidents.some((inc) => inc.type === 'fire' && inc.floor === 10));
  sim.nextDay(s);
  assert.equal(sim.useFireSystems(s).ok, true);
  assert.equal(s.sprinklerDay, 2);
  assert.ok(s.incidents.includes(server));
});

test('firefighters continue from the first fire to other unassigned fires and release lockdown', () => {
  const s = sim.createState(118);
  s.money = 5000;
  const first = fire(s, 3, 80);
  const second = fire(s, 5, 80);
  assert.equal(sim.callService(s, 'firebrigade').ok, true);
  const r = s.responders[0];
  Object.assign(r, { phase: 'work', floor: first.floor, x: first.x });
  advance(s, 4.1);
  assert.ok(!s.incidents.includes(first));
  assert.equal(r.inc, second.id);
  assert.equal(second.responder, r.id);
  for (let t = 0; t < 40 && s.incidents.includes(second); t++) advance(s, 1);
  assert.ok(!s.incidents.includes(second));
  assert.equal(s.fireLockdown, false);
});

test('a returning firefighter responds to a new fire on another floor without another call', () => {
  let s = sim.createState(211);
  s.money = 5000;
  const first = fire(s, 3, 80);
  assert.equal(sim.callService(s, 'firebrigade').ok, true);
  let r = s.responders[0];
  Object.assign(r, { phase: 'work', floor: first.floor, x: first.x });
  for (let t = 0; t < 10 && r.phase !== 'leaving'; t += 0.1) advance(s, 0.1);
  assert.equal(r.phase, 'leaving');
  const balance = s.money;
  const second = fire(s, 5, 80);
  advance(s, 0.1);
  assert.equal(r.phase, 'travel');
  assert.equal(r.inc, second.id);
  assert.equal(second.responder, r.id);
  assert.equal(s.money, balance);
  s = sim.deserialize(sim.serialize(s));
  r = s.responders.find((responder) => responder.kind === 'firebrigade');
  for (let t = 0; t < 50 && s.incidents.some((inc) => inc.id === second.id); t++) advance(s, 1);
  assert.ok(!s.incidents.some((inc) => inc.id === second.id));
  assert.equal(s.money, balance);
});

test('a returning firefighter does not take a fire already assigned to another responder', () => {
  const s = sim.createState(212);
  s.money = 5000;
  const first = fire(s, 3, 80);
  assert.equal(sim.callService(s, 'firebrigade').ok, true);
  const returning = s.responders[0];
  Object.assign(returning, { phase: 'work', floor: first.floor, x: first.x });
  for (let t = 0; t < 10 && returning.phase !== 'leaving'; t += 0.1) advance(s, 0.1);
  assert.equal(returning.phase, 'leaving');
  const second = fire(s, 8, 80);
  assert.equal(sim.callService(s, 'firebrigade').ok, true);
  const assigned = s.responders.find((r) => r !== returning && r.kind === 'firebrigade');
  advance(s, 0.1);
  assert.equal(returning.phase, 'leaving');
  assert.equal(second.responder, assigned.id);
});

test('missile and meteorite ignition obey the exact 60% threshold and choose one or two distinct upper floors', () => {
  const seedFor = (predicate) => {
    for (let seed = 0; seed < 100000; seed++) {
      const random = { seed };
      sim._rnd(random);
      if (predicate(sim._rnd(random))) return seed;
    }
    throw new Error('No deterministic seed found');
  };
  const below = seedFor((r) => r >= 0.5999 && r < 0.6);
  const above = seedFor((r) => r >= 0.6 && r < 0.6001);
  for (const kind of ['missile', 'meteorite']) {
    for (const [seed, expected] of [[below, true], [above, false]]) {
      const s = sim.createState(119);
      s.day = 25;
      sim.startRoofStrike(s, kind);
      s.roofStrike.age = C.TUNING.roofStrikeFallSeconds - 0.01;
      s.seed = seed;
      advance(s, 0.05);
      const fires = s.incidents.filter((inc) => inc.type === 'fire');
      assert.equal(fires.length > 0, expected);
      if (expected) {
        assert.ok(fires.length <= 2);
        assert.equal(new Set(fires.map((inc) => inc.floor)).size, fires.length);
        assert.ok(fires.every((inc) => inc.floor >= 26 && inc.source === kind));
      }
    }
  }
});

test('fire growth, lockdown, cabinets, foam and sprinkler cooldowns survive saves and pause between shifts', () => {
  const s = sim.createState(120);
  fire(s, 5);
  fire(s, 3);
  s.upgrades.fireSystems = true;
  s.fireExtinguishers[0].stock = 0;
  s.crew[0].item = { type: 'extinguisher', uses: 2 };
  advance(s, 12);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 10);
  advance(loaded, 10);
  assert.deepEqual(JSON.parse(sim.serialize(s)), JSON.parse(sim.serialize(loaded)));
  sim.useFireSystems(s);
  const saved = sim.deserialize(sim.serialize(s));
  assert.equal(saved.sprinklerDay, 1);
  assert.equal(saved.sprayT, 6);
  assert.equal(saved.fireLockdown, true);
  saved.dayEnded = true;
  saved.summary = { day: 1, delivered: 0, joy: 0, money: 0, shp: 0, bonus: 0 };
  const paused = sim.serialize(saved);
  advance(saved, 5);
  assert.equal(sim.serialize(saved), paused);
  const legacy = sim.createState(121);
  for (const key of ['fireExtinguishers', 'fireLockdown', 'sprinklerDay', 'sprayT']) delete legacy[key];
  legacy.dispensers.forEach((d) => { delete d.stock.extinguisher; });
  assert.equal(sim.deserialize(JSON.stringify(legacy)).fireExtinguishers.length, C.FIRE_EXTINGUISHERS.length);
  saved.fireExtinguishers[0].stock = 2;
  assert.throws(() => sim.deserialize(JSON.stringify(saved)), /Invalid/);
});
