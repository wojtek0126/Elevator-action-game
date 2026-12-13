const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
const { sim, config: C } = globalThis.KOE;
const quiet = { noPeople: true, noIncidents: true };
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' != ' + expected);

function ready() {
  const s = sim.createState(31);
  s.money = 10000;
  s.shp = 1000;
  s.joyTotal = 10000;
  s.stats.joyDay = 10000;
  s.crew.forEach((c) => Object.assign(c, { state: 'hidden', floor: 1, x: C.STAFF_HIDEOUT_X }));
  return s;
}

test('converter costs $5000 and must be owned, with one non-overlapping activation per shift', () => {
  const s = ready();
  assert.equal(sim.useJoyConversion(s).ok, false);
  assert.equal(sim.buyUpgrade(s, 'joyConverter').ok, true);
  assert.equal(s.money, 10000 - 5000 + 200);
  const money = s.money;
  assert.equal(sim.useJoyConversion(s).ok, true);
  assert.equal(s.money, money);
  assert.equal(sim.useJoyConversion(s).ok, false);
  assert.equal(s.joyConversion.remaining, 600);
  s.joyConversion.remaining = 0;
  assert.equal(sim.useJoyConversion(s).ok, false);
  sim.nextDay(s);
  assert.equal(sim.useJoyConversion(s).ok, true);
});

test('conversion spends exactly 10 joy per SHP, is bounded by resources, and cannot bank unused ticks', () => {
  let s = ready();
  s.upgrades.joyConverter = true;
  assert.equal(sim.useJoyConversion(s).ok, true);
  sim.advance(s, 0.25, quiet);
  s = sim.deserialize(sim.serialize(s));
  sim.advance(s, 9.75, quiet);
  close(s.shp, 990);
  close(s.joyTotal, 9900);
  close(s.divineShpOffset, 10);
  s.joyTotal = 15;
  sim.advance(s, 3, quiet);
  close(s.shp, 988.5);
  close(s.joyTotal, 0);
  sim.advance(s, 10, quiet);
  const shp = s.shp;
  s.joyTotal = 100;
  sim.advance(s, 1, quiet);
  close(s.shp, shp - 1);
  s.shp = 0.25;
  sim.advance(s, 1, quiet);
  close(s.shp, 0);
  close(s.joyTotal, 87.5);
  sim.advance(s, 1, quiet);
  close(s.joyTotal, 87.5);
});

test('ten-minute conversion pauses at shift end and carries across shifts, saves and loads', () => {
  let s = ready();
  s.upgrades.joyConverter = true;
  assert.equal(sim.useJoyConversion(s).ok, true);
  sim.advance(s, 480, quiet);
  assert.equal(s.dayEnded, true);
  close(s.joyConversion.remaining, 120);
  const paused = sim.serialize(s);
  sim.advance(s, 30, quiet);
  assert.equal(sim.serialize(s), paused);
  s = sim.deserialize(paused);
  sim.nextDay(s);
  assert.equal(sim.useJoyConversion(s).ok, false);
  sim.advance(s, 120, quiet);
  close(s.joyConversion.remaining, 0);
  close(s.shp, 400);
  close(s.joyTotal, 4000);
  assert.equal(s.joyConversion.tick, 0);
  assert.equal(sim.useJoyConversion(s).ok, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('conversion migration preserves old saves and rejects malformed progress and invalid activations', () => {
  const s = ready();
  const legacy = JSON.parse(sim.serialize(s));
  delete legacy.joyConversion;
  assert.deepEqual(sim.deserialize(JSON.stringify(legacy)).joyConversion, { remaining: 0, tick: 0, usedDay: 0 });
  s.upgrades.joyConverter = true;
  s.joyTotal = 9;
  assert.equal(sim.useJoyConversion(s).ok, false);
  s.joyTotal = 100;
  s.shp = 0;
  assert.equal(sim.useJoyConversion(s).ok, false);
  s.shp = 10;
  s.dayEnded = true;
  assert.equal(sim.useJoyConversion(s).ok, false);
  for (const changes of [{ remaining: -1 }, { remaining: 601 }, { tick: 1 }, { remaining: 5, usedDay: 0 }]) {
    const invalid = JSON.parse(sim.serialize(s));
    Object.assign(invalid.joyConversion, changes);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  }
});
