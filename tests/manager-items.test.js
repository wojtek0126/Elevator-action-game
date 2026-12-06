const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim, config } = globalThis.KOE;
const advance = (s, seconds) => sim.advance(s, seconds, { noPeople: true, noIncidents: true });

test('manager cannot clean, heal, or repair incidents without a dispenser item', () => {
  for (const type of ['mess', 'injury', 'malfunction', 'overheat']) {
    const s = sim.createState(20);
    const manager = s.crew[0];
    Object.assign(manager, { floor: 12, x: 340, state: 'idle' });
    const inc = sim.addIncident(s, type, 12, 340, { victim: 'Patient', severity: 'medium' });
    assert.equal(sim.canHelp(manager, inc), false);
    advance(s, 7);
    assert.ok(s.incidents.includes(inc));
    assert.equal(inc.progress, 0);
    assert.ok(!sim.crewActions(s, manager.id, 12, 340).some((a) => a.intent && a.intent.type === 'incident' && a.intent.id === inc.id && a.useful));
  }
});

test('manager cannot automatically clean or maintain a cab', () => {
  const s = sim.createState(21);
  const manager = s.crew[0];
  const cab = s.elevators[0];
  Object.assign(manager, { floor: 5, x: sim.doorX(cab.idx), state: 'idle' });
  Object.assign(cab, { pos: 5, phase: 'idle', dirt: 30, soiled: 'vomit', parts: { motor: 50, cable: 50, brakes: 50, doors: 50 } });
  advance(s, 3);
  assert.equal(cab.dirt, 30);
  assert.equal(cab.parts.motor, 50);
  const actions = sim.crewActions(s, manager.id, 5, manager.x);
  assert.ok(!actions.some((a) => a.intent && ['clean', 'maint'].includes(a.intent.type)));
  assert.equal(sim.performAction(s, manager.id, { floor: 5, x: manager.x, intent: { type: 'maint', elev: cab.id } }), false);
  assert.equal(cab.oos, false);
});

test('manager buys one-use items while specialists retain their normal uses', () => {
  const s = sim.createState(22);
  const manager = s.crew[0];
  Object.assign(manager, { floor: 0, x: config.DISPENSER_X, state: 'idle' });
  assert.equal(sim.buyItem(s, manager.id, 0, 'medkit').ok, true);
  assert.equal(manager.item.uses, 1);
  const inc = sim.addIncident(s, 'injury', 0, manager.x, { severity: 'medium', victim: 'Patient' });
  assert.equal(sim.applyItem(s, manager, { inc: inc.id }), true);
  assert.equal(manager.item, null);
  s.dispensers[0].cooldown = 0;
  assert.equal(sim.buyItem(s, manager.id, 0, 'mop').ok, true);
  assert.equal(manager.item.uses, 1);

  const medic = s.crew.find((c) => c.role === 'medic');
  Object.assign(medic, { floor: 5, x: config.DISPENSER_X, state: 'idle' });
  assert.equal(sim.buyItem(s, medic.id, 1, 'medkit').ok, true);
  assert.equal(medic.item.uses, config.ITEMS.medkit.uses);
});

test('manager consumes even multi-use items from older saves after one use', () => {
  const s = sim.createState(23);
  const manager = s.crew[0];
  manager.item = { type: 'mop', uses: 3 };
  const inc = sim.addIncident(s, 'mess', manager.floor, manager.x, { kind: 'spill' });
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(sim.applyItem(loaded, loaded.crew[0], { inc: inc.id }), true);
  assert.equal(loaded.crew[0].item, null);
});

test('toolbox maintains an empty stopped cab and charges for spare parts', () => {
  const s = sim.createState(24);
  const manager = s.crew[0];
  const cab = s.elevators[0];
  Object.assign(manager, { floor: 5, x: sim.doorX(cab.idx), item: { type: 'toolbox', uses: 1 } });
  Object.assign(cab, { pos: 5, phase: 'idle', parts: { motor: 80, cable: 90, brakes: 100, doors: 100 } });
  const actions = sim.crewActions(s, manager.id, 5, manager.x);
  assert.ok(actions.some((a) => a.intent && a.intent.type === 'use' && a.intent.elev === cab.id));
  const before = s.money;
  assert.equal(sim.applyItem(s, manager, { elev: cab.id }), true);
  assert.equal(s.money, before - 30 * config.TUNING.repairCostPerPoint);
  assert.ok(config.PARTS.every((part) => cab.parts[part] === 100));
  assert.equal(manager.item, null);
});

test('failed toolbox maintenance does not consume the item or change the cab', () => {
  const s = sim.createState(25);
  const manager = s.crew[0];
  const cab = s.elevators[0];
  Object.assign(manager, { floor: 5, x: sim.doorX(cab.idx), item: { type: 'toolbox', uses: 1 } });
  Object.assign(cab, { pos: 5, phase: 'idle', parts: { motor: 50, cable: 50, brakes: 50, doors: 50 } });
  s.money = 0;
  assert.equal(sim.applyItem(s, manager, { elev: cab.id }), false);
  assert.ok(manager.item);
  assert.equal(cab.parts.motor, 50);
  assert.ok(s.events.some((event) => event.kind === 'alarm' && event.text.includes('spare parts')));
});
