const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config, locale } = globalThis.KOE;
const advance = (s, dt) => sim.advance(s, dt, { noPeople: true, noIncidents: true });

function injury(severity = 'serious', extra = {}) {
  const s = sim.createState(771);
  const victim = s.crew[1];
  Object.assign(victim, { state: 'down', floor: 4, x: 320, hp: 0 });
  const inc = sim.addIncident(s, 'injury', 4, 320, { severity, victim: victim.name, crewVictim: victim.id, ...extra });
  return { s, victim, inc };
}

test('new games start the crew on the right of floor 1 without moving saved crew', () => {
  const s = sim.createState(770);
  assert.ok(s.crew.every((c) => c.floor === 1 && c.x >= 300 && c.x <= 340 && c.state === 'idle'));
  Object.assign(s.crew[0], { floor: 0, x: 170 });
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.crew[0].floor, 0);
  assert.equal(loaded.crew[0].x, 170);
});

test('nearest dispatch chooses only free capable helpers and selected helpers can be redirected', () => {
  const { s, victim, inc } = injury('medium');
  const medic = s.crew[2];
  const kit = s.crew[3];
  Object.assign(medic, { floor: 4, x: 310, goal: { floor: 5, x: 100, intent: null } });
  Object.assign(kit, { floor: 4, x: 200, item: { type: 'advancedMedkit', uses: 1 } });
  assert.equal(sim.dispatchCrewAid(s, victim.id).crew, kit.id);
  assert.equal(kit.goal.intent.type, 'use');
  assert.equal(sim.dispatchCrewAid(s, victim.id, medic.id).crew, medic.id);
  assert.equal(medic.goal.intent.id, inc.id);
  assert.equal(sim.dispatchCrewAid(s, victim.id, s.crew[0].id).ok, false);
  assert.equal(sim.dispatchCrewAid(s, victim.id).ok, false);
  assert.equal(sim.dispatchCrewAid(s, -1).ok, false);
});

test('medics revive car victims and stabilize other serious injuries for transport and next-shift return', () => {
  for (const carAccident of [false, true]) {
    const { s, victim, inc } = injury('serious', carAccident ? { carAccident: true, timer: 90 } : {});
    const medic = s.crew[2];
    Object.assign(medic, { floor: 4, x: 320 });
    assert.ok(sim.dispatchCrewAid(s, victim.id, medic.id).ok);
    advance(s, 6);
    if (carAccident) {
      assert.equal(victim.state, 'idle');
      assert.ok(!s.incidents.includes(inc));
      continue;
    }
    assert.equal(inc.stabilized, true);
    assert.equal(victim.state, 'down');
    s.money = 100000;
    assert.ok(sim.callService(s, 'ambulance').ok);
    const ambulance = s.responders.find((r) => r.kind === 'ambulance');
    Object.assign(ambulance, { phase: 'work', floor: 4, x: 320 });
    advance(s, 2.1);
    for (let i = 0; i < 200 && victim.state !== 'hospital'; i++) advance(s, 1);
    assert.equal(victim.state, 'hospital');
    advance(s, 50);
    assert.equal(victim.state, 'hospital');
    victim.stamina = 0;
    const loaded = sim.deserialize(sim.serialize(s));
    sim.nextDay(s);
    sim.nextDay(loaded);
    assert.equal(victim.state, 'idle');
    assert.equal(victim.stamina, sim.crewMax(victim));
    assert.equal(loaded.crew.find((c) => c.id === victim.id).state, 'idle');
  }
});

test('advanced-kit dispatch survives stabilization and saving', () => {
  const { s, victim, inc } = injury();
  const medic = s.crew[2];
  const kit = s.crew[3];
  Object.assign(medic, { floor: 4, x: 320 });
  Object.assign(kit, { floor: 0, x: 200, item: { type: 'advancedMedkit', uses: 1 } });
  assert.ok(sim.dispatchCrewAid(s, victim.id, kit.id).ok);
  advance(s, 5.2);
  assert.equal(inc.stabilized, true);
  assert.equal(kit.goal.intent.inc, inc.id);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.crew.find((c) => c.id === kit.id).goal.intent.inc, inc.id);
  advance(s, 60);
  advance(loaded, 60);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.equal(victim.state, 'idle');
  assert.equal(kit.item, null);
  assert.equal(sim.dispatchCrewAid(s, victim.id, kit.id).ok, false);
});

test('a resolved target cancels an en-route kit without consuming it', () => {
  const { s, victim, inc } = injury('medium');
  const medic = s.crew[2];
  const kit = s.crew[3];
  Object.assign(medic, { floor: 4, x: 320 });
  Object.assign(kit, { floor: 0, x: 200, item: { type: 'advancedMedkit', uses: 1 } });
  assert.ok(sim.dispatchCrewAid(s, victim.id, kit.id).ok);
  advance(s, 6);
  assert.ok(!s.incidents.includes(inc));
  assert.equal(kit.goal, null);
  assert.equal(kit.item.type, 'advancedMedkit');
});

test('medical dispatch excludes unavailable helpers and translates controls', () => {
  const { s, victim } = injury();
  const medic = s.crew[2];
  for (const state of ['hidden', 'down', 'hospital', 'sleeping', 'dead']) {
    medic.state = state;
    assert.equal(sim.dispatchCrewAid(s, victim.id, medic.id).ok, false);
  }
  medic.state = 'idle';
  medic.exhausted = true;
  assert.equal(sim.dispatchCrewAid(s, victim.id, medic.id).ok, false);
  locale.setLanguage('pl');
  assert.match(locale.t('Send Grażyna (medic)'), /Wyślij.*medyk/);
  assert.match(locale.t('Send nearest free medic or Advanced Medikit carrier'), /najbliższego/);
  locale.setLanguage('en');
});
