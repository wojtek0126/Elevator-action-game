const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };
const advance = (s, seconds) => sim.advance(s, seconds, quiet);

function state(seed = 42) {
  const s = sim.createState(seed);
  s.money = 10000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  return s;
}

function person(s, hp = 100) {
  const p = sim.spawnPerson(s, 5, 0, 'regular');
  Object.assign(p, { floor: 5, x: 200, state: 'waiting', hp });
  return p;
}

function alien(s) {
  s.day = 4;
  s.minutes = C.TUNING.invasionStartSeconds * C.TUNING.gameMinutesPerSecond;
  sim.step(s, 0, { noPeople: true });
  s.invasion.aliens.forEach((a) => Object.assign(a, { state: 'arrested', mode: 'wander', dropT: 0 }));
  s.invasion.phase = 'roam';
  const a = s.invasion.aliens[0];
  Object.assign(a, { state: 'active', floor: 5, x: 200, tf: 5, tx: 300, dropT: 0 });
  return a;
}

function spray(s, incident) {
  const worker = s.crew[0];
  Object.assign(worker, { state: 'idle', floor: incident.floor, x: incident.x - 32,
    item: { type: 'extinguisher', uses: 5 }, goal: null });
  assert.equal(sim.applyItem(s, worker, { inc: incident.id }), true);
  return worker;
}

function staff(s, tier = 0) {
  const c = s.crew[0];
  Object.assign(c, { state: 'idle', floor: 5, x: 120, fireHero: tier, goal: null });
  return c;
}

function patrol(s) {
  alien(s);
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 0, x: 60 });
  s.upgrades.starPatrol = true;
  assert.equal(sim.callStarPatrol(s, manager.id).ok, true);
  const p = s.invasion.patrol;
  p.phase = 'hunt';
  p.members.forEach((m, i) => Object.assign(m, { floor: 5 + i, x: 120, autoAttack: false }));
  s.invasion.aliens.forEach((a) => Object.assign(a, { state: 'arrested' }));
  s.invasion.aliens.slice(0, 2).forEach((a, i) => Object.assign(a, { state: 'active', floor: 25 + i, tf: 25 + i, x: 300, tx: 300 }));
  return p.members[0];
}

test('Fire Hero training is cheap, sequential and individual, and persists across saves', () => {
  const s = state();
  const c = staff(s);
  const other = s.crew[1];
  const money = s.money;
  assert.equal(sim.buyUpgrade(s, 'fireHero2', c.id).ok, false);
  for (let tier = 1; tier <= 4; tier++) {
    assert.equal(sim.buyUpgrade(s, 'fireHero' + tier, c.id).ok, true);
    assert.equal(sim.fireHeroLevel(c), tier);
    assert.equal(sim.fireHeroLevel(other), 0);
    assert.equal(sim.buyUpgrade(s, 'fireHero' + tier, c.id).ok, false);
  }
  const rewards = sim.ACHIEVEMENTS.filter((a) => /^upgrade:fireHero[1-4]$/.test(a.id)).reduce((sum, a) => sum + a.reward, 0);
  assert.equal(money - s.money + rewards, [75, 100, 125, 150].reduce((sum, cost) => sum + sim.improvementPrice(s, cost), 0));
  assert.equal(sim.deserialize(sim.serialize(s)).crew[0].fireHero, 4);
  assert.equal(s.upgrades.fireHero1, undefined);
  s.money = 0;
  assert.equal(sim.buyUpgrade(s, 'fireHero1', other.id).ok, false);
  assert.equal(sim.fireHeroLevel(other), 0);
});

test('Fire Hero fetches foam only after an order, clears local stacks and stops on a new order', () => {
  let s = state();
  const c = staff(s, 1);
  const cabinet = s.fireExtinguishers.find((a) => a.floor === 5);
  c.x = cabinet.x;
  const fire = sim.addIncident(s, 'fire', 5, cabinet.x + 90);
  fire.intensity = 2;
  const nearby = sim.addIncident(s, 'fire', 5, fire.x + 48);
  const remote = sim.addIncident(s, 'fire', 6, 300);
  advance(s, 1);
  assert.equal(c.item, null);
  assert.equal(c.fireJob, undefined);
  assert.equal(sim.fightFire(s, c.id, fire.id).ok, true);
  advance(s, 0.5);
  s = sim.deserialize(sim.serialize(s));
  advance(s, 17);
  assert.ok(!s.incidents.some((inc) => inc.id === fire.id || inc.id === nearby.id));
  assert.ok(s.incidents.some((inc) => inc.id === remote.id));
  const loaded = s.crew.find((a) => a.id === c.id);
  assert.equal(loaded.item.uses, 2);
  assert.equal(loaded.fireJob, undefined);
  const next = sim.addIncident(s, 'fire', 5, cabinet.x + 90);
  assert.equal(sim.fightFire(s, loaded.id, next.id).ok, true);
  assert.equal(sim.commandCrew(s, loaded.id, 5, cabinet.x), true);
  advance(s, 1);
  assert.ok(s.incidents.some((inc) => inc.id === next.id));
  assert.equal(loaded.fireJob, undefined);
});

test('Fire Hero refuses occupied hands and empty cabinets without interrupting existing work', () => {
  const s = state();
  const c = staff(s, 1);
  const fire = sim.addIncident(s, 'fire', 5, 250);
  sim.commandCrew(s, c.id, 5, 150);
  const goal = c.goal;
  c.item = { type: 'medkit', uses: 1 };
  assert.equal(sim.fightFire(s, c.id, fire.id).ok, false);
  assert.equal(c.goal, goal);
  c.item = null;
  s.fireExtinguishers.forEach((cabinet) => { cabinet.stock = 0; });
  assert.equal(sim.fightFire(s, c.id, fire.id).ok, false);
  assert.equal(c.goal, goal);
});

test('Dumb-a-roll first attempts at three seconds, persists its cadence and animates even on success', () => {
  let s = state();
  const c = staff(s, 2);
  sim.igniteActor(s, 'crew', c.id);
  advance(s, 1.5);
  s = sim.deserialize(sim.serialize(s));
  const loaded = s.crew.find((a) => a.id === c.id);
  advance(s, 1.45);
  assert.equal(loaded.fireRollT, undefined);
  assert.equal(loaded.burning, true);
  advance(s, 0.05);
  assert.equal(loaded.fireRollT, 0.6);
  advance(s, 0.65);
  assert.equal(loaded.fireRollT, 0);
});

test('higher Dumb-a-roll tiers improve actual extinguishing outcomes and tier four never panics', () => {
  const successes = [0, 0, 0];
  for (let seed = 1; seed <= 120; seed++) {
    for (let tier = 2; tier <= 4; tier++) {
      const s = state(seed);
      const c = staff(s, tier);
      const burning = sim.igniteActor(s, 'crew', c.id);
      burning.rollElapsed = 2.95;
      const x = c.x;
      advance(s, 0.05);
      if (!c.burning) successes[tier - 2]++;
      if (tier === 4) assert.equal(c.x, x);
      assert.equal(c.fireRollT, 0.6);
    }
  }
  assert.ok(successes[0] > 0);
  assert.ok(successes[1] > successes[0]);
  assert.ok(successes[2] > successes[1]);
});

test('Star Patrol has tier four without purchases and can fetch and spray foam on explicit orders', () => {
  const s = state();
  const m = patrol(s);
  assert.equal(sim.fireHeroLevel(m), 4);
  assert.equal(m.fireHero, undefined);
  const cabinet = s.fireExtinguishers.find((a) => a.floor === 5);
  m.x = cabinet.x;
  const fire = sim.addIncident(s, 'fire', 5, cabinet.x + 90);
  assert.equal(sim.startFireHero(s, m.id, fire.id).ok, true);
  advance(s, 10);
  assert.ok(!s.incidents.some((inc) => inc.id === fire.id));
  assert.equal(m.foamCharges, 4);
  assert.equal(m.fireJob, undefined);
  sim.igniteActor(s, 'patrol', m.id);
  advance(s, 2.95);
  assert.equal(m.fireRollT, undefined);
  const x = m.x;
  advance(s, 0.05);
  assert.equal(m.fireRollT, 0.6);
  assert.equal(m.x, x);
  assert.ok(sim.deserialize(sim.serialize(s)));
});

test('burning staff collapse, cannot be healed before foam and can then receive medical care', () => {
  const s = state();
  const c = staff(s);
  c.hp = 5;
  sim.igniteActor(s, 'crew', c.id);
  advance(s, 1);
  const injury = s.incidents.find((inc) => inc.id === c.burnInjury);
  assert.equal(c.hp, 0);
  assert.equal(c.state, 'down');
  assert.equal(injury.severity, 'serious');
  assert.ok(sim.deserialize(sim.serialize(s)));
  const medic = s.crew.find((a) => a.role === 'medic');
  Object.assign(medic, { state: 'idle', floor: c.floor, x: c.x - 16, item: { type: 'advancedMedkit', uses: 1 } });
  assert.equal(sim.applyItem(s, medic, { inc: injury.id }), false);
  assert.equal(c.hp, 0);
  const burning = s.incidents.find((inc) => inc.type === 'burning');
  medic.item = { type: 'extinguisher', uses: 5 };
  assert.equal(sim.applyItem(s, medic, { inc: burning.id }), true);
  advance(s, 3);
  assert.equal(c.burning, undefined);
  medic.item = { type: 'advancedMedkit', uses: 1 };
  assert.equal(sim.applyItem(s, medic, { inc: injury.id }), true);
  assert.equal(c.state, 'idle');
  assert.ok(c.hp > 0);
});

test('burning Patrol members can collapse and be rescued, while an unrescued member dies normally', () => {
  for (const rescue of [true, false]) {
    let s = state();
    const m = patrol(s);
    m.hp = 5;
    sim.igniteActor(s, 'patrol', m.id);
    advance(s, 1);
    assert.equal(m.hp, 0);
    assert.equal(m.state, 'active');
    s = sim.deserialize(sim.serialize(s));
    const loaded = s.invasion.patrol.members.find((a) => a.id === m.id);
    if (rescue) {
      const burning = s.incidents.find((inc) => inc.type === 'burning');
      spray(s, burning);
      advance(s, 3);
      assert.equal(loaded.burning, undefined);
      assert.equal(s.incidents.find((inc) => inc.id === loaded.burnInjury).severity, 'serious');
      assert.ok(sim.deserialize(sim.serialize(s)));
    } else {
      advance(s, 20.1);
      assert.equal(loaded.state, 'dead');
      assert.equal(loaded.burnInjury, undefined);
      assert.ok(!s.incidents.some((inc) => inc.burnVictim?.id === loaded.id));
      assert.ok(sim.deserialize(sim.serialize(s)));
    }
  }
});

test('construction arrival pauses and builders retreat when flames block their floor', () => {
  const s = state();
  const key = C.EXTRA_TOILETS[0].upgrade;
  assert.equal(sim.buyUpgrade(s, key).ok, true);
  const job = s.construction;
  const builder = job.builders[0];
  Object.assign(builder, { floor: job.floor, x: 200 });
  sim.addIncident(s, 'fire', builder.floor, builder.x);
  const progress = job.progress;
  advance(s, 0.5);
  assert.equal(job.progress, progress);
  assert.notEqual(builder.x, 200);
});

test('roll cadence pauses between shifts and malformed training and roll saves are rejected', () => {
  const s = state();
  const c = staff(s, 2);
  const burning = sim.igniteActor(s, 'crew', c.id);
  advance(s, 1);
  s.dayEnded = true;
  advance(s, 3);
  assert.ok(Math.abs(burning.rollElapsed - 1) < 1e-7);
  s.dayEnded = false;
  const saved = sim.serialize(s);
  for (const invalid of [-1, 5, 1.5, '4']) {
    const bad = JSON.parse(saved);
    bad.crew[0].fireHero = invalid;
    assert.throws(() => sim.deserialize(JSON.stringify(bad)), /Invalid/);
  }
  const bad = JSON.parse(saved);
  bad.incidents.find((inc) => inc.type === 'burning').rollElapsed = 3;
  assert.throws(() => sim.deserialize(JSON.stringify(bad)), /Invalid/);
});

test('burning contact kills low-HP animals without creating human injury incidents', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const s = state(seed);
    const p = person(s);
    Object.assign(p, { state: 'knockedOut', knockoutT: 10, knockoutState: 'walkOut' });
    const dog = sim.spawnPerson(s, 5, 0, 'dog');
    Object.assign(dog, { floor: 5, x: p.x, hp: 1, state: 'waiting', blastKoT: 3, blastRagT: 0.6 });
    sim.igniteActor(s, 'person', p.id);
    advance(s, 1.1);
    assert.ok(s.incidents.some((inc) => inc.type === 'petcorpse' && inc.animalId === dog.id));
    assert.ok(!s.incidents.some((inc) => inc.type === 'injury' && inc.burnVictim?.id === dog.id));
    assert.ok(sim.deserialize(sim.serialize(s)));
  }
});

test('staff and aliens stop before a flame barrier, including explicit walking orders', () => {
  const s = state();
  const a = alien(s);
  const c = s.crew[0];
  Object.assign(c, { state: 'idle', floor: 5, x: 200 });
  const fire = sim.addIncident(s, 'fire', 5, 250);
  assert.equal(sim.commandCrew(s, c.id, 5, 300), true);
  advance(s, 2);
  assert.ok(c.x < fire.x - sim.fireRadius(fire));
  assert.ok(a.x < fire.x - sim.fireRadius(fire));
  assert.equal(a.hp, C.TUNING.curiousHp);
});

test('firefighters attack the nearest blocking tile and each stage takes three seconds of foam', () => {
  let s = state();
  const first = sim.addIncident(s, 'fire', 5, 250);
  const inner = sim.addIncident(s, 'fire', 5, 290);
  first.intensity = 3;
  assert.equal(sim.callService(s, 'firebrigade').ok, true);
  let r = s.responders[0];
  Object.assign(r, { phase: 'travel', floor: 5, x: 180, t: 0, inc: inner.id });
  for (let i = 0; i < 100 && r.phase !== 'work'; i++) advance(s, 0.05);
  assert.equal(r.inc, first.id);
  assert.ok(r.x < first.x - sim.fireRadius(first));
  const progress = r.work;
  advance(s, 1.5 - progress);
  s = sim.deserialize(sim.serialize(s));
  r = s.responders[0];
  advance(s, 1.45);
  assert.equal(s.incidents.find((inc) => inc.id === first.id).intensity, 3);
  advance(s, 0.05);
  assert.equal(s.incidents.find((inc) => inc.id === first.id).intensity, 2);
  assert.ok(s.incidents.some((inc) => inc.id === inner.id));
  advance(s, 15);
  assert.ok(!s.incidents.some((inc) => inc.type === 'fire'));
});

test('burning visitors panic, lose HP gradually, and save/load preserves the rescue and stock charge', () => {
  let s = state();
  const p = person(s);
  const burning = sim.igniteActor(s, 'person', p.id);
  assert.ok(burning);
  advance(s, 0.5);
  assert.notEqual(p.x, 200);
  assert.equal(p.hp, 97.5);
  const worker = spray(s, burning);
  advance(s, 1.5);
  assert.equal(worker.item.uses, 5);
  s = sim.deserialize(sim.serialize(s));
  const loaded = s.people.find((a) => a.id === p.id);
  advance(s, 1.5);
  assert.equal(loaded.burning, undefined);
  assert.ok(loaded.hp > 0);
  assert.equal(s.crew[0].item.uses, 4);
  assert.equal(s.incidents.find((inc) => inc.personVictim === p.id).severity, 'light');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('rescuing a living casualty leaves medium burns when HP is below 70 percent', () => {
  const s = state();
  const p = person(s, 50);
  const burning = sim.igniteActor(s, 'person', p.id);
  spray(s, burning);
  advance(s, 3);
  assert.equal(p.burning, undefined);
  assert.equal(s.incidents.find((inc) => inc.personVictim === p.id).severity, 'medium');
});

test('zero-HP casualties collapse with a rescue window; foam stops burning but serious burns need medical help', () => {
  let s = state();
  const p = person(s, 5);
  const burning = sim.igniteActor(s, 'person', p.id);
  advance(s, 1.1);
  assert.equal(p.hp, 0);
  assert.equal(p.state, 'injured');
  const injury = s.incidents.find((inc) => inc.personVictim === p.id);
  assert.equal(injury.severity, 'serious');
  assert.ok(injury.timer <= 20 && injury.timer > 19);
  s = sim.deserialize(sim.serialize(s));
  spray(s, s.incidents.find((inc) => inc.id === burning.id));
  advance(s, 3);
  const loaded = s.people.find((a) => a.id === p.id);
  assert.equal(loaded.burning, undefined);
  assert.equal(loaded.state, 'injured');
  assert.ok(s.incidents.find((inc) => inc.id === injury.id).timer > 89);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('unrescued visitors die and trigger the existing police/coroner response, not game over', () => {
  const s = state();
  const p = person(s, 5);
  sim.igniteActor(s, 'person', p.id);
  advance(s, 22);
  assert.equal(s.over, null);
  assert.ok(!s.people.includes(p));
  assert.ok(s.incidents.some((inc) => inc.type === 'corpse' && inc.visitorDeath));
  assert.ok(!s.incidents.some((inc) => inc.burnVictim?.id === p.id));
  assert.ok(s.responders.some((r) => r.kind === 'police'));
  assert.ok(s.responders.some((r) => r.kind === 'coroner'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('burning aliens can be rescued and treated or die from serious burns', () => {
  for (const rescue of [true, false]) {
    let s = state();
    const a = alien(s);
    a.hp = rescue ? 30 : 5;
    const burning = sim.igniteActor(s, 'alien', a.id);
    if (rescue) spray(s, burning);
    advance(s, rescue ? 3 : 22);
    if (rescue) {
      assert.equal(a.burning, undefined);
      assert.equal(a.state, 'ko');
      const injury = s.incidents.find((inc) => inc.burnVictim?.kind === 'alien');
      assert.equal(injury.severity, 'medium');
      const medic = s.crew.find((c) => c.role === 'medic');
      Object.assign(medic, { state: 'idle', floor: a.floor, x: a.x });
      advance(s, 6);
      assert.ok(!a.burnInjury);
      assert.ok(a.hp > 0);
    } else {
      assert.equal(a.state, 'dead');
      assert.ok(s.incidents.some((inc) => inc.type === 'corpse' && /Doodlosaur/.test(inc.victim)));
    }
    assert.doesNotThrow(() => { s = sim.deserialize(sim.serialize(s)); });
  }
});

test('firefighters prioritize and rescue burning casualties without entering flames', () => {
  const s = state();
  const p = person(s);
  const burning = sim.igniteActor(s, 'person', p.id);
  assert.equal(sim.callService(s, 'firebrigade').ok, true);
  const r = s.responders[0];
  Object.assign(r, { phase: 'travel', floor: 5, x: p.x - 32, t: 0 });
  advance(s, 3.2);
  assert.ok(!s.incidents.includes(burning));
  assert.equal(p.burning, undefined);
  assert.equal(s.incidents.find((inc) => inc.personVictim === p.id).severity, 'light');
});

test('burning casualties can ignite other people and floors, with bounded contact intervals', () => {
  let contacts = 0;
  let spread = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = state(seed);
    const p = person(s);
    const nearby = person(s);
    Object.assign(p, { state: 'knockedOut', knockoutT: 30, knockoutState: 'walkOut' });
    Object.assign(nearby, { state: 'knockedOut', knockoutT: 30, knockoutState: 'walkOut' });
    sim.igniteActor(s, 'person', p.id);
    advance(s, 0.95);
    assert.equal(nearby.hp, 100);
    advance(s, 0.05);
    assert.equal(nearby.hp, 95);
    if (nearby.burning) contacts++;
    advance(s, 3);
    if (s.incidents.some((inc) => inc.type === 'fire' && inc.source === 'burning')) spread++;
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
  assert.ok(contacts > 0 && contacts < 40);
  assert.ok(spread > 0 && spread < 40);
});
