const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
require('../js/render.js');
const { sim, config: C, locale, render } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };

function encounter(identity, tier, seed = 0, victimKind = 'regular') {
  const s = sim.createState(seed);
  s.minutes = 18 * 60;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  const person = sim.spawnPerson(s, 4, 8, victimKind);
  Object.assign(person, { x: 215, state: 'waiting', replan: 1000 });
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier, identity, haunting: false });
  ghost.attackCooldown = 0;
  return { s, person, ghost };
}

function hit(identity, tier, predicate = () => true, victimKind) {
  for (let seed = 0; seed < 100; seed++) {
    const scene = encounter(identity, tier, seed, victimKind);
    sim.advance(scene.s, 0.05, quiet);
    if (scene.ghost.attackT > 0 && predicate(scene)) return scene;
  }
  assert.fail('No seeded attack found for ' + identity);
}

test('Bon voyage purges only a selected Slimey companion for $750 and survives saves', () => {
  let s = sim.createState(44);
  s.day = 20;
  s.money = 2000;
  s.slimeyTriggered = true;
  const boss = sim.addIncident(s, 'slimey', 4, 200);
  const ghostId = boss.ghostId;
  const bastardGhost = sim.addIncident(s, 'ghost', 4, 220, {
    identity: 'bastard2', slimeyGooGhost: true, slimeyBossId: null,
  });
  const person = sim.spawnPerson(s, 4, 8, 'regular');
  person.frozenBy = ghostId;
  person.freezeT = 0;
  assert.equal(sim.purgeSlimeyGhost(s, ghostId).ok, false);
  const beforePurchase = s.money;
  assert.equal(sim.buyUpgrade(s, 'bonVoyageScoorvoala').ok, true);
  assert.equal(s.money, beforePurchase - 1000 + 200);
  s.money = 749;
  assert.equal(sim.purgeSlimeyGhost(s, ghostId).ok, false);
  s.money = 750;
  assert.equal(sim.purgeSlimeyGhost(s, bastardGhost.id).ok, false);
  s.dayEnded = true;
  assert.equal(sim.purgeSlimeyGhost(s, ghostId).ok, false);
  s.dayEnded = false;
  assert.equal(s.money, 750);
  assert.equal(sim.purgeSlimeyGhost(s, ghostId).ok, true);
  assert.equal(s.money, 0);
  assert.equal(person.frozenBy, null);
  assert.ok(s.incidents.includes(bastardGhost));
  assert.ok(s.incidents.includes(boss));
  assert.equal(sim.purgeSlimeyGhost(s, ghostId).ok, false);
  s = sim.deserialize(sim.serialize(s));
  assert.equal(s.upgrades.bonVoyageScoorvoala, true);
  assert.ok(!s.incidents.some((inc) => inc.id === ghostId));
  assert.ok(s.incidents.some((inc) => inc.id === bastardGhost.id));
});

test('special death rules determine tiers, identity and attacks, including legacy ledgers', () => {
  const s = sim.createState(44);
  for (const [identity, tier, attack] of [
    ['daniel', 3, 'strike'], ['santa', 4, 'goo'], ['blobfish', 2, 'goo'],
    ['dick', 2, 'stink'], ['bum', 3, 'roaches'], ['celebrity', 4, 'stink'],
  ]) {
    const category = identity === 'celebrity' ? 'npc' : 'special';
    const entry = { name: identity, category, floor: 4, x: 200, cause: 'Died', day: 1,
      minute: 0, tier, ghost: 'pending', actorId: null, specialType: category === 'special' ? identity : null,
      identity };
    s.casualties.push(entry);
    const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier, identity });
    assert.equal(ghost.attackKind, attack);
  }
  assert.deepEqual(sim.deserialize(sim.serialize(s)).casualties, s.casualties);
  const legacy = JSON.parse(sim.serialize(s));
  legacy.casualties = legacy.casualties.filter((entry) => entry.category === 'special');
  legacy.casualties.forEach((entry) => { delete entry.identity; entry.tier = 2; });
  const loaded = sim.deserialize(JSON.stringify(legacy));
  assert.deepEqual(loaded.casualties.map((entry) => entry.tier), [3, 4, 2, 2, 3]);
  loaded.minutes = 18 * 60;
  sim.shitHappens(loaded, 5000, 'test');
  sim.advance(loaded, 0.05, { noPeople: true });
  for (const entry of loaded.casualties) {
    const ghost = loaded.incidents.find((inc) => inc.id === entry.ghostId);
    assert.equal(ghost.identity, entry.identity);
    assert.equal(ghost.tier, entry.tier);
  }
});

test('saga casualty identities retain their ghost tiers and unlock sightings only on spawn', () => {
  const s = sim.createState(44);
  const identities = [['bastard1', 1], ['bastard2', 2], ['bastard3', 3], ['ditrichVoss', 4]];
  for (const [identity, tier] of identities) {
    s.casualties.push({ name: identity, category: 'special', floor: 4, x: 200, cause: 'Died',
      day: 1, minute: 0, tier, ghost: 'pending', actorId: null, specialType: identity, identity });
    assert.equal(s.achievements.unlocked['ghost:' + identity], undefined);
  }
  const restored = sim.deserialize(sim.serialize(s));
  restored.minutes = 18 * 60;
  sim.shitHappens(restored, 4000, 'test');
  sim.advance(restored, 0.05, { noPeople: true });
  for (const [identity, tier] of identities) {
    const entry = restored.casualties.find((item) => item.identity === identity);
    const ghost = restored.incidents.find((item) => item.id === entry.ghostId);
    assert.equal(ghost.identity, identity);
    assert.equal(ghost.tier, tier);
    assert.equal(ghost.attackKind, ['fright', 'slimeyGoo', 'stink', 'toxic'][tier - 1]);
    if (identity === 'bastard2') assert.equal(ghost.slimeyGooGhost, true);
    assert.equal(restored.achievements.unlocked['ghost:' + identity], true);
  }
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(restored)));
  const broken = JSON.parse(sim.serialize(s));
  broken.casualties[0].tier = 4;
  assert.throws(() => sim.deserialize(JSON.stringify(broken)), /Invalid/);
});

test('Ditrich’s ghost spits damaging toxic vomit at people and staff', () => {
  for (const kind of ['person', 'crew']) {
    let hit = false;
    for (let seed = 0; seed < 100 && !hit; seed++) {
      const s = sim.createState(seed);
      s.minutes = 18 * 60;
      s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
      const target = kind === 'person' ? sim.spawnPerson(s, 4, 8, 'regular') : s.crew[0];
      Object.assign(target, { floor: 4, x: 215, state: kind === 'person' ? 'waiting' : 'idle', hp: 100 });
      const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 4, identity: 'ditrichVoss' });
      ghost.attackCooldown = 0;
      sim.step(s, 0, quiet);
      if (!ghost.attackT) continue;
      hit = true;
      assert.equal(target.hp, 100 - C.VOSS_GHOST.toxicDamage);
      assert.equal(target.ghostGoo, true);
      assert.equal(target.stains.vomit, true);
      assert.equal(ghost.attackKind, 'toxic');
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
    assert.ok(hit, 'no hit found for ' + kind);
  }
});

test('lethal toxic vomit creates an ordinary treatable injury', () => {
  let scene;
  for (let seed = 0; seed < 100 && !scene; seed++) {
    const current = encounter('ditrichVoss', 4, seed);
    current.person.hp = 3;
    sim.step(current.s, 0, quiet);
    if (current.ghost.attackT > 0) scene = current;
  }
  assert.ok(scene);
  assert.equal(scene.person.hp, 0);
  assert.equal(scene.person.state, 'injured');
  assert.ok(scene.s.incidents.some((inc) => inc.type === 'injury' && inc.id === scene.person.injury));
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(scene.s)));
});

test('Ditrich’s ghost infests rats and can be destroyed while haunting a WC', () => {
  let s = sim.createState(44);
  s.minutes = 18 * 60;
  s.money = 100000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  const worker = s.crew[0];
  Object.assign(worker, { state: 'idle', floor: -1, x: C.TOILET_VALVE.x });
  for (const key of ['dumpAPoo', 'canteenConnection', 'pooPotion', 'toiletValve1', 'toiletValve2'])
    assert.ok(sim.buyUpgrade(s, key, worker.id).ok);
  const toilet = C.TOILETS.find((spot) => spot.floor === 4);
  let ghost = sim.addIncident(s, 'ghost', toilet.floor, toilet.x, { tier: 4, identity: 'ditrichVoss' });
  const other = sim.addIncident(s, 'ghost', toilet.floor, toilet.x, { tier: 1, identity: 'bastard1' });
  ghost.vossRatT = 0.05;
  ghost.vossToilet.remaining = 0.05;
  sim.advance(s, 0.05, quiet);
  assert.equal(ghost.vossToilet.phase, 'haunting');
  assert.ok(s.incidents.some((inc) => inc.type === 'ratinfestation' && inc.floor === toilet.floor));
  assert.ok(s.incidents.some((inc) => inc.kind === 'dirty toilet' && inc.floor === toilet.floor));
  s = sim.deserialize(sim.serialize(s));
  ghost = s.incidents.find((inc) => inc.identity === 'ditrichVoss');
  const action = sim.crewActions(s, worker.id, -1, C.TOILET_VALVE.x)
    .find((item) => item.intent?.type === 'toiletValve' && item.intent.floor === toilet.floor);
  assert.ok(sim.performAction(s, worker.id, action));
  sim.advance(s, 3.1, quiet);
  assert.ok(s.toiletValveSequence);
  const loaded = sim.deserialize(sim.serialize(s));
  sim.advance(s, 3.1, quiet);
  sim.advance(loaded, 3.1, quiet);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.ok(!s.incidents.some((inc) => inc.id === ghost.id));
  assert.ok(s.incidents.some((inc) => inc.id === other.id));
});

test('Ditrich’s haunting ends naturally and never bursts on a different floor', () => {
  const s = sim.createState(44);
  s.minutes = 18 * 60;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  const toilet = C.TOILETS.find((spot) => spot.floor === 4);
  const ghost = sim.addIncident(s, 'ghost', toilet.floor, toilet.x, { tier: 4, identity: 'ditrichVoss' });
  ghost.vossToilet.remaining = 0.05;
  sim.advance(s, 0.05, quiet);
  assert.equal(ghost.vossToilet.phase, 'haunting');
  s.toiletValveSequence = { floor: 17, remaining: 0.05 };
  s.toiletValveCooldown = 4;
  sim.advance(s, 0.05, quiet);
  assert.ok(s.incidents.includes(ghost));
  sim.advance(s, C.VOSS_GHOST.toiletDuration, quiet);
  assert.equal(ghost.vossToilet.phase, 'waiting');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('calming Ditrich interrupts his WC haunting before the valve bursts', () => {
  const s = sim.createState(44);
  s.minutes = 18 * 60;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  const toilet = C.TOILETS.find((spot) => spot.floor === 4);
  const ghost = sim.addIncident(s, 'ghost', toilet.floor, toilet.x, { tier: 4, identity: 'ditrichVoss' });
  ghost.vossToilet.remaining = 0.05;
  sim.advance(s, 0.05, quiet);
  const manager = s.crew[0];
  Object.assign(manager, { state: 'idle', floor: 4, x: toilet.x });
  for (let i = 0; i < 200 && !(ghost.calmT > 0); i++) {
    manager.item = { type: 'holywater', uses: 1 };
    assert.ok(sim.applyItem(s, manager, { inc: ghost.id }));
  }
  assert.ok(ghost.calmT > 0);
  s.toiletValveSequence = { floor: 4, remaining: 0.05 };
  s.toiletValveCooldown = 4;
  sim.advance(s, 0.05, quiet);
  assert.ok(s.incidents.includes(ghost));
  assert.equal(ghost.vossToilet.phase, 'waiting');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Ditrich’s trip to a WC survives saving and aborts if the toilet jams', () => {
  const s = sim.createState(44);
  s.minutes = 18 * 60;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  const ghost = sim.addIncident(s, 'ghost', 10, 100, { identity: 'ditrichVoss' });
  ghost.vossToilet.remaining = 0.05;
  sim.advance(s, 0.1, quiet);
  assert.equal(ghost.vossToilet.phase, 'travel');
  const loaded = sim.deserialize(sim.serialize(s));
  sim.advance(s, 0.5, quiet);
  sim.advance(loaded, 0.5, quiet);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  const floor = ghost.vossToilet.floor;
  const spot = sim.toiletLocations(s).find((item) => item.floor === floor);
  sim.addIncident(s, 'toiletjam', floor, spot.x);
  sim.advance(s, 0.05, quiet);
  assert.equal(ghost.vossToilet.phase, 'waiting');
  assert.equal(ghost.vossToilet.floor, null);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('Ditrich ghost visit state migrates and rejects corrupted timers and locations', () => {
  const s = sim.createState(44);
  s.minutes = 18 * 60;
  const ghost = sim.addIncident(s, 'ghost', 4, 200, { tier: 4, identity: 'ditrichVoss' });
  const legacy = JSON.parse(sim.serialize(s));
  const old = legacy.incidents.find((inc) => inc.id === ghost.id);
  delete old.vossToilet;
  delete old.vossRatT;
  old.attackKind = 'fright';
  const migrated = sim.deserialize(JSON.stringify(legacy)).incidents.find((inc) => inc.id === ghost.id);
  assert.equal(migrated.attackKind, 'toxic');
  assert.equal(migrated.vossToilet.phase, 'waiting');
  for (const corrupt of [
    (item) => { item.vossRatT = -1; },
    (item) => { item.vossToilet.phase = 'missing'; },
    (item) => { item.vossToilet.floor = 4; },
    (item) => { item.vossToilet.remaining = -1; },
    (item) => { item.tier = 3; },
  ]) {
    const broken = JSON.parse(sim.serialize(s));
    corrupt(broken.incidents.find((inc) => inc.id === ghost.id));
    assert.throws(() => sim.deserialize(JSON.stringify(broken)), /Invalid/);
  }
});

test('celebrity deaths create tier four ghosts and roster deaths retain their profession and look', () => {
  for (const kind of ['celebrity', 'staff']) {
    const s = sim.createState(44);
    const person = sim.spawnPerson(s, 4, 8, kind);
    if (kind === 'staff') {
      const member = s.staff.find((m) => m.profession === 'devops');
      person.staffId = member.id;
      person.name = member.name;
    }
    const injury = sim.addIncident(s, 'injury', 4, person.x, {
      severity: 'serious', personVictim: person.id, victim: person.name,
    });
    Object.assign(person, { state: 'injured', injury: injury.id });
    injury.timer = 0.01;
    const look = person.look.slice();
    sim.advance(s, 0.05, quiet);
    assert.equal(s.casualties[0].tier, kind === 'celebrity' ? 4 : 1);
    assert.equal(s.casualties[0].identity, kind === 'celebrity' ? 'celebrity' : 'devops');
    assert.deepEqual(s.casualties[0].look, look);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('staff ghosts are tier one, harmless and roam only their profession workplaces', () => {
  const s = sim.createState(47);
  s.day = 10;
  s.minutes = 18 * 60;
  const ghost = sim.addIncident(s, 'ghost', 3, 120, {
    tier: 1, identity: 'devops', haunting: false, staffGhost: true,
    staffFloors: C.STAFF_PROFESSIONS.devops.floors, staffHomeX: 120,
    staffTargetFloor: 3, staffTargetX: 120, staffRoamT: 0, staffStepT: 0,
  });
  const person = sim.spawnPerson(s, 3, 8, 'regular');
  Object.assign(person, { floor: 3, x: 130, state: 'waiting', replan: 1000, hp: 100 });
  ghost.attackCooldown = 0;
  const saved = sim.deserialize(sim.serialize(s));
  const loadedGhost = saved.incidents.find((inc) => inc.id === ghost.id);
  assert.equal(loadedGhost.staffGhost, true);
  assert.equal(loadedGhost.tier, 1);
  assert.equal(loadedGhost.attackKind, 'fright');
  sim.advance(saved, 0.05, quiet);
  assert.equal(loadedGhost.attackT, 0);
  assert.equal(saved.people[0].hp, 100);
  assert.equal(loadedGhost.staffTargetFloor, 13);
  sim.advance(saved, 4.1, quiet);
  assert.equal(loadedGhost.floor, 13);
  assert.ok(loadedGhost.staffFloors.includes(loadedGhost.floor));
});

test('Slimey ghosts hit people and pets for three HP and require a shower to wash off', () => {
  let hit;
  for (let seed = 0; seed < 100; seed++) {
    const s = sim.createState(seed);
    s.day = 7;
    s.minutes = 18 * 60;
    s.slimeyTriggered = true;
    s.slimeyLastDay = 7;
    s.holidayRollDay = s.porkArrivalDay = 7;
    const boss = sim.addIncident(s, 'slimey', 4, 200);
    const ghost = s.incidents.find((inc) => inc.type === 'ghost' && inc.slimeyBossId === boss.id);
    const pet = sim.spawnPerson(s, 4, 8, 'dog');
    Object.assign(pet, { floor: 4, x: 100, state: 'waiting', replan: 1000 });
    ghost.attackCooldown = 0;
    const hp = pet.hp;
    sim.advance(s, 0.05, quiet);
    if (pet.slimeyGoo) {
      hit = { s, ghost, pet, hp };
      break;
    }
  }
  assert.ok(hit, 'a seeded Slimey ghost hit should be possible');
  assert.equal(hit.pet.hp, hit.hp - 3);
  assert.equal(hit.pet.ghostGoo, true);
  assert.equal(hit.pet.stains.vomit, true);
  assert.equal(hit.ghost.tier, 4);
  assert.equal(hit.ghost.attackKind, 'slimeyGoo');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(hit.s)));

  hit.s.showers.push({ floor: 10, dirt: {} });
  hit.pet.terror = undefined;
  hit.pet.floor = 10;
  hit.pet.x = C.SHOWER.x;
  sim.advance(hit.s, 0.05, quiet);
  assert.equal(hit.pet.dining?.washing, true);
});

test('named characters killed by fire retain their ghost tiers and Daniel cannot return', () => {
  for (const [type, tier] of [['daniel', 3], ['santa', 4], ['bum', 3]]) {
    let s = sim.createState(44);
    s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
    const special = sim.addIncident(s, type, 4, 200);
    assert.ok(sim.igniteActor(s, 'incident', special.id));
    special.hp = 0.1;
    sim.advance(s, 22, quiet);
    const death = s.casualties.find((entry) => entry.specialType === type);
    assert.ok(death, type);
    assert.equal(death.identity, type);
    assert.equal(death.tier, tier);
    s = sim.deserialize(sim.serialize(s));
    if (type === 'daniel') {
      sim.shitHappens(s, 3000, 'test');
      sim.advance(s, 0.1, { noPeople: true });
      assert.equal(s.incidents.some((inc) => inc.type === 'daniel'), false);
    }
  }
});

test('a celebrity devoured by Slimey retains the tier and appearance', () => {
  const s = sim.createState(44);
  s.day = 7;
  s.slimeyTriggered = true;
  s.holidayRollDay = 7;
  s.porkArrivalDay = 7;
  s.crew.forEach((c) => Object.assign(c, { floor: 0, x: 50, state: 'idle', goal: null }));
  const boss = sim.addIncident(s, 'slimey', 4, 200, { mode: 'inspecting', targetX: 340, laserT: 10 });
  boss.hp = 499;
  const person = sim.spawnPerson(s, 4, 8, 'celebrity');
  Object.assign(person, { floor: 4, x: 200, state: 'waiting' });
  sim.advance(s, 0.05, quiet);
  const death = s.casualties.find((entry) => entry.actorId === person.id);
  assert.equal(death.tier, 4);
  assert.equal(death.identity, 'celebrity');
  assert.deepEqual(death.look, person.look);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('bum ghosts infest visitors who flee via the lobby and Bug Spray cures them once', () => {
  const { s, person, ghost } = hit('bum', 3);
  assert.equal(person.ghostRoaches, true);
  assert.equal(person.state, 'fleeLobby');
  assert.equal(person.dest, 0);
  assert.equal(person.scared, 1);
  s.incidents.splice(s.incidents.indexOf(ghost), 1);
  const worker = s.crew[0];
  Object.assign(worker, { state: 'idle', floor: person.floor, x: person.x, item: { type: 'bugspray', uses: 1 } });
  const actions = sim.crewActions(s, worker.id, person.floor, person.x);
  const spray = actions.find((a) => a.intent?.person === person.id);
  assert.ok(spray);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const shp = s.shp;
  const joy = s.joyTotal;
  assert.equal(sim.applyItem(s, worker, spray.intent), true);
  assert.equal(person.ghostRoaches, undefined);
  assert.ok(s.shp < shp);
  assert.ok(s.joyTotal > joy);
  assert.equal(worker.item, null);
  worker.item = { type: 'bugspray', uses: 1 };
  assert.equal(sim.applyItem(s, worker, spray.intent), false);
  assert.ok(worker.item);
});

test('infested crew lose stamina after dawn until Bug Spray is used, not just a shower', () => {
  const s = sim.createState(44);
  const worker = s.crew.find((c) => c.role === 'medic');
  worker.ghostRoaches = true;
  s.minutes = C.TUNING.shiftMinutes - 0.1;
  sim.advance(s, 0.05, quiet);
  sim.nextDay(s);
  const stamina = worker.stamina;
  sim.advance(s, 1, quiet);
  assert.ok(worker.stamina <= stamina - 1);
  const sprayer = s.crew[0];
  Object.assign(sprayer, { floor: worker.floor, x: worker.x, item: { type: 'bugspray', uses: 1 } });
  assert.equal(sim.applyItem(s, sprayer, { crew: worker.id }), true);
  assert.equal(worker.ghostRoaches, undefined);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('roach stamina drain continues while a crew member is in the hideout or hospital', () => {
  for (const state of ['hidden', 'hospital']) {
    const s = sim.createState(44);
    const worker = s.crew.find((c) => c.role === 'medic');
    Object.assign(worker, { state, ghostRoaches: true, stamina: 50 });
    sim.advance(s, 1, quiet);
    assert.ok(worker.stamina < 50, state);
  }
});

test('crew can order spray for themselves and chase an infested visitor through the normal action path', () => {
  for (const self of [true, false]) {
    let s = sim.createState(44);
    const worker = s.crew[0];
    Object.assign(worker, { floor: 4, x: 200, state: 'idle', item: { type: 'bugspray', uses: 1 } });
    const person = self ? worker : sim.spawnPerson(s, 4, 8, 'regular');
    Object.assign(person, { floor: 4, x: self ? 200 : 220, ghostRoaches: true });
    if (!self) Object.assign(person, { state: 'fleeLobby', dest: 0, abandoned: true, fleeStairs: 0 });
    const action = sim.crewActions(s, worker.id, 4, person.x)
      .find((a) => a.intent?.type === 'use' && (self ? a.intent.crew === person.id : a.intent.person === person.id));
    assert.ok(action);
    assert.equal(sim.performAction(s, worker.id, action), true);
    s = sim.deserialize(sim.serialize(s));
    sim.advance(s, 0.1, quiet);
    const victim = self ? s.crew.find((c) => c.id === person.id) : s.people.find((p) => p.id === person.id);
    assert.ok(victim);
    assert.equal(victim.ghostRoaches, undefined);
  }
});

test('ghost attacks have a cooldown, miss sometimes and never attack outside ghost hours', () => {
  let hits = 0;
  for (let seed = 0; seed < 40; seed++) {
    const { s, ghost } = encounter('daniel', 3, seed);
    s.minutes = 17 * 60;
    sim.advance(s, 0.05, quiet);
    assert.equal(ghost.attackT, 0);
    s.minutes = 18 * 60;
    sim.advance(s, 0.05, quiet);
    if (ghost.attackT > 0) hits++;
    const attacks = s.events.filter((e) => /A ghost attacked/.test(e.text || '')).length;
    sim.advance(s, 1, quiet);
    assert.equal(s.events.filter((e) => /A ghost attacked/.test(e.text || '')).length, attacks);
  }
  assert.ok(hits > 0 && hits < 40);
});

test('goo and stench stick to people, persist and are washed away at the WC', () => {
  for (const [identity, tier, flag] of [['santa', 4, 'ghostGoo'], ['dick', 2, 'ghostStench']]) {
    const { s, person, ghost } = hit(identity, tier, ({ person }) => person[flag], 'celebrity');
    assert.equal(person.stains.vomit, true);
    assert.equal(sim.deserialize(sim.serialize(s)).people.find((p) => p.id === person.id)[flag], true);
    s.incidents.splice(s.incidents.indexOf(ghost), 1);
    delete person.terror;
    person.state = 'waiting';
    sim.advance(s, 0.05, quiet);
    assert.equal(person.dining.washing, true);
    const toilet = sim.toiletLocations(s)[0];
    Object.assign(person, { floor: toilet.floor, x: toilet.x, state: 'dining' });
    Object.assign(person.dining, { phase: 'using', toilet: toilet.floor, timer: 0.01 });
    sim.advance(s, 0.05, quiet);
    assert.equal(person[flag], undefined);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  }
});

test('frightened attack victims sometimes faint without losing HP and recover normally', () => {
  let fainted = 0;
  for (let seed = 0; seed < 100; seed++) {
    const { s, person, ghost } = encounter('daniel', 3, seed);
    person.scared = 1;
    sim.advance(s, 0.05, quiet);
    if (person.state !== 'knockedOut') continue;
    fainted++;
    assert.equal(person.hp, 100);
    assert.equal(person.knockoutCause, 'ghost');
    const loaded = sim.deserialize(sim.serialize(s));
    loaded.incidents.splice(loaded.incidents.findIndex((inc) => inc.id === ghost.id), 1);
    sim.advance(loaded, C.TUNING.danielKnockoutSeconds + 0.1, quiet);
    assert.notEqual(loaded.people.find((p) => p.id === person.id)?.state, 'knockedOut');
  }
  assert.ok(fainted > 0 && fainted < 100);
});

test('new status, attack and identity save fields reject malformed data', () => {
  const { s } = hit('bum', 3);
  for (const mutate of [
    (save) => { save.people[0].ghostRoaches = 'yes'; },
    (save) => { save.incidents.find((inc) => inc.type === 'ghost').attackCooldown = -1; },
    (save) => { save.incidents.find((inc) => inc.type === 'ghost').attackX = NaN; },
    (save) => { save.incidents.find((inc) => inc.type === 'ghost').identity = 'unknown'; },
  ]) {
    const save = JSON.parse(sim.serialize(s));
    mutate(save);
    assert.throws(() => sim.deserialize(JSON.stringify(save)), /Invalid/);
  }
});

test('new ghost treatment messages preserve names in Polish', () => {
  locale.setLanguage('pl');
  assert.match(locale.t('Clear ghost roaches on Ms. Mazur'), /Ms\. Mazur/);
  assert.match(locale.t('Ghost roaches are crawling over Ms. Mazur. Use Bug Spray.'), /Użyj sprayu/);
  assert.match(locale.t('Green ghost goo stuck to Ms. Mazur. They need a shower or WC.'), /prysznic/);
  locale.setLanguage('en');
});

test('ghost identities change animated bodies and attacks while victim roaches and goo remain visible', () => {
  const previous = globalThis.document;
  const rectangles = [];
  const context = () => new Proxy({
    fillRect(x, y, width, height) { rectangles.push({ x, y, width, height, color: this.fillStyle }); },
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  globalThis.document = { createElement: () => ({ getContext: context }) };
  try {
    const renderer = render.create({ width: 800, height: 600, getContext: context });
    const { s, ghost, person } = encounter('santa', 4);
    Object.assign(ghost, { attackT: 0.8, attackX: person.x, attackFloor: 4 });
    Object.assign(person, { ghostRoaches: true, ghostGoo: true, ghostStench: true });
    const before = sim.serialize(s);
    renderer.draw(s, 0, 0);
    const firstBody = rectangles.filter((r) => r.color === C.GHOST_TIERS[4].color && r.x > 180 && r.x < 220);
    const stream = rectangles.filter((r) => r.color === '#a9d13e');
    const crawling = rectangles.filter((r) => r.color === '#241a12' && r.x > 205);
    assert.ok(firstBody.length > 10);
    assert.ok(stream.length > 0);
    assert.ok(crawling.length >= 7);
    assert.ok(rectangles.some((r) => r.color === '#7ea829'));
    rectangles.length = 0;
    renderer.draw(s, 0.4, 0);
    assert.notDeepEqual(rectangles.filter((r) => r.color === '#a9d13e'), stream);
    assert.notDeepEqual(rectangles.filter((r) => r.color === '#241a12' && r.x > 205), crawling);
    assert.equal(sim.serialize(s), before);
    ghost.identity = 'devops';
    rectangles.length = 0;
    renderer.draw(s, 0, 0);
    const secondBody = rectangles.filter((r) => r.color === C.GHOST_TIERS[4].color && r.x > 180 && r.x < 220);
    assert.notDeepEqual(firstBody, secondBody);
    assert.ok(Math.max(...firstBody.map((r) => r.width)) > Math.max(...secondBody.map((r) => r.width)));
    assert.ok(rectangles.some((r) => r.color === '#283c45'));
  } finally {
    globalThis.document = previous;
  }
});
