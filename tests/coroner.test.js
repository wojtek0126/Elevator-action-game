const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function seriousInjury(s, role = 'janitor') {
  const c = s.crew.find((worker) => worker.role === role);
  Object.assign(c, { floor: 5, x: 320, hp: 0, state: 'down' });
  const inc = sim.addIncident(s, 'injury', c.floor, c.x, { crewVictim: c.id, victim: c.name, severity: 'serious', timer: 0.01 });
  return { c, inc };
}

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
