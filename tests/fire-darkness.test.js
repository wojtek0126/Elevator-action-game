const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
const { sim, config, locale } = globalThis.KOE;
const opts = { noPeople: true, noIncidents: true };
const advance = (s, dt) => sim.advance(s, dt, opts);

function lockdown() {
  const s = sim.createState(1401);
  sim.addIncident(s, 'fire', 28, 320);
  sim.addIncident(s, 'fire', 29, 320);
  return s;
}

test('fire lockdown darkens the tower until any available staff member activates B1 emergency lights', () => {
  const s = sim.createState(1402);
  sim.addIncident(s, 'fire', 28, 320);
  assert.equal(s.fireLockdown, false);
  assert.equal(sim.isDark(s), false);
  sim.addIncident(s, 'fire', 29, 320);
  assert.equal(s.fireLockdown, true);
  assert.equal(sim.isDark(s), true);

  const manager = s.crew[0];
  Object.assign(manager, { state: 'idle', floor: 1, x: 300 });
  const panel = sim.crewActions(s, manager.id, config.ENGINE_PANEL.floor, config.ENGINE_PANEL.x)
    .find((a) => a.intent?.type === 'emergencyLights');
  assert.ok(panel);
  assert.equal(sim.performAction(s, manager.id, panel), true);
  const saved = sim.deserialize(sim.serialize(s));
  assert.equal(saved.emergencyLightsActive, false);
  const loadedManager = saved.crew.find((c) => c.id === manager.id);
  for (let i = 0; i < 1000 && !s.emergencyLightsActive; i++) advance(s, 0.05);
  for (let i = 0; i < 1000 && !saved.emergencyLightsActive; i++) advance(saved, 0.05);
  assert.equal(s.emergencyLightsActive, true);
  assert.equal(sim.isDark(s), false);
  assert.equal(loadedManager.floor, manager.floor);
  assert.equal(sim.serialize(saved), sim.serialize(s));

  s.upgrades.fireSystems = true;
  assert.equal(sim.useFireSystems(s).ok, true);
  assert.equal(s.fireLockdown, false);
  assert.equal(s.emergencyLightsActive, false);
  assert.equal(sim.isDark(s), false);
});

test('every staff role may switch on emergency lights at the B1 panel', () => {
  for (const role of ['manager', 'janitor', 'medic', 'technician']) {
    const s = lockdown();
    const worker = s.crew.find((c) => c.role === role);
    Object.assign(worker, { state: 'idle', floor: config.ENGINE_PANEL.floor, x: config.ENGINE_PANEL.x });
    assert.equal(sim.activateEmergencyLights(s, worker.id).ok, true, role);
    assert.equal(s.emergencyLightsActive, true);
  }
});

test('darkness slows unlit crew movement and work by exactly 15 percent', () => {
  const unlit = lockdown();
  const lit = sim.deserialize(sim.serialize(unlit));
  const unlitManager = unlit.crew[0];
  const litManager = lit.crew[0];
  Object.assign(unlitManager, { floor: 4, x: 200 });
  Object.assign(litManager, { floor: 4, x: 200, torch: true });
  sim.commandCrew(unlit, unlitManager.id, 4, 300);
  sim.commandCrew(lit, litManager.id, 4, 300);
  advance(unlit, 0.1);
  advance(lit, 0.1);
  assert.ok(Math.abs((unlitManager.x - 200) / (litManager.x - 200) - 0.85) < 1e-8);

  const unlitWork = lockdown();
  const litWork = sim.deserialize(sim.serialize(unlitWork));
  for (const s of [unlitWork, litWork]) {
    const medic = s.crew.find((c) => c.role === 'medic');
    Object.assign(medic, { floor: 4, x: 320 });
    s.testInjury = sim.addIncident(s, 'injury', 4, 320, { severity: 'medium', victim: 'Patient' }).id;
  }
  litWork.crew.find((c) => c.role === 'medic').torch = true;
  advance(unlitWork, 0.05);
  advance(litWork, 0.05);
  const baseProgress = unlitWork.incidents.find((i) => i.id === unlitWork.testInjury).progress;
  const torchProgress = litWork.incidents.find((i) => i.id === litWork.testInjury).progress;
  assert.ok(Math.abs(baseProgress / torchProgress - 0.85) < 1e-8);
});

test('dispenser torches equip alongside carried items and old saves gain unlit defaults', () => {
  const s = sim.createState(1403);
  const worker = s.crew[0];
  Object.assign(worker, { state: 'idle', floor: 0, x: config.DISPENSER_X, item: { type: 'medkit', uses: 1 } });
  const result = sim.buyItem(s, worker.id, 0, 'torch');
  assert.equal(result.ok, true);
  assert.equal(worker.torch, true);
  assert.deepEqual(worker.item, { type: 'medkit', uses: 1 });
  assert.equal(s.dispensers[0].stock.torch, 0);
  const remove = sim.crewActions(s, worker.id, 0, 0).find((a) => a.torch === false);
  assert.ok(remove);
  assert.equal(sim.performAction(s, worker.id, remove), true);
  assert.equal(worker.torch, false);

  const old = JSON.parse(sim.serialize(s));
  delete old.emergencyLightsActive;
  old.crew.forEach((c) => delete c.torch);
  old.dispensers.forEach((d) => delete d.stock.torch);
  const loaded = sim.deserialize(JSON.stringify(old));
  assert.ok(loaded.crew.every((c) => c.torch === false));
  assert.ok(loaded.dispensers.every((d) => d.stock.torch === config.ITEMS.torch.stock));
  assert.equal(loaded.emergencyLightsActive, false);
});

test('ambience messages and emergency-light and torch controls are localized', () => {
  locale.setLanguage('pl');
  assert.match(locale.t('Switch on emergency lights'), /Włącz oświetlenie awaryjne/);
  assert.match(locale.t('Emergency Torch'), /Latarka/);
  assert.match(locale.t('🔦 Zbyszek switched on the engine-room emergency lights.'), /oświetlenie awaryjne/);
  locale.setLanguage('en');
});

test('lights-out failures last until a technician repairs the B1 panel and can cut elevator power only above 3000 SHP', () => {
  for (const shp of [3000, 3001]) {
    const outcomes = new Set();
    for (let seed = 0; seed < 100; seed++) {
      const s = sim.createState(seed);
      s.shp = shp;
      s.seed = seed;
      const inc = sim.spawnRandomIncident(s, 'lightsout');
      assert.equal(inc.floor, config.ENGINE_PANEL.floor);
      assert.equal(inc.x, config.ENGINE_PANEL.x);
      assert.equal(sim.spawnRandomIncident(s, 'lightsout'), null);
      outcomes.add(inc.fullBlackout);
      assert.equal(sim.isDark(s), true);
      assert.equal(sim.powerOut(s), inc.fullBlackout);
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
    assert.deepEqual([...outcomes].sort(), shp === 3000 ? [false] : [false, true]);
  }
  const s = sim.createState(42);
  const inc = sim.addIncident(s, 'lightsout', 0, 0, { fullBlackout: true });
  const tech = s.crew.find((c) => c.role === 'technician');
  Object.assign(tech, { state: 'idle', floor: config.ENGINE_PANEL.floor, x: config.ENGINE_PANEL.x });
  const loaded = sim.deserialize(sim.serialize(s));
  advance(s, 7.1);
  advance(loaded, 7.1);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
  assert.ok(!s.incidents.includes(inc));
  assert.equal(sim.powerOut(s), false);
  assert.equal(sim.isDark(s), false);
});

test('emergency hall lighting comes on automatically without restoring elevator power', () => {
  const s = sim.createState(43);
  sim.addIncident(s, 'lightsout', 0, 0, { fullBlackout: true });
  s.money = 10000;
  assert.equal(sim.buyUpgrade(s, 'emergencyLighting').ok, true);
  assert.equal(sim.isDark(s), false);
  assert.equal(sim.powerOut(s), true);
  assert.equal(sim.deserialize(sim.serialize(s)).upgrades.emergencyLighting, true);
});

test('a technician can reach and repair a full blackout using the stairs', () => {
  const s = sim.createState(44);
  const inc = sim.addIncident(s, 'lightsout', 0, 0, { fullBlackout: true });
  const tech = s.crew.find((c) => c.role === 'technician');
  Object.assign(tech, { state: 'idle', floor: 0, x: 120 });
  const action = sim.crewActions(s, tech.id, inc.floor, inc.x)
    .find((option) => option.intent?.type === 'incident' && option.intent.id === inc.id);
  assert.ok(action);
  assert.equal(sim.performAction(s, tech.id, action), true);
  const loaded = sim.deserialize(sim.serialize(s));
  for (let i = 0; i < 300 && s.incidents.includes(inc); i++) {
    advance(s, 0.1);
    advance(loaded, 0.1);
  }
  assert.ok(!s.incidents.includes(inc));
  assert.equal(sim.powerOut(s), false);
  assert.equal(sim.serialize(loaded), sim.serialize(s));
});

test('waiting human passengers take the stairs to the lobby during an outage', () => {
  const s = sim.createState(128);
  s.upgrades.emergencyLighting = true;
  const person = sim.spawnPerson(s, 5, 0, 'regular');
  Object.assign(person, { state: 'waiting', floor: 5, dest: 9, x: sim.STAIRS_CX, tx: 10, elev: null });
  s.blackout = 60;
  advance(s, 0.05);
  assert.equal(person.state, 'stairs');
  assert.equal(person.dest, 0);
  assert.equal(person.stairsDir, -1);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  for (let i = 0; i < 2000 && person.floor > 0; i++) advance(s, 0.05);
  assert.equal(person.floor, 0);
  assert.equal(person.state, 'walkOut');
  for (let i = 0; i < 100 && s.people.includes(person); i++) advance(s, 0.05);
  assert.ok(!s.people.includes(person));
});
