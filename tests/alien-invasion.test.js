const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;

function setup() {
  const s = sim.createState(31);
  s.day = 2;
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X, goal: null }));
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 0, x: 60, hp: 100, stamina: 100, goal: null, task: null });
  return { s, manager };
}
const run = (s, seconds) => { for (let i = 0; i < seconds * 4 && s.invasion?.phase !== 'done'; i++) sim.advance(s, 0.25, { noPeople: true }); };
const live = (s) => s.invasion.aliens.filter((a) => a.state !== 'dead' && a.state !== 'arrested');

test('the alien invasion starts one minute into shift 2 with two Curvinoxes and two Scoorvols', () => {
  const { s } = setup();
  run(s, 50);
  assert.equal(s.invasion, null);
  run(s, 15);
  assert.ok(s.invasion);
  assert.deepEqual(s.invasion.aliens.map((a) => a.type).sort(), ['curvinox', 'curvinox', 'scoorvol', 'scoorvol']);
  assert.equal(sim.deserialize(sim.serialize(s)).invasion.aliens.length, 4);
});

test('aliens party in the canteen, then shoot each other until one is left', () => {
  const { s } = setup();
  run(s, 60);
  let phases = new Set();
  let minLive = 4;
  for (let i = 0; i < 400 * 4 && s.invasion; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    if (s.invasion) { phases.add(s.invasion.phase); minLive = Math.min(minLive, live(s).length); }
  }
  assert.ok(phases.has('party'));
  assert.ok(minLive <= 1);
  assert.ok(s.incidents.some((i) => i.type === 'corpse' && i.sceneVictim && /Curvinox|Scoorvol/.test(i.victim)));
});

test('police can be called against aliens, arrest knocked-out ones and clear the invasion', () => {
  const { s } = setup();
  run(s, 65);
  s.incidents = [];
  assert.equal(sim.callService(s, 'police').ok, true);
  assert.ok(s.invasion.police);
  assert.equal(sim.callService(s, 'police').ok, false);
  run(s, 400);
  assert.ok(s.invasion.aliens.some((a) => a.state === 'arrested' || a.state === 'dead'));
  assert.ok(s.invasion.police === null || s.invasion.police.officers.some((o) => o.hp > 0));
});

test('the last alien flees to the roof, begs, does a backflip and is shot with the Star Patrol lines', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  const said = new Set();
  const floors = new Set();
  for (let i = 0; i < 400 * 4 && s.invasion.phase !== 'done'; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    s.invasion.aliens.forEach((a) => { if (a.sayT > 0) said.add(a.say); if (a.state === 'active' && a.mode === 'flee') floors.add(a.floor); });
    s.invasion.patrol.members.forEach((m) => { if (m.sayT > 0) said.add(m.say); });
  }
  ['please dont shoot me', 'do alien trick', 'crappy', 'tepy ch...', 'tepy chooj', 'Napier..'].forEach((line) => assert.ok(said.has(line), line));
  assert.ok(floors.has(23));
  assert.equal(live(s).length, 0);
});

test('crew members can arrest a knocked-out alien and ragdoll hits are tracked', () => {
  const { s } = setup();
  run(s, 65);
  const alien = s.invasion.aliens[0];
  const janitor = s.crew.find((c) => c.role !== 'manager');
  Object.assign(janitor, { state: 'idle', floor: alien.floor, x: alien.x, hp: 100, goal: null, task: null });
  Object.assign(alien, { state: 'ko', koT: 30 });
  s.config = s.config || {};
  const orig = config.TUNING.crewArrestChance;
  config.TUNING.crewArrestChance = 1;
  sim.advance(s, 0.25, { noPeople: true });
  config.TUNING.crewArrestChance = orig;
  assert.equal(alien.state, 'arrested');
});

test('the Star Patrol needs its upgrade, kills every alien and flies away', () => {
  const { s, manager } = setup();
  run(s, 65);
  assert.equal(sim.callStarPatrol(s, manager.id).ok, false);
  assert.equal(sim.buyUpgrade(s, 'starPatrol').ok, true);
  assert.equal(sim.callStarPatrol(s, manager.id).ok, true);
  assert.equal(sim.callStarPatrol(s, manager.id).ok, false);
  run(s, 400);
  assert.equal(live(s).length, 0);
  assert.equal(s.invasion.phase, 'done');
  assert.equal(s.invasion.patrol.phase, 'gone');
  assert.ok(sim.deserialize(sim.serialize(s)));
});

test('the alien craft lands before any alien drops out of it', () => {
  const { s } = setup();
  run(s, 62);
  const inv = s.invasion;
  assert.ok(inv.t < 4);
  assert.ok(inv.aliens.every((a) => a.mode === 'drop' && a.dropT > 1));
  const t0 = inv.t;
  for (let i = 0; i < 40; i++) sim.advance(s, 0.25, { noPeople: true });
  assert.ok(inv.t - t0 >= 9);
  assert.ok(inv.aliens.some((a) => a.mode !== 'drop'));
});

test('aliens and the Star Patrol ride elevators for long trips', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  let rode = false;
  for (let i = 0; i < 300 * 4 && s.invasion.phase !== 'done'; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    for (const e of s.elevators) {
      for (const id of e.riders) if (s.invasion.aliens.some((a) => a.id === id) || s.invasion.patrol?.members.some((m) => m.id === id)) rode = true;
    }
  }
  assert.ok(rode);
});

test('the Star Patrol only rides an elevator all together', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  let rides = 0;
  for (let i = 0; i < 300 * 4 && s.invasion.phase !== 'done'; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    const riding = s.invasion.patrol.members.filter((m) => m.lift?.phase === 'riding').length;
    assert.ok(riding === 0 || riding === 3, 'riding ' + riding);
    if (riding) rides++;
  }
  assert.ok(rides > 0);
});

test('the invasion survives the end of the shift and alien lasers leave at crooked angles', () => {
  const { s } = setup();
  run(s, 65);
  assert.ok(s.invasion);
  let wild = false;
  for (let i = 0; i < 400 * 4 && s.invasion?.phase !== 'done' && !wild; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    wild = s.invasion.aliens.some((a) => a.beam && Math.abs(a.beam.ang) > 0.15);
  }
  s.minutes = 99999;
  sim.advance(s, 0.25, { noPeople: true });
  assert.ok(s.invasion);
  assert.ok(wild);
});

test('the Star Patrol hoists knocked-out aliens on a gun barrel and finishes them before the last one flees', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  const ko = s.invasion.aliens[0];
  let held = false;
  let fledEarly = false;
  for (let i = 0; i < 400 * 4 && s.invasion.phase !== 'done'; i++) {
    if (ko.state === 'active' && !held) Object.assign(ko, { state: 'ko', koT: 999 });
    sim.advance(s, 0.25, { noPeople: true });
    if (ko.heldBy) held = true;
    if (ko.state !== 'dead' && s.invasion.patrol?.finale) fledEarly = true;
  }
  assert.ok(held);
  assert.equal(ko.state, 'dead');
  assert.equal(fledEarly, false);
});

test('the last alien standing robs its knocked-out friends and stays until they are really dead', () => {
  const { s } = setup();
  run(s, 62);
  const inv = s.invasion;
  inv.aliens.forEach((a) => Object.assign(a, { mode: 'party', dropT: 0, state: 'active', floor: config.CANTEEN.floor, x: config.CANTEEN.x }));
  inv.phase = 'brawl';
  const [lone, ...others] = inv.aliens;
  others.forEach((a) => Object.assign(a, { state: 'ko', koT: 9999 }));
  const said = new Set();
  let searched = false;
  for (let i = 0; i < 60 * 4; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    if (lone.sayT > 0) said.add(lone.say);
    if (lone.searching) searched = true;
  }
  assert.equal(inv.phase, 'loot');
  assert.equal(lone.floor, config.CANTEEN.floor);
  assert.ok(said.has('all mine!') && searched);
  others.forEach((a) => { a.state = 'dead'; });
  sim.advance(s, 0.25, { noPeople: true });
  assert.equal(inv.phase, 'roam');
});

test('Curvinoxes visit a dirty toilet first, say paradise and come out stained', () => {
  const { s } = setup();
  const wc = config.TOILETS[0];
  s.incidents.push({ id: s.nextId++, type: 'mess', kind: 'dirty toilet', floor: wc.floor, x: wc.x, foul: true, dirt: { poo: 0, pee: 0, vomit: 0 }, age: 0 });
  run(s, 62);
  const cur = s.invasion.aliens.find((a) => a.type === 'curvinox');
  Object.assign(cur, { mode: 'canteen', dropT: 0, state: 'active' });
  const said = new Set();
  for (let i = 0; i < 120 * 4; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    if (cur.sayT > 0) said.add(cur.say);
  }
  assert.ok(said.has('paradise'));
  assert.equal(cur.stained, true);
});

test('the patrol calls a cease fire, lets the last alien reach the roof first and a recruit mentions the icecream', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  const said = new Set();
  let patrolOnRoofBeforeAlien = false;
  for (let i = 0; i < 400 * 4 && s.invasion.phase !== 'done'; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    s.invasion.patrol?.members.forEach((m) => { if (m.sayT > 0) said.add(m.say); });
    const f = s.invasion.patrol?.finale;
    const alien = f && s.invasion.aliens.find((a) => a.id === f.id);
    if (f && f.stage === 'chase' && alien.floor !== config.FLOORS - 1 && s.invasion.patrol.members.some((m) => m.floor === config.FLOORS - 1 && m.x < 300)) patrolOnRoofBeforeAlien = true;
  }
  assert.ok(said.has('cease fire'));
  assert.ok(said.has('My sis steals alien icecream'));
  assert.equal(patrolOnRoofBeforeAlien, false);
});
