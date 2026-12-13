const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
require('../js/render.js');
const { sim, config, locale, render } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function setup(seed = 41) {
  const s = sim.createState(seed);
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  return s;
}

function visitor(s, kind = 'regular') {
  const p = sim.spawnPerson(s, 4, 8, kind);
  Object.assign(p, { floor: 4, x: 200, state: 'waiting', waited: 0, patience: 100, replan: 1 });
  return p;
}

test('every 3000 SHP queues exactly one visit, even across saves and overlapping milestones', () => {
  const s = setup();
  s.shp = 2999;
  s.poisoningMilestone = 5;
  advance(s, 0.05);
  assert.equal(s.incidents.filter((i) => i.type === 'daniel').length, 0);
  s.shp = 3000;
  advance(s, 0.05);
  const first = s.incidents.find((i) => i.type === 'daniel');
  assert.ok(first);
  assert.equal(s.danielMilestone, 1);
  s.shp = 9000;
  s.poisoningMilestone = 5;
  advance(s, 0.05);
  assert.equal(s.danielMilestone, 1);
  let loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.danielMilestone, 1);
  for (const milestone of [2, 3]) {
    loaded.incidents.find((i) => i.type === 'daniel').age = 179.99;
    advance(loaded, 0.05);
    assert.ok(!loaded.incidents.some((i) => i.type === 'daniel'));
    advance(loaded, 0.05);
    assert.equal(loaded.danielMilestone, milestone);
    assert.equal(loaded.incidents.filter((i) => i.type === 'daniel').length, 1);
    loaded = sim.deserialize(sim.serialize(loaded));
  }
  loaded.incidents.find((i) => i.type === 'daniel').age = 179.99;
  advance(loaded, 1);
  assert.ok(!loaded.incidents.some((i) => i.type === 'daniel'));
  const legacy = JSON.parse(sim.serialize(loaded));
  delete legacy.danielMilestone;
  const migrated = sim.deserialize(JSON.stringify(legacy));
  assert.equal(migrated.danielMilestone, 3);
  advance(migrated, 0.05);
  assert.ok(!migrated.incidents.some((i) => i.type === 'daniel'));
});

test('ordinary visitor encounters roll 20% once on contact and create treatable light or medium injury', () => {
  let successes = 0;
  const strikeTypes = new Set();
  const severities = new Set();
  for (let seed = 0; seed < 100; seed++) {
    const s = setup();
    const p = visitor(s);
    const inc = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
    s.seed = seed;
    const expected = sim._rnd({ seed }) < 0.2;
    advance(s, 0.05);
    assert.equal(p.state === 'injured', expected, 'seed ' + seed);
    assert.deepEqual(inc.seenPeople, [p.id]);
    if (expected) {
      successes++;
      assert.equal(inc.strikeT, 0.8);
      const injury = s.incidents.find((i) => i.id === p.injury);
      assert.equal(injury.personVictim, p.id);
      severities.add(injury.severity);
      const log = s.events.find((event) => event.text?.includes('knocked out'));
      strikeTypes.add(log.text.includes('elbow strike') ? 'elbow' : 'kick');
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    } else {
      s.seed = 7;
      advance(s, 0.05);
      assert.notEqual(p.state, 'injured', 'no repeated rolls while still nearby');
    }
  }
  assert.ok(successes > 0 && successes < 100);
  assert.deepEqual([...severities].sort(), ['light', 'medium']);
  assert.deepEqual([...strikeTypes].sort(), ['elbow', 'kick']);
});

test('ordinary Daniel knockout victims recover after 30 seconds or earlier with medical help', () => {
  const chance = config.TUNING.danielInjuryChance;
  config.TUNING.danielInjuryChance = 1;
  try {
    for (const treatment of ['none', 'medic', 'medkit', 'advancedMedkit']) {
      const s = setup();
      const p = visitor(s);
      const daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
      advance(s, 0.05);
      const injury = s.incidents.find((inc) => inc.id === p.injury);
      assert.equal(injury.danielKnockoutT, 30);
      Object.assign(daniel, { floor: 10, x: 200 });
      const loaded = sim.deserialize(sim.serialize(s));
      advance(s, 4);
      advance(loaded, 4);
      assert.equal(sim.serialize(loaded), sim.serialize(s));
      if (treatment === 'none') {
        advance(s, 25.95);
        assert.equal(p.state, 'injured');
        advance(s, 0.05);
      } else {
        const worker = s.crew.find((c) => c.role === (treatment === 'medic' ? 'medic' : 'manager'));
        Object.assign(worker, { state: 'idle', floor: 4, x: 200 });
        if (treatment !== 'medic') {
          worker.item = { type: treatment, uses: 1 };
          const action = sim.crewActions(s, worker.id, 4, 200)
            .find((option) => option.intent?.type === 'use' && option.intent.inc === injury.id);
          assert.ok(action, treatment);
          assert.equal(sim.performAction(s, worker.id, action), true);
        }
        advance(s, treatment === 'medic' ? 6 : 6.1);
      }
      assert.ok(!s.incidents.includes(injury), treatment);
      assert.notEqual(p.state, 'injured');
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
  } finally {
    config.TUNING.danielInjuryChance = chance;
  }
});

test('medics and medikits can revive Daniel knockout victims without removing their identity', () => {
  const chance = config.TUNING.danielSpecialChance;
  config.TUNING.danielSpecialChance = 1;
  try {
    for (const kind of ['person', 'incident']) for (const treatment of ['medic', 'medkit', 'advancedMedkit']) {
      const s = setup();
      const daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
      const target = kind === 'person' ? visitor(s, 'ceo') : sim.addIncident(s, 'intruder', 4, 200);
      advance(s, 0.05);
      assert.ok(target.knockoutT > 0);
      Object.assign(daniel, { floor: 10, x: 200 });
      const worker = s.crew.find((c) => c.role === (treatment === 'medic' ? 'medic' : 'manager'));
      Object.assign(worker, { state: 'idle', floor: 4, x: 180 });
      if (treatment !== 'medic') worker.item = { type: treatment, uses: 1 };
      const action = sim.crewActions(s, worker.id, 4, 200).find((option) =>
        option.intent?.type === 'reviveDaniel' && option.intent.kind === kind && option.intent.useKit === (treatment !== 'medic'));
      assert.ok(action, kind + '/' + treatment);
      assert.equal(sim.performAction(s, worker.id, action), true);
      const restored = sim.deserialize(sim.serialize(s));
      const duration = treatment === 'medic' ? 4 : 7;
      advance(s, duration);
      advance(restored, duration);
      assert.equal(sim.serialize(s), sim.serialize(restored));
      assert.equal(target.knockoutT, undefined);
      if (kind === 'person') assert.equal(target.state, 'waiting');
      else assert.ok(s.incidents.includes(target));
      if (treatment !== 'medic') assert.equal(worker.item, null);
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
  } finally {
    config.TUNING.danielSpecialChance = chance;
  }
});

test('all staff revive knocked-out visitors in role-specific time and preserve their journey', () => {
  for (const [role, duration] of [['medic', 3], ['manager', 6], ['janitor', 10], ['technician', 10], ['security', 10]]) {
    const s = setup();
    const p = visitor(s, 'ceo');
    Object.assign(p, { state: 'knockedOut', knockoutState: 'waiting', knockoutT: 30, knockoutCause: 'santa' });
    if (role === 'security') {
      s.day = 3;
      s.money = 100000;
      s.upgrades.cctv = true;
      s.upgrades.securityBooth = true;
    }
    const worker = role === 'security' ? sim.hire(s, 'security').crew : s.crew.find((c) => c.role === role);
    Object.assign(worker, { state: 'idle', floor: 4, x: 200 });
    const action = sim.crewActions(s, worker.id, 4, 200).find((a) =>
      a.intent?.type === 'reviveDaniel' && a.intent.id === p.id && !a.intent.useKit);
    assert.ok(action, role);
    assert.equal(sim.performAction(s, worker.id, action), true);
    advance(s, 0.05);
    assert.equal(worker.goal?.intent?.progress, 0);
    advance(s, duration - 0.1);
    assert.equal(p.state, 'knockedOut', role);
    const restored = sim.deserialize(sim.serialize(s));
    advance(s, 0.1);
    advance(restored, 0.1);
    assert.equal(sim.serialize(restored), sim.serialize(s), role);
    assert.ok(s.people.includes(p), role);
    assert.equal(p.state, 'waiting', role);
    assert.equal(p.dest, 8, role);
    assert.equal(p.knockoutCause, undefined);
  }
});

test('staff revival of ordinary knockout injuries takes role-specific time and keeps the visitor', () => {
  for (const [role, duration] of [['medic', 3], ['manager', 6], ['janitor', 10]]) {
    const s = setup();
    const p = visitor(s);
    const injury = sim.addIncident(s, 'injury', 4, p.x, {
      severity: 'medium', victim: p.name, personVictim: p.id, danielKnockoutT: 30,
    });
    Object.assign(p, { state: 'injured', injury: injury.id });
    const worker = s.crew.find((c) => c.role === role);
    Object.assign(worker, { state: 'idle', floor: 4, x: p.x });
    const action = sim.crewActions(s, worker.id, 4, p.x).find((a) => a.intent?.type === 'incident' && a.intent.id === injury.id);
    assert.ok(action, role);
    assert.equal(sim.performAction(s, worker.id, action), true);
    advance(s, 0.05);
    const started = injury.progress;
    advance(s, duration - 0.15);
    assert.ok(s.incidents.includes(injury), role);
    assert.ok(injury.progress > started, role);
    advance(s, 0.2);
    assert.ok(!s.incidents.includes(injury), role);
    assert.ok(s.people.includes(p), role);
    assert.notEqual(p.state, 'injured', role);
    assert.equal(p.dest, 8, role);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('replacing a revival order interrupts treatment and leaves the target in place', () => {
  const s = setup();
  const p = visitor(s, 'ceo');
  Object.assign(p, { state: 'knockedOut', knockoutState: 'waiting', knockoutT: 30 });
  const worker = s.crew.find((c) => c.role === 'manager');
  Object.assign(worker, { state: 'idle', floor: 4, x: 200 });
  const action = sim.crewActions(s, worker.id, 4, 200).find((a) => a.intent?.type === 'reviveDaniel' && a.intent.id === p.id);
  assert.equal(sim.performAction(s, worker.id, action), true);
  advance(s, 2);
  assert.ok(worker.goal.intent.progress > 0);
  assert.equal(sim.commandCrew(s, worker.id, 4, 350), true);
  advance(s, 7);
  assert.equal(p.state, 'knockedOut');
  assert.ok(s.people.includes(p));
});

test('medikit revival waits for treatment, persists mid-action and consumes the kit only on success', () => {
  const s = setup();
  const p = visitor(s);
  const injury = sim.addIncident(s, 'injury', 4, p.x, {
    severity: 'medium', victim: p.name, personVictim: p.id, danielKnockoutT: 30,
  });
  Object.assign(p, { state: 'injured', injury: injury.id });
  const worker = s.crew.find((c) => c.role === 'manager');
  Object.assign(worker, { state: 'idle', floor: 4, x: p.x, item: { type: 'medkit', uses: 1 } });
  const action = sim.crewActions(s, worker.id, 4, p.x).find((a) => a.intent?.type === 'use' && a.intent.inc === injury.id);
  assert.equal(sim.performAction(s, worker.id, action), true);
  advance(s, 0.05);
  advance(s, 5.9);
  assert.ok(s.incidents.includes(injury));
  assert.equal(worker.item.type, 'medkit');
  const restored = sim.deserialize(sim.serialize(s));
  const invalid = JSON.parse(sim.serialize(s));
  invalid.crew.find((c) => c.id === worker.id).goal.intent.progress = -1;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  advance(s, 0.1);
  advance(restored, 0.1);
  assert.equal(sim.serialize(restored), sim.serialize(s));
  assert.ok(!s.incidents.includes(injury));
  assert.ok(s.people.includes(p));
  assert.equal(worker.item, null);
});

test('Daniel-knocked-out ghosts and visitors knocked out by Santa can be revived', () => {
  const s = setup();
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 1 });
  ghost.knockoutT = 20;
  const santaVictim = visitor(s, 'ceo');
  Object.assign(santaVictim, { state: 'knockedOut', knockoutState: 'waiting', knockoutT: 20, knockoutCause: 'santa', x: 220 });
  const medic = s.crew.find((c) => c.role === 'medic');
  Object.assign(medic, { state: 'idle', floor: 4, x: 180 });
  const action = sim.crewActions(s, medic.id, 4, 200).find((option) =>
    option.intent?.type === 'reviveDaniel' && option.intent.id === ghost.id);
  assert.ok(action);
  assert.ok(sim.crewActions(s, medic.id, 4, 220).some((option) =>
    option.intent?.type === 'reviveDaniel' && option.intent.id === santaVictim.id));
  assert.equal(sim.performAction(s, medic.id, action), true);
  advance(s, 4);
  assert.equal(ghost.knockoutT, undefined);
  assert.ok(s.incidents.includes(ghost));
  assert.equal(santaVictim.state, 'knockedOut');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('other staff lose half their current stamina once and flee into the hideout', () => {
  const s = setup();
  const inc = sim.addIncident(s, 'daniel', 0, 100, { targetX: 360 });
  const workers = s.crew.filter((c) => c.role !== 'manager');
  for (const c of workers) Object.assign(c, { state: 'idle', floor: 0, x: 100, stamina: 80, patrol: true });
  advance(s, 0.05);
  for (const c of workers) {
    assert.ok(Math.abs(c.stamina - (80 - 5 * 0.05 * 3 / 60) / 2) < 1e-8);
    assert.equal(c.goal.intent.type, 'hide');
    assert.equal(c.patrol, false);
    assert.ok(inc.seenCrew.includes(c.id));
  }
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 600 && workers.some((c) => c.state !== 'hidden'); i++) advance(s, 0.1);
  assert.ok(workers.every((c) => c.state === 'hidden' && c.floor === 1));
  assert.ok(workers.every((c) => c.stamina > 30));
});

test('special visitor encounters use a single 30% roll and knocked-out visitors recover', () => {
  for (let seed = 0; seed < 100; seed++) {
    const s = setup();
    const p = visitor(s, 'ceo');
    const daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
    s.seed = seed;
    const expected = sim._rnd({ seed }) < 0.3;
    advance(s, 0.05);
    assert.equal(p.state === 'knockedOut', expected, 'seed ' + seed);
    assert.deepEqual(daniel.seenPeople, [p.id]);
    if (expected) {
      assert.equal(daniel.strikeT, 0.8);
      const restored = sim.deserialize(sim.serialize(s));
      const recovered = restored.people.find((person) => person.id === p.id);
      advance(restored, 29.95);
      assert.equal(recovered.state, 'knockedOut');
      advance(restored, 0.05);
      assert.equal(recovered.state, 'waiting');
      assert.equal(recovered.knockoutT, undefined);
    } else {
      s.seed = 7;
      advance(s, 0.05);
      assert.notEqual(p.state, 'knockedOut');
    }
  }
});

test('all human special incident characters can be knocked out, pause, recover and retain their identity', () => {
  const chance = config.TUNING.danielSpecialChance;
  config.TUNING.danielSpecialChance = 1;
  try {
    for (const type of ['intruder', 'robber', 'bum', 'disruptor', 'scumbag', 'marauder', 'blobfish', 'dick']) {
      const s = setup();
      s.day = 20;
      s.shp = 1000;
      s.danielMilestone = 1;
      s.poisoningMilestone = 2;
      const daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
      const special = type === 'disruptor' ? sim.spawnRandomIncident(s, type) :
        sim.addIncident(s, type, 4, 200, type === 'bum' ? { hopT: 6 } : {});
      Object.assign(special, { floor: 4, x: 200 });
      const manager = s.crew[0];
      Object.assign(manager, { state: 'idle', floor: 10, x: 100, follow: special.id, task: special.id });
      advance(s, 0.05);
      assert.ok(special.knockoutT > 0, type);
      assert.equal(daniel.strikeT, 0.8, type);
      assert.deepEqual(daniel.seenSpecial, [special.id]);
      assert.equal(manager.follow, null, type);
      assert.equal(manager.task, null, type);
      const loaded = sim.deserialize(sim.serialize(s));
      const restored = loaded.incidents.find((i) => i.id === special.id);
      const x = restored.x;
      advance(loaded, 25);
      assert.ok(restored.knockoutT > 0, type);
      assert.equal(restored.x, x, type);
      advance(loaded, 5);
      assert.equal(restored.knockoutT, undefined, type);
      assert.equal(restored.type, type);
      assert.ok(loaded.incidents.includes(restored));
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(loaded)), type);
    }
  } finally {
    config.TUNING.danielSpecialChance = chance;
  }
});

test('Daniel strikes toward a knockout victim even when roaming the other way', () => {
  const chance = config.TUNING.danielInjuryChance;
  config.TUNING.danielInjuryChance = 1;
  try {
    for (const direction of [-1, 1]) {
      const s = setup();
      const p = visitor(s);
      p.x = 200 + direction * 10;
      const daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 200 - direction * 100 });
      advance(s, 0.05);
      assert.equal(p.state, 'injured');
      assert.equal(daniel.strikeT, 0.8);
      assert.equal(daniel.strikeFace, direction);
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
      advance(s, 0.9);
      assert.equal(daniel.strikeT, 0);
    }
  } finally {
    config.TUNING.danielInjuryChance = chance;
  }
});

test('special incident encounters also use the exact 30% threshold without repeated rolls', () => {
  for (let seed = 0; seed < 100; seed++) {
    const s = setup();
    const daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
    const other = sim.addIncident(s, 'robber', 4, 200);
    s.seed = seed;
    const expected = sim._rnd({ seed }) < 0.3;
    advance(s, 0.05);
    assert.equal(other.knockoutT > 0, expected, 'seed ' + seed);
    assert.deepEqual(daniel.seenSpecial, [other.id]);
    if (!expected) {
      s.seed = 7;
      advance(s, 0.05);
      assert.equal(other.knockoutT, undefined);
    }
  }
});

test('a new meeting after separation permits another roll, including after loading', () => {
  const chance = config.TUNING.danielSpecialChance;
  config.TUNING.danielSpecialChance = 0;
  try {
    let s = setup();
    const p = visitor(s, 'ceo');
    let daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
    advance(s, 0.05);
    assert.equal(p.state, 'waiting');
    s = sim.deserialize(sim.serialize(s));
    const target = s.people.find((person) => person.id === p.id);
    daniel = s.incidents.find((inc) => inc.type === 'daniel');
    target.x = 280;
    advance(s, 0.05);
    assert.deepEqual(daniel.seenPeople, []);
    target.x = daniel.x;
    config.TUNING.danielSpecialChance = 1;
    advance(s, 0.05);
    assert.equal(target.state, 'knockedOut');
  } finally {
    config.TUNING.danielSpecialChance = chance;
  }
});

test('special drug visitors and the lovers retain valid journeys after knockouts', () => {
  const chance = config.TUNING.danielSpecialChance;
  config.TUNING.danielSpecialChance = 1;
  try {
    for (const kind of ['bigot', 'drunk', 'drugvisitor']) {
      const s = setup();
      s.day = 11;
      const p = visitor(s, kind);
      sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
      advance(s, 0.05);
      assert.equal(p.state, 'knockedOut', kind);
      const loaded = sim.deserialize(sim.serialize(s));
      advance(loaded, config.TUNING.danielKnockoutSeconds);
      assert.notEqual(loaded.people.find((person) => person.id === p.id).state, 'knockedOut');
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(loaded)), kind);
    }
    const s = setup();
    const date = sim.spawnLovers(s);
    const pair = s.people.filter((p) => date.ids.includes(p.id));
    sim.addIncident(s, 'daniel', 0, 27, { targetX: 360 });
    advance(s, 0.05);
    assert.equal(s.lovers, null);
    assert.ok(pair.every((p) => p.state === 'knockedOut'));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  } finally {
    config.TUNING.danielSpecialChance = chance;
  }
});

test('animals, the Shadow and elevator occupants are not knocked out', () => {
  const chance = config.TUNING.danielSpecialChance;
  config.TUNING.danielSpecialChance = 1;
  try {
    const s = setup();
    const dog = visitor(s, 'dog');
    const ceo = visitor(s, 'ceo');
    ceo.state = 'riding';
    const shadow = sim.addIncident(s, 'shadow', 4, 200);
    const daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
    advance(s, 0.05);
    assert.notEqual(dog.state, 'knockedOut');
    assert.notEqual(ceo.state, 'knockedOut');
    assert.equal(shadow.knockoutT, undefined);
    assert.deepEqual(daniel.seenPeople, []);
    assert.deepEqual(daniel.seenSpecial, []);
  } finally {
    config.TUNING.danielSpecialChance = chance;
  }
});

test('visible ghosts scare Daniel away or are knocked out at the exact 50% threshold', () => {
  for (const basement of [false, true]) {
    let fled = 0;
    for (let seed = 0; seed < 100; seed++) {
      const s = setup();
      if (basement) s.day = config.TUNING.basementShift;
      const daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
      const ghost = sim.addIncident(s, 'ghost', 4, 200, basement
        ? { basement: true, hidden: false, mode: 'idle', moveT: 100 } : {});
      if (basement) Object.assign(ghost, { floor: 4, x: 200, hidden: false, mode: 'idle', moveT: 100 });
      const manager = s.crew[0];
      manager.follow = daniel.id;
      s.seed = seed;
      const shouldFlee = sim._rnd({ seed }) < 0.5;
      advance(s, 0.05);
      assert.equal(!s.incidents.includes(daniel), shouldFlee, 'seed ' + seed);
      if (shouldFlee) {
        fled++;
        assert.equal(manager.follow, null);
        assert.equal(ghost.knockoutT, undefined);
        assert.ok(s.events.some((event) => event.text?.includes('scared Daniel')));
      } else {
        assert.ok(ghost.knockoutT >= 29.95 && ghost.knockoutT <= 30);
        assert.equal(daniel.strikeT, 0.8);
        assert.ok(s.events.some((event) => event.text?.includes('flying scissor elbow strike')));
        assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
      }
    }
    assert.ok(fled > 0 && fled < 100);
  }
});

test('hidden and distant ghosts do not encounter Daniel', () => {
  const s = setup();
  const daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
  const hidden = sim.addIncident(s, 'ghost', 4, 200, { basement: true, hidden: true, mode: 'hidden', moveT: 100 });
  const distant = sim.addIncident(s, 'ghost', 5, 200);
  advance(s, 0.05);
  assert.ok(s.incidents.includes(daniel));
  assert.equal(hidden.knockoutT, undefined);
  assert.equal(distant.knockoutT, undefined);
  assert.deepEqual(daniel.seenSpecial, []);
});

test('knocked-out ghosts release visitors, stay inactive and can be swept by janitors', () => {
  for (const basement of [false, true]) {
    const s = setup();
    if (basement) s.day = config.TUNING.basementShift;
    const daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
    const ghost = sim.addIncident(s, 'ghost', 4, 200, basement
      ? { basement: true, hidden: false, mode: 'idle', moveT: 100 } : {});
    if (basement) Object.assign(ghost, { floor: 4, x: 200, hidden: false, mode: 'idle', moveT: 100 });
    const frozen = visitor(s);
    frozen.frozenBy = ghost.id;
    frozen.freezeT = 20;
    const manager = s.crew[0];
    Object.assign(manager, { state: 'idle', floor: 4, x: 230, task: ghost.id, follow: ghost.id, stamina: 100 });
    s.seed = 41;
    advance(s, 0.05);
    assert.ok(ghost.knockoutT > 0);
    assert.equal(frozen.frozenBy, null);
    assert.equal(manager.follow, null);
    assert.equal(manager.task, null);
    assert.equal(sim.canHelp(manager, ghost), false);
    const x = ghost.x;
    advance(s, 3);
    assert.equal(ghost.x, x);
    assert.equal(frozen.frozenBy, null);
    assert.equal(manager.terrified, 0);
    assert.ok(manager.stamina > 99);
    const janitor = s.crew[1];
    Object.assign(janitor, { state: 'idle', floor: 4, x: 200 });
    assert.equal(sim.canHelp(janitor, ghost), true);
    const action = sim.crewActions(s, janitor.id, 4, ghost.x)
      .find((item) => item.intent?.id === ghost.id);
    assert.match(action.label, /Sweep/);
    assert.equal(sim.performAction(s, janitor.id, action), true);
    advance(s, 2);
    assert.ok(ghost.progress > 0);
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, 8);
    advance(loaded, 8);
    assert.equal(sim.serialize(loaded), sim.serialize(s));
    assert.ok(!s.incidents.includes(ghost));
    assert.ok(janitor.xp > 0);
    assert.ok(s.events.some((event) => event.text?.includes('swept away by a janitor')));
    assert.ok(daniel.strikeT === 0);
  }
});

test('ghosts recover after 30 seconds, clear unfinished sweeps and resume normal behavior', () => {
  const s = setup();
  s.day = config.TUNING.basementShift;
  const daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { basement: true, hidden: false, mode: 'idle', moveT: 100 });
  Object.assign(ghost, { floor: 4, x: 200, hidden: false, mode: 'idle', moveT: 100 });
  s.seed = 41;
  advance(s, 0.05);
  const janitor = s.crew[1];
  Object.assign(janitor, { state: 'idle', floor: 8, x: 200, follow: ghost.id, task: ghost.id });
  ghost.progress = 2;
  const loaded = sim.deserialize(sim.serialize(s));
  for (const value of [-1, 0, 30.1]) {
    const save = JSON.parse(sim.serialize(s));
    save.incidents.find((i) => i.id === ghost.id).knockoutT = value;
    assert.throws(() => sim.deserialize(JSON.stringify(save)), /Invalid/);
  }
  const invalidProgress = JSON.parse(sim.serialize(s));
  invalidProgress.incidents.find((i) => i.id === ghost.id).progress = config.INCIDENTS.ghost.work;
  assert.throws(() => sim.deserialize(JSON.stringify(invalidProgress)), /Invalid/);
  advance(s, 29.9);
  advance(loaded, 29.9);
  assert.ok(ghost.knockoutT > 0);
  advance(s, 0.15);
  advance(loaded, 0.15);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.equal(ghost.knockoutT, undefined);
  assert.equal(ghost.progress, 0);
  assert.equal(janitor.follow, null);
  assert.equal(janitor.task, null);
  assert.equal(sim.canHelp(janitor, ghost), false);
  assert.ok(s.incidents.includes(daniel));
});

test('only knocked-out ghosts of tier 1 or 2 can be swept by a janitor', () => {
  for (const tier of [1, 2, 3, 4]) {
    const s = setup();
    const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier, knockoutT: 30 });
    const janitor = s.crew[1];
    Object.assign(janitor, { state: 'idle', floor: 4, x: 200, follow: ghost.id });
    assert.equal(sim.canHelp(janitor, ghost), tier <= 2);
    advance(s, 10);
    assert.equal(s.incidents.includes(ghost), tier >= 3);
    if (tier >= 3) assert.equal(ghost.progress, 0);
  }
});

test('Daniel finishes his strike animation even while in a stamina battle', () => {
  const s = setup();
  const daniel = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360, strikeT: 0.8 });
  const manager = s.crew[0];
  Object.assign(manager, { state: 'idle', floor: 4, x: 200, follow: daniel.id });
  advance(s, 1);
  assert.equal(daniel.strikeT, 0);
  assert.ok(daniel.stamina < 100);
});

test('manager and security can win stamina battles, police cannot intervene, and exhaustion interrupts a fight', () => {
  for (const role of ['manager', 'security']) {
    const s = setup();
    s.day = 3;
    s.money = 10000;
    Object.assign(s.upgrades, { cctv: true, securityBooth: true });
    const c = role === 'manager' ? s.crew[0] : sim.hire(s, 'security').crew;
    Object.assign(c, { state: 'idle', floor: 4, x: 200, stamina: 100, patrol: false });
    const inc = sim.addIncident(s, 'daniel', 4, 200, { targetX: 360 });
    c.follow = inc.id;
    assert.equal(sim.canHelp(c, inc), true);
    assert.ok(s.crew.filter((other) => other !== c).every((other) => !sim.canHelp(other, inc)));
    assert.equal(sim.callService(s, 'police').ok, false);
    assert.ok(sim.crewActions(s, c.id, 4, 200).some((a) => a.intent?.id === inc.id && /stamina battle/.test(a.label)));
    const hp = c.hp;
    advance(s, 5);
    assert.ok(inc.stamina < 100 && c.stamina < 100);
    assert.equal(c.hp, hp);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    advance(s, 8);
    assert.equal(inc.detained, true);
    assert.equal(s.responders.find((r) => r.inc === inc.id).kind, 'police');
    assert.ok(c.stamina > 0);
  }
  const s = setup();
  const manager = s.crew[0];
  Object.assign(manager, { state: 'idle', floor: 4, x: 200, stamina: 2 });
  const inc = sim.addIncident(s, 'daniel', 4, 200);
  manager.follow = inc.id;
  advance(s, 1);
  assert.equal(manager.exhausted, true);
  assert.equal(manager.goal.intent.type, 'sleep');
  assert.ok(s.incidents.includes(inc));
});

test('the manager only starts a fight when assigned, so nearby staff can flee on encounter', () => {
  const s = setup();
  const manager = s.crew[0];
  const janitor = s.crew[1];
  Object.assign(manager, { state: 'idle', floor: 0, x: 100 });
  Object.assign(janitor, { state: 'idle', floor: 0, x: 100 });
  const inc = sim.addIncident(s, 'daniel', 0, 100, { targetX: 360 });
  advance(s, 0.05);
  assert.equal(inc.stamina, 100);
  assert.equal(janitor.goal.intent.type, 'hide');
  assert.ok(manager.stamina > 99);
  assert.equal(sim.performAction(s, manager.id, sim.crewActions(s, manager.id, 0, inc.x)
    .find((action) => action.intent?.id === inc.id)), true);
  advance(s, 1);
  assert.ok(inc.stamina < 100);
});

test('Daniel roams across floors, times out at 180 seconds and battle state resumes deterministically', () => {
  const s = setup();
  const inc = sim.addIncident(s, 'daniel', 0, sim.HALL_X, {
    mode: 'stairs', targetFloor: 2, targetX: sim.HALL_X,
  });
  advance(s, config.TUNING.stairsSecondsPerFloor + 0.05);
  assert.equal(inc.floor, 1);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 4);
  advance(loaded, 4);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  inc.age = 179.9;
  advance(s, 0.05);
  assert.ok(s.incidents.includes(inc));
  advance(s, 0.05);
  assert.ok(!s.incidents.includes(inc));
  for (const change of [
    (save) => { save.incidents[0].stamina = -1; },
    (save) => { save.incidents[0].seenPeople = [2, 2]; },
    (save) => { save.incidents[0].mode = 'flying'; },
    (save) => { save.danielMilestone = 1; },
  ]) {
    const save = JSON.parse(sim.serialize(loaded));
    change(save);
    assert.throws(() => sim.deserialize(JSON.stringify(save)), /Invalid/);
  }
});

test('new Daniel S. controls and events translate into Polish', () => {
  locale.setLanguage('pl');
  assert.match(locale.t('Challenge Daniel S. (stamina battle)'), /starcie na energię/);
  assert.match(locale.t('Daniel S. arrived at the 1400 SHP milestone.'), /1400 PK/);
  assert.match(locale.t('Daniel S. knocked out Ola with a groin kick. Send medical help.'), /Ola.*kopnięcie/);
  assert.match(locale.t('Jan lost half their stamina to Daniel S. and fled to the staff hideout.'), /Jan.*połowę energii/);
  assert.match(locale.t('Daniel S. knocked out Blobfish in a clash. They will recover shortly.'), /nokautuje/);
  assert.match(locale.t('A ghost scared Daniel S. out of the building!'), /Duch wystraszył/);
  assert.match(locale.t('Daniel S. knocked out a ghost with a flying scissor elbow strike! Send a janitor to sweep it away.'), /latającym nożycowym/);
  assert.match(locale.t('Sweep away the knocked-out ghost'), /Zamieć/);
  locale.setLanguage('en');
});

test('Daniel is drawn on tiptoes with outlined shorts and visible hems without mutating state', () => {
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
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const s = setup();
    const daniel = sim.addIncident(s, 'daniel', 4, 200);
    const draw = (t) => {
      rectangles.length = 0;
      const before = sim.serialize(s);
      renderer.draw(s, t, 0);
      assert.equal(sim.serialize(s), before);
      return rectangles.slice();
    };
    const first = draw(0);
    const second = draw(0.2);
    const y = render.feetY(4);
    assert.ok(first.some((r) => r.color === '#2775bd' && r.x === 199 && r.y === y - 9));
    assert.ok(first.some((r) => r.color === '#17191f' && r.x === 197 && r.y === y - 8 && r.width === 7 && r.height === 5));
    assert.ok(first.some((r) => r.color === '#394252' && r.x === 198 && r.y === y - 7 && r.width === 5 && r.height === 3));
    assert.equal(first.filter((r) => r.color === '#69758a' && r.y === y - 4 && r.width === 2).length, 2);
    assert.ok(first.some((r) => r.color === '#e5c76b' && r.x === 199));
    const toes = (rows) => rows.filter((r) => r.color === '#f0c9a7' && r.y === y - 2 && r.width === 2);
    assert.equal(toes(first).length, 2);
    assert.notDeepEqual(toes(first), toes(second));
    const ghost = sim.addIncident(s, 'ghost', 4, 220);
    ghost.knockoutT = 29;
    daniel.strikeT = 0.8;
    daniel.progress = 50;
    daniel.stamina = 50;
    const attack = draw(0);
    assert.ok(attack.some((r) => r.color === '#17191f' && r.x === 197 && r.y === y - 12 && r.width === 7 && r.height === 5));
    const ghostStyle = config.GHOST_TIERS[ghost.tier];
    assert.ok(attack.some((r) => r.color === ghostStyle.color && r.x === 220 - Math.floor(ghostStyle.width / 2) &&
      r.y === y - 4 && r.width === ghostStyle.width));
    assert.ok(attack.some((r) => r.color === '#f0c9a7' && r.x === 203 && r.y === y - 13 && r.width === 5));
    const checkBars = (rows, x, feet) => {
      assert.ok(rows.some((r) => r.color === '#ef5350' && r.x === x - 9 && r.y === feet - 39 && r.width === 9));
      assert.ok(rows.some((r) => r.color === '#4caf50' && r.x === x - 9 && r.y === feet - 35 && r.width === 9));
      assert.ok(!rows.some((r) => r.color === '#4caf50' && r.x === x - 7 && r.y === feet - 11));
    };
    checkBars(attack, 200, y);
    Object.assign(daniel, { mode: 'stairs', targetFloor: 5, stairsT: config.TUNING.stairsSecondsPerFloor / 2 });
    checkBars(draw(0), 8, y - Math.round(config.FLOOR_H / 2));
  } finally {
    globalThis.document = previous;
  }
});

test('knocked-out people, ghosts and injured people show animated white stars until recovery', () => {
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
    for (const kind of ['person', 'ghost', 'special', 'injury', 'crew', 'crew-injury']) {
      const s = setup();
      const x = 230, floor = 4, y = render.feetY(floor);
      let recover;
      if (kind === 'person') {
        const p = sim.spawnPerson(s, floor, 8, 'ceo');
        Object.assign(p, { floor, x, state: 'knockedOut', knockoutT: 15, knockoutState: 'waiting' });
        recover = () => { p.state = 'waiting'; };
      } else if (kind === 'ghost' || kind === 'special') {
        const inc = sim.addIncident(s, kind === 'ghost' ? 'ghost' : 'marauder', floor, x);
        inc.knockoutT = 15;
        recover = () => { delete inc.knockoutT; };
      } else if (kind === 'injury') {
        const inc = sim.addIncident(s, 'injury', floor, x);
        recover = () => { s.incidents = s.incidents.filter((other) => other !== inc); };
      } else {
        const crew = s.crew[0];
        Object.assign(crew, { floor, x, state: 'down', hp: 0 });
        if (kind === 'crew-injury') sim.addIncident(s, 'injury', floor, x, { crewVictim: crew.id });
        recover = () => {
          crew.state = 'idle';
          s.incidents = s.incidents.filter((inc) => inc.crewVictim !== crew.id);
        };
      }
      const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
      const draw = (t) => {
        rectangles.length = 0;
        const before = sim.serialize(s);
        renderer.draw(s, t, 0);
        assert.equal(sim.serialize(s), before);
        return rectangles.filter((r) => r.color === '#ffffff' && r.width === 3 && r.height === 1 &&
          r.x >= x - 10 && r.x <= x + 7 && r.y >= y - 11 && r.y <= y - 8);
      };
      const first = draw(0);
      assert.equal(first.length, 2, kind);
      assert.notDeepEqual(draw(0.2), first, kind + ' should animate');
      recover();
      assert.equal(draw(0).length, 0, kind + ' after recovery');
    }
  } finally {
    globalThis.document = previous;
  }
});

test('knockout victims fall over and show an impact before settling down', () => {
  const previous = globalThis.document;
  const rotations = [], rectangles = [];
  function context() {
    let translated = false;
    return new Proxy({
      save() {}, restore() { translated = false; },
      translate(x, y) { translated = x === 230 && y === render.feetY(4); },
      rotate(angle) { if (translated) rotations.push(angle); },
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    for (const kind of ['person', 'ghost', 'special', 'injury', 'crew']) {
      const s = setup();
      let setAge;
      if (kind === 'person') {
        const p = sim.spawnPerson(s, 4, 8, 'ceo');
        Object.assign(p, { floor: 4, x: 230, state: 'knockedOut', knockoutState: 'waiting' });
        setAge = (age) => { p.knockoutT = config.TUNING.danielKnockoutSeconds - age; };
      } else if (kind === 'ghost' || kind === 'special') {
        const inc = sim.addIncident(s, kind === 'ghost' ? 'ghost' : 'marauder', 4, 230);
        setAge = (age) => { inc.knockoutT = (kind === 'ghost' ? config.TUNING.danielGhostKnockoutSeconds : config.TUNING.danielKnockoutSeconds) - age; };
      } else {
        const crew = kind === 'crew' ? s.crew[0] : null;
        if (crew) Object.assign(crew, { floor: 4, x: 230, state: 'down', hp: 0 });
        const inc = sim.addIncident(s, 'injury', 4, 230, crew ? { crewVictim: crew.id } : {});
        setAge = (age) => { inc.age = age; };
      }
      const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
      const draw = (age) => {
        setAge(age);
        rotations.length = rectangles.length = 0;
        const before = sim.serialize(s);
        renderer.draw(s, 0, 0);
        assert.equal(sim.serialize(s), before);
        return { rotations: rotations.slice(), impact: rectangles.some((r) => r.color === '#fff3a0' && r.x >= 215 && r.x <= 242) };
      };
      assert.equal(draw(0).rotations.length, 1, kind);
      assert.ok(Math.abs(draw(0.3).rotations[0] + Math.PI / 4) < 1e-10, kind);
      assert.equal(draw(0.5).impact, true, kind);
      assert.equal(draw(0.9).rotations.length, 0, kind);
      assert.equal(draw(0.9).impact, false, kind);
    }
  } finally {
    globalThis.document = previous;
  }
});
