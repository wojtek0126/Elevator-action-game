const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

test('fires and legacy fire saves have no deadline', () => {
  let s = sim.createState(771);
  const fire = sim.addIncident(s, 'fire', 20, 320);
  const saved = JSON.parse(sim.serialize(s));
  saved.incidents.find((inc) => inc.id === fire.id).timer = 1;
  s = sim.deserialize(JSON.stringify(saved));
  advance(s, 100);
  assert.equal(s.incidents.find((inc) => inc.id === fire.id).timer, null);
  assert.equal(s.over, null);
});

test('fire instinct is individual, persists and refuses burning destinations', () => {
  let s = sim.createState(772);
  s.money = 10000;
  const id = s.crew[1].id;
  assert.equal(sim.buyUpgrade(s, 'fireInstinct', id).ok, true);
  assert.equal(sim.buyUpgrade(s, 'fireInstinct', id).ok, false);
  assert.equal(s.crew[0].fireInstinct, undefined);
  const fire = sim.addIncident(s, 'fire', 7, 320);
  assert.equal(sim.commandCrew(s, id, fire.floor, fire.x), false);
  s = sim.deserialize(sim.serialize(s));
  assert.ok(s.crew.find((c) => c.id === id).fireRefusalT > 0);
  assert.equal(sim.commandCrew(s, id, 8, 320), true);
  sim.addIncident(s, 'fire', 8, 320);
  advance(s, 0.1);
  assert.equal(s.crew.find((c) => c.id === id).goal, null);
});

test('death of the last crew member of a profession from burns ends the game', () => {
  const s = sim.createState(773);
  const c = s.crew.find((worker) => worker.role === 'janitor');
  c.hp = 5;
  sim.igniteActor(s, 'crew', c.id);
  advance(s, 1);
  advance(s, 21);
  assert.equal(c.state, 'dead');
  assert.equal(s.over?.reason, 'death');
});

test('a surviving off-duty colleague prevents a profession game over', () => {
  const s = sim.createState(774);
  s.money = 10000;
  const survivor = sim.hire(s, 'janitor').crew;
  assert.ok(survivor);
  survivor.state = 'hospital';
  const victim = s.crew.find((worker) => worker.role === 'janitor' && worker.id !== survivor.id);
  victim.hp = 5;
  sim.igniteActor(s, 'crew', victim.id);
  advance(s, 22);
  assert.equal(victim.state, 'dead');
  assert.equal(s.over, null);
});
