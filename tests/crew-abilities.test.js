const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });
const levelUp = (c, level) => Object.assign(c, { level, xp: config.TUNING.crewXpThresholds[level - 1] });

test('free calls unlock at the requested role levels with independent 30-second cooldowns', () => {
  for (const [role, kind, level] of [
    ['manager', 'rescue', 4], ['manager', 'ambulance', 5],
    ['technician', 'rescue', 4], ['medic', 'ambulance', 4],
  ]) {
    const s = sim.createState(30);
    const c = s.crew.find((person) => person.role === role);
    const type = kind === 'rescue' ? 'trapped' : 'injury';
    const extra = kind === 'rescue' ? { elev: s.elevators[0].id } : { severity: 'serious', victim: 'Patient' };
    const first = sim.addIncident(s, type, 9, 340, extra);
    levelUp(c, level - 1);
    assert.equal(sim.useCrewAbility(s, c.id, kind).ok, false);
    assert.equal(first.responder, null);
    levelUp(c, level);
    s.money = 0;
    assert.equal(sim.useCrewAbility(s, c.id, kind).ok, true);
    assert.equal(s.money, 100); // First service call achievement.
    assert.equal(c.abilityCooldowns[kind], 30);
    assert.equal(s.responders[0].t, config.SERVICES[kind].delay);
    const second = sim.addIncident(s, type, 10, 340, extra);
    assert.equal(sim.useCrewAbility(s, c.id, kind).ok, false);
    assert.equal(second.responder, null);
    const loaded = sim.deserialize(sim.serialize(s));
    const caller = loaded.crew.find((person) => person.id === c.id);
    advance(loaded, 29.95);
    assert.equal(sim.useCrewAbility(loaded, c.id, kind).ok, false);
    advance(loaded, 0.05);
    assert.equal(sim.useCrewAbility(loaded, c.id, kind).ok, true);
    assert.equal(caller.abilityCooldowns[kind], 30);
    assert.equal(loaded.money, 100);
  }
});

test('failed calls do not spend cooldowns and paid calls remain available', () => {
  const s = sim.createState(31);
  const c = levelUp(s.crew[0], 5);
  assert.equal(sim.useCrewAbility(s, c.id, 'rescue').ok, false);
  assert.equal(c.abilityCooldowns.rescue, 0);
  sim.addIncident(s, 'injury', 9, 340, { severity: 'medium', victim: 'Patient' });
  assert.equal(sim.useCrewAbility(s, c.id, 'ambulance').ok, false);
  assert.equal(c.abilityCooldowns.ambulance, 0);
  sim.addIncident(s, 'trapped', 9, 340, { elev: s.elevators[0].id });
  assert.equal(sim.useCrewAbility(s, c.id, 'rescue').ok, true);
  sim.addIncident(s, 'injury', 10, 340, { severity: 'serious', victim: 'Patient' });
  assert.equal(sim.useCrewAbility(s, c.id, 'ambulance').ok, true);
  sim.addIncident(s, 'trapped', 10, 340, { elev: s.elevators[1].id });
  const money = s.money;
  const price = sim.servicePrice(s, 'rescue');
  assert.equal(sim.callService(s, 'rescue').ok, true);
  assert.equal(s.money, money - price);
  assert.equal(c.abilityCooldowns.rescue, 30);
});

test('free ambulance still waits for stabilization before transporting a serious injury', () => {
  const s = sim.createState(32);
  const medic = levelUp(s.crew.find((c) => c.role === 'medic'), 4);
  const inc = sim.addIncident(s, 'injury', 9, 340, { severity: 'serious', victim: 'Patient' });
  assert.equal(sim.useCrewAbility(s, medic.id, 'ambulance').ok, true);
  Object.assign(s.responders[0], { phase: 'work', floor: 9, x: 340 });
  advance(s, 3);
  assert.ok(s.incidents.includes(inc));
  inc.stabilized = true;
  advance(s, 2.1);
  const responder = s.responders[0];
  assert.equal(responder.phase, 'escort');
  Object.assign(responder, { floor: -2, x: [32, 68, 308, 346][responder.id % 4], state: 'idle', goal: null });
  advance(s, 0.05);
  assert.ok(!s.incidents.includes(inc));
});

test('manager rapid revive travels to an injured colleague and starts cooldown only on successful arrival', () => {
  const s = sim.createState(33);
  const manager = levelUp(s.crew[0], 5);
  const victim = s.crew.find((c) => c.role === 'janitor');
  Object.assign(manager, { floor: 9, x: 200 });
  Object.assign(victim, { floor: 9, x: 340, state: 'down', hp: 0 });
  const inc = sim.addIncident(s, 'injury', 9, 340, { severity: 'medium', victim: victim.name, crewVictim: victim.id });
  assert.equal(sim.useCrewAbility(s, manager.id, 'revive').ok, true);
  assert.equal(manager.abilityCooldowns.revive, 0);
  assert.equal(victim.state, 'down');
  assert.equal(sim.useCrewAbility(s, manager.id, 'revive').ok, false);
  const loaded = sim.deserialize(sim.serialize(s));
  advance(loaded, 5);
  const m = loaded.crew[0];
  assert.equal(loaded.crew.find((c) => c.id === victim.id).state, 'idle');
  assert.ok(!loaded.incidents.some((i) => i.id === inc.id));
  assert.ok(m.abilityCooldowns.revive > 27 && m.abilityCooldowns.revive <= 30);
  assert.equal(m.xp, 220);
  assert.equal(sim.useCrewAbility(loaded, m.id, 'revive').ok, false);
  advance(loaded, 30);
  assert.equal(sim.crewAbilityStatus(loaded, m, 'revive').ok, true);
});

test('rapid revive stabilizes serious crew injuries but never revives corpses or treats tenants', () => {
  const s = sim.createState(34);
  const m = levelUp(s.crew[0], 5);
  Object.assign(m, { floor: 9, x: 340 });
  const victim = s.crew.find((c) => c.role === 'janitor');
  Object.assign(victim, { floor: 9, x: 340, state: 'down', hp: 0 });
  const inc = sim.addIncident(s, 'injury', 9, 340, { severity: 'serious', victim: victim.name, crewVictim: victim.id });
  assert.equal(sim.useCrewAbility(s, m.id, 'revive', inc.id).ok, true);
  advance(s, 0.05);
  assert.equal(inc.stabilized, true);
  assert.equal(victim.state, 'down');
  assert.equal(m.abilityCooldowns.revive, 30);
  const tenant = sim.addIncident(s, 'injury', 10, 340, { severity: 'medium', victim: 'Tenant' });
  m.abilityCooldowns.revive = 0;
  assert.equal(sim.useCrewAbility(s, m.id, 'revive', tenant.id).ok, false);
  Object.assign(inc, { type: 'corpse', stabilized: false });
  victim.state = 'dead';
  assert.equal(sim.useCrewAbility(s, m.id, 'revive', inc.id).ok, false);
  assert.equal(m.abilityCooldowns.revive, 0);
});

test('level 6 exorcism clears every ghost, frees tenants and refreshes only next shift', () => {
  const s = sim.createState(35);
  s.day = 16;
  const m = levelUp(s.crew[0], 5);
  sim.addIncident(s, 'ghost', 9, 340);
  const basement = sim.addIncident(s, 'ghost', 0, 340, { basement: true, hidden: true, mode: 'hidden', moveT: 10 });
  const tenant = sim.spawnPerson(s, 5, 9);
  tenant.frozenBy = basement.id;
  tenant.freezeT = 2;
  const shadow = sim.addIncident(s, 'shadow', 10, 340);
  assert.equal(sim.useCrewAbility(s, m.id, 'exorcism').ok, false);
  levelUp(m, 6);
  assert.equal(sim.useCrewAbility(s, m.id, 'exorcism').ok, true);
  assert.equal(tenant.frozenBy, null);
  assert.equal(tenant.freezeT, 0);
  assert.deepEqual(s.incidents, [shadow]);
  const loaded = sim.deserialize(sim.serialize(s));
  sim.addIncident(loaded, 'ghost', 9, 340);
  assert.equal(sim.useCrewAbility(loaded, m.id, 'exorcism').ok, false);
  sim.nextDay(loaded);
  assert.equal(sim.crewAbilityStatus(loaded, loaded.crew[0], 'exorcism').ok, true);
  assert.equal(sim.useCrewAbility(loaded, m.id, 'exorcism').ok, true);
});

test('Mop Dash boosts actual walking and climbing for 10 seconds with a 30-second cooldown', () => {
  const s = sim.createState(36);
  const janitor = levelUp(s.crew.find((c) => c.role === 'janitor'), 4);
  Object.assign(janitor, { floor: 9, x: 200 });
  const control = sim.deserialize(sim.serialize(s));
  const normal = control.crew.find((c) => c.id === janitor.id);
  assert.equal(sim.useCrewAbility(s, janitor.id, 'speed').ok, true);
  assert.equal(janitor.speedBurst, 10);
  assert.equal(sim.useCrewAbility(s, janitor.id, 'speed').ok, false);
  for (const [state, c] of [[s, janitor], [control, normal]]) {
    sim.commandCrew(state, c.id, 9, 500);
    advance(state, 1);
  }
  assert.ok(Math.abs((janitor.x - 200) / (normal.x - 200) - 1.5) < 1e-8);
  for (const [state, c] of [[s, janitor], [control, normal]]) {
    Object.assign(c, { state: 'stairs', floor: 9, stairsT: 0, stairsDir: 1, goal: { floor: 10, x: 340, intent: null } });
    advance(state, 0.5);
  }
  assert.ok(Math.abs(janitor.stairsT / normal.stairsT - 1.5) < 1e-8);
  const loaded = sim.deserialize(sim.serialize(s));
  const c = loaded.crew.find((person) => person.id === janitor.id);
  assert.ok(c.speedBurst > 8.4 && c.speedBurst < 8.6);
  advance(loaded, 8.5);
  assert.ok(c.speedBurst < 1e-6);
  assert.equal(sim.useCrewAbility(loaded, c.id, 'speed').ok, false);
  advance(loaded, 20);
  assert.equal(sim.useCrewAbility(loaded, c.id, 'speed').ok, true);
});

test('abilities reject unavailable crew and preserve timers between shifts and in saves', () => {
  const s = sim.createState(37);
  const m = levelUp(s.crew[0], 6);
  for (const state of ['down', 'dead', 'hidden', 'hospital', 'sleeping']) {
    m.state = state;
    assert.equal(sim.useCrewAbility(s, m.id, 'exorcism').ok, false);
  }
  m.state = 'idle';
  m.abilityCooldowns.rescue = 12;
  s.dayEnded = true;
  advance(s, 30);
  assert.equal(m.abilityCooldowns.rescue, 12);
  sim.nextDay(s);
  assert.equal(m.abilityCooldowns.rescue, 12);
  const legacy = JSON.parse(sim.serialize(s));
  legacy.crew.forEach((c) => {
    delete c.abilityCooldowns;
    delete c.speedBurst;
    delete c.exorcismDay;
  });
  assert.equal(sim.deserialize(JSON.stringify(legacy)).crew[0].abilityCooldowns.rescue, 0);
  for (const mutation of [
    (c) => { c.abilityCooldowns.rescue = -1; },
    (c) => { c.abilityCooldowns.ambulance = 31; },
    (c) => { c.speedBurst = 11; },
    (c) => { c.exorcismDay = s.day + 1; },
  ]) {
    const bad = JSON.parse(sim.serialize(s));
    mutation(bad.crew[0]);
    assert.throws(() => sim.deserialize(JSON.stringify(bad)));
  }
});

test('abilities charge by unlock tier only on success and reject insufficient stamina', () => {
  for (const [role, kind, level, cost] of [
    ['manager', 'rescue', 4, 10], ['technician', 'rescue', 4, 10],
    ['medic', 'ambulance', 4, 10], ['manager', 'ambulance', 5, 20],
    ['janitor', 'speed', 4, 10], ['manager', 'exorcism', 6, 30],
  ]) {
    const s = sim.createState(38);
    const c = levelUp(s.crew.find((person) => person.role === role), 6);
    if (kind === 'rescue') sim.addIncident(s, 'trapped', 9, 340, { elev: 'A' });
    if (kind === 'ambulance') sim.addIncident(s, 'injury', 9, 340, { severity: 'serious' });
    if (kind === 'exorcism') sim.addIncident(s, 'ghost', 9, 340);
    c.stamina = cost - 1;
    const money = s.money;
    assert.equal(config.CREW_ABILITIES[kind].levels[role], level);
    assert.match(sim.useCrewAbility(s, c.id, kind).msg, /Not enough stamina/);
    assert.equal(c.stamina, cost - 1);
    assert.equal(s.money, money);
    assert.equal(c.abilityCooldowns[kind] || 0, 0);
    c.stamina = cost;
    assert.equal(sim.useCrewAbility(s, c.id, kind).ok, true);
    assert.equal(c.stamina, 0);
    assert.equal(sim.useCrewAbility(s, c.id, kind).ok, false);
    assert.equal(c.stamina, 0);
  }
});

test('failed calls and exorcisms do not spend stamina; Rapid Revive charges on successful arrival', () => {
  const s = sim.createState(39);
  const m = levelUp(s.crew[0], 6);
  const stamina = m.stamina;
  assert.equal(sim.useCrewAbility(s, m.id, 'rescue').ok, false);
  assert.equal(sim.useCrewAbility(s, m.id, 'ambulance').ok, false);
  assert.equal(sim.useCrewAbility(s, m.id, 'exorcism').ok, false);
  assert.equal(m.stamina, stamina);
  const victim = s.crew[1];
  Object.assign(m, { floor: 9, x: 200 });
  Object.assign(victim, { floor: 9, x: 340, state: 'down', hp: 0 });
  sim.addIncident(s, 'injury', 9, 340, { severity: 'medium', victim: victim.name, crewVictim: victim.id });
  assert.equal(sim.useCrewAbility(s, m.id, 'revive').ok, true);
  assert.equal(m.stamina, stamina);
  const control = sim.deserialize(sim.serialize(s));
  sim.commandCrew(control, m.id, 9, 340);
  advance(s, 5);
  advance(control, 5);
  assert.equal(victim.state, 'idle');
  assert.ok(Math.abs(control.crew[0].stamina - m.stamina - 20) < 1e-8);
});
