const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });
const pickupX = (r) => [32, 68, 308, 346][(r.team ?? r.id) % 4];

function seriousInjury(s, role = 'janitor') {
  const c = s.crew.find((worker) => worker.role === role);
  Object.assign(c, { floor: 5, x: 320, hp: 0, state: 'down' });
  const inc = sim.addIncident(s, 'injury', c.floor, c.x, { crewVictim: c.id, victim: c.name, severity: 'serious', timer: 0.01 });
  return { c, inc };
}

test('a visitor death adds 3000 SHP once and automatically secures and collects the body', () => {
  let s = sim.createState(67);
  s.money = 0;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  const p = sim.spawnPerson(s, 12, 0, 'regular');
  Object.assign(p, { floor: 12, x: 320, state: 'injured' });
  const injury = sim.addIncident(s, 'injury', 12, 320, {
    victim: p.name, personVictim: p.id, severity: 'serious', timer: 0.01,
  });
  p.injury = injury.id;
  const shp = s.shp;
  advance(s, 0.05);
  assert.equal(s.over, null);
  assert.equal(s.shp, shp + 3000);
  assert.ok(!s.people.includes(p));
  let body = s.incidents.find((inc) => inc.visitorDeath);
  assert.ok(body);
  let police = s.responders.find((r) => r.kind === 'police');
  let coroner = s.responders.find((r) => r.kind === 'coroner');
  assert.equal(body.responder, coroner.id);
  assert.ok(police.t <= 180 && coroner.t <= 180);
  Object.assign(coroner, { phase: 'work', floor: body.floor, x: body.x });
  advance(s, 5);
  assert.equal(coroner.phase, 'work', 'coroner waits for police to secure the scene');
  Object.assign(police, { phase: 'work', floor: body.floor, x: body.x });
  advance(s, 3.1);
  assert.equal(body.sceneSecured, true);
  s = sim.deserialize(sim.serialize(s));
  body = s.incidents.find((inc) => inc.visitorDeath);
  coroner = s.responders.find((r) => r.kind === 'coroner');
  advance(s, 4.1);
  assert.equal(coroner.phase, 'escort');
  assert.equal(body.escortedBy, coroner.id);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  Object.assign(coroner, { floor: config.MIN_FLOOR, x: pickupX(coroner), state: 'idle', goal: null });
  advance(s, 0.05);
  assert.ok(!s.incidents.includes(body));
  assert.equal(s.over, null);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('automatic responders reach the top-floor scene within three minutes without lifts or money', () => {
  const s = sim.createState(68);
  s.money = 0;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  s.elevators.forEach((e) => { e.oos = true; });
  sim.addIncident(s, 'injury', 29, 320, { victim: 'Visitor', severity: 'serious', timer: 0.01 });
  advance(s, 0.05);
  const responders = s.responders.filter((r) => r.visitorResponse);
  let elapsed = 0;
  for (; elapsed < 180 && responders.some((r) => r.phase === 'arriving'); elapsed += 0.25) advance(s, 0.25);
  assert.ok(responders.every((r) => r.phase !== 'arriving'));
  for (; elapsed < 180 && !(s.incidents.some((inc) => inc.sceneSecured) &&
      responders.find((r) => r.kind === 'coroner').phase === 'work'); elapsed += 0.25) advance(s, 0.25);
  assert.ok(s.incidents.some((inc) => inc.sceneSecured));
  assert.equal(responders.find((r) => r.kind === 'coroner').phase, 'work');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let t = 0; t < 180 && s.incidents.some((inc) => inc.visitorDeath); t += 0.25) advance(s, 0.25);
  assert.ok(!s.incidents.some((inc) => inc.visitorDeath), 'body is transported to the vehicle');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('simultaneous visitor deaths each get an independent response and penalty', () => {
  const s = sim.createState(69);
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  for (const [floor, victim] of [[4, 'Visitor A'], [5, 'Visitor B']]) {
    sim.addIncident(s, 'injury', floor, 200, { victim, severity: 'serious', timer: 0.01 });
  }
  const shp = s.shp;
  advance(s, 0.05);
  assert.equal(s.shp, shp + 6000);
  const bodies = s.incidents.filter((inc) => inc.visitorDeath);
  assert.equal(bodies.length, 2);
  for (const body of bodies) {
    assert.deepEqual(s.responders.filter((r) => r.inc === body.id).map((r) => r.kind).sort(), ['coroner', 'police']);
  }
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('manager death ends the game, but zero HP alone remains revivable', () => {
  const s = sim.createState(1);
  const { c, inc } = seriousInjury(s, 'manager');
  inc.timer = 30;
  advance(s, 1);
  assert.equal(c.state, 'down');
  assert.equal(s.over, null);
  inc.timer = 0.01;
  advance(s, 0.05);
  assert.equal(c.state, 'dead');
  assert.equal(s.over.reason, 'death');
  assert.deepEqual(s.over.location, { floor: 5, x: 320 });
  assert.equal(inc.type, 'corpse');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('other staff deaths leave unhealable bodies while the campaign continues', () => {
  const s = sim.createState(2);
  const { c, inc } = seriousInjury(s);
  advance(s, 0.05);
  assert.equal(s.over, null);
  assert.equal(c.state, 'dead');
  assert.equal(inc.type, 'corpse');
  assert.equal(inc.timer, null);
  assert.equal(sim.commandCrew(s, c.id, 0, 100), false);
  assert.deepEqual(sim.crewActions(s, c.id, 5, 320), []);
  assert.equal(sim.canHelp(c, { type: 'mess' }), false);
  const medic = s.crew.find((worker) => worker.role === 'medic');
  Object.assign(medic, { floor: 5, x: 325, item: { type: 'medkit', uses: 1 } });
  assert.equal(sim.applyItem(s, medic, { crew: c.id }), false);
  advance(s, 1);
  assert.equal(c.hp, 0);
  sim.superEvent(s, 'pizza');
  assert.equal(c.hp, 0);
});

test('uncollected bodies start rotting after 30 seconds and generate recurring SHP', () => {
  const s = sim.createState(3);
  const { inc } = seriousInjury(s);
  advance(s, 0.05);
  const shp = s.shp;
  advance(s, 39.95);
  assert.equal(s.shp, shp);
  advance(s, 0.05);
  assert.equal(s.shp, shp + 2);
  advance(s, 10);
  assert.equal(s.shp, shp + 4);
  assert.ok(inc.age >= config.TUNING.corpseRotSeconds);
  assert.ok(s.events.some((e) => e.text && e.text.includes('attracting flies')));
});

test('coroner charges the current price and removes both body and dead staff', () => {
  const s = sim.createState(4);
  s.day = 16;
  const { c, inc } = seriousInjury(s);
  advance(s, 0.05);
  const cost = sim.servicePrice(s, 'coroner');
  s.money = cost - 0.01;
  assert.equal(sim.callService(s, 'coroner').ok, false);
  s.money = cost;
  assert.equal(sim.callService(s, 'coroner').ok, true);
  assert.equal(s.money, 100); // First coroner call achievement.
  Object.assign(s.responders[0], { phase: 'work', floor: inc.floor, x: inc.x, work: 0 });
  advance(s, 4.1);
  const coroner = s.responders[0];
  assert.equal(coroner.phase, 'escort');
  Object.assign(coroner, { floor: -2, x: [32, 68, 308, 346][coroner.id % 4], state: 'idle', goal: null });
  advance(s, 0.05);
  assert.ok(!s.incidents.includes(inc));
  assert.ok(!s.crew.includes(c));
  const shp = s.shp;
  advance(s, 40);
  assert.equal(s.shp, shp);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('a late ambulance cannot revive a body or perform the coroner job', () => {
  const s = sim.createState(5);
  const { c, inc } = seriousInjury(s);
  assert.equal(sim.callService(s, 'ambulance').ok, true);
  const ambulance = s.responders[0];
  Object.assign(ambulance, { phase: 'work', floor: 5, x: 320 });
  advance(s, 0.05);
  assert.equal(c.state, 'dead');
  assert.equal(ambulance.phase, 'leaving');
  assert.equal(inc.responder, null);
  advance(s, 10);
  assert.ok(s.incidents.includes(inc));
});

test('body age and coroner progress survive save/load and shift changes', () => {
  const s = sim.createState(6);
  seriousInjury(s);
  advance(s, 0.05);
  advance(s, 35);
  assert.equal(sim.callService(s, 'coroner').ok, true);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 5);
  advance(loaded, 5);
  assert.deepEqual(JSON.parse(sim.serialize(s)), JSON.parse(sim.serialize(loaded)));
  sim.nextDay(s);
  assert.ok(Math.abs(s.incidents.find((inc) => inc.type === 'corpse').age - 40) < 1e-8);
  const corpse = s.incidents.find((inc) => inc.type === 'corpse');
  corpse.crewVictim = 999999;
  assert.throws(() => sim.deserialize(sim.serialize(s)), /Invalid or incompatible/);
});

test('Morgue Patrol has three collectors, one visit and includes animal bodies', () => {
  let s = sim.createState(22);
  s.money = 10000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  for (let i = 0; i < 4; i++) sim.addIncident(s, 'corpse', 2 + i, 220, {
    victim: 'Curvinox', crewVictim: null, sceneVictim: true, timer: null,
  });
  sim.addIncident(s, 'petcorpse', 3, 240, { animal: 'cat', animalId: null });
  assert.equal(sim.callService(s, 'morguepatrol').ok, true);
  assert.equal(sim.callService(s, 'morguepatrol').ok, false);
  let members = s.responders.filter((r) => r.kind === 'morguepatrol');
  assert.equal(members.length, 3);
  assert.equal(new Set(members.map((r) => r.team)).size, 1);
  assert.equal(new Set(members.map((r) => r.x)).size, 1);
  const bad = JSON.parse(sim.serialize(s));
  bad.responders.pop();
  assert.throws(() => sim.deserialize(JSON.stringify(bad)));
  s = sim.deserialize(sim.serialize(s));
  members = s.responders.filter((r) => r.kind === 'morguepatrol');
  for (const r of members) {
    const corpse = s.incidents.find((inc) => inc.id === r.inc);
    Object.assign(r, { phase: 'work', floor: corpse.floor, x: corpse.x, state: 'idle', goal: null });
  }
  advance(s, 4.1);
  assert.ok(members.every((r) => r.phase === 'escort'));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (const r of members) Object.assign(r, { floor: config.MIN_FLOOR, x: pickupX(r),
    state: 'idle', goal: null, liftId: null, liftTarget: null });
  advance(s, 0.05);
  assert.equal(members.reduce((n, r) => n + r.loaded, 0), 3);
  assert.ok(members.every((r) => r.phase !== 'departing'), 'pickup waits for all bodies');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 2000 && s.responders.length; i++) advance(s, 0.25);
  assert.equal(s.incidents.filter((inc) => ['corpse', 'petcorpse'].includes(inc.type)).length, 0);
  assert.equal(members.reduce((n, r) => n + r.loaded, 0), 5);
  assert.equal(s.responders.length, 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Morgue Patrol rejects empty or unaffordable calls and handles lost targets', () => {
  const s = sim.createState(23);
  assert.equal(sim.callService(s, 'morguepatrol').ok, false);
  const corpse = sim.addIncident(s, 'petcorpse', 2, 200, { animal: 'cat', animalId: null });
  s.money = 449;
  assert.equal(sim.callService(s, 'morguepatrol').ok, false);
  s.money = 1000;
  assert.equal(sim.callService(s, 'morguepatrol').ok, true);
  s.incidents.splice(s.incidents.indexOf(corpse), 1);
  for (let i = 0; i < 200 && s.responders.length; i++) advance(s, 0.25);
  assert.equal(s.responders.length, 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('corpse bounties are paid once at delivery with either collection service', () => {
  for (const kind of ['coroner', 'morguepatrol']) {
    for (const [victim, reward] of [['Curvinox', 200], ['Drunken Santa', 100], ['Blobfish', 250],
      ['Dick', 250], ['Grinch', 500], ['Silas Voss', 0], ...(kind === 'morguepatrol' ? [['Porkhead', 1500]] : [])]) {
      const s = sim.createState(24);
      s.money = 10000;
      s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
      const corpse = sim.addIncident(s, 'corpse', 2, 220, { victim, crewVictim: null, sceneVictim: true, timer: null });
      assert.equal(sim.callService(s, kind).ok, true);
      const r = s.responders.find((member) => member.inc === corpse.id);
      const cash = s.money;
      const earned = s.stats.moneyDay;
      Object.assign(r, { phase: 'work', floor: corpse.floor, x: corpse.x, state: 'idle', goal: null });
      advance(s, 4.1);
      assert.equal(s.money, cash, 'no payment before delivery');
      Object.assign(r, { floor: config.MIN_FLOOR, x: pickupX(r), state: 'idle', goal: null });
      advance(s, 0.05);
      assert.equal(s.money, cash + reward, victim);
      assert.equal(s.stats.moneyDay, earned + reward, 'delivery income is included in shift earnings');
      advance(s, 1);
      assert.equal(s.money, cash + reward, 'no duplicate bounty');
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
  }
});

test('coroner drops Porkhead from the top floor, recovers him on B2 and earns the delivery bounty', () => {
  let s = sim.createState(44);
  s.money = 10000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  const corpse = sim.addIncident(s, 'corpse', 5, 200, {
    victim: 'Porkhead', crewVictim: null, sceneVictim: true, timer: null,
  });
  assert.equal(sim.callService(s, 'coroner').ok, true);
  let r = s.responders[0];
  const cash = s.money;
  Object.assign(r, { phase: 'work', floor: corpse.floor, x: corpse.x, state: 'idle', goal: null });
  advance(s, 4.1);
  assert.equal(r.porkDrop.stage, 'roof');
  const stages = new Set();
  let previous;
  let blood = 0;
  let focus = false;
  let landed = false;
  for (let i = 0; i < 4000 && s.incidents.some((inc) => inc.id === corpse.id); i++) {
    s.minutes = 0;
    advance(s, 0.25);
    r = s.responders.find((member) => member.kind === 'coroner');
    const body = s.incidents.find((inc) => inc.id === corpse.id);
    if (r?.porkDrop) stages.add(r.porkDrop.stage);
    focus ||= s.events.some((event) => event.porkFallFocus === corpse.id);
    landed ||= s.events.some((event) => event.porkFallLanded === corpse.id);
    blood += s.events.filter((event) => event.kind === 'blood' && event.floor === config.MIN_FLOOR).length;
    s.events.length = 0;
    if (body && r?.porkDrop?.stage === 'retrieve') assert.equal(body.floor, config.MIN_FLOOR);
    if (r?.porkDrop && r.porkDrop.stage !== previous) {
      previous = r.porkDrop.stage;
      s = sim.deserialize(sim.serialize(s));
    }
  }
  assert.deepEqual([...stages], ['roof', 'fall', 'retrieve', 'delivery']);
  assert.equal(s.incidents.some((inc) => inc.id === corpse.id), false);
  assert.equal(s.achievements.unlocked['event:porkDrop'], true);
  assert.equal(s.money, cash + 300 + 1500);
  assert.ok(focus && landed, 'camera receives fall and impact events');
  assert.ok(blood >= 2, 'impact produces blood splashes');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});
