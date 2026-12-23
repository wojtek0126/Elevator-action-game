const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;

function setup() {
  const s = sim.createState(31);
  s.day = 2;
  s.porkArrivalDay = 2;
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X, goal: null }));
  const manager = s.crew.find((c) => c.role === 'manager');
  Object.assign(manager, { state: 'idle', floor: 0, x: 60, hp: 100, stamina: 100, goal: null, task: null });
  return { s, manager };
}
const run = (s, seconds) => { for (let i = 0; i < seconds * 4 && s.invasion?.phase !== 'done'; i++) sim.advance(s, 0.25, { noPeople: true }); };
const live = (s) => s.invasion.aliens.filter((a) => a.state !== 'dead' && a.state !== 'arrested');

// Plays the player's side: knocked-out aliens get finished, active ones shot, the captain asks the last one for a trick.
function autoplay(s) {
  const p = s.invasion?.patrol;
  if (!p || p.phase !== 'hunt') return;
  const left = live(s);
  p.members.forEach((m) => {
    if (m.stamina <= 0 && !(m.eatT > 0)) sim.patrolCommand(s, m.id, { type: 'burger' });
  });
  if (p.finale || !left.length) return;
  if (p.holdFire) {
    const cap = p.members[0];
    sim.patrolCommand(s, cap.id, { type: 'trick' });
    return;
  }
  p.members.forEach((m) => {
    if (m.order || m.eatT > 0 || m.stamina <= 0) return;
    const ko = left.find((a) => a.state === 'ko' && !a.heldBy);
    if (ko) sim.patrolCommand(s, m.id, { type: 'finish', target: ko.id });
    else {
      const a = left.filter((al) => al.state === 'active').sort((x, y) => Math.abs(x.floor - m.floor) - Math.abs(y.floor - m.floor))[0];
      if (a) sim.patrolCommand(s, m.id, { type: 'shoot', target: a.id });
    }
  });
}
const play = (s, seconds, each) => {
  for (let i = 0; i < seconds * 4 && s.invasion?.phase !== 'done'; i++) {
    autoplay(s);
    sim.advance(s, 0.25, { noPeople: true });
    if (each) each();
  }
};

test('cars pause for a Star Patrol member on B2 and resume after they leave', () => {
  const { s, manager } = setup();
  run(s, 65);
  s.upgrades.starPatrol = true;
  assert.equal(sim.callStarPatrol(s, manager.id).ok, true);
  const patrol = s.invasion.patrol;
  for (let i = 0; i < 160 && patrol.phase !== 'hunt'; i++) sim.advance(s, 0.25, { noPeople: true });
  sim.addIncident(s, 'ghost', 8, 320, { tier: 1 });
  assert.equal(sim.callService(s, 'ghostbusters').ok, true);
  const car = s.responders.find((r) => r.kind === 'ghostbusters');
  car.t = 4;
  const member = patrol.members[0];
  Object.assign(member, { floor: -2, x: 200, order: null });
  delete member.lift;
  assert.equal(sim.patrolBlocksTraffic(s), true);
  const x = sim.responderCarX(car);
  sim.step(s, 0.5, { noPeople: true, noIncidents: true });
  assert.equal(car.t, 4);
  assert.equal(sim.responderCarX(car), x);
  member.floor = -1;
  assert.equal(sim.patrolBlocksTraffic(s), false);
  sim.step(s, 0.5, { noPeople: true, noIncidents: true });
  assert.equal(car.t, 3.5);
});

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
  const joy = s.joyTotal;
  const dailyJoy = s.stats.joyDay;
  const defeated = s.invasion.aliens.filter((a) => a.state === 'dead').length;
  let phases = new Set();
  let minLive = 4;
  for (let i = 0; i < 400 * 4 && s.invasion; i++) {
    sim.advance(s, 0.25, { noPeople: true, noIncidents: true });
    if (s.invasion) { phases.add(s.invasion.phase); minLive = Math.min(minLive, live(s).length); }
  }
  assert.ok(phases.has('party'));
  assert.ok(minLive <= 1);
  const newlyDefeated = s.invasion.aliens.filter((a) => a.state === 'dead').length - defeated;
  assert.ok(newlyDefeated > 0);
  assert.equal(s.joyTotal, joy + newlyDefeated * config.TUNING.positiveTaskJoy);
  assert.equal(s.stats.joyDay, dailyJoy + newlyDefeated * config.TUNING.positiveTaskJoy);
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
  play(s, 500, () => {
    s.invasion.aliens.forEach((a) => { if (a.sayT > 0) said.add(a.say); });
    s.invasion.patrol.members.forEach((m) => { if (m.sayT > 0) said.add(m.say); });
  });
  ['wstrzymac ogien!', 'please dont shoot me', 'do alien trick', 'crappy', 'tepy ch...', 'tepy chooj', 'cleanup time', 'Napier..'].forEach((line) => assert.ok(said.has(line), line));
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
  const joy = s.joyTotal;
  const dailyJoy = s.stats.joyDay;
  sim.advance(s, 0.25, { noPeople: true });
  config.TUNING.crewArrestChance = orig;
  assert.equal(alien.state, 'arrested');
  assert.equal(s.joyTotal, joy + config.TUNING.positiveTaskJoy);
  assert.equal(s.stats.joyDay, dailyJoy + config.TUNING.positiveTaskJoy);
  sim.advance(s, 0.25, { noPeople: true });
  assert.equal(s.joyTotal, joy + config.TUNING.positiveTaskJoy);
});

test('the Star Patrol needs its upgrade, kills every alien and flies away', () => {
  const { s, manager } = setup();
  run(s, 65);
  assert.equal(sim.callStarPatrol(s, manager.id).ok, false);
  assert.equal(sim.buyUpgrade(s, 'starPatrol').ok, true);
  assert.equal(sim.callStarPatrol(s, manager.id).ok, true);
  assert.equal(sim.callStarPatrol(s, manager.id).ok, false);
  play(s, 500);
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
  for (let i = 0; i < 400 * 4 && s.invasion.phase !== 'done'; i++) {
    autoplay(s);
    sim.advance(s, 0.25, { noPeople: true });
    for (const e of s.elevators) {
      for (const id of e.riders) if (s.invasion.aliens.some((a) => a.id === id) || s.invasion.patrol?.members.some((m) => m.id === id)) rode = true;
    }
  }
  assert.ok(rode);
});

test('when grouped, the Star Patrol only rides an elevator all together', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  const p = s.invasion.patrol;
  p.members.forEach((m) => { m.waitMax = 300; });
  let rides = 0;
  for (let i = 0; i < 300 * 4 && s.invasion.phase !== 'done'; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    if (p.phase === 'hunt' && !p.members.some((m) => m.order)) {
      p.members.forEach((m) => { m.grouped = true; sim.patrolCommand(s, m.id, { type: 'move', floor: config.CANTEEN.floor, x: config.CANTEEN.x }); });
    }
    const riding = p.members.filter((m) => m.lift?.phase === 'riding').length;
    assert.ok(riding === 0 || riding === 3, 'riding ' + riding);
    if (riding) rides++;
    if (p.members.every((m) => m.floor === config.CANTEEN.floor)) break;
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
  for (let i = 0; i < 500 * 4 && s.invasion.phase !== 'done'; i++) {
    if (ko.state === 'active' && !held) Object.assign(ko, { state: 'ko', koT: 999 });
    autoplay(s);
    sim.advance(s, 0.25, { noPeople: true });
    if (ko.heldBy) held = true;
  }
  assert.ok(held);
  assert.equal(ko.state, 'dead');
  assert.equal(s.achievements.unlocked['alienDefeat:' + ko.type], true);
  assert.equal(s.achievements.unlocked['alienKill:patrolGun'], true);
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

test('the patrol holds fire on the last alien; the trick needs the captain nearby and a recruit mentions the icecream', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  const p = s.invasion.patrol;
  const cap = p.members[0];
  const said = new Set();
  const [last, ...others] = s.invasion.aliens;
  others.forEach((a) => { a.state = 'dead'; });
  let refused = false;
  let tried = false;
  for (let i = 0; i < 500 * 4 && s.invasion.phase !== 'done'; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    p.members.forEach((m) => { if (m.sayT > 0) said.add(m.say); });
    if (p.phase !== 'hunt' || p.finale) continue;
    if (p.holdFire && !tried) {
      tried = true;
      refused = !sim.patrolCommand(s, p.members[1].id, { type: 'shoot', target: last.id }).ok;
    }
    if (p.holdFire && tried) sim.patrolCommand(s, cap.id, { type: 'trick' });
  }
  assert.ok(said.has('wstrzymac ogien!'));
  assert.ok(said.has('My sis steals') && said.has('alien icecream'));
  assert.ok(refused);
  assert.equal(last.state, 'dead');
});

test('a patrol member at 0 stamina can eat a hamburger and the captain comments on recruits', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  const p = s.invasion.patrol;
  assert.deepEqual(p.members.map((m) => [m.name, m.hp, m.stamina]), [['Tytus', 200, 200], ['Piotrek', 100, 100], ['Michal', 100, 100]]);
  for (let i = 0; i < 40 * 4 && p.phase !== 'hunt'; i++) sim.advance(s, 0.25, { noPeople: true });
  assert.equal(p.phase, 'hunt');
  const recruit = p.members[1];
  assert.equal(sim.patrolCommand(s, recruit.id, { type: 'burger' }).ok, false);
  recruit.stamina = 0;
  assert.equal(sim.patrolCommand(s, recruit.id, { type: 'burger' }).ok, true);
  assert.equal(p.members[0].say, 'tluste chuje');
  for (let i = 0; i < 30 * 4; i++) sim.advance(s, 0.25, { noPeople: true });
  assert.ok(recruit.stamina >= 89 && recruit.stamina <= 91);
  assert.equal(recruit.eatT, 0);
});

test('a selected patrol team only boards an elevator when all of them fit and board together', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  const p = s.invasion.patrol;
  for (let i = 0; i < 40 * 4 && p.phase !== 'hunt'; i++) sim.advance(s, 0.25, { noPeople: true });
  const [, a, b] = p.members;
  const team = [a.id, b.id];
  sim.patrolCommand(s, a.id, { type: 'move', floor: 0, x: 100, team });
  sim.patrolCommand(s, b.id, { type: 'move', floor: 0, x: 112, team });
  let together = 0;
  for (let i = 0; i < 120 * 4; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    const ra = a.lift?.phase === 'riding';
    const rb = b.lift?.phase === 'riding';
    assert.equal(ra, rb);
    if (ra) together++;
  }
  assert.ok(together > 0);
});

test('ordering one member separately releases the remaining patrol team to board without them', () => {
  const { s, manager } = setup();
  run(s, 65);
  s.upgrades.starPatrol = true;
  assert.ok(sim.callStarPatrol(s, manager.id).ok);
  const p = s.invasion.patrol;
  p.phase = 'hunt';
  const [solo, ...pair] = p.members;
  const team = p.members.map((m) => m.id);
  for (const m of p.members) {
    Object.assign(m, { state: 'active', aboard: false, grouped: false, floor: 0, x: 100 });
    assert.ok(sim.patrolCommand(s, m.id, { type: 'move', floor: 8, x: 200, team }).ok);
  }
  assert.ok(sim.patrolCommand(s, solo.id, { type: 'move', floor: 5, x: 300 }).ok);
  Object.assign(solo, { floor: 4, x: 300, lift: null });
  const cab = s.elevators[0];
  Object.assign(cab, { pos: 0, phase: 'open', doorT: 1, timer: 50, riders: [] });
  for (const m of pair) Object.assign(m, {
    x: sim.doorX(cab.idx), lift: { id: cab.id, leg: 8, phase: 'waiting', wait: 0 },
  });
  sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
  assert.ok(pair.every((m) => cab.riders.includes(m.id)), 'the remaining pair must not wait for the separated member');
  assert.ok(!cab.riders.includes(solo.id));
  assert.equal(solo.order.floor, 5);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('an alien standing on the captain steps away before the trick script starts', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  const p = s.invasion.patrol;
  for (let i = 0; i < 40 * 4 && p.phase !== 'hunt'; i++) sim.advance(s, 0.25, { noPeople: true });
  const [last, ...others] = s.invasion.aliens;
  others.forEach((a) => { a.state = 'dead'; });
  const cap = p.members[0];
  last.floor = cap.floor;
  last.x = cap.x + 3;
  last.mode = 'wander';
  sim.advance(s, 0.25, { noPeople: true });
  last.floor = cap.floor;
  last.x = cap.x + 3;
  assert.ok(sim.patrolCommand(s, cap.id, { type: 'trick' }).ok);
  assert.equal(p.finale.stage, 'back');
  for (let i = 0; i < 40 && p.finale.stage === 'back'; i++) sim.advance(s, 0.1, { noPeople: true });
  assert.equal(p.finale.stage, 'plead');
  assert.ok(Math.abs(last.x - cap.x) >= 30);
});

test('Emergency Response auto-calls rescue for trapped people and sends idle medics to serious injuries, and can be switched off', () => {
  const { s } = setup();
  const base = { age: 0, timer: 300, progress: 0, stabilized: false, paused: false, responder: null, crewVictim: null, victim: 'Test' };
  const trapped = () => ({ ...base, id: s.nextId++, type: 'trapped', floor: 0, x: 80, elev: 1 });
  const injury = () => ({ ...base, id: s.nextId++, type: 'injury', floor: 0, x: 100, severity: 'serious', personVictim: null });
  assert.equal(sim.setEmergencyResponse(s, true).ok, false);
  assert.ok(sim.buyUpgrade(s, 'emergencyResponse').ok);
  const medic = s.crew.find((c) => c.role === 'medic');
  Object.assign(medic, { state: 'idle', floor: 0, x: 120, hp: 100, stamina: 100, goal: null, task: null, exhausted: false });
  sim.setEmergencyResponse(s, false);
  const off = trapped();
  s.incidents.push(off, injury());
  for (let i = 0; i < 8; i++) sim.advance(s, 0.25, { noPeople: true, noIncidents: true });
  assert.equal(off.responder, null);
  assert.equal(s.responders.length, 0);
  assert.equal(medic.goal, null);
  sim.setEmergencyResponse(s, true);
  for (let i = 0; i < 8; i++) sim.advance(s, 0.25, { noPeople: true, noIncidents: true });
  assert.ok(off.responder !== null);
  assert.ok(s.responders.some((r) => r.kind === 'rescue'));
  assert.ok(medic.goal || medic.task || medic.follow);
});

test('a patrol move order by stairs never boards an elevator', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  const p = s.invasion.patrol;
  for (let i = 0; i < 40 * 4 && p.phase !== 'hunt'; i++) sim.advance(s, 0.25, { noPeople: true });
  const m = p.members[1];
  const from = m.floor;
  sim.patrolCommand(s, m.id, { type: 'move', floor: from - 5, x: 100, stairs: true });
  let moved = false;
  for (let i = 0; i < 60 * 4; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    assert.ok(!m.lift);
    if (m.floor < from) moved = true;
  }
  assert.ok(moved);
});

test('the last fleeing alien climbs the stairs and never takes a lift', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  const p = s.invasion.patrol;
  for (let i = 0; i < 40 * 4 && p.phase !== 'hunt'; i++) sim.advance(s, 0.25, { noPeople: true });
  const [last, ...others] = s.invasion.aliens;
  others.forEach((a) => { a.state = 'dead'; });
  Object.assign(last, { state: 'active', mode: 'wander', floor: 3, x: 100 });
  for (let i = 0; i < 20 * 4; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    assert.ok(!last.lift);
  }
  assert.equal(last.mode, 'flee');
  assert.ok(last.floor > 3);
});

test('every patrol member boards Eagle 5 before it takes off, even a straggler', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  const p = s.invasion.patrol;
  for (let i = 0; i < 40 * 4 && p.phase !== 'hunt'; i++) sim.advance(s, 0.25, { noPeople: true });
  s.invasion.aliens.forEach((a) => { a.state = 'dead'; });
  Object.assign(p.members[2], { floor: 9, x: 60 });
  let takeoff = false;
  for (let i = 0; i < 400 * 4 && p.phase !== 'gone'; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    if (p.phase === 'takeoff' && !takeoff) {
      takeoff = true;
      assert.ok(p.members.every((m) => m.aboard && m.floor === config.FLOORS - 1));
    }
  }
  assert.ok(takeoff);
});

test('patrol members in a broken lift stay trapped until the rescue team frees them, then resume their order', () => {
  const { s, manager } = setup();
  run(s, 65);
  sim.buyUpgrade(s, 'starPatrol');
  sim.callStarPatrol(s, manager.id);
  const p = s.invasion.patrol;
  for (let i = 0; i < 40 * 4 && p.phase !== 'hunt'; i++) sim.advance(s, 0.25, { noPeople: true });
  s.invasion.aliens.forEach((a) => { a.state = 'ko'; a.x = -999; });
  const [, a, b] = p.members;
  const team = [a.id, b.id];
  sim.patrolCommand(s, a.id, { type: 'move', floor: 0, x: 100, team });
  sim.patrolCommand(s, b.id, { type: 'move', floor: 0, x: 112, team });
  let e = null;
  for (let i = 0; i < 120 * 4 && !e; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    if (a.lift?.phase === 'riding') e = s.elevators.find((el) => el.id === a.lift.id);
  }
  assert.ok(e);
  sim.breakdown(s, e, e.pos);
  for (let i = 0; i < 30 * 4; i++) sim.advance(s, 0.25, { noPeople: true });
  assert.ok(e.riders.includes(a.id) && e.riders.includes(b.id));
  assert.equal(a.lift?.phase, 'riding');
  assert.equal(sim.callService(s, 'rescue').ok, true);
  for (let i = 0; i < 400 * 4 && !(a.floor === 0 && b.floor === 0 && !a.lift && !b.lift); i++) sim.advance(s, 0.25, { noPeople: true });
  assert.equal(a.floor, 0);
  assert.equal(b.floor, 0);
});

test('aliens shooting each other say ZAP in English and "jeb z lasera" in Polish, the patrol never says zapp', () => {
  require('../js/render.js');
  require('../js/locale.js');
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
  let renderer;
  try { renderer = globalThis.KOE.render.create({ width: 320, height: 400, getContext: () => ({}) }); } finally { globalThis.document = previous; }
  const { s } = setup();
  s.bullySchedule = { day: 2, arrival: 0, departure: 600, visitors: ['blobfish'], arrived: true };
  run(s, 62);
  s.invasion.phase = 'brawl';
  s.invasion.tick = 0;
  for (const a of s.invasion.aliens) {
    Object.assign(a, { mode: 'party', state: 'active', floor: config.CANTEEN.floor, x: config.CANTEEN.x });
    delete a.lift;
  }
  s.elevators.forEach((e) => { e.riders = e.riders.filter((id) => !s.invasion.aliens.some((a) => a.id === id)); });
  const said = new Set();
  for (let i = 0; i < 240 * 4 && live(s).length > 1 && !said.size; i++) {
    sim.advance(s, 0.25, { noPeople: true });
    s.invasion.aliens.forEach((a) => { if (a.sayT > 0 && /zap/i.test(a.say)) said.add(a.say); });
  }
  assert.ok(said.size > 0);
  const locale = globalThis.KOE.locale;
  const lang = locale.getLanguage();
  try {
    locale.setLanguage('en');
    [...said].forEach((line) => assert.match(renderer.alienLine(line), /zap/i));
    locale.setLanguage('pl');
    [...said].forEach((line) => assert.equal(renderer.alienLine(line), 'jeb z lasera'));
  } finally { locale.setLanguage(lang); }
  assert.ok(!['zapp', 'jeb z lasera'].includes(s.invasion.patrol?.members?.[0]?.say));
  locale.setLanguage('pl');
  try {
    assert.equal(renderer.alienLine('AAAH!'), 'o kurwa');
    assert.equal(renderer.alienLine('where hores at'), 'gdzie sa kurwy');
    assert.equal(renderer.alienLine('I want sniff line of shit'), 'syp scieche z gowna');
  } finally { locale.setLanguage(lang); }
});
