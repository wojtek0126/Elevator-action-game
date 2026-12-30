const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };

test('Porkhead shaft impact transfers attached dynamite to his corpse', () => {
  const s = sim.createState(44);
  s.day = 2;
  s.porkArrivalDay = 2;
  s.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
  s.money = 100000;
  s.upgrades.starPatrol = true;
  s.upgrades.patrolDynamite = true;
  sim.step(s, 0, { noPeople: true });
  s.incidents = s.incidents.filter((inc) => !['santa', 'grinch'].includes(inc.type));
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  const patrol = s.invasion.patrol;
  patrol.phase = 'hunt';
  patrol.members.forEach((m) => Object.assign(m, { floor: 4, x: 200 }));
  s.invasion.aliens.forEach((a) => Object.assign(a, { state: 'ko', koT: 9999, floor: 8, x: 300 }));
  const pork = sim.addIncident(s, 'porkhead', 4, 205, { routine: 'done' });
  assert.equal(sim.patrolCommand(s, patrol.members[0].id,
    { type: 'dynamite', kind: 'incident', target: pork.id, fuse: 30 }).ok, true);
  sim.advance(s, 0.1, opts);
  const charge = s.invasion.explosives.find((item) => item.target?.kind === 'incident' &&
    item.target.id === pork.id);
  assert.ok(charge);
  Object.assign(pork, { knockoutT: 30, knockoutCause: 'patrol', porkShaft: { t: 3.99 } });
  sim.step(s, 0.02, opts);
  const corpse = s.incidents.find((inc) => inc.type === 'corpse' && inc.victim === config.INCIDENTS.porkhead.name);
  assert.ok(corpse);
  assert.deepEqual(charge.target, { kind: 'incident', id: corpse.id });
  const loaded = sim.deserialize(sim.serialize(s));
  sim.advance(loaded, 0.1, opts);
  const restored = loaded.invasion.explosives.find((item) => item.id === charge.id);
  assert.deepEqual(restored.target, { kind: 'incident', id: corpse.id });
  assert.equal(restored.floor, config.MIN_FLOOR);
  assert.equal(restored.x, corpse.x);
});
