const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim } = globalThis.KOE;

test('elevator names can be edited and persist independently of elevator identity and model', () => {
  const s = sim.createState(60);
  const id = s.elevators[0].id;
  assert.equal(sim.renameElevator(s, 0, '  Złota Strzała  ').ok, true);
  assert.equal(s.elevators[0].name, 'Złota Strzała');
  assert.equal(s.elevators[0].id, id);
  const loaded = sim.deserialize(sim.serialize(s));
  loaded.money = 10000;
  assert.equal(sim.buyModel(loaded, 'steady', 0).ok, true);
  assert.equal(loaded.elevators[0].name, 'Złota Strzała');
  assert.equal(loaded.elevators[0].id, id);
  for (const name of ['', '   ', 'a'.repeat(25), 'bad\nname', null]) {
    assert.equal(sim.renameElevator(s, 0, name).ok, false);
    assert.equal(s.elevators[0].name, 'Złota Strzała');
  }
});
