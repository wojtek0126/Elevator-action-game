const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };

function setup() {
  const s = sim.createState(44);
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  return s;
}

test('all tiers can spawn either variant and old ghosts migrate without random rolls', () => {
  for (let tier = 1; tier <= 4; tier++) {
    let haunting = 0;
    for (let seed = 0; seed < 400; seed++) {
      const s = setup();
      s.seed = seed;
      if (sim.addIncident(s, 'ghost', 4, 200, { tier }).haunting) haunting++;
    }
    assert.ok(haunting > 60 && haunting < 140, `tier ${tier}: ${haunting}/400`);
  }
  const s = setup();
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 1, haunting: false });
  delete ghost.haunting;
  delete ghost.hauntTarget;
  delete ghost.hauntAttached;
  delete ghost.hauntStep;
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.seed, s.seed);
  assert.equal(loaded.incidents.find((inc) => inc.id === ghost.id).haunting, false);
});

test('haunting ghosts chase the nearest target, attach, follow and drain staff stamina', () => {
  const s = setup();
  const c = s.crew[0];
  Object.assign(c, { state: 'idle', floor: 4, x: 200 });
  const ghost = sim.addIncident(s, 'ghost', 5, 180, { tier: 1, haunting: true });
  sim.advance(s, 1, quiet);
  assert.equal(ghost.hauntTarget, c.id);
  assert.equal(ghost.hauntAttached, true);
  const stamina = c.stamina;
  c.x = 225;
  sim.advance(s, 1, quiet);
  assert.equal(ghost.x, c.x);
  assert.ok(Math.abs((stamina - c.stamina) - 1.25) < 1e-6);
  const loaded = sim.deserialize(sim.serialize(s));
  sim.advance(s, 1, quiet);
  sim.advance(loaded, 1, quiet);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  const manager = s.crew[0];
  manager.floor = config.MIN_FLOOR;
  sim.advance(s, 0.05, quiet);
  assert.equal(ghost.floor, manager.floor);
  manager.item = { type: 'holywater', uses: 1 };
  assert.equal(sim.applyItem(s, manager, { inc: ghost.id }), true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  sim.advance(s, 0.05, quiet);
  assert.equal(ghost.hauntAttached, false);
  assert.equal(ghost.hauntTarget, null);
});

test('haunted visitors and special NPCs flee, can pee, and keep fleeing after save/load', () => {
  for (const kind of ['person', 'blobfish', 'santa', 'grinch']) {
    const s = setup();
    const victim = kind === 'person' ? sim.spawnPerson(s, 2, 0, 'regular') :
      sim.addIncident(s, kind, 2, 200, { routine: 'done' });
    Object.assign(victim, { floor: 2, x: 200 });
    if (kind === 'person') victim.state = 'waiting';
    const ghost = sim.addIncident(s, 'ghost', 2, 200, { tier: 2, haunting: true });
    const oldChance = config.TUNING.hauntingPeeChance;
    config.TUNING.hauntingPeeChance = 1;
    try { sim.advance(s, 0.05, quiet); } finally { config.TUNING.hauntingPeeChance = oldChance; }
    assert.equal(ghost.hauntTarget, victim.id);
    assert.ok(victim.hauntFlee);
    assert.equal(s.incidents.filter((inc) => inc.kind === 'panic pee').length, 1);
    const loaded = sim.deserialize(sim.serialize(s));
    sim.advance(s, 30, quiet);
    sim.advance(loaded, 30, quiet);
    assert.equal(sim.serialize(loaded), sim.serialize(s));
    assert.ok(!(kind === 'person' ? s.people : s.incidents).some((actor) => actor.id === victim.id));
  }
});

test('a haunting without the pee roll leaves no puddle, even while the target flees', () => {
  const s = setup();
  const person = sim.spawnPerson(s, 2, 0, 'regular');
  Object.assign(person, { floor: 2, x: 200, state: 'waiting' });
  sim.addIncident(s, 'ghost', 2, 200, { tier: 1, haunting: true });
  const oldChance = config.TUNING.hauntingPeeChance;
  config.TUNING.hauntingPeeChance = 0;
  try { sim.advance(s, 5, quiet); } finally { config.TUNING.hauntingPeeChance = oldChance; }
  assert.equal(s.incidents.filter((inc) => inc.kind === 'panic pee').length, 0);
});

test('roster employees flee like other visitors and their saved roster remains valid', () => {
  const s = setup();
  s.minutes = 9.75 * 60;
  sim.advance(s, 0.05, { noIncidents: true });
  const person = s.people.find((p) => p.staffId);
  assert.ok(person);
  Object.assign(person, { floor: 4, x: 200, state: 'waiting' });
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 1, haunting: true });
  sim.advance(s, 0.05, quiet);
  assert.equal(ghost.hauntTarget, person.id);
  assert.equal(person.state, 'fleeLobby');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});
