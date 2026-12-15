const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };

function pair(seed = 1) {
  const s = sim.createState(seed);
  s.day = 4;
  s.holidayRollDay = 4;
  s.curiousBusTriggered = true;
  s.divineShpOffset = 7777;
  s.alienWaveMilestone = 2;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  sim.step(s, 0, { noPeople: true });
  return s;
}

test('Macao waves roll once per 7777 SHP from shift 4, with paired 70HP aliens and achievements', () => {
  let yes, no;
  for (let seed = 1; seed < 100 && (!yes || !no); seed++) {
    const s = pair(seed);
    if (s.invasion) yes = s; else no = s;
    assert.equal(s.macaoWaveMilestone, 1);
    sim.step(s, 0, { noPeople: true });
    assert.ok(!s.invasion || s.invasion.aliens.length === 2);
  }
  assert.ok(yes && no);
  assert.ok(yes.invasion.aliens.every((a) => a.type === 'suckodoodler' && a.hp === 70));
  assert.equal(yes.achievements.unlocked['alien:suckodoodler'], true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(yes)));
  const early = pair(2);
  early.day = 3;
  early.shp = 15554;
  sim.step(early, 0, { noPeople: true });
  assert.equal(early.macaoWaveMilestone, 1);
});

test('Macao partners wait a minute, exchange their lines, kill one and leave by rocket', () => {
  let s;
  for (let seed = 1; seed < 100; seed++) { s = pair(seed); if (s.invasion) break; }
  const [a, b] = s.invasion.aliens;
  const messes = s.incidents.filter((inc) => inc.type === 'mess').map((inc) => inc.id);
  s.invasion.phase = 'roam';
  for (const alien of [a, b]) {
    Object.assign(alien, { mode: 'wander', floor: 2, x: C.CANTEEN.x, dropT: 0 });
    alien.cards.phase = 'cards';
  }
  sim.advance(s, 2, quiet);
  assert.ok([a, b].every((alien) => alien.canteenSeat?.seat != null && alien.x === alien.canteenSeat.seat));
  assert.notEqual(a.x, b.x);
  sim.advance(s, 57, quiet);
  assert.equal(b.state, 'active');
  assert.equal(a.cards.step, 0);
  s = sim.deserialize(sim.serialize(s));
  sim.advance(s, 27, quiet);
  const [killer, victim] = s.invasion.aliens;
  assert.equal(victim.state, 'dead');
  assert.equal(killer.cards.phase, 'roof');
  assert.equal(s.achievements.unlocked['alienDefeat:suckodoodler'], true);
  assert.equal(s.achievements.unlocked['alienKill:alienLaser'], true);
  for (const line of ['makao', 'spierdalaj mam piki', 'bleeeee', 'będzie na korek do pryty'])
    assert.ok(s.events.some((event) => event.text?.includes(line)), line);
  assert.ok(s.incidents.filter((inc) => inc.type === 'mess' && inc.kind !== 'blood stain')
    .every((inc) => messes.includes(inc.id)), JSON.stringify(s.incidents.filter((inc) => inc.type === 'mess')));
  if (killer.lift) s.elevators.forEach((e) => { e.riders = e.riders.filter((id) => id !== killer.id); });
  delete killer.lift;
  Object.assign(killer, { floor: 29, x: 250, stairsT: 0 });
  sim.advance(s, 6, quiet);
  assert.equal(killer.state, 'departed');
});

test('Macao toilet use shares occupancy and releases it after 15 seconds', () => {
  let s;
  for (let seed = 1; seed < 100; seed++) { s = pair(seed); if (s.invasion) break; }
  const [a, b] = s.invasion.aliens;
  b.state = 'arrested';
  const spot = sim.toiletLocations(s)[0];
  Object.assign(a, { mode: 'wander', floor: spot.floor, x: spot.x });
  a.cards.toilet = 0;
  sim.advance(s, 0.1, quiet);
  assert.equal(a.cards.phase, 'using');
  assert.equal(sim.toiletOccupancy(s, spot.floor), 1);
  sim.advance(s, 16, quiet);
  assert.equal(sim.toiletOccupancy(s, spot.floor), 0);
  assert.ok(['canteen', 'cards', 'roof'].includes(a.cards.phase));
});

test('Macao pistol attempts alert a trained Patrol member even when the shot misses', () => {
  let s;
  for (let seed = 1; seed < 100; seed++) { s = pair(seed); if (s.invasion) break; }
  Object.assign(s.crew[0], { state: 'idle', floor: 0, x: 60 });
  s.money = 100000;
  s.upgrades.starPatrol = true;
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  const p = s.invasion.patrol;
  p.phase = 'hunt';
  const m = p.members[0];
  Object.assign(m, { floor: 2, x: C.CANTEEN.x + 30 });
  sim.trainPatrolSelfPreservation(s, m.id);
  const [a, b] = s.invasion.aliens;
  b.state = 'arrested';
  Object.assign(a, { mode: 'wander', floor: 2, x: C.CANTEEN.x, retaliationT: 0 });
  a.cards.phase = 'canteen';
  const hp = m.hp;
  sim.step(s, 0, quiet);
  assert.equal(a.beam.target, m.id);
  assert.equal(a.retaliationT, 3);
  assert.equal(m.defenseTarget, a.id);
  assert.ok(m.hp === hp || m.hp === hp - 6);
  const cooldown = a.retaliationT;
  sim.step(s, 0, quiet);
  assert.equal(a.retaliationT, cooldown);
});
