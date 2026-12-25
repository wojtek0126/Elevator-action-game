const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };

function state() {
  const s = sim.createState(42);
  s.money = 10000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  return s;
}

for (const [service, type, prefix] of [
  ['bugpatrol', 'roaches', 'bugPatrol'],
  ['rodentcontrol', 'ratinfestation', 'rodentControl'],
]) {
  test(`${service} visits last 30/60/90 seconds and upgrades require the previous tier`, () => {
    for (const tier of [1, 2, 3]) {
      let s = state();
      assert.equal(sim.buyUpgrade(s, prefix + '3').ok, false);
      if (tier >= 2) assert.equal(sim.buyUpgrade(s, prefix + '2').ok, true);
      if (tier >= 3) assert.equal(sim.buyUpgrade(s, prefix + '3').ok, true);
      const target = sim.addIncident(s, type, 2, 220);
      s.achievements.unlocked['service:' + service] = true;
      const before = s.money;
      assert.equal(sim.callService(s, service, undefined, target.id).ok, true);
      assert.equal(s.responders.filter((actor) => actor.kind === service).length, tier);
      assert.equal(s.money, before - sim.servicePrice(s, service));
      s = sim.deserialize(sim.serialize(s));
      let r = s.responders.find((actor) => actor.kind === service);
      Object.assign(r, { floor: 2, x: 220, phase: 'work', state: 'idle', t: 0 });
      sim.step(s, 0, quiet);
      assert.equal(r.pestVisit.remaining, tier * 30);
      s = sim.deserialize(sim.serialize(s));
      r = s.responders.find((actor) => actor.kind === service);
      sim.advance(s, tier * 30 - 0.1, quiet);
      assert.ok(r.pestVisit && r.pestVisit.remaining > 0);
      sim.advance(s, 0.1, quiet);
      assert.equal(r.pestVisit, undefined);
      assert.ok(['leaving', 'departing'].includes(r.phase));
      assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
    }
  });

  test(`${service} upgraded agents work in parallel only within the selected area`, () => {
    let s = state();
    assert.equal(sim.buyUpgrade(s, prefix + '2').ok, true);
    assert.equal(sim.buyUpgrade(s, prefix + '3').ok, true);
    const selected = sim.addIncident(s, type, 2, 220);
    const near1 = sim.addIncident(s, type, 2, 200);
    const near2 = sim.addIncident(s, type, 2, 244);
    const distant = sim.addIncident(s, type, 2, 320);
    assert.equal(sim.callService(s, service, undefined, selected.id).ok, true);
    const agents = s.responders.filter((r) => r.kind === service);
    assert.equal(agents.length, 3);
    assert.deepEqual(new Set(agents.map((r) => r.inc)), new Set([selected.id, near1.id, near2.id]));
    for (const agent of agents) {
      const target = s.incidents.find((inc) => inc.id === agent.inc);
      Object.assign(agent, { floor: target.floor, x: target.x, phase: 'travel', state: 'idle', t: 0 });
    }
    sim.advance(s, 4.1, quiet);
    assert.ok([selected, near1, near2].every((inc) => !s.incidents.includes(inc)));
    assert.ok(s.incidents.includes(distant));
    s = sim.deserialize(sim.serialize(s));
    assert.equal(s.responders.filter((r) => r.kind === service).length, 3);
  });

  test(`${service} sends spare agents to the site and saves their waiting and departure`, () => {
    let s = state();
    assert.equal(sim.buyUpgrade(s, prefix + '2').ok, true);
    assert.equal(sim.buyUpgrade(s, prefix + '3').ok, true);
    const target = sim.addIncident(s, type, 0, 220);
    assert.equal(sim.callService(s, service, undefined, target.id).ok, true);
    s = sim.deserialize(sim.serialize(s));
    for (let i = 0; i < 2500 && s.responders.filter((r) => r.kind === service && r.pestVisit && !r.pestVisit.pending).length < 3; i++) {
      sim.advance(s, 0.1, quiet);
    }
    const agents = s.responders.filter((r) => r.kind === service);
    assert.equal(agents.length, 3);
    assert.ok(agents.every((r) => r.pestVisit && !r.pestVisit.pending && r.floor === 0));
    s = sim.deserialize(sim.serialize(s));
    for (const r of s.responders.filter((actor) => actor.kind === service)) r.pestVisit.remaining = 0.1;
    sim.advance(s, 0.2, quiet);
    assert.ok(s.responders.filter((r) => r.kind === service).every((r) => ['leaving', 'departing'].includes(r.phase)));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  });

  test(`${service} tracks a moving elevator while agents are arriving`, () => {
    let s = state();
    assert.equal(sim.buyUpgrade(s, prefix + '2').ok, true);
    const e = s.elevators[0];
    const target = sim.addIncident(s, type, 0, sim.doorX(e.idx), { elev: e.id });
    assert.equal(sim.callService(s, service, undefined, target.id).ok, true);
    e.pos = 5;
    sim.advance(s, 1, quiet);
    assert.ok(s.responders.filter((r) => r.kind === service)
      .every((r) => r.pestVisit?.pending && r.pestVisit.floor === 5));
    s = sim.deserialize(sim.serialize(s));
    assert.ok(s.responders.filter((r) => r.kind === service).every((r) => r.pestVisit.floor === 5));
  });

  test(`${service} waits for new nearby targets without treating other areas`, () => {
    const s = state();
    const otherFloor = sim.addIncident(s, type, 3, 220);
    const selected = sim.addIncident(s, type, 2, 220);
    const distant = sim.addIncident(s, type, 2, 300);
    assert.equal(sim.callService(s, service, undefined, selected.id).ok, true);
    const r = s.responders.find((actor) => actor.kind === service);
    assert.equal(r.inc, selected.id);
    Object.assign(r, { floor: 2, x: 220, phase: 'work', state: 'idle', t: 0 });
    sim.advance(s, 6, quiet);
    assert.ok(!s.incidents.includes(selected));
    assert.ok(r.pestVisit);
    const nearby = sim.addIncident(s, type, 2, 244);
    sim.advance(s, 10, quiet);
    assert.ok(!s.incidents.includes(nearby));
    assert.ok(s.incidents.includes(otherFloor));
    assert.ok(s.incidents.includes(distant));
    sim.advance(s, 15, quiet);
    assert.equal(r.pestVisit, undefined);
    assert.equal(distant.responder, null);
    assert.equal(otherFloor.responder, null);
  });

  test(`${service} starts its clock on arrival and releases unfinished work at expiry`, () => {
    const s = state();
    const target = sim.addIncident(s, type, 2, 220);
    assert.equal(sim.callService(s, service, undefined, target.id).ok, true);
    const r = s.responders.find((actor) => actor.kind === service);
    sim.advance(s, 1, quiet);
    assert.equal(r.pestVisit, undefined);
    Object.assign(r, { floor: 2, x: 220, phase: 'work', state: 'idle', t: 0 });
    sim.step(s, 0, quiet);
    sim.advance(s, 5, quiet);
    const late = sim.addIncident(s, type, 2, 244);
    r.pestVisit.remaining = 0.1;
    sim.advance(s, 0.05, quiet);
    assert.equal(late.responder, r.id);
    sim.advance(s, 0.05, quiet);
    assert.ok(s.incidents.includes(late));
    assert.equal(late.responder, null);
    assert.equal(r.pestVisit, undefined);
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  });
}

for (const [item, type] of [['bugspray', 'roaches'], ['rattrap', 'ratinfestation']]) {
  test(`${item} is stocked, single-use, and cannot treat elevator infestations`, () => {
    const s = state();
    const old = JSON.parse(sim.serialize(s));
    old.dispensers.forEach((d) => { delete d.stock.bugspray; delete d.stock.rattrap; });
    const restored = sim.deserialize(JSON.stringify(old));
    assert.equal(restored.dispensers[0].stock[item], 1);
    const worker = restored.crew[0];
    Object.assign(worker, { floor: 0, x: C.DISPENSER_X, state: 'idle' });
    assert.equal(sim.buyItem(restored, worker.id, 0, item).ok, true);
    assert.equal(restored.dispensers[0].stock[item], 0);
    const cab = sim.addIncident(restored, type, 0, worker.x, { elev: restored.elevators[0].id });
    assert.ok(!sim.crewActions(restored, worker.id, 0, worker.x).some((a) => a.intent?.inc === cab.id));
    assert.equal(sim.applyItem(restored, worker, { inc: cab.id }), false);
    assert.ok(worker.item);
    const target = sim.addIncident(restored, type, 0, worker.x);
    const neighbor = sim.addIncident(restored, type, 0, worker.x + 24);
    const rat = type === 'ratinfestation' ? sim.addIncident(restored, 'rat', 0, worker.x, { nestId: target.id, roamT: 5 }) : null;
    assert.ok(sim.crewActions(restored, worker.id, 0, worker.x).some((a) => a.intent?.inc === target.id));
    assert.equal(sim.applyItem(restored, worker, { inc: target.id }), true);
    assert.equal(worker.item, null);
    assert.ok(!restored.incidents.includes(target));
    assert.ok(restored.incidents.includes(neighbor));
    assert.ok(restored.incidents.includes(cab));
    if (rat) assert.ok(!restored.incidents.includes(rat));
    assert.doesNotThrow(() => sim.deserialize(sim.serialize(restored)));
  });
}

for (const [item, type, training] of [
  ['bugspray', 'roaches', 'bugExpert'],
  ['rattrap', 'ratinfestation', 'ratExpert'],
]) {
  test(`${training} trains individually, buys supplies and clears floor infestations`, () => {
    for (const tier of [1, 2, 3]) {
      let s = state();
      const worker = s.crew[0];
      Object.assign(worker, { state: 'idle', floor: 0, x: C.DISPENSER_X });
      assert.equal(sim.buyUpgrade(s, training + '2', worker.id).ok, false);
      for (let i = 1; i <= tier; i++) assert.equal(sim.buyUpgrade(s, training + i, worker.id).ok, true);
      assert.equal(s.crew[1][training], undefined);
      const target = sim.addIncident(s, type, 0, C.DISPENSER_X + 40);
      const before = s.dispensers[0].stock[item];
      for (let i = 0; i < 2000 && s.incidents.some((inc) => inc.id === target.id); i++) {
        sim.advance(s, 0.1, quiet);
      }
      assert.ok(!s.incidents.some((inc) => inc.id === target.id));
      assert.equal(worker.item.type, item);
      assert.equal(worker.item.uses, [0, 2, 3, 5][tier] - 1);
      assert.equal(s.dispensers[0].stock[item], before - 1);
      s = sim.deserialize(sim.serialize(s));
      assert.equal(s.crew[0][training], tier);
    }
  });

  test(`${training} tier 3 reserves and treats an empty elevator, and releases interrupted jobs`, () => {
    let s = state();
    const worker = s.crew[0];
    Object.assign(worker, { state: 'idle', floor: 0, x: C.DISPENSER_X });
    for (let i = 1; i <= 3; i++) assert.equal(sim.buyUpgrade(s, training + i, worker.id).ok, true);
    const e = s.elevators[0];
    e.pos = 5;
    const target = sim.addIncident(s, type, 5, sim.doorX(e.idx), { elev: e.id });
    for (let i = 0; i < 2000 && e.autoReturn !== 'pest'; i++) sim.advance(s, 0.1, quiet);
    assert.equal(e.autoReturn, 'pest');
    assert.equal(sim.summon(s, e.idx, 5), false);
    s = sim.deserialize(sim.serialize(s));
    const savedCab = s.elevators[0];
    for (let i = 0; i < 3000 && s.incidents.some((inc) => inc.id === target.id); i++) sim.advance(s, 0.1, quiet);
    assert.ok(!s.incidents.some((inc) => inc.id === target.id));
    sim.advance(s, 0.1, quiet);
    assert.equal(savedCab.autoReturn, false);
    assert.equal(savedCab.oos, false);
    savedCab.pos = 5;
    const another = sim.addIncident(s, type, 5, sim.doorX(savedCab.idx), { elev: savedCab.id });
    for (let i = 0; i < 2000 && savedCab.autoReturn !== 'pest'; i++) sim.advance(s, 0.1, quiet);
    assert.equal(savedCab.autoReturn, 'pest');
    const restoredWorker = s.crew.find((c) => c.id === worker.id);
    assert.equal(sim.commandCrew(s, restoredWorker.id, 0, 100, null), true);
    sim.advance(s, 0.1, quiet);
    assert.equal(savedCab.autoReturn, false);
    assert.ok(s.incidents.some((inc) => inc.id === another.id));
  });

  test(`${training} waits for supplies and lower tiers leave elevator infestations alone`, () => {
    const s = state();
    const worker = s.crew[0];
    Object.assign(worker, { state: 'idle', floor: 0, x: C.DISPENSER_X });
    for (let i = 1; i <= 2; i++) assert.equal(sim.buyUpgrade(s, training + i, worker.id).ok, true);
    const e = s.elevators[0];
    const cabTarget = sim.addIncident(s, type, 0, sim.doorX(e.idx), { elev: e.id });
    sim.advance(s, 2, quiet);
    assert.ok(s.incidents.includes(cabTarget));
    assert.equal(worker.item, null);
    s.dispensers.forEach((d) => { d.stock[item] = 0; });
    const floorTarget = sim.addIncident(s, type, 0, 170);
    sim.advance(s, 2, quiet);
    assert.equal(worker.goal, null);
    assert.ok(s.incidents.includes(floorTarget));
    assert.ok(s.events.some((event) => event.text?.includes('cannot find an available, affordable')));
    s.dispensers[0].stock[item] = 1;
    for (let i = 0; i < 1000 && s.incidents.includes(floorTarget); i++) sim.advance(s, 0.1, quiet);
    assert.ok(!s.incidents.includes(floorTarget));
    assert.ok(s.incidents.includes(cabTarget));
  });

  test(`${training} cancels a supply run if another service clears the target`, () => {
    const s = state();
    const worker = s.crew[0];
    Object.assign(worker, { state: 'idle', floor: 0, x: 200 });
    assert.equal(sim.buyUpgrade(s, training + '1', worker.id).ok, true);
    const target = sim.addIncident(s, type, 0, 260);
    sim.advance(s, 0.1, quiet);
    assert.equal(worker.goal?.intent?.type, 'pestSupply');
    s.incidents = s.incidents.filter((inc) => inc.id !== target.id);
    sim.advance(s, 0.1, quiet);
    assert.equal(worker.goal, null);
    assert.equal(worker.item, null);
    assert.equal(s.dispensers[0].stock[item], 1);
  });
}
