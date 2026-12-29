const test = require('node:test');
const assert = require('node:assert/strict');
if (process.env.DESKTOP_DETAIL) globalThis.desktopApp = {};
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
require('../js/render.js');
const { sim, render, config } = globalThis.KOE;

function harness() {
  const rotated = [];
  const rectangles = [];
  function context() {
    let m = [1, 0, 0, 1, 0, 0], spinning = false;
    const stack = [];
    function multiply(n) {
      const [a, b, c, d, e, f] = m;
      m = [a * n[0] + c * n[1], b * n[0] + d * n[1],
        a * n[2] + c * n[3], b * n[2] + d * n[3],
        a * n[4] + c * n[5] + e, b * n[4] + d * n[5] + f];
    }
    return new Proxy({
      save() { stack.push({ m: m.slice(), spinning }); },
      restore() { const state = stack.pop(); if (state) ({ m, spinning } = state); },
      translate(x, y) { multiply([1, 0, 0, 1, x, y]); },
      scale(x, y) { multiply([x, 0, 0, y, 0, 0]); },
      rotate(a) { spinning = true; multiply([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); },
      fillRect(x, y, width, height) {
        rectangles.push({ x, y, width, height, color: this.fillStyle });
        if (!spinning) return;
        const corners = [[x, y], [x + width, y], [x, y + height], [x + width, y + height]]
          .map(([px, py]) => ({ x: m[0] * px + m[2] * py + m[4], y: m[1] * px + m[3] * py + m[5] }));
        rotated.push({ color: this.fillStyle, corners });
      },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
  const state = sim.createState(20);
  state.crew = [];
  state.invasion = { phase: 'active', t: 20, aliens: [] };
  return {
    state, renderer, rotated, rectangles,
    draw() { rotated.length = 0; rectangles.length = 0; renderer.draw(state, 1, 0); },
    close() { globalThis.document = previous; },
  };
}

function assertInCorridor(h, label) {
  const detail = process.env.DESKTOP_DETAIL ? 4 : 1;
  const floor = h.renderer.feetY(2);
  const shapes = h.rotated.filter(({ corners }) => corners.some(({ x, y }) =>
    Math.abs(x / detail - 200) < 40 && Math.abs(y / detail - floor) < 50));
  assert.ok(shapes.length, `${label} must draw a rotating sprite`);
  for (const { corners } of shapes) {
    for (const { y } of corners) {
      assert.ok(y / detail >= floor - (config.FLOOR_H - 2) - 0.001 &&
        y / detail <= floor + 0.001, `${label} outside corridor: ${y / detail} at floor ${floor}`);
    }
  }
}

test('crew, patrol and Marcus rolls stay within floor and ceiling throughout the rotation', () => {
  const h = harness();
  try {
    const initial = sim.createState(20);
    const crew = initial.crew[0];
    Object.assign(crew, { floor: 2, x: 200, state: 'idle', fireRollT: 0, face: 1 });
    const setup = sim.createState(44);
    setup.day = 2;
    setup.minutes = config.TUNING.invasionStartSeconds * config.TUNING.gameMinutesPerSecond;
    setup.money = 100000;
    setup.upgrades.starPatrol = true;
    sim.step(setup, 0, { noPeople: true });
    assert.equal(sim.callStarPatrol(setup, setup.crew[0].id).ok, true);
    const patrol = setup.invasion.patrol;
    patrol.phase = 'hunt';
    const member = patrol.members[0];
    Object.assign(member, { floor: 2, x: 200, state: 'active', fireRollT: 0, rollT: 0, face: 1 });
    patrol.members = [member];
    const vale = { id: 500, floor: 2, x: 200, face: 1, hp: 200, duckT: 0, rollT: 0, stairsT: 0, rockets: [] };
    for (const [label, actor, field] of [
      ['crew fire roll', crew, 'fireRollT'], ['patrol fire roll', member, 'fireRollT'],
      ['patrol roll', member, 'rollT'], ['Marcus roll', vale, 'rollT'],
    ]) {
      h.state.crew = actor === crew ? [crew] : [];
      h.state.invasion.patrol = actor === member ? patrol : null;
      h.state.vale = actor === vale ? vale : null;
      for (const face of [-1, 1]) for (let frame = 1; frame <= 24; frame++) {
        actor.face = face;
        actor[field] = 0.6 * frame / 24;
        h.draw();
        assertInCorridor(h, `${label}, face ${face}, frame ${frame}`);
      }
      actor[field] = 0;
    }
    h.state.crew = [crew];
    h.state.vale = null;
    h.state.invasion.patrol = patrol;
    Object.assign(crew, { fireRollT: 0.3, blastRagT: 0.3 });
    Object.assign(member, { fireRollT: 0.3, rollT: 0.3, blastRagT: 0.3 });
    h.draw();
    assertInCorridor(h, 'overlapping fire and blast rolls');
  } finally { h.close(); }
});

test('alien trick flips remain within the corridor at every angle', () => {
  const h = harness();
  try {
    for (const type of ['doodlosaur', 'curvinox', 'perveesaurus', 'suckodoodler', 'grumpol', 'peselosaurus']) {
      const actor = { id: 1, type, x: 200, floor: 2, face: 1, state: 'active', mode: 'surrender',
        look: 0, grumpol: { phase: 'idle' }, pesel: { phase: 'idle' } };
      h.state.invasion.aliens = [actor];
      for (const face of [-1, 1]) for (let frame = 1; frame <= 24; frame++) {
        actor.face = face;
        actor.flip = frame / 24;
        h.draw();
        assertInCorridor(h, `${type}, face ${face}, frame ${frame}`);
      }
    }
  } finally { h.close(); }
});

test('Marcus rockets leave the launcher muzzle in both directions and move toward the target', () => {
  const h = harness();
  try {
    h.state.upgrades.valeRocket = true;
    const vale = { id: 500, floor: 2, x: 200, face: 1, hp: 200, duckT: 0, rollT: 0, stairsT: 0, rockets: [] };
    h.state.vale = vale;
    for (const dir of [-1, 1]) {
      vale.face = dir;
      vale.rockets = [{ floor: 2, fromX: 200, x: 200 + dir * 100, remaining: 0.6 }];
      h.draw();
      const barrel = h.rectangles.find((r) => r.color === '#384341' && r.width === 9);
      const rocket = h.rectangles.find((r) => r.color === '#78806b' && r.width === 4 && r.height === 2);
      assert.ok(barrel && rocket);
      assert.equal(dir > 0 ? barrel.x + barrel.width : barrel.x, dir > 0 ? rocket.x : rocket.x + rocket.width);
      assert.equal(rocket.y + 1, barrel.y + 2);
      vale.rockets[0].remaining = 0.3;
      h.draw();
      const moving = h.rectangles.find((r) => r.color === '#78806b' && r.width === 4 && r.height === 2);
      assert.ok((moving.x - rocket.x) * dir > 0);
    }
  } finally { h.close(); }
});

test('explosions show flames without changing poo blast colors', () => {
  const h = harness();
  try {
    h.renderer.setQuality(0);
    h.renderer.addAlienExplosion({ floor: 2, x: 200, big: true });
    h.draw();
    assert.ok(h.rectangles.some((r) => r.color === '#f04b20'));
    assert.ok(h.rectangles.some((r) => r.color === '#ffdc58'));
    h.renderer.view.alienExplosions.length = 0;
    h.renderer.addAlienExplosion({ floor: 2, x: 200, poo: true });
    h.draw();
    assert.ok(h.rectangles.some((r) => r.color === '#70442a'));
    assert.ok(!h.rectangles.some((r) => r.color === '#f04b20'));
  } finally { h.close(); }
});
