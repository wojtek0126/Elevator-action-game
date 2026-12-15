const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;

function setup(seed) {
  const s = sim.createState(seed);
  s.day = 20;
  s.money = 100000;
  s.upgrades.cctv = true;
  s.upgrades.securityBooth = true;
  return s;
}

function benchOthers(s, ...keep) {
  s.crew.filter((c) => !keep.includes(c)).forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
}

test('a manager ordered to knock out a troublemaker follows it through an elevator ride', () => {
  const s = setup(812);
  const manager = s.crew.find((c) => c.role === 'manager');
  benchOthers(s, manager);
  const e = s.elevators.find((lift) => !lift.service && lift.floors.includes(3) && lift.floors.includes(10));
  Object.assign(manager, { state: 'idle', floor: 3, x: sim.doorX(e.idx) + 25, goal: null, stamina: 100 });
  const inc = sim.addIncident(s, 'dick', 3, sim.doorX(e.idx), { routine: 'done' });
  inc.lift = { id: e.id, leg: 10, phase: 'waiting', wait: 0 };
  Object.assign(e, { pos: 3, phase: 'open', doorT: 0, stops: [] });
  const action = sim.crewActions(s, manager.id, 3, inc.x).find((a) => a.intent?.type === 'knockout' && a.intent.id === inc.id);
  assert.equal(sim.performAction(s, manager.id, action), true);
  let sawRide = false;
  for (let i = 0; i < 300 && !(inc.knockoutT > 0); i++) {
    sim.advance(s, 0.1, { noPeople: true, noIncidents: true });
    if (inc.lift?.phase === 'riding') {
      sawRide = true;
      assert.equal(manager.goal?.intent?.id, inc.id, 'order dropped while the target rode');
    }
  }
  assert.ok(sawRide);
  assert.ok(inc.knockoutT > 0, 'manager never caught up with the target');
});

test('a medic keeps a heal order when the patient boards an elevator', () => {
  const s = setup(813);
  const medic = sim.hire(s, 'medic').crew;
  const patient = s.crew.find((c) => c.role === 'janitor');
  benchOthers(s, medic, patient);
  Object.assign(medic, { state: 'idle', floor: 3, x: 330, goal: null });
  Object.assign(patient, { state: 'idle', floor: 3, x: 150, goal: null, hp: 40 });
  const heal = sim.crewActions(s, medic.id, 3, patient.x).find((a) => a.intent?.type === 'heal');
  assert.equal(sim.performAction(s, medic.id, heal), true);
  assert.equal(sim.moveCrewTo(s, patient.id, 10, 300), true);
  let rode = false;
  for (let i = 0; i < 300 && patient.hp < sim.crewMax(patient); i++) {
    const wasRiding = patient.state === 'riding';
    sim.advance(s, 0.1, { noPeople: true, noIncidents: true });
    if (patient.state === 'riding') {
      rode = true;
      assert.equal(medic.goal?.intent?.type, 'heal', 'heal order dropped while the patient rode');
      if (wasRiding) assert.equal(medic.goal.floor, 10);
    }
  }
  assert.ok(rode);
  assert.equal(medic.floor, 10);
  assert.ok(patient.hp >= sim.crewMax(patient) - 1e-6, 'medic never reached the patient');
});

test('a janitor chasing a dog heads for the floor where its elevator stops', () => {
  const s = setup(711);
  const janitor = s.crew.find((c) => c.role === 'janitor');
  benchOthers(s, janitor);
  const e = s.elevators.find((lift) => !lift.service && lift.floors.includes(5) && lift.floors.includes(10));
  Object.assign(janitor, { state: 'idle', floor: 5, x: 380, goal: null });
  const dog = sim.spawnPerson(s, 5, 10, 'dog');
  Object.assign(dog, { floor: 5, x: sim.doorX(e.idx) + 2, state: 'waiting', elev: e.id, leg: 10, patience: 100 });
  const action = sim.crewActions(s, janitor.id, 5, dog.x).find((a) => a.intent?.type === 'catchAnimal');
  assert.equal(sim.performAction(s, janitor.id, action), true);
  Object.assign(e, { pos: 5, phase: 'open', doorT: 0, stops: [] });
  for (let i = 0; i < 40 && dog.state !== 'riding'; i++) sim.advance(s, 0.1, { noPeople: true, noIncidents: true });
  assert.equal(dog.state, 'riding');
  sim.advance(s, 0.1, { noPeople: true, noIncidents: true });
  assert.equal(janitor.goal?.intent?.type, 'catchAnimal');
  assert.equal(janitor.goal.floor, 10);
  assert.equal(janitor.goal.x, sim.doorX(e.idx));
});
