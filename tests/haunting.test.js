const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/render.js');
const { sim, config, render } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function visibleGhost(s, floor, x) {
  const ghost = sim.addIncident(s, 'ghost', floor, x, { tier: 1, haunting: false });
  Object.assign(ghost, { floor, x, hidden: false, mode: 'idle', moveT: 100 });
  return ghost;
}

test('staff accidents damage HP, drunken fights have details, and bad luck is capped', () => {
  const s = sim.createState(3);
  const c = s.crew[0];
  Object.assign(c, { floor: 5, x: 320 });
  const drunk = sim.spawnPerson(s, 5, 0, 'drunk');
  Object.assign(drunk, { state: 'waiting', x: 325 });
  assert.equal(sim.staffAccident(s, c), true);
  assert.equal(c.hp, 75);
  assert.ok(s.events.some((e) => e.text && e.text.includes('drunken argument')));
  assert.equal(s.stats.shpDay, 8);
  s.stats.shpDay = 1000;
  assert.equal(sim.badLuck(s), 3);
  c.state = 'sleeping';
  assert.equal(sim.staffAccident(s, c), false);
  assert.equal(c.hp, 75);
});

test('ghost shock leaves a temporary terrified status that pauses and survives saving', () => {
  const s = sim.createState(2);
  const c = s.crew[0];
  Object.assign(c, { floor: 5, x: 320 });
  visibleGhost(s, 5, 320);
  advance(s, 0.05);
  assert.equal(c.terrified, config.TUNING.ghostFearSeconds);
  advance(s, 5);
  assert.ok(Math.abs(c.terrified - 5) < 1e-8);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.crew[0].terrified, c.terrified);
  s.dayEnded = true;
  advance(s, 10);
  assert.equal(c.terrified, loaded.crew[0].terrified);
  s.dayEnded = false;
  advance(s, 5.1);
  assert.equal(c.terrified, 0);
});

test('ghosts in darkness make sober people and troublemakers freeze or run and pee, but spare drunks and the Grinch', () => {
  const outcomes = new Set();
  for (let seed = 0; seed < 30 && outcomes.size < 2; seed++) {
    const s = sim.createState(seed);
    s.shp = 1000;
    s.poisoningMilestone = 2;
    s.danielMilestone = 1;
    s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
    sim.addIncident(s, 'lightsout', 0, 0, { fullBlackout: false });
    const person = sim.spawnPerson(s, 5, 0, 'regular');
    const drunk = sim.spawnPerson(s, 5, 0, 'drunk');
    Object.assign(person, { state: 'waiting', x: 200 });
    Object.assign(drunk, { state: 'waiting', x: 200 });
    const bully = sim.addIncident(s, 'blobfish', 5, 200, { routine: 'done' });
    const grinch = sim.addIncident(s, 'grinch', 5, 200);
    visibleGhost(s, 5, 200);
    s.seed = seed;
    advance(s, 0.05);
    assert.ok(person.terror);
    assert.ok(bully.terror);
    assert.equal(drunk.terror, undefined);
    assert.equal(grinch.terror, undefined);
    outcomes.add(person.terror.fleeing);
    const fled = person.terror.fleeing;
    const x = person.x;
    const loaded = sim.deserialize(sim.serialize(s));
    advance(s, 10.1);
    advance(loaded, 10.1);
    assert.equal(sim.serialize(s), sim.serialize(loaded));
    if (fled) {
      assert.notEqual(person.x, x);
      assert.ok(s.incidents.some((inc) => inc.kind === 'panic pee'));
    }
  }
  assert.deepEqual([...outcomes].sort(), [false, true]);
});

test('Santa and ghosts fight with a 50 percent knockout chance each way', () => {
  const outcomes = new Set();
  for (let seed = 0; seed < 100; seed++) {
    const s = sim.createState(seed);
    s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
    const santa = sim.addIncident(s, 'santa', 5, 200, { targetX: 200 });
    const ghost = visibleGhost(s, 5, 200);
    s.seed = seed;
    advance(s, 0.05);
    assert.equal(Boolean(santa.knockoutT) !== Boolean(ghost.knockoutT), true);
    outcomes.add(santa.knockoutT ? 'santa' : 'ghost');
    assert.ok(s.events.some((event) => event.kind === 'scuffle'));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
  assert.deepEqual([...outcomes].sort(), ['ghost', 'santa']);
});

test('darkness panic runs for 15 seconds, then causes a knockout or vomiting and survives saves', () => {
  const rate = config.TUNING.darknessPanicRate;
  try {
    for (const kind of ['person', 'blobfish', 'dick', 'scumbag']) {
      const outcomes = new Set();
      for (let seed = 0; seed < 30 && outcomes.size < 2; seed++) {
        const s = sim.createState(seed);
        if (kind === 'scumbag') s.day = 20;
        s.shp = 1000;
        s.poisoningMilestone = 2;
        s.danielMilestone = 1;
        s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
        sim.addIncident(s, 'lightsout', 0, 0, { fullBlackout: false });
        const target = kind === 'person' ? sim.spawnPerson(s, 5, 0, 'regular') :
          sim.addIncident(s, kind, 5, 200, { routine: 'done' });
        Object.assign(target, { floor: 5, x: 200 });
        if (kind === 'person') target.state = 'waiting';
        config.TUNING.darknessPanicRate = 100;
        s.seed = seed;
        advance(s, 0.05);
        assert.equal(target.terror?.kind, 'panic', kind);
        config.TUNING.darknessPanicRate = 0;
        const loaded = sim.deserialize(sim.serialize(s));
        advance(s, 14.8);
        advance(loaded, 14.8);
        assert.equal(sim.serialize(loaded), sim.serialize(s));
        assert.ok(target.terror);
        assert.notEqual(target.x, 200);
        advance(s, 0.2);
        advance(loaded, 0.2);
        assert.equal(sim.serialize(loaded), sim.serialize(s));
        assert.equal(target.terror, undefined);
        if (target.knockoutT > 0) {
          outcomes.add('knockout');
          assert.equal(target.knockoutCause, 'darkness');
        } else {
          outcomes.add('vomit');
          assert.ok(s.incidents.some((inc) => inc.kind === 'panic vomit'));
          assert.ok(target.vomitT > 0);
        }
        assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
      }
      assert.deepEqual([...outcomes].sort(), ['knockout', 'vomit'], kind);
    }
  } finally {
    config.TUNING.darknessPanicRate = rate;
  }
});

test('ghost terror has a staff chance and nearby torch light protects people in the dark', () => {
  const rate = config.TUNING.darknessPanicRate;
  config.TUNING.darknessPanicRate = 0;
  try {
    const outcomes = new Set();
    for (let seed = 0; seed < 100; seed++) {
      const s = sim.createState(seed);
      sim.addIncident(s, 'lightsout', 0, 0, { fullBlackout: false });
      const staff = s.crew[0];
      Object.assign(staff, { state: 'idle', floor: 5, x: 200 });
      visibleGhost(s, 5, 200);
      s.seed = seed;
      advance(s, 0.05);
      outcomes.add(Boolean(staff.terror));
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
    assert.deepEqual([...outcomes].sort(), [false, true]);
    const s = sim.createState(3);
    sim.addIncident(s, 'lightsout', 0, 0, { fullBlackout: false });
    const person = sim.spawnPerson(s, 5, 0, 'regular');
    Object.assign(person, { state: 'waiting', x: 200 });
    Object.assign(s.crew[0], { state: 'idle', floor: 5, x: 200, torch: true });
    visibleGhost(s, 5, 200);
    advance(s, 0.05);
    assert.equal(person.terror, undefined);
  } finally {
    config.TUNING.darknessPanicRate = rate;
  }
});

test('panicking visitors visibly swing their arms while running', () => {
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
    const s = sim.createState(14);
    const p = sim.spawnPerson(s, 5, 0, 'regular');
    Object.assign(p, { x: 200, state: 'waiting',
      terror: { kind: 'panic', fleeing: true, remaining: 10, destination: 300 } });
    const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
    const y = render.feetY(5);
    const frames = [0, 0.12].map((time) => {
      rectangles.length = 0;
      renderer.draw(s, time, 0);
      return rectangles.filter((r) => r.color === '#efc39a' && r.x === 192 && r.y >= y - 17 && r.y <= y - 12);
    });
    assert.ok(frames.every((frame) => frame.length));
    assert.notDeepEqual(frames[0], frames[1]);
  } finally {
    globalThis.document = previous;
  }
});

test('each staff role can use one carried holy-water dose on themselves to clear fear', () => {
  for (const role of ['manager', 'janitor', 'medic', 'technician']) {
    const s = sim.createState(3);
    const c = s.crew.find((person) => person.role === role);
    Object.assign(c, { floor: 5, x: 320, item: { type: 'holywater', uses: 1 } });
    const ghost = visibleGhost(s, 5, 320);
    advance(s, 0.05);
    const stamina = c.stamina;
    const action = sim.crewActions(s, c.id, c.floor, c.x).find((option) => option.calm);
    assert.ok(action);
    assert.equal(sim.performAction(s, c.id, action), true);
    assert.equal(c.terrified, 0);
    assert.equal(c.stamina, stamina);
    assert.equal(c.item, null);
    assert.ok(s.incidents.includes(ghost));
    assert.ok(!sim.crewActions(s, c.id, c.floor, c.x).some((option) => option.calm));
    c.item = { type: 'holywater', uses: 1 };
    assert.equal(sim.performAction(s, c.id, { calm: true }), false);
    assert.equal(c.item.uses, 1);
    c.terrified = 5;
    c.item = null;
    assert.equal(sim.performAction(s, c.id, { calm: true }), false);
    assert.equal(c.terrified, 5);
  }
});

test('coffee clears staff fear, restores capped stamina and keeps its speed boost through either action', () => {
  for (const role of ['manager', 'janitor', 'medic', 'technician']) {
    for (const stamina of [40, 90]) {
      const s = sim.createState(4);
      const c = s.crew.find((person) => person.role === role);
      Object.assign(c, { terrified: 8, stamina, item: { type: 'coffee', uses: 1 } });
      const action = stamina === 40 ? { calm: true } :
        sim.crewActions(s, c.id, c.floor, c.x).find((option) => option.drink);
      assert.equal(sim.performAction(s, c.id, action), true);
      assert.equal(c.terrified, 0);
      assert.equal(c.stamina, Math.min(100, stamina + config.TUNING.coffeeStamina));
      assert.equal(c.buff, 45);
      assert.equal(c.item, null);
      assert.equal(sim.performAction(s, c.id, { drink: true }), false);
    }
  }
});

test('all conscious staff can self-heal with a single-use kit, without reviving themselves or clearing fear', () => {
  for (const role of ['manager', 'janitor', 'medic', 'technician']) {
    for (const hp of [30, 80]) {
      const s = sim.createState(5);
      const c = s.crew.find((person) => person.role === role);
      Object.assign(c, { hp, hurt: 12, terrified: 5, item: { type: 'medkit', uses: 4 } });
      const action = sim.crewActions(s, c.id, c.floor, c.x).find((option) => option.selfHeal);
      assert.ok(action);
      assert.equal(sim.performAction(s, c.id, action), true);
      assert.equal(c.hp, Math.min(100, hp + 60));
      assert.equal(c.terrified, 5);
      assert.equal(c.item, null);
      if (c.hp === 100) assert.equal(c.hurt, 0);
      assert.equal(sim.performAction(s, c.id, { selfHeal: true }), false);
    }
    const s = sim.createState(6);
    const c = s.crew.find((person) => person.role === role);
    c.item = { type: 'medkit', uses: 1 };
    assert.equal(sim.performAction(s, c.id, { selfHeal: true }), false);
    assert.equal(c.item.uses, 1);
    Object.assign(c, { hp: 0, state: 'down' });
    assert.equal(sim.performAction(s, c.id, { selfHeal: true }), false);
    assert.equal(c.hp, 0);
    assert.equal(c.item.uses, 1);
  }
});

test('random staff accidents create treatable crew injuries when HP reaches zero', () => {
  const s = sim.createState(10);
  s.minutes = 60;
  const c = s.crew[0];
  c.hp = 1;
  const interval = config.TUNING.staffAccidentSeconds;
  config.TUNING.staffAccidentSeconds = 0.001;
  try {
    sim.advance(s, 0.05, { noPeople: true });
  } finally {
    config.TUNING.staffAccidentSeconds = interval;
  }
  assert.equal(c.state, 'down');
  assert.ok(s.incidents.some((inc) => inc.type === 'injury' && inc.crewVictim === c.id));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('seeing each ghost drains staff stamina only once and protects resting staff', () => {
  const s = sim.createState(4);
  s.day = 16;
  const c = s.crew[0];
  Object.assign(c, { floor: 5, x: 320 });
  const ghost = visibleGhost(s, 5, 320);
  advance(s, 0.05);
  assert.ok(Math.abs(c.stamina - (100 - config.TUNING.ghostStaminaShock - 0.0125)) < 1e-8);
  const stamina = c.stamina;
  advance(s, 0.05);
  assert.ok(Math.abs(c.stamina - (stamina - 0.0125)) < 1e-8);
  assert.deepEqual(ghost.seenCrew, [c.id]);
  const rest = s.crew[1];
  Object.assign(rest, { floor: 0, x: config.STAFF_QUARTERS_X, state: 'sleeping', exhausted: true, sleepRemaining: 240 });
  visibleGhost(s, 0, rest.x);
  advance(s, 0.05);
  assert.equal(rest.stamina, 100);
});

test('basement unlocks at shift 16 and ghosts reappear, linger and chase', () => {
  const s = sim.createState(5);
  s.day = 15;
  assert.equal(sim.addIncident(s, 'ghost', 0, 50).basement, undefined);
  sim.nextDay(s);
  const ghost = sim.addIncident(s, 'ghost', 0, 50);
  assert.equal(ghost.basement, true);
  assert.equal(ghost.hidden, true);
  const p = sim.spawnPerson(s, 5, 0, 'regular');
  Object.assign(p, { state: 'waiting', x: 320, replan: 1000, patience: 10000 });
  advance(s, 3.05);
  assert.equal(ghost.hidden, false);
  const modes = new Set();
  for (let i = 0; i < 50; i++) {
    ghost.moveT = 0;
    advance(s, 0.05);
    modes.add(ghost.mode);
  }
  assert.ok(modes.has('hidden'));
  assert.ok(modes.has('idle'));
  assert.ok(modes.has('chase'));
  Object.assign(ghost, { floor: 5, x: 100, target: p.id, hidden: false, mode: 'chase', moveT: 100 });
  advance(s, 0.1);
  assert.ok(ghost.x > 100);
});

test('frozen tenants accrue SHP without patience loss and an exorcist frees them', () => {
  const s = sim.createState(6);
  s.day = 16;
  const p = sim.spawnPerson(s, 5, 0, 'regular');
  Object.assign(p, { state: 'waiting', x: 320, replan: 1000 });
  const ghost = visibleGhost(s, 5, 320);
  advance(s, 0.05);
  assert.equal(p.frozenBy, ghost.id);
  const patience = p.patience;
  const shp = s.stats.shpDay;
  const luck = sim.badLuck(s);
  advance(s, 10);
  assert.equal(p.patience, patience);
  assert.equal(p.x, 320);
  assert.ok(s.stats.shpDay >= shp + 2);
  assert.ok(sim.badLuck(s) >= luck);
  assert.equal(sim.canHelp(s.crew[0], ghost), false);
  assert.equal(sim.callService(s, 'exorcist').ok, true);
  Object.assign(s.responders[0], { phase: 'work', floor: ghost.floor, x: ghost.x, work: 0 });
  advance(s, 4.1);
  assert.ok(!s.incidents.includes(ghost));
  assert.equal(p.frozenBy, null);
});

test('premium spectral cleanup clears multiple ghosts for the displayed price', () => {
  const s = sim.createState(7);
  s.day = 16;
  const first = visibleGhost(s, 5, 320);
  visibleGhost(s, 7, 340);
  const p = sim.spawnPerson(s, 5, 0, 'regular');
  Object.assign(p, { state: 'waiting', x: 320, replan: 1000 });
  advance(s, 0.05);
  const cost = sim.servicePrice(s, 'ghostbusters');
  s.money = cost - 1;
  assert.equal(sim.callService(s, 'ghostbusters').ok, false);
  s.money = cost;
  assert.equal(sim.callService(s, 'ghostbusters').ok, true);
  assert.equal(s.money, 100);
  Object.assign(s.responders[0], { phase: 'work', floor: first.floor, x: first.x, work: 0 });
  advance(s, 4.1);
  assert.ok(!s.incidents.includes(first));
  assert.ok(s.incidents.some((inc) => inc.type === 'ghost'), 'other floors are not cleared remotely');
  for (let t = 0; t < 90 && s.incidents.some((inc) => inc.type === 'ghost'); t++) advance(s, 1);
  assert.ok(!s.incidents.some((inc) => inc.type === 'ghost'));
  assert.equal(p.frozenBy, null);
});

test('premium cleanup continues if its first ghost is trapped before arrival', () => {
  const s = sim.createState(11);
  s.day = 16;
  s.money = 10000;
  const first = visibleGhost(s, 5, 320);
  const second = visibleGhost(s, 7, 340);
  assert.equal(sim.callService(s, 'ghostbusters').ok, true);
  const manager = s.crew[0];
  Object.assign(manager, { floor: first.floor, x: first.x, item: { type: 'holywater', uses: 1 } });
  assert.equal(sim.applyItem(s, manager, { inc: first.id }), true);
  assert.ok(first.calmT > 0);
  manager.item = { type: 'ghosttrap', uses: 1 };
  assert.equal(sim.applyItem(s, manager, { inc: first.id }), true);
  assert.ok(!s.incidents.includes(first));
  advance(s, 0.05);
  const responder = s.responders[0];
  assert.equal(responder.inc, second.id);
  Object.assign(responder, { phase: 'work', floor: second.floor, x: second.x, work: 0 });
  advance(s, 4.1);
  assert.ok(!s.incidents.some((inc) => inc.type === 'ghost'));
});

test('haunting saves preserve frozen tenants and deterministic future, including shift changes', () => {
  const s = sim.createState(8);
  s.day = 16;
  const p = sim.spawnPerson(s, 5, 0, 'regular');
  Object.assign(p, { state: 'waiting', x: 320, replan: 1000 });
  const ghost = visibleGhost(s, 5, 320);
  advance(s, 0.05);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 1);
  advance(loaded, 1);
  assert.deepEqual(JSON.parse(sim.serialize(s)), JSON.parse(sim.serialize(loaded)));
  sim.nextDay(s);
  assert.ok(s.incidents.includes(ghost));
  assert.equal(p.frozenBy, ghost.id);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  p.frozenBy = 999999;
  assert.throws(() => sim.deserialize(sim.serialize(s)), /Invalid or incompatible/);
});

test('non-medics heal staff with a single-use kit, including older multi-use kits', () => {
  for (const role of ['manager', 'janitor', 'technician']) {
    const s = sim.createState(9);
    const c = s.crew.find((person) => person.role === role);
    const patient = s.crew.find((person) => person.role === 'medic');
    Object.assign(c, { floor: 0, x: config.DISPENSER_X });
    Object.assign(patient, { floor: 0, x: c.x + 5, hp: 30 });
    assert.equal(sim.buyItem(s, c.id, 0, 'medkit').ok, true);
    assert.equal(c.item.uses, 1);
    c.item.uses = 2;
    assert.equal(sim.applyItem(s, c, { crew: patient.id }), true);
    assert.equal(patient.hp, 90);
    assert.equal(c.item, null);
  }
});

test('medics heal nearby staff without equipment, while non-medics cannot', () => {
  const s = sim.createState(12);
  const patient = s.crew[0];
  const medic = s.crew.find((c) => c.role === 'medic');
  Object.assign(patient, { floor: 5, x: 320, hp: 40, hurt: 100 });
  Object.assign(medic, { floor: 5, x: 325, item: null });
  advance(s, 1);
  assert.ok(patient.hp > 40);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  medic.floor = 0;
  Object.assign(janitor, { floor: 5, x: 325 });
  const hp = patient.hp;
  advance(s, 1);
  assert.equal(patient.hp, hp);
  assert.ok(!sim.crewActions(s, janitor.id, 5, patient.x).some((a) => a.intent && a.intent.type === 'heal'));
});
