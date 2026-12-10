const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/render.js');
const { sim, config } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };
const advance = (s, dt) => sim.advance(s, dt, quiet);

function encounter(existingOutage = false) {
  const s = sim.createState(761);
  s.day = 5;
  s.holidayRollDay = 5;
  s.minutes = 180 * config.TUNING.gameMinutesPerSecond - 0.3;
  if (existingOutage) sim.addIncident(s, 'lightsout', -1, 0, { fullBlackout: false });
  sim.advance(s, 0.05, { noPeople: true });
  assert.equal(s.towerEncounter, null);
  assert.equal(s.achievements.unlocked['event:tower'], undefined);
  sim.advance(s, 0.05, { noPeople: true });
  assert.ok(s.towerEncounter);
  assert.equal(s.achievements.unlocked['event:tower'], true);
  assert.ok(s.events.some((event) => event.towerSceneFocus && event.floor === 23));
  return s;
}

test('shift five encounter begins at three simulation minutes and forces a repairable full blackout', () => {
  for (const existing of [false, true]) {
    const s = encounter(existing);
    const outages = s.incidents.filter((inc) => inc.type === 'lightsout');
    assert.equal(outages.length, 1);
    assert.equal(outages[0].fullBlackout, true);
    assert.equal(sim.powerOut(s), true);
    assert.equal(outages[0].floor, config.ENGINE_PANEL.floor);
    assert.deepEqual(s.incidents.filter((inc) => inc.type.startsWith('tower')).map((inc) => inc.floor), [23, 23]);
    advance(s, 1);
    assert.equal(s.incidents.filter((inc) => inc.type.startsWith('tower')).length, 2);
  }
});

test('a technician can repair the scripted blackout without interrupting the encounter', () => {
  const s = encounter(true);
  const outage = s.incidents.find((inc) => inc.type === 'lightsout');
  const tech = s.crew.find((c) => c.role === 'technician');
  Object.assign(tech, { floor: outage.floor, x: outage.x, state: 'idle' });
  const action = sim.crewActions(s, tech.id, outage.floor, outage.x)
    .find((item) => item.intent?.type === 'incident' && item.intent.id === outage.id);
  assert.ok(action);
  assert.equal(sim.performAction(s, tech.id, action), true);
  for (let i = 0; i < 400 && s.incidents.includes(outage); i++) advance(s, 0.05);
  assert.ok(!s.incidents.includes(outage));
  assert.equal(sim.powerOut(s), false);
  assert.ok(s.towerEncounter);
});

test('gunfire can injure crew and tenants, knock out special visitors, and never targets animals', () => {
  const s = encounter();
  s.upgrades.emergencyLighting = true;
  const worker = s.crew.find((c) => c.role === 'technician');
  Object.assign(worker, { state: 'idle', floor: 23, x: 180, hp: 100, goal: null, task: null });
  s.crew.filter((c) => c !== worker).forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  const person = sim.spawnPerson(s, 23, 0, 'regular');
  Object.assign(person, { state: 'sitting', floor: 23, x: 170, elev: null, dest: 23 });
  const dog = sim.spawnPerson(s, 23, 0, 'dog');
  Object.assign(dog, { state: 'waiting', floor: 23, x: 160, elev: null, dest: 0 });
  const special = sim.addIncident(s, 'robber', 23, 150);
  advance(s, 12.1);
  assert.ok(worker.hp < 100);
  assert.ok(s.incidents.some((inc) => inc.type === 'injury' && inc.personVictim === person.id &&
    ['medium', 'serious'].includes(inc.severity)));
  assert.equal(dog.state, 'waiting');
  assert.equal(dog.injury, undefined);
  assert.ok(special.knockoutT > 0);
  assert.equal(special.knockoutCause, 'towerShootout');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('ghost contact kills the saboteur and sends the engineer downstairs to leave', () => {
  const s = encounter();
  const bad = s.incidents.find((inc) => inc.type === 'towerSaboteur');
  const good = s.incidents.find((inc) => inc.type === 'towerEngineer');
  const ghost = sim.addIncident(s, 'ghost', 23, good.x - 20, { tier: 1 });
  advance(s, 0.05);
  assert.equal(bad.type, 'corpse');
  assert.equal(bad.floor, 23);
  assert.equal(bad.sceneVictim, true);
  assert.equal(s.towerEncounter.outcome, 'ghost');
  assert.ok(s.events.some((event) => event.text?.includes('Call the coroner')));
  assert.ok(s.events.some((event) => event.text?.includes('Marcus: Call someone.')));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 2000 && s.towerEncounter; i++) advance(s, 0.05);
  assert.equal(s.towerEncounter, null);
  assert.ok(!s.incidents.includes(good));
  assert.ok(s.incidents.includes(bad));
});

test('opposite entrances, ten-second shootout, stair chase and five-second fight follow the new timeline', () => {
  const s = encounter();
  const actor = (type) => s.incidents.find((inc) => inc.type === type);
  const good = actor('towerEngineer');
  const bad = actor('towerSaboteur');
  const shaft = sim.doorX(config.ELEVATORS.findIndex((e) => e.service));
  assert.equal(good.x, 352);
  assert.equal(bad.x, 30);
  advance(s, 2);
  assert.ok(Math.abs(good.x - 300) < 0.01 && Math.abs(bad.x - 78) < 0.01);
  advance(s, 9.95);
  assert.equal(good.floor, 23);
  assert.equal(bad.floor, 23);
  assert.equal(good.x, 300);
  assert.equal(bad.x, 78);
  advance(s, 8);
  assert.equal(good.x, 8);
  assert.equal(bad.x, 8);
  assert.ok(bad.floor > good.floor && good.floor > 23);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 12.05);
  advance(loaded, 12.05);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.equal(bad.floor, 29);
  assert.ok(Math.abs(bad.x - (shaft + 6)) < 0.01);
  const waitingX = bad.x;
  assert.ok(good.x < shaft - 14);
  advance(s, 5);
  assert.equal(bad.x, waitingX);
  assert.equal(good.floor, 29);
  assert.ok(Math.abs(good.x - (shaft - 14)) < 0.01);
  advance(s, 4.95);
  assert.equal(bad.floor, 29);
  assert.ok(!s.events.some((event) => event.towerFallFocus));
  advance(s, 0.1);
  assert.ok(bad.floor < 29);
  assert.ok(s.events.some((event) => event.towerFallFocus === bad.id));
});

test('scripted men shoot without floating incident icons', () => {
  const previous = globalThis.document;
  const glyphs = [];
  const rectangles = [];
  function context() {
    return new Proxy({
      fillText(value) { glyphs.push(value); },
      fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  try {
    const s = encounter();
    advance(s, 2.2);
    const good = s.incidents.find((inc) => inc.type === 'towerEngineer');
    const bad = s.incidents.find((inc) => inc.type === 'towerSaboteur');
    const y = globalThis.KOE.render.feetY(23);
    const renderer = globalThis.KOE.render.create({ width: 800, height: 600, getContext: () => context() });
    renderer.draw(s, 0, 0);
    assert.ok(!glyphs.includes(config.INCIDENTS.towerEngineer.icon));
    assert.ok(!glyphs.includes(config.INCIDENTS.towerSaboteur.icon));
    assert.ok(rectangles.some((r) => r.color === '#245475' && r.x === good.x - 1 && r.y === y - 3 && r.width === 1 && r.height === 3));
    assert.ok(rectangles.filter((r) => r.color === '#fff19b' && r.y === y - 9 && r.x > bad.x && r.x < good.x).length >= 2);
  } finally {
    globalThis.document = previous;
  }
});

test('chase, five-second fight, falling scream and corpse survive saves and coroner pickup', () => {
  let s = encounter();
  advance(s, 32);
  assert.ok(s.towerEncounter.elapsed >= 31.99 && s.towerEncounter.elapsed <= 32.01);
  const villainId = s.towerEncounter.saboteur;
  assert.equal(s.incidents.find((inc) => inc.id === villainId).floor, 29);
  const loaded = sim.deserialize(sim.serialize(s));
  const invalid = JSON.parse(sim.serialize(s));
  invalid.towerEncounter.saboteur = 999999;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid or incompatible/);
  const old = JSON.parse(sim.serialize(s));
  delete old.towerEncounter.shots;
  assert.doesNotThrow(() => sim.deserialize(JSON.stringify(old)));
  advance(s, 9.9);
  advance(loaded, 9.9);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.equal(s.incidents.find((inc) => inc.id === villainId).floor, 29);
  advance(s, 0.2);
  assert.ok(s.events.some((event) => event.towerFallFocus === villainId && event.text.includes('AAAAA')));
  const high = s.incidents.find((inc) => inc.id === villainId).floor;
  advance(s, 5);
  assert.ok(s.incidents.find((inc) => inc.id === villainId).floor < high);
  s = sim.deserialize(sim.serialize(s));
  advance(s, 5);
  const corpse = s.incidents.find((inc) => inc.id === villainId);
  assert.equal(corpse.type, 'corpse');
  assert.equal(s.achievements.unlocked['incident:corpse'], true);
  assert.equal(corpse.floor, -2);
  assert.equal(corpse.x, sim.doorX(config.ELEVATORS.findIndex((e) => e.service)));
  assert.equal(corpse.sceneVictim, true);
  assert.equal(s.towerEncounter.outcome, 'completed');
  assert.ok(s.incidents.some((inc) => inc.id === s.towerEncounter.engineer && inc.type === 'towerEngineer'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const crewIds = s.crew.map((c) => c.id);
  s.money = 10000;
  assert.equal(sim.callService(s, 'coroner').ok, true);
  const coroner = s.responders.find((r) => r.kind === 'coroner');
  Object.assign(coroner, { phase: 'work', floor: -2, x: corpse.x, work: 0 });
  advance(s, 4.1);
  assert.equal(coroner.phase, 'escort');
  Object.assign(coroner, { floor: -2, x: [32, 68, 308, 346][coroner.id % 4], state: 'idle', goal: null });
  advance(s, 0.05);
  assert.ok(!s.incidents.some((inc) => inc.id === villainId));
  assert.deepEqual(s.crew.map((c) => c.id), crewIds);
  for (let i = 0; i < 2000 && s.towerEncounter; i++) advance(s, 0.05);
  assert.equal(s.towerEncounter, null);
  assert.ok(!s.incidents.some((inc) => inc.type === 'towerEngineer'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('older in-progress encounters keep their original timeline', () => {
  const s = encounter();
  advance(s, 20);
  const old = JSON.parse(sim.serialize(s));
  delete old.towerEncounter.timeline;
  const loaded = sim.deserialize(JSON.stringify(old));
  advance(loaded, 12);
  const good = loaded.incidents.find((inc) => inc.type === 'towerEngineer');
  const shaft = sim.doorX(config.ELEVATORS.findIndex((e) => e.service));
  assert.equal(good.floor, 29);
  assert.equal(good.x, shaft - 14);
  const invalid = JSON.parse(sim.serialize(loaded));
  invalid.towerEncounter.timeline = 3;
  assert.throws(() => sim.deserialize(JSON.stringify(invalid)), /Invalid/);
});

test('older saves after the trigger do not start a retroactive encounter', () => {
  const s = sim.createState(762);
  s.day = 5;
  s.minutes = 600;
  const old = JSON.parse(sim.serialize(s));
  delete old.towerEncounter;
  delete old.towerEncounterTriggered;
  const loaded = sim.deserialize(JSON.stringify(old));
  sim.advance(loaded, 1, { noPeople: true });
  assert.equal(loaded.towerEncounter, null);
  assert.equal(loaded.towerEncounterTriggered, true);
});
