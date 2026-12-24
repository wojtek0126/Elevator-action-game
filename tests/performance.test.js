const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/performance.js');
require('../js/render.js');
const { sim, config, performance, render } = globalThis.KOE;

function runFrames(control, clock, fps, seconds, active = true) {
  const results = [];
  for (let i = 0; i < fps * seconds; i++) {
    clock.now += 1000 / fps;
    results.push(control.sample(clock.now, active));
  }
  return results;
}

test('sustained slow frames lower quality before cleanup and recovery is gradual', () => {
  const control = performance.create();
  const clock = { now: 0 };
  control.sample(0, true);
  const slow = runFrames(control, clock, 20, 30);
  assert.equal(slow[98].quality, 2);
  assert.equal(slow[99].quality, 1);
  assert.equal(slow[199].quality, 0);
  assert.deepEqual(slow.flatMap((result, index) => result.cleanup ? [index] : []), [299, 499]);
  const healthy = runFrames(control, clock, 50, 31);
  assert.equal(healthy[0].quality, 0);
  assert.equal(healthy.at(-1).quality, 2);
  assert.ok(healthy.every((result) => !result.cleanup));
});

test('paused, hidden and interrupted sampling cannot trigger cleanup', () => {
  const control = performance.create();
  const clock = { now: 0 };
  control.sample(0, true);
  runFrames(control, clock, 20, 10);
  assert.equal(control.sample(clock.now + 50, false).cleanup, false);
  clock.now += 10000;
  assert.equal(control.sample(clock.now, true).cleanup, false);
  runFrames(control, clock, 20, 4);
  control.resetSample();
  assert.ok(runFrames(control, clock, 20, 4).every((result) => !result.cleanup));
});

test('cleanup removes only the oldest messes, clears jobs and fixture dirt, and gives no rewards', () => {
  const s = sim.createState(17);
  s.upgrades.shower10 = true;
  s.showers.push({ floor: 10, dirt: { poo: true } });
  const shower = sim.addIncident(s, 'mess', 10, config.SHOWER.x, { kind: 'dirty shower' });
  shower.age = 200;
  const messes = Array.from({ length: 8 }, (_, i) => {
    const mess = sim.addIncident(s, 'mess', 3, 100 + i, { kind: 'litter' });
    mess.age = i * 10;
    return mess;
  });
  const fire = sim.addIncident(s, 'fire', 3, 110);
  fire.age = 999;
  const janitor = s.crew.find((c) => c.role === 'janitor');
  assert.equal(sim.commandCrew(s, janitor.id, shower.floor, shower.x, { type: 'incident', id: shower.id }), true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const stats = JSON.stringify(s.stats);
  const achievements = JSON.stringify(s.achievements);
  assert.equal(sim.removeOldestMesses(s), 7);
  assert.ok(s.incidents.includes(fire));
  assert.deepEqual(s.incidents.filter((inc) => inc.type === 'mess'), messes.slice(0, 2));
  assert.deepEqual(s.showers[0].dirt, {});
  assert.notEqual(janitor.goal?.intent?.id, shower.id);
  assert.notEqual(janitor.follow, shower.id);
  assert.equal(JSON.stringify(s.stats), stats);
  assert.equal(JSON.stringify(s.achievements), achievements);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  assert.equal(sim.removeOldestMesses(s), 2);
  assert.equal(sim.removeOldestMesses(s), 0);
});

test('minimum effects discard particles but preserve the explosion cue', () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
  try {
    const renderer = render.create({ getContext: () => ({}) });
    renderer.addBlood({ floor: 0, x: 10, big: true });
    assert.ok(renderer.view.gore.length);
    renderer.setQuality(0);
    assert.equal(renderer.view.gore.length, 0);
    renderer.addBlood({ floor: 0, x: 10 });
    renderer.addAlienExplosion({ floor: 0, x: 10, big: true, dismember: true });
    renderer.addFloat({ floor: 0, x: 10, text: 'test' });
    assert.equal(renderer.view.gore.length, 0);
    assert.equal(renderer.view.splats.length, 0);
    assert.equal(renderer.view.floats.length, 0);
    assert.equal(renderer.view.alienExplosions.length, 1);
  } finally {
    globalThis.document = previous;
  }
});
