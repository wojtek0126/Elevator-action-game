const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };

function setup() {
  const s = sim.createState(1357);
  s.day = 7;
  s.money = 100000;
  s.valeUnlocked = true;
  s.slimeyTriggered = true;
  s.slimeyLastDay = 7;
  s.holidayRollDay = s.porkArrivalDay = 7;
  Object.assign(s.upgrades, { starPatrol: true, patrolBomb: true, patrolDynamite: true, patrolPooMine: true });
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: config.STAFF_HIDEOUT_X }));
  Object.assign(s.crew[0], { state: 'idle', floor: 0, x: 50 });
  const boss = sim.addIncident(s, 'slimey', 4, 200, {
    mode: 'eating', phaseT: 0, laserT: 100, grenadeT: 12, hp: 1000,
  });
  assert.equal(sim.callMarcusVale(s, s.crew[0].id).ok, true);
  Object.assign(s.vale, { floor: 4, x: 185, fireT: 100 });
  return { s, boss };
}

test('Marcus bomb travels to the target, persists its fuse and deals 50 boss damage', () => {
  const { s, boss } = setup();
  s.vale.x = 100;
  assert.equal(sim.orderValeExplosive(s, { type: 'bomb', kind: 'incident', id: boss.id }).ok, true);
  assert.equal(s.vale.stamina, 200);
  let loaded = sim.deserialize(sim.serialize(s));
  for (let i = 0; i < 400 && !loaded.valeExplosives.length; i++) sim.step(loaded, 0.05, quiet);
  assert.equal(loaded.valeExplosives.length, 1);
  assert.equal(loaded.vale.stamina, 180);
  assert.equal(loaded.valeExplosives[0].type, 'bomb');
  loaded = sim.deserialize(sim.serialize(loaded));
  const hp = loaded.incidents.find((inc) => inc.id === boss.id).hp;
  sim.advance(loaded, loaded.valeExplosives[0].remaining + 0.05, quiet);
  assert.equal(loaded.incidents.find((inc) => inc.id === boss.id).hp, hp - 50);
  assert.equal(loaded.valeExplosives.length, 0);
});

test('dynamite follows its target after loading and drops if the target disappears', () => {
  const { s, boss } = setup();
  assert.equal(sim.orderValeExplosive(s, { type: 'dynamite', kind: 'incident', id: boss.id, fuse: 8 }).ok, true);
  for (let i = 0; i < 100 && !s.valeExplosives.length; i++) sim.step(s, 0.05, quiet);
  let loaded = sim.deserialize(sim.serialize(s));
  const target = loaded.incidents.find((inc) => inc.id === boss.id);
  target.x = 250;
  sim.advance(loaded, 0.05, quiet);
  assert.equal(loaded.valeExplosives[0].x, 250);
  loaded.incidents.splice(loaded.incidents.indexOf(target), 1);
  sim.advance(loaded, 0.05, quiet);
  assert.equal(loaded.valeExplosives[0].target, undefined);
  loaded = sim.deserialize(sim.serialize(loaded));
  assert.equal(loaded.valeExplosives[0].x, 250);
  sim.advance(loaded, 8, quiet);
  assert.equal(loaded.valeExplosives.length, 0);
});

test('mine orders reach the chosen basement location and survive Marcus leaving', () => {
  const { s } = setup();
  assert.equal(sim.orderValeExplosive(s, { type: 'mine', floor: -2, x: 190 }).ok, true);
  let loaded = sim.deserialize(sim.serialize(s));
  for (let i = 0; i < 1200 && !loaded.valeExplosives.length; i++) sim.step(loaded, 0.05, quiet);
  assert.equal(loaded.valeExplosives.length, 1);
  assert.equal(loaded.valeExplosives[0].floor, -2);
  assert.equal(loaded.valeExplosives[0].x, 190);
  loaded.vale = null;
  loaded = sim.deserialize(sim.serialize(loaded));
  sim.advance(loaded, 1, quiet);
  assert.equal(loaded.valeExplosives[0].type, 'mine');
  assert.ok(loaded.valeWeaponCooldowns.mine > 0);
});

test('invalid orders and disappearing targets do not consume stamina or cooldown', () => {
  const { s, boss } = setup();
  assert.equal(sim.orderValeExplosive(s, { type: 'dynamite', kind: 'incident', id: boss.id, fuse: 2 }).ok, false);
  assert.equal(sim.orderValeExplosive(s, { type: 'mine', floor: 40, x: 100 }).ok, false);
  s.vale.x = 50;
  assert.equal(sim.orderValeExplosive(s, { type: 'bomb', kind: 'incident', id: boss.id }).ok, true);
  s.incidents.splice(s.incidents.indexOf(boss), 1);
  sim.step(s, 0.05, quiet);
  assert.equal(s.vale.weaponOrder, undefined);
  assert.equal(s.vale.stamina, 200);
  assert.equal(s.valeWeaponCooldowns.bomb, 0);
  assert.equal(s.valeExplosives.length, 0);
});

test('Marcus mine attracts an alien and detonates after sustained sniffing', () => {
  const { s } = setup();
  s.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
  s.alienInvasionTriggered = false;
  sim.step(s, 0, { noPeople: true });
  s.invasion.phase = 'roam';
  s.invasion.aliens.forEach((a) => Object.assign(a, { state: 'arrested', mode: 'wander', dropT: 0 }));
  const a = s.invasion.aliens[0];
  Object.assign(a, { state: 'active', floor: 4, x: 245, mode: 'wander', hp: 25 });
  Object.assign(s.vale, { floor: 4, x: 200 });
  assert.equal(sim.orderValeExplosive(s, { type: 'mine', floor: 4, x: 200 }).ok, true);
  sim.advance(s, 1, quiet);
  assert.ok(a.x < 245);
  assert.equal(a.state, 'active');
  sim.advance(s, 5, quiet);
  assert.equal(a.state, 'dead');
  assert.equal(s.valeExplosives.length, 0);
});

test('bomb injures nearby crew and leaves distant crew unharmed', () => {
  const { s, boss } = setup();
  const near = s.crew[0], far = s.crew[1];
  Object.assign(near, { state: 'idle', floor: 4, x: boss.x + 10, hp: 100 });
  Object.assign(far, { state: 'idle', floor: 4, x: boss.x + 90, hp: 100 });
  assert.equal(sim.orderValeExplosive(s, { type: 'bomb', kind: 'incident', id: boss.id }).ok, true);
  sim.step(s, 0.05, quiet);
  sim.advance(s, 5.9, quiet);
  Object.assign(near, { state: 'idle', floor: 4, x: s.valeExplosives[0].x + 10, hp: 100 });
  Object.assign(far, { state: 'idle', floor: 4, x: s.valeExplosives[0].x + 90, hp: 100 });
  sim.step(s, 0.2, quiet);
  assert.equal(near.hp, 50);
  assert.equal(far.hp, 100);
});

test('Marcus and Patrol cannot attach dynamite to the same target', () => {
  const { s } = setup();
  assert.equal(sim.callStarPatrol(s, s.crew[0].id).ok, true);
  const alien = s.invasion.aliens[0];
  if (!alien) {
    s.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
    s.alienInvasionTriggered = false;
    sim.step(s, 0, { noPeople: true });
  }
  const target = s.invasion.aliens[0];
  Object.assign(target, { state: 'ko', koT: 120, floor: 4, x: 200 });
  Object.assign(s.vale, { floor: 4, x: 200 });
  const patrol = s.invasion.patrol;
  patrol.phase = 'hunt';
  const member = patrol.members[0];
  Object.assign(member, { floor: 4, x: 200 });
  assert.equal(sim.orderValeExplosive(s, { type: 'dynamite', kind: 'alien', id: target.id, fuse: 10 }).ok, true);
  sim.step(s, 0.05, quiet);
  assert.equal(s.valeExplosives.length, 1);
  assert.equal(sim.patrolCommand(s, member.id, { type: 'dynamite', target: target.id, fuse: 10 }).ok, false);
  delete s.valeExplosives[0].target;
  s.valeWeaponCooldowns.dynamite = 0;
  assert.equal(sim.orderValeExplosive(s, { type: 'dynamite', kind: 'alien', id: target.id, fuse: 10 }).ok, true);
  target.dynamite = { remaining: 10, owner: member.id };
  const stamina = s.vale.stamina;
  sim.step(s, 0.05, quiet);
  assert.equal(s.vale.weaponOrder, undefined);
  assert.equal(s.vale.stamina, stamina);
  assert.equal(s.valeExplosives.length, 1);
  assert.equal(sim.orderValeExplosive(s, { type: 'dynamite', kind: 'alien', id: target.id, fuse: 10 }).ok, false);
});

test('attached dynamite follows a target riding an elevator', () => {
  const { s, boss } = setup();
  assert.equal(sim.orderValeExplosive(s, { type: 'dynamite', kind: 'incident', id: boss.id, fuse: 8 }).ok, true);
  sim.advance(s, 0.2, quiet);
  const cab = s.elevators[0];
  cab.pos = 5.4;
  cab.riders.push(boss.id);
  boss.lift = { id: cab.id, phase: 'riding' };
  sim.step(s, 0, quiet);
  assert.equal(s.valeExplosives[0].floor, 5);
  assert.equal(s.valeExplosives[0].x, sim.doorX(cab.idx));
});

test('explosions affect elevator passengers only when doors are open', () => {
  for (const phase of ['open', 'opening', 'closing', 'idle']) {
    const { s } = setup();
    const cab = s.elevators[0];
    Object.assign(cab, { pos: 4, phase, doorT: phase === 'open' ? 1 : phase === 'idle' ? 0 : 0.5 });
    const person = sim.spawnPerson(s, 4, 8, 'regular');
    Object.assign(person, { floor: 4, x: sim.doorX(cab.idx), state: 'riding', elev: cab.id, leg: 8 });
    cab.riders.push(person.id);
    const nearby = s.crew[0];
    Object.assign(nearby, { floor: 4, x: person.x + 20, state: 'idle', hp: 100 });
    s.valeExplosives.push({ id: s.nextId++, type: 'dynamite', floor: 4, x: person.x,
      remaining: 0.05, armed: false, sniffT: 0, target: { kind: 'person', id: person.id } });
    sim.step(s, 0.1, quiet);
    if (phase === 'open') {
      assert.equal(person.state, 'injured');
      assert.equal(cab.riders.includes(person.id), false);
      assert.ok(s.incidents.some((inc) => inc.type === 'injury' && inc.personVictim === person.id));
      assert.equal(nearby.hp, 50);
    } else {
      assert.equal(person.state, 'riding');
      assert.equal(cab.riders.includes(person.id), true);
      assert.equal(nearby.hp, 100);
    }
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('a hallway explosion reaches alien and crew passengers only through open doors', () => {
  for (const phase of ['open', 'idle']) {
    const { s } = setup();
    s.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
    s.alienInvasionTriggered = false;
    sim.step(s, 0, { noPeople: true });
    const alien = s.invasion.aliens[0];
    const cab = s.elevators[0];
    Object.assign(cab, { pos: 4, phase, doorT: phase === 'open' ? 1 : 0 });
    Object.assign(alien, { state: 'active', mode: 'wander', floor: 4, x: sim.doorX(cab.idx),
      hp: 25, lift: { id: cab.id, phase: 'riding', leg: 8, wait: 0 } });
    const crew = s.crew[0];
    Object.assign(crew, { state: 'riding', floor: 4, x: alien.x, hp: 100,
      liftId: cab.id, liftTarget: 8 });
    cab.riders.push(alien.id, crew.id);
    s.valeExplosives.push({ id: s.nextId++, type: 'bomb', floor: 4, x: alien.x,
      remaining: 0.05, armed: false, sniffT: 0 });
    sim.step(s, 0.1, quiet);
    assert.equal(alien.state === 'dead', phase === 'open');
    assert.equal(crew.hp, phase === 'open' ? 50 : 100);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('Patrol dynamite aboard an alien follows the same door rule', () => {
  for (const phase of ['open', 'idle']) {
    const { s } = setup();
    s.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
    s.alienInvasionTriggered = false;
    sim.step(s, 0, { noPeople: true });
    const alien = s.invasion.aliens[0];
    const cab = s.elevators[0];
    Object.assign(cab, { pos: 4, phase, doorT: phase === 'open' ? 1 : 0 });
    Object.assign(alien, { state: 'active', mode: 'wander', floor: 4, x: sim.doorX(cab.idx),
      hp: 25, lift: { id: cab.id, phase: 'riding', leg: 8, wait: 0 },
      dynamite: { remaining: 0.05, owner: 0 } });
    cab.riders.push(alien.id);
    sim.step(s, 0.1, quiet);
    assert.equal(alien.state === 'dead', phase === 'open');
    assert.equal(alien.dynamite, undefined);
  }
});

test('legacy saves migrate explosive fields and malformed explosive state is rejected', () => {
  const { s } = setup();
  delete s.valeWeaponCooldowns;
  delete s.valeExplosives;
  const loaded = sim.deserialize(sim.serialize(s));
  assert.deepEqual(loaded.valeWeaponCooldowns, { bomb: 0, dynamite: 0, mine: 0 });
  assert.deepEqual(loaded.valeExplosives, []);
  loaded.valeWeaponCooldowns.mine = -1;
  assert.throws(() => sim.deserialize(sim.serialize(loaded)), /Invalid or incompatible save file/);
  loaded.valeWeaponCooldowns.mine = 0;
  loaded.valeExplosives.push({ id: loaded.nextId++, type: 'mine', floor: 4, x: 200,
    remaining: 300, armed: true, sniffT: 4 });
  assert.throws(() => sim.deserialize(sim.serialize(loaded)), /Invalid or incompatible save file/);
  loaded.valeExplosives = [];
  loaded.incidents.find((inc) => inc.type === 'slimey').floor = -1;
  assert.throws(() => sim.deserialize(sim.serialize(loaded)), /Invalid or incompatible save file/);
});
