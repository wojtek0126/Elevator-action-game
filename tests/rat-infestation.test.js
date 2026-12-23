const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config: C, locale } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };

function state(seed = 1) {
  const s = sim.createState(seed);
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  return s;
}

test('bums have a separate 3% chance to infest a dirty elevator with rats', () => {
  let ratNests = 0;
  let roachNests = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const s = state(seed);
    const cab = s.elevators[0];
    s.elevators.forEach((e, index) => { if (index) e.falling = true; });
    cab.floors = [0];
    cab.dirt = 75;
    sim.addIncident(s, 'bum', 0, 20, { hopT: 0 });
    sim.step(s, 0, quiet);
    if (s.incidents.some((inc) => inc.type === 'ratinfestation' && inc.elev === cab.id)) ratNests++;
    if (s.incidents.some((inc) => inc.type === 'roaches' && inc.elev === cab.id)) roachNests++;
  }
  assert.ok(ratNests >= 5 && ratNests <= 28, `3% rat infestation roll: ${ratNests}/500`);
  assert.ok(roachNests >= 100 && roachNests <= 200, `existing roach roll remains near 30%: ${roachNests}/500`);
});

test('full-bin visits can create a tile nest and spawned rats roam within its area', () => {
  let tileNests = 0;
  let selected;
  for (let seed = 1; seed <= 700; seed++) {
    const s = state(seed);
    s.elevators.forEach((e, index) => { if (index) e.falling = true; });
    s.elevators[0].floors = [0];
    const bin = s.bins.find((b) => b.floor === 0);
    bin.fill = C.BIN_CAPACITY;
    sim.addIncident(s, 'bum', 0, 20, { hopT: 0 });
    sim.step(s, 0, quiet);
    const nest = s.incidents.find((inc) => inc.type === 'ratinfestation' && !inc.elev && inc.floor === 0);
    if (nest) {
      tileNests++;
      selected ||= s;
    }
  }
  assert.ok(tileNests >= 8 && tileNests <= 40, `3% full-bin roll: ${tileNests}/700`);
  assert.ok(selected);
  const nest = selected.incidents.find((inc) => inc.type === 'ratinfestation');
  nest.spawnT = 0.01;
  sim.step(selected, 0.1, quiet);
  const rat = selected.incidents.find((inc) => inc.type === 'rat' && inc.nestId === nest.id);
  assert.ok(rat);
  const before = rat.x;
  rat.roamT = 0.01;
  sim.step(selected, 0.1, quiet);
  assert.notEqual(rat.x, before);
  assert.ok(Math.abs(rat.x - nest.x) <= 36);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(selected)));
});

test('women have a 10% contact reaction, and janitors and managers can catch roaming rats', () => {
  let reactions = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const s = state(seed);
    const nest = sim.addIncident(s, 'ratinfestation', 2, 220);
    nest.spawnT = 0.01;
    const woman = sim.spawnPerson(s, 0, 1, 'regular');
    Object.assign(woman, { gender: 'f', state: 'waiting', floor: 2, x: 220 });
    sim.step(s, 0.1, quiet);
    if (s.events.some((event) => /screamed after a rat|ran away from a rat/.test(event.text || ''))) reactions++;
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
  assert.ok(reactions >= 15 && reactions <= 55, `10% rat contact reaction: ${reactions}/300`);

  for (const role of ['janitor', 'manager']) {
    const s = state();
    const nest = sim.addIncident(s, 'ratinfestation', 2, 220);
    const rat = sim.addIncident(s, 'rat', 2, 220, { nestId: nest.id, roamT: 5 });
    const worker = s.crew.find((c) => c.role === role);
    Object.assign(worker, { state: 'idle', floor: 2, x: 220, hp: 100, stamina: 100 });
    assert.equal(sim.canHelp(worker, rat), true);
    assert.equal(sim.dispatchIncident(s, rat.id, worker.id).ok, true);
    sim.advance(s, 2.2, quiet);
    assert.equal(s.incidents.includes(rat), false, `${role} should catch the rat`);
  }
});

test('rat reactions tick once and flee orders are cancelled when a passenger becomes unavailable', () => {
  const s = state();
  const woman = sim.spawnPerson(s, 0, 1, 'regular');
  Object.assign(woman, { gender: 'f', state: 'waiting', floor: 2, x: 220, ratScreamT: 1 });
  sim.step(s, 0.2, quiet);
  assert.ok(Math.abs(woman.ratScreamT - 0.8) < 1e-8, 'scream animation should lose only one frame of time');

  const nest = sim.addIncident(s, 'ratinfestation', 2, woman.x);
  const rat = sim.addIncident(s, 'rat', 2, woman.x, { nestId: nest.id, roamT: 5 });
  Object.assign(woman, {
    state: 'knockedOut', knockoutT: 5, knockoutState: 'waiting',
    ratFleeT: 2, ratFleeX: 300,
  });
  const before = woman.x;
  sim.step(s, 0.1, quiet);
  assert.equal(woman.x, before);
  assert.equal(woman.ratFleeT, undefined);
  assert.equal(woman.ratFleeX, undefined);
  assert.equal(woman.ratReactionT, undefined, 'knocked-out people should not react to contact');
  assert.ok(s.incidents.includes(rat));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));

  const e = s.elevators[0];
  e.pos = 0;
  delete woman.knockoutT;
  delete woman.knockoutState;
  e.riders.push(woman.id);
  Object.assign(woman, { state: 'riding', elev: e.id, ratFleeT: 1.5, ratFleeX: 320 });
  sim.step(s, 0.1, quiet);
  assert.equal(woman.state, 'riding');
  assert.equal(woman.ratFleeT, undefined);
  assert.equal(woman.ratFleeX, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('rats stay within the world and remain saveable when nests are near either edge', () => {
  const s = state();
  for (const x of [2, C.WORLD_W - 2]) {
    const nest = sim.addIncident(s, 'ratinfestation', 2, x);
    const rat = sim.addIncident(s, 'rat', 2, x, { nestId: nest.id, roamT: 0.01 });
    sim.step(s, 0.1, quiet);
    assert.ok(rat.x >= 0 && rat.x < C.WORLD_W, 'rat x must remain inside the world');
    assert.ok(Math.abs(rat.x - nest.x) <= 36);
  }
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Rodent Control is a paid service that clears nests and their rats, including after a save', () => {
  let s = state();
  s.money = 1000;
  const nest = sim.addIncident(s, 'ratinfestation', 2, 220);
  const rat = sim.addIncident(s, 'rat', 2, 220, { nestId: nest.id, roamT: 5 });
  assert.equal(sim.servicePrice(s, 'rodentcontrol'), 150);
  assert.equal(sim.callService(s, 'rodentcontrol').ok, true);
  assert.equal(sim.callService(s, 'rodentcontrol').ok, false);
  const responder = s.responders.find((r) => r.kind === 'rodentcontrol');
  Object.assign(responder, { floor: 2, x: 220, phase: 'work', state: 'idle', work: 0 });
  s = sim.deserialize(sim.serialize(s));
  sim.advance(s, 4.1, quiet);
  assert.equal(s.incidents.some((inc) => inc.id === nest.id || inc.id === rat.id), false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.equal(locale.t('Rodent Control'), 'Rodent Control');
  locale.setLanguage('pl');
  assert.equal(locale.t('Rodent Control'), 'Zwalczanie gryzoni');
  assert.ok(locale.t('Bums may infest full bins and dirty elevators with rats. Rats roam the area and can be caught by staff. Call Rodent Control to clear the infestation.').includes('szczury'));
  locale.setLanguage('en');
});

test('elevator rats cannot be caught on foot but Rodent Control clears them with their nest', () => {
  const s = state();
  s.money = 1000;
  const e = s.elevators[0];
  e.pos = 0;
  const nest = sim.addIncident(s, 'ratinfestation', 0, 100, { elev: e.id });
  const rat = sim.addIncident(s, 'rat', 0, 108, { nestId: nest.id, elev: e.id, roamT: 3 });
  const janitor = s.crew.find((c) => c.role === 'janitor');
  const manager = s.crew.find((c) => c.role === 'manager');
  assert.equal(sim.canHelp(janitor, rat), false);
  assert.equal(sim.canHelp(manager, rat), false);
  assert.equal(sim.callService(s, 'rodentcontrol').ok, true);
  const responder = s.responders.find((r) => r.kind === 'rodentcontrol');
  Object.assign(responder, { floor: 0, x: 100, phase: 'work', state: 'idle', work: 0 });
  sim.advance(s, 8.5, quiet);
  assert.equal(s.incidents.includes(nest), false);
  assert.equal(s.incidents.includes(rat), false);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});
