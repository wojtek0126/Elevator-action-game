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
        rectangles.push({ x, y, width, height, color: this.fillStyle,
          movedX: m[0] * x + m[2] * y + m[4], movedY: m[1] * x + m[3] * y + m[5] });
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
    draw(dt = 0, t = 1) { rotated.length = 0; rectangles.length = 0; renderer.draw(state, t, dt); },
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
    for (const type of ['doodlosaur', 'curvinox', 'curvidoodler', 'perveesaurus', 'suckodoodler', 'grumpol', 'peselosaurus']) {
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

test('Curvidoodlers have compact animated poses and remain inside their floor during impacts', () => {
  const h = harness();
  try {
    const actor = { id: 8, type: 'curvidoodler', x: 200, floor: 2, face: 1,
      state: 'active', mode: 'party' };
    h.state.invasion.aliens = [actor];
    const detail = process.env.DESKTOP_DETAIL ? 4 : 1;
    const floor = h.renderer.feetY(2);
    const palette = new Set(['#254c31', '#244c31', '#182720', '#2b653e', '#4b8c55',
      '#455643', '#a9bd74', '#3f7d4a', '#304f3f', '#a6be96', '#435842',
      '#657859', '#202d25', '#789b77', '#252d33', '#fa6e56']);
    const shapes = (time) => {
      h.draw(0, time);
      return h.rectangles.filter((r) => palette.has(r.color) &&
        r.movedX / detail > 180 && r.movedX / detail < 220 &&
        r.movedY / detail >= floor - 24 && r.movedY / detail <= floor);
    };
    const idle = shapes(0);
    assert.ok(idle.length > 10);
    assert.ok(idle.every((r) => r.movedY / detail >= floor - (config.FLOOR_H - 2) &&
      r.movedY / detail + r.height <= floor));
    actor.mode = 'wander';
    const profile = shapes(0);
    assert.notDeepEqual(profile, idle);
    assert.notDeepEqual(shapes(0.18), profile, 'walking legs animate');
    actor.face = -1;
    assert.notDeepEqual(shapes(0), profile, 'profile faces both ways');
    actor.state = 'ko';
    const prone = shapes(0);
    assert.ok(prone.length > 3 && prone.every((r) => r.movedY / detail >= floor - 6));
    actor.state = 'active';
    actor.heldBy = 123;
    const held = shapes(0);
    assert.ok(held.length > 10 && held.every((r) =>
      r.movedY / detail >= floor - (config.FLOOR_H - 2) &&
      r.movedY / detail + r.height * 0.65 <= floor));
    delete actor.heldBy;
    for (const field of ['blastRagT', 'ragT']) {
      for (let frame = 1; frame <= 24; frame++) {
        actor[field] = (field === 'blastRagT' ? 0.6 : 0.4) * frame / 24;
        h.draw();
        assertInCorridor(h, `${field}, frame ${frame}`);
      }
      delete actor[field];
    }
  } finally { h.close(); }
});

test('Scoorvivijs have animated red ant faces and two-tile tentacles within their floor', () => {
  const h = harness();
  try {
    const actor = { id: 9, type: 'scoorvivij', x: 200, floor: 2, face: 1,
      state: 'active', mode: 'party', scoorvivij: { attackT: 0, tentacleT: 0, throwT: 0 } };
    h.state.invasion.aliens = [actor];
    const detail = process.env.DESKTOP_DETAIL ? 4 : 1;
    const floor = h.renderer.feetY(2);
    const palette = new Set(['#882b35', '#54252e', '#a93340', '#d34b50', '#7f2b34',
      '#db5a59', '#261d25', '#f2c56d', '#e07868', '#8e2937', '#df665b', '#d95051']);
    const shapes = (time) => {
      h.draw(0, time);
      return h.rectangles.filter((r) => palette.has(r.color) &&
        r.movedX / detail > 145 && r.movedX / detail < 255 &&
        r.movedY / detail >= floor - 24 && r.movedY / detail <= floor);
    };
    const idle = shapes(0);
    assert.ok(idle.length > 10);
    assert.ok(idle.every((r) => r.movedY / detail >= floor - (config.FLOOR_H - 2) &&
      r.movedY / detail + r.height <= floor));
    actor.mode = 'wander';
    const moving = shapes(0.35);
    assert.notDeepEqual(moving, idle, 'legs and waving tentacles animate while walking');
    actor.face = -1;
    assert.notDeepEqual(shapes(0.35), moving, 'the ant face turns in profile');
    actor.scoorvivij.attackT = 0.4;
    const attack = shapes(0.35);
    assert.ok(Math.min(...attack.map((r) => r.movedX / detail)) <= 160);
    assert.ok(Math.max(...attack.map((r) => (r.movedX + r.width) / detail)) >= 240);
    assert.ok(attack.every((r) => r.movedY / detail >= floor - (config.FLOOR_H - 2) &&
      r.movedY / detail + r.height <= floor));
  } finally { h.close(); }
});

test('Peselosaurus pair is compact and the female has visible hair and a bust silhouette', () => {
  const h = harness();
  try {
    const suit = '#36a4a2';
    const palette = new Set([suit, '#292b36', '#493024', '#6b432a', '#9a6840',
      '#624378', '#76528a', '#61406f', '#9870a1', '#f3e7d2', '#f2e5d7', '#25212a']);
    const draw = (female) => {
      const actor = { id: 1, type: 'peselosaurus', x: 250, floor: 2, face: 1,
        state: 'active', mode: 'party', pesel: { phase: 'eating', female } };
      h.state.invasion.aliens = [actor];
      h.draw();
      return h.rectangles.filter((r) => palette.has(r.color) &&
        r.x >= -12 && r.x <= 12 && r.y >= -40 && r.y <= 2);
    };
    const male = draw(false);
    const torso = male.find((r) => r.color === suit && r.x === -5 && r.y <= -12);
    assert.ok(torso);
    assert.ok(Math.abs(torso.movedX - (250 - 5 * 0.68)) < 0.001);
    const maleWidth = Math.max(...male.map((r) => r.movedX + r.width * 0.68)) -
      Math.min(...male.map((r) => r.movedX));
    const maleHeight = Math.max(...male.map((r) => r.movedY + r.height * 0.68)) -
      Math.min(...male.map((r) => r.movedY));
    assert.ok(maleWidth <= 15 && maleHeight <= 24, `sprite bounds ${maleWidth}x${maleHeight}`);

    const female = draw(true);
    assert.ok(female.some((r) => r.color === '#493024' && r.x === -9 && r.width === 16 && r.y <= -31),
      'female hair should extend over the top of her head');
    assert.ok(female.some((r) => r.color === suit && r.x === -6 && r.width === 3 && r.y <= -11),
      'female should have a visible bust silhouette');
  } finally { h.close(); }
});

test('Marcus selection draws an indicator above him', () => {
  const h = harness();
  try {
    h.state.vale = { id: 500, floor: 2, x: 200, face: 1, hp: 200, maxHp: 200,
      weapon: 'auto', duckT: 0, rollT: 0, stairsT: 0, rockets: [] };
    h.draw();
    const before = h.rectangles.filter((r) => r.color === '#ffeb3b').length;
    h.renderer.view.selectedVale = true;
    h.draw();
    assert.equal(h.rectangles.filter((r) => r.color === '#ffeb3b').length, before + 2);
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

test('Marcus holds both weapons in either hand while standing or ducking', () => {
  const h = harness();
  try {
    const vale = { id: 500, floor: 2, x: 200, face: 1, hp: 200, duckT: 0, rollT: 0, stairsT: 0, rockets: [] };
    h.state.vale = vale;
    for (const rocket of [false, true]) for (const face of [-1, 1]) for (const duck of [0, 0.3]) {
      h.state.upgrades.valeRocket = rocket;
      Object.assign(vale, { face, duckT: duck });
      h.draw();
      const gun = h.rectangles.find((r) => r.color === '#384341' && r.width === (rocket ? 9 : 5));
      const hand = h.rectangles.find((r) => r.color === '#f1c27d' &&
        r.x === 200 + face * 4 - 1 && r.y === gun.y + 1 && r.width === 2);
      assert.ok(hand, `missing attached hand, rocket=${rocket}, face=${face}, duck=${duck}`);
      assert.ok(hand.x < gun.x + gun.width && hand.x + hand.width > gun.x);
    }
  } finally { h.close(); }
});

test('Marcus handgun bullets travel from the saved muzzle, not his current position', () => {
  const h = harness();
  try {
    const vale = { id: 500, floor: 2, x: 200, face: 1, hp: 200, duckT: 0, rollT: 0, stairsT: 0, rockets: [] };
    h.state.vale = vale;
    for (const dir of [-1, 1]) {
      vale.x = 200;
      vale.face = dir;
      h.state.valeShots = [{ floor: 2, ox: 200, x: 200 + dir * 100, remaining: 0.18, yOff: 7 }];
      h.draw();
      const first = h.rectangles.find((r) => r.color === '#ffe27a');
      assert.equal(first.width, 2);
      assert.equal(first.x + (dir < 0 ? 2 : 0), 200 + dir * 8);
      vale.x = 240;
      vale.floor = 3;
      h.state.valeShots[0].remaining = 0.09;
      h.draw();
      const second = h.rectangles.find((r) => r.color === '#ffe27a');
      assert.equal(second.x + (dir < 0 ? 2 : 0), 200 + dir * 54);
      assert.equal(second.y, h.renderer.feetY(2) - 7);
      h.state.vale = null;
      h.draw();
      assert.ok(h.rectangles.some((r) => r.color === '#ffe27a'), 'bullet survives its shooter leaving');
      h.state.vale = vale;
      vale.floor = 2;
      h.state.valeShots = [];
      h.draw();
      assert.ok(!h.rectangles.some((r) => r.color === '#ffe27a'));
    }
  } finally { h.close(); }
});

test('damage produces a short flinch and a small blood spray, not healing or loading', () => {
  const h = harness();
  try {
    const crew = sim.createState(20).crew[0];
    Object.assign(crew, { floor: 2, x: 200, state: 'idle', face: 1 });
    h.state.crew = [crew];
    h.draw();
    const hp = crew.hp;
    crew.hp -= 5;
    const before = sim.serialize(h.state);
    h.draw();
    assert.equal(h.renderer.view.gore.length, 4);
    const spark = h.rectangles.find((r) => r.color === '#fff3a0' && r.width === 7);
    assert.ok(spark);
    assert.notEqual(spark.movedX, spark.x * (process.env.DESKTOP_DETAIL ? 4 : 1));
    assert.equal(sim.serialize(h.state), before);
    h.draw();
    assert.equal(h.renderer.view.gore.length, 4, 'paused redraw must not add blood');
    crew.hp = hp;
    h.draw(0.35);
    assert.ok(!h.rectangles.some((r) => r.color === '#fff3a0' && r.width === 7));
    assert.equal(h.renderer.view.gore.length, 4, 'healing must not add blood');
    h.state.crew = [{ ...crew, hp: hp - 20 }];
    h.draw();
    assert.equal(h.renderer.view.gore.length, 4, 'a newly loaded actor must not be treated as hit');
  } finally { h.close(); }
});

test('hit reactions cover visitors, responders, allies, aliens and bosses at every effects quality', () => {
  for (const quality of [0, 1, 2]) {
    const h = harness();
    try {
      h.renderer.setQuality(quality);
      const person = sim.spawnPerson(h.state, 2, 0, 'regular');
      Object.assign(person, { floor: 2, x: 200, state: 'waiting', hp: 100 });
      const responder = { id: 501, kind: 'police', floor: 2, x: 200, hp: 100, phase: 'work', state: 'idle' };
      h.state.responders = [responder];
      const alien = { id: 502, type: 'doodlosaur', floor: 2, x: 200, hp: 100, state: 'active', mode: 'party' };
      h.state.invasion.aliens = [alien];
      const vale = { id: 503, floor: 2, x: 200, face: 1, hp: 200, duckT: 0, rollT: 0, stairsT: 0, rockets: [] };
      h.state.vale = vale;
      const boss = sim.addIncident(h.state, 'slimey', 2, 200, { age: 20, mode: 'roaming', face: 1 });
      const member = { id: 504, rank: 'captain', state: 'active', floor: 2, x: 200, face: 1, hp: 100, maxHp: 100 };
      h.state.invasion.patrol = { phase: 'hunt', t: 20, members: [member] };
      const bastard = sim.addIncident(h.state, 'bastard', 2, 200, {
        hp: 250, face: 1, bastard: { ...config.BASTARD_WAVE.secondMembers[0], wave: 2, index: 0,
          phase: 'floorWait', roamX: 200, stairsT: 0, toilet: null },
      });
      for (const actor of [person, responder, alien, vale, boss, member, bastard]) {
        h.draw(0.35);
        h.renderer.view.gore.length = 0;
        actor.hp -= 1;
        h.draw();
        assert.ok(h.rectangles.some((r) => r.color === '#fff3a0' && r.width === 7), `no flinch for ${actor.type || actor.kind || 'Marcus'}`);
        assert.equal(h.renderer.view.gore.length, quality === 0 ? 0 : quality === 1 ? 2 : 4);
        if (quality > 0) assert.ok(h.renderer.view.gore.every((p) => p.c === (actor === alien || actor === boss ? '#38bb83' : '#d50000')));
      }
    } finally { h.close(); }
  }
});

test('Patrol and enemy firearms retain a visible hand connection in both directions', () => {
  const h = harness();
  try {
    const member = { id: 504, rank: 'captain', state: 'active', floor: 2, x: 200, face: 1, hp: 100, maxHp: 100 };
    h.state.invasion.patrol = { phase: 'hunt', t: 20, members: [member] };
    const bastard = sim.addIncident(h.state, 'bastard', 2, 250, {
      hp: 250, face: 1, bastard: { ...config.BASTARD_WAVE.secondMembers[0], wave: 2, index: 0,
        phase: 'floorWait', roamX: 250, stairsT: 0, toilet: null },
    });
    for (const face of [-1, 1]) for (const recoil of [0, 0.12]) {
      member.face = bastard.face = face;
      member.recoil = recoil;
      h.draw();
      const x = 200 - Math.round(face * (recoil ? 1.5 : 0));
      const reach = recoil ? 2 : 4;
      assert.ok(h.rectangles.some((r) => r.color === '#e8b894' && r.width === 2 &&
        r.x === x + face * reach - 1 && r.y === h.renderer.feetY(2) - 5));
      assert.ok(h.rectangles.some((r) => r.color === '#f1c27d' && r.width === 2 &&
        r.x === 250 + face * 6 - 1 && r.y === h.renderer.feetY(2) - 9));
    }
  } finally { h.close(); }
});
