const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/sim.js');
require('../js/locale.js');
require('../js/render.js');
const { sim, render, config } = globalThis.KOE;

function harness() {
  const rectangles = [];
  const rotations = [];
  function context() {
    let tx = 0, ty = 0, sx = 1, sy = 1, clip = null, path = null;
    const stack = [];
    return new Proxy({
      globalAlpha: 1,
      save() { stack.push({ tx, ty, sx, sy, clip, alpha: this.globalAlpha }); },
      restore() {
        const saved = stack.pop();
        if (saved) { ({ tx, ty, sx, sy, clip } = saved); this.globalAlpha = saved.alpha; }
      },
      translate(x, y) { tx += x * sx; ty += y * sy; },
      scale(x, y) { sx *= x; sy *= y; },
      rotate(angle) { rotations.push(angle); },
      beginPath() { path = null; },
      rect(x, y, width, height) { path = { x: x + tx, y: y + ty, width, height }; },
      clip() { clip = path; },
      fillRect(x, y, width, height) {
        rectangles.push({ x, y, width, height, color: this.fillStyle, movedX: x * sx + tx,
          movedY: y * sy + ty, renderedWidth: width * Math.abs(sx), renderedHeight: height * Math.abs(sy),
          clip, alpha: this.globalAlpha });
      },
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
  }
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => context() }) };
  const renderer = render.create({ width: 800, height: 600, getContext: () => context() });
  const state = sim.createState(20);
  state.invasion = { phase: 'active', t: 20, aliens: [] };
  return {
    renderer, state, rectangles, rotations,
    draw(t = 1, dt = 0) { rectangles.length = 0; rotations.length = 0; renderer.draw(state, t, dt); return rectangles.slice(); },
    close() { globalThis.document = previous; },
  };
}

function alien(overrides = {}) {
  return { id: 1, type: 'doodlosaur', x: 200, floor: 2, face: 1, state: 'active', mode: 'party', ...overrides };
}

test('Marcus ducks without his feet dropping below the floor', () => {
  const h = harness();
  try {
    h.state.vale = { id: 500, floor: 2, x: 200, face: 1, hp: 200, duckT: 0, rollT: 0, stairsT: 0, rockets: [] };
    const floor = h.renderer.feetY(2);
    const pants = () => h.draw().filter((r) => r.color === '#25384d' && r.x >= 190 && r.x <= 210);
    const standing = pants();
    h.state.vale.duckT = 0.3;
    const ducking = pants();
    assert.ok(standing.length && ducking.length);
    assert.ok(ducking.every((r) => r.y + r.height <= floor));
    assert.ok(Math.min(...ducking.map((r) => r.y)) > Math.min(...standing.map((r) => r.y)));
  } finally { h.close(); }
});

test('Bastards display moving, idle and hurt poses and short flying bullets', () => {
  const h = harness();
  try {
    const actor = sim.addIncident(h.state, 'bastard', 2, 200, {
      hp: 250, face: 1, bastard: { ...config.BASTARD_WAVE.secondMembers[0], wave: 2, index: 0,
        phase: 'floorWait', roamX: 200, stairsT: 0, toilet: null },
    });
    const idle = h.draw(1);
    assert.ok(idle.some((rect) => rect.color === '#285fa5'));
    actor.bastard.phase = 'stairsWalk';
    const moving = h.draw(1);
    assert.notDeepEqual(moving, idle);
    actor.face = -1;
    assert.notDeepEqual(h.draw(1), moving);
    actor.hurt = 0.35;
    assert.ok(h.draw(1).some((rect) => rect.color === '#ff6860'));
    actor.beam = { ox: 200, x: 300, floor: 2, t: 0.15, hit: true };
    const first = h.draw(1).find((rect) => rect.color === '#fff1ac');
    actor.beam.t = 0.05;
    const before = sim.serialize(h.state);
    const second = h.draw(1).find((rect) => rect.color === '#fff1ac');
    assert.equal(first.width, 2);
    assert.ok(second.x > first.x);
    assert.equal(sim.serialize(h.state), before);
  } finally { h.close(); }
});

test('shotgun slugs visibly travel toward their stored destination without a shooter', () => {
  const h = harness();
  try {
    h.state.bastardShots = [{ floor: 2, ox: 100, x: 300, target: 1, name: 'Test',
      hit: true, remaining: 0.15 }];
    const first = h.draw().find((rect) => rect.color === '#fff1ac' && rect.width === 3);
    h.state.bastardShots[0].remaining = 0.05;
    const before = sim.serialize(h.state);
    const second = h.draw().find((rect) => rect.color === '#fff1ac' && rect.width === 3);
    assert.equal(first.x, 150);
    assert.equal(second.x, 250);
    assert.equal(sim.serialize(h.state), before);
  } finally { h.close(); }
});

test('Slimey animates idle, directional movement and hit poses; helicopter rotor spins', () => {
  const h = harness();
  try {
    const boss = sim.addIncident(h.state, 'slimey', 2, 200, { age: 20, mode: 'roaming', face: 1 });
    const idle = h.draw(1);
    assert.notDeepEqual(h.draw(4), idle);
    boss.moving = true;
    const moving = h.draw(1);
    assert.notDeepEqual(moving, idle);
    boss.face = -1;
    assert.notDeepEqual(h.draw(1), moving);
    boss.hurt = 0.35;
    assert.ok(h.draw(1).some((rect) => rect.color === '#ff8c73'));
    sim.addIncident(h.state, 'bastard', 29, 340, {
      hp: 200, bastard: { ...config.BASTARD_WAVE.members[0], index: 0, phase: 'rappel', toilet: null },
    });
    h.state.bastardWave = { day: 13, phase: 'rappel', elapsed: 2 };
    const before = sim.serialize(h.state);
    const rotor = h.draw(1).find((rect) => rect.color === '#a5b2bd');
    const nextRotor = h.draw(1.1).find((rect) => rect.color === '#a5b2bd');
    assert.ok(rotor && nextRotor);
    assert.notEqual(rotor.width, nextRotor.width);
    assert.equal(sim.serialize(h.state), before);
  } finally { h.close(); }
});

test('Suckodoodler corpses retain the elephant alien sprite instead of a human body', () => {
  const h = harness();
  try {
    h.state.incidents = [];
    sim.addIncident(h.state, 'corpse', 2, 200, {
      victim: 'Suckodoodler', sceneVictim: true, crewVictim: null, timer: null,
    });
    const shapes = h.draw();
    assert.ok(shapes.some((r) => r.color === '#9eaccb'), 'alien skin must be rendered');
    assert.ok(shapes.some((r) => r.color === '#6b517b'), 'alien sweater must be rendered');
    assert.ok(h.rotations.some((angle) => Math.abs(angle - Math.PI / 2) < 1e-8), 'corpse must be lying down');
  } finally { h.close(); }
});

test('rubbish collector picks up, carries and throws each bag', () => {
  const h = harness();
  try {
    Object.assign(h.state.waste, { phase: 'collecting', bags: 2, progress: 0, queued: 0 });
    const ground = h.renderer.feetY(-2);
    const bags = () => h.draw().filter((r) => r.color === '#263c32' && r.width === 4 && r.height === 5);
    const shaftBags = () => h.draw().filter((r) => r.color === '#24362d' && r.y === ground - 5);
    assert.equal(shaftBags().length, 2);
    h.state.waste.progress = 2.4;
    assert.equal(shaftBags().length, 1);
    const pickup = bags()[0];
    h.state.waste.progress = 4;
    const carrying = bags()[0];
    assert.ok(carrying.x > pickup.x && carrying.y < pickup.y);
    h.state.waste.progress = 6.2;
    const thrown = bags()[0];
    assert.ok(thrown.x > carrying.x && thrown.y < carrying.y);
    h.state.waste.progress = 8.1;
    assert.equal(shaftBags().length, 1);
    h.state.waste.progress = 10.4;
    assert.equal(shaftBags().length, 0);
    assert.equal(bags().length, 1);
  } finally { h.close(); }
});

test('Porkhead has a directional suit sprite and visibly kneels to inspect a mess', () => {
  const h = harness();
  try {
    const pork = sim.addIncident(h.state, 'porkhead', 2, 200, { routine: 'done' });
    const y = h.renderer.feetY(2);
    pork.face = 1;
    const right = h.draw().filter((r) => r.color === '#365875' && r.x >= 195 && r.x <= 205);
    assert.ok(right.length > 0);
    const rightFace = h.draw().filter((r) => r.color === '#111720' && r.x >= 198 && r.x <= 202 && r.y < y - 8);
    pork.face = -1;
    const leftFace = h.draw().filter((r) => r.color === '#111720' && r.x >= 198 && r.x <= 202 && r.y < y - 8);
    assert.notDeepEqual(rightFace, leftFace);
    pork.porkInspect = { id: 1, remaining: 3, vegan: false };
    const crouched = h.draw();
    assert.ok(crouched.some((r) => r.color === '#365875' && r.renderedHeight < r.height));
    pork.porkInspect = undefined;
    pork.blastRagT = 0.3;
    assert.ok(h.draw() && h.rotations.some((angle) => Math.abs(Math.abs(angle) - 1.2) < 1e-8));
  } finally { h.close(); }
});

test('attached Porkhead dynamite and fuse render without mutating state', () => {
  const h = harness();
  try {
    const pork = sim.addIncident(h.state, 'porkhead', 2, 200, { routine: 'done' });
    h.state.invasion.explosives = [{ type: 'dynamite', target: pork.id, x: 180, floor: 2, remaining: 5 }];
    const before = JSON.stringify(h.state);
    assert.ok(h.draw().some((r) => r.color === '#9d343d' && r.x === 191));
    assert.equal(JSON.stringify(h.state), before);
  } finally { h.close(); }
});

test('attached Patrol dynamite renders on its human target without mutating state', () => {
  const h = harness();
  try {
    const person = sim.spawnPerson(h.state, 2, 0, 'regular');
    Object.assign(person, { floor: 2, x: 210, face: 1, state: 'waiting' });
    h.state.invasion.explosives = [{ id: h.state.nextId++, type: 'dynamite',
      target: { kind: 'person', id: person.id }, x: person.x, floor: person.floor,
      remaining: 5, owner: 1, armed: false, sniffT: 0 }];
    const before = JSON.stringify(h.state);
    assert.ok(h.draw().some((r) => r.color === '#9d343d' && r.x === 201));
    assert.equal(JSON.stringify(h.state), before);
  } finally { h.close(); }
});

test('Scoorvols have dark age variants, hats and occasional sport shoes', () => {
  const h = harness();
  try {
    const a = alien({ id: 3, type: 'scoorvol', look: 0, cap: 1 });
    h.state.invasion.aliens = [a];
    let rectangles = h.draw();
    assert.ok(rectangles.some((r) => r.color === '#19191d'));
    assert.ok(rectangles.some((r) => r.color === '#c62828'));
    assert.ok(rectangles.some((r) => r.color === '#e5e8e9'));
    a.look = 2;
    a.id = 4;
    a.cap = 2;
    rectangles = h.draw();
    assert.ok(rectangles.some((r) => r.color === '#414247'));
    assert.ok(rectangles.some((r) => r.color === '#1565c0'));
    assert.ok(!rectangles.some((r) => r.color === '#e5e8e9'));
    a.state = 'ko';
    assert.ok(h.draw().some((r) => r.color === '#414247'));
  } finally { h.close(); }
});

test('blast ragdolls visibly rotate crew, patrol and even fatally hit aliens', () => {
  const h = harness();
  try {
    const a = alien({ type: 'scoorvol', state: 'dead', look: 0, cap: 0, blastRagT: 0.3, ragDir: 1 });
    h.state.invasion.aliens = [a];
    h.state.invasion.patrol = { phase: 'hunt', members: [{ id: 123, rank: 'captain', floor: 2, x: 220,
      state: 'active', hp: 100, stamina: 100, blastRagT: 0.3 }] };
    const crew = h.state.crew[0];
    Object.assign(crew, { state: 'idle', floor: 2, x: 240, blastRagT: 0.3 });
    const rectangles = h.draw();
    assert.ok(rectangles.some((r) => r.color === '#19191d'), 'fatal alien remains visible during the tumble');
    assert.ok(h.rotations.filter((angle) => Math.abs(Math.abs(angle) - 1.2) < 1e-8).length >= 3);
    a.blastRagT = 0;
    assert.ok(!h.draw().some((r) => r.color === '#19191d'), 'fatal alien disappears after the tumble');
  } finally { h.close(); }
});

test('Perveesaurus conversations show the visitor reply and a striking arm', () => {
  const h = harness();
  try {
    const woman = sim.spawnPerson(h.state, 2, 0, 'regular');
    Object.assign(woman, { gender: 'f', state: 'walkOut', floor: 2, x: 220, face: -1 });
    const a = alien({ type: 'perveesaurus', x: 210, mode: 'wander', hostage: { phase: 'travel' },
      pervConversation: { person: woman.id, stage: 'reply', remaining: 1, reply: 'Get lost!', slap: true } });
    h.state.invasion.aliens = [a];
    assert.ok(h.draw().some((r) => r.color === '#a32e32' && r.y < h.renderer.feetY(2) - 25),
      'the visitor response is visible');
    a.pervConversation.stage = 'answer';
    const rectangles = h.draw();
    assert.ok(rectangles.some((r) => r.color === '#f0c9a7' && r.x === woman.x - 8 &&
      r.y === h.renderer.feetY(2) - 11 && r.width === 5), 'the visitor raises her arm for the slap');
  } finally { h.close(); }
});

test('Morgue Patrol renders one pickup, three collectors and tossed body bags', () => {
  const h = harness();
  try {
    h.state.money = 10000;
    sim.addIncident(h.state, 'petcorpse', 2, 200, { animal: 'cat', animalId: null });
    assert.equal(sim.callService(h.state, 'morguepatrol').ok, true);
    const members = h.state.responders.filter((r) => r.kind === 'morguepatrol');
    members.forEach((r, i) => Object.assign(r, { phase: 'travel', floor: 2, x: 180 + i * 20 }));
    let rects = h.draw();
    assert.equal(rects.filter((r) => r.color === '#1b1c24' && r.width === 40).length, 1);
    assert.ok(rects.filter((r) => r.color === '#67677c' && r.y < h.renderer.feetY(2)).length >= 3);
    Object.assign(members[0], { loaded: 1, loadT: 0.35 });
    rects = h.draw();
    assert.ok(rects.some((r) => r.color === '#b4bec6' && r.width === 8 && r.height === 4));
    assert.equal(rects.filter((r) => r.color === '#1b1c24' && r.width === 40).length, 1);
  } finally { h.close(); }
});

test('Suckodoodlers have elephant features, cards and their own rocket', () => {
  const h = harness();
  try {
    h.state.invasion.shipKind = 'macaoRocket';
    h.state.invasion.shipT = 5;
    h.state.invasion.aliens = [alien({ type: 'suckodoodler', look: 0, x: 318,
      canteenSeat: { order: 1, seat: 318, side: 'right' }, cards: { phase: 'cards', seat: 0 } })];
    const before = JSON.stringify(h.state);
    const rectangles = h.draw();
    assert.ok(rectangles.some((r) => r.color === '#9eaccb' && r.width === 14 && r.height === 11));
    assert.ok(rectangles.some((r) => r.color === '#6b517b' && r.width === 6 && r.height === 7));
    assert.ok(rectangles.some((r) => r.color === '#34303b' && r.width === 4));
    assert.ok(rectangles.some((r) => r.color === '#f4ead4' && r.width === 5));
    assert.ok(rectangles.some((r) => r.color === '#ad7fbe'));
    assert.equal(JSON.stringify(h.state), before);
  } finally { h.close(); }
});

test('Suckodoodler walking, card play, held and knockout poses animate without changing state', () => {
  const h = harness();
  try {
    const a = alien({ id: 8, type: 'suckodoodler', look: 1, x: 318,
      canteenSeat: { order: 1, seat: 318, side: 'right' }, cards: { phase: 'canteen', seat: 0 } });
    h.state.invasion.aliens = [a];
    const before = JSON.stringify(h.state);
    const skin = (rects) => rects.filter((r) => ['#caa69b', '#9e796f', '#ead1c1', '#446878', '#77a1a1', '#30364b'].includes(r.color))
      .map((r) => [r.x, r.y, r.width, r.height]);
    assert.notDeepEqual(skin(h.draw(1)), skin(h.draw(1.13)), 'walk and trunk should move');
    a.cards.phase = 'cards';
    const card = (t) => h.draw(t).find((r) => r.color === '#f4ead4' && r.width === 5);
    assert.notEqual(card(1).y, card(1.5).y, 'card hand should move');
    a.cards.phase = 'roof';
    const standing = h.draw().find((r) => r.color === '#caa69b' && r.width === 10);
    a.heldBy = 23;
    const held = h.draw().find((r) => r.color === '#caa69b' && r.width === 10);
    assert.ok(held.movedY < standing.movedY, 'execution lifts the elephant sprite');
    delete a.heldBy;
    a.state = 'ko';
    const ko = h.draw();
    assert.ok(ko.some((r) => r.color === '#ffeb3b'), 'knockout stars remain visible');
    a.state = 'active';
    a.dynamite = { remaining: 5 };
    assert.ok(h.draw().some((r) => r.color === '#9d343d'), 'attached dynamite remains visible');
    delete a.dynamite;
    a.cards.phase = 'canteen';
    assert.equal(JSON.stringify(h.state), before);
  } finally { h.close(); }
});

test('smaller Suckodoodlers mirror profiles while walking and face front when seated or idle', () => {
  const h = harness();
  try {
    const a = alien({ id: 8, type: 'suckodoodler', look: 0, cards: { phase: 'canteen', seat: 0 } });
    h.state.invasion.aliens = [a];
    const eyes = (t = 1) => h.draw(t).filter((r) => r.color === '#e8d9bc');
    const right = eyes();
    assert.equal(right.length, 1);
    assert.equal(right[0].renderedWidth, 1.25);
    a.face = -1;
    const left = eyes();
    assert.equal(left.length, 1);
    assert.ok(left[0].movedX < a.x && right[0].movedX > a.x);
    a.cards.phase = 'cards';
    assert.equal(eyes().length, 2);
    const head = h.draw().find((r) => r.color === '#9eaccb' && r.width === 14);
    assert.equal(head.renderedWidth, 8.75);
    assert.equal(head.renderedHeight, 6.875);
    const feet = h.renderer.feetY(a.floor);
    assert.ok(feet - head.movedY < 20, 'sprite head must fit below the 20-pixel elevator height');
    a.cards.phase = 'pickup';
    assert.equal(eyes().length, 2);
    a.cards.phase = 'canteen';
    a.lift = { phase: 'waiting' };
    assert.equal(eyes().length, 2);
    delete a.lift;
    a.floor = config.CANTEEN.floor;
    a.x = config.CANTEEN.x - 14;
    assert.equal(eyes().length, 2);
  } finally { h.close(); }
});

test('elevator damage accumulates visibly and cemetery digging shakes and throws debris', () => {
  const h = harness();
  try {
    const e = h.state.elevators[0];
    const marks = () => h.draw().filter((r) => ['#70442f', '#25232a', '#18191e'].includes(r.color));
    config.PARTS.forEach((part) => { e.parts[part] = 100; });
    const clean = marks().length;
    e.parts.motor = 50;
    const worn = marks().length;
    config.PARTS.forEach((part) => { e.parts[part] = 10; });
    assert.ok(worn > clean && marks().length > worn);
    config.PARTS.forEach((part) => { e.parts[part] = 100; });
    assert.equal(marks().length, clean);
    Object.assign(e, { falling: true, pos: config.MIN_FLOOR - 1 });
    const before = JSON.stringify(h.state);
    const digging = h.draw(1);
    assert.ok(digging.some((r) => r.color === '#241a19' && r.height >= 8));
    assert.ok(digging.some((r) => r.color === '#b8a28b'));
    assert.notDeepEqual(h.draw(1.05).filter((r) => r.color === '#241a19'),
      digging.filter((r) => r.color === '#241a19'));
    assert.equal(JSON.stringify(h.state), before);
    h.renderer.focusElevator(e);
    const point = h.renderer.worldToScreen(sim.doorX(e.idx), h.renderer.feetY(e.pos) - 8);
    assert.ok(point.y >= 0 && point.y <= h.renderer.canvas.height);
  } finally { h.close(); }
});

test('door damage slides outward with its panel, clips to the frame and is less bold', () => {
  const h = harness();
  try {
    const e = h.state.elevators[0];
    h.state.elevators.forEach((cab) => config.PARTS.forEach((part) => { cab.parts[part] = 100; }));
    e.parts.doors = 20;
    const marks = () => h.draw().filter((r) => r.clip?.height === 15 && ['#70442f', '#25232a', '#18191e'].includes(r.color));
    e.doorT = 0;
    const closed = marks();
    assert.ok(closed.length);
    assert.ok(closed.every((r) => r.alpha === 0.7 && r.width <= 2 && r.height <= 2));
    e.doorT = 0.5;
    const open = marks();
    assert.equal(open.length, closed.length);
    for (let i = 0; i < open.length; i++) {
      const side = open[i].clip.x === closed[i].clip.x ? -1 : 1;
      assert.equal(open[i].movedX - closed[i].movedX, side * 3);
      assert.equal(open[i].clip.width, 4);
    }
    e.doorT = 1;
    assert.equal(marks().length, 0);
  } finally { h.close(); }
});

test('roach dots move on floor walls and elevator doors, and Bug Patrol sprays green fog without changing state', () => {
  const h = harness();
  try {
    const e = h.state.elevators[0];
    sim.addIncident(h.state, 'roaches', 2, 220);
    const target = sim.addIncident(h.state, 'roaches', 0, 100, { elev: e.id });
    h.state.responders.push({ id: 900, kind: 'bugpatrol', inc: target.id, floor: 0, x: 100,
      state: 'idle', phase: 'work', work: 2 });
    const before = JSON.stringify(h.state);
    const a = h.draw(1);
    const b = h.draw(2);
    const bugs = (rects) => rects.filter((r) => ['#362a1f', '#58412a'].includes(r.color));
    assert.ok(bugs(a).some((r) => r.clip));
    const wallDots = bugs(a).filter((r) => !r.clip);
    assert.ok(wallDots.length);
    assert.ok(wallDots.every((r) => r.y >= h.renderer.feetY(2) - config.FLOOR_H + 3 &&
      r.y <= h.renderer.feetY(2) - 5),
    'floor infestation dots should stay on their own wall above the floor');
    assert.notDeepEqual(bugs(a).map((r) => [r.x, r.y]), bugs(b).map((r) => [r.x, r.y]));
    assert.ok(a.some((r) => r.color === '#83c957' && r.alpha === 0.35));
    assert.equal(JSON.stringify(h.state), before);
  } finally { h.close(); }
});

test('tiny rats render on infested floors and in elevators without mutating simulation state', () => {
  const h = harness();
  try {
    const e = h.state.elevators[0];
    const tileNest = sim.addIncident(h.state, 'ratinfestation', 2, 220);
    const cabNest = sim.addIncident(h.state, 'ratinfestation', 0, 100, { elev: e.id });
    sim.addIncident(h.state, 'rat', 2, 220, { nestId: tileNest.id, roamT: 2 });
    sim.addIncident(h.state, 'rat', 0, 100, { nestId: cabNest.id, elev: e.id, roamT: 2 });
    const before = JSON.stringify(h.state);
    const a = h.draw(1);
    const b = h.draw(2);
    const colors = ['#55483e', '#8e7770', '#d6a49b'];
    const rodents = (rects) => rects.filter((r) => colors.includes(r.color));
    assert.ok(rodents(a).some((r) => r.width <= 4 && r.height <= 2));
    assert.ok(rodents(a).some((r) => r.clip), 'elevator rat should be drawn within the cabin');
    assert.notDeepEqual(rodents(a).map((r) => [r.x, r.y]), rodents(b).map((r) => [r.x, r.y]));
    assert.equal(JSON.stringify(h.state), before);
  } finally { h.close(); }
});

test('Doodlosaur shows curiosity, accidents and dynamite without changing simulation state', () => {
  const h = harness();
  try {
    h.state.invasion.aliens = [alien()];
    const normal = h.draw();
    assert.ok(normal.some((r) => r.color === '#17171d'));
    h.state.invasion.aliens[0] = alien({
      x: 318, canteenSeat: { order: 1, seat: 318, side: 'right' },
      curiosity: { kind: 'tree', index: 0, phase: 'sit', t: 1 },
      accidentT: 0.5, accidentKind: 'shock', dynamite: { remaining: 2, owner: 5 },
    });
    const before = JSON.stringify(h.state);
    const seated = h.draw(1.125);
    assert.equal(JSON.stringify(h.state), before);
    assert.ok(seated.some((r) => r.color === '#ffe870'));
    assert.ok(seated.some((r) => r.color === '#fff080'));
    assert.notDeepEqual(seated.filter((r) => r.color === '#17171d'), normal.filter((r) => r.color === '#17171d'));
    h.state.invasion.aliens[0] = alien({ mode: 'singing' });
    assert.ok(h.draw().some((r) => r.color === '#d38ff2'));
    h.state.invasion.aliens[0] = alien({ mode: 'peeing' });
    assert.ok(h.draw().some((r) => r.color === '#e7dc65'));
    h.state.invasion.aliens[0] = alien({ state: 'ko' });
    assert.notDeepEqual(h.draw().filter((r) => r.color === '#17171d'), normal.filter((r) => r.color === '#17171d'));
  } finally { h.close(); }
});

test('bus timing uses wave time with saucer fallback and explosives render', () => {
  const h = harness();
  try {
    Object.assign(h.state.invasion, { shipKind: 'bus', shipT: 4, explosives: [
      { type: 'grenade', floor: 1, x: 180, armed: true, remaining: 2 },
      { type: 'bomb', floor: 1, x: 200, armed: true, remaining: 10 },
      { type: 'mine', floor: 1, x: 220, armed: true, remaining: 10, sniffT: 1 },
    ] });
    const visible = h.draw(1.125);
    assert.ok(visible.some((r) => r.color === '#dfc6a0' && r.y === config.ROOF_H - 27));
    for (const color of ['#526b3e', '#313440', '#63402d', '#9cc66e']) {
      assert.ok(visible.some((r) => r.color === color), color);
    }
    h.state.invasion.shipT = 2;
    assert.ok(h.draw().some((r) => r.color === '#dfc6a0' && r.y === config.ROOF_H - 67));
    h.state.invasion.shipT = 10;
    assert.ok(h.draw().some((r) => r.color === '#dfc6a0' && r.y === config.ROOF_H - 72));
    h.state.invasion.shipT = 13;
    assert.ok(!h.draw().some((r) => r.color === '#dfc6a0'));
    delete h.state.invasion.shipT;
    h.state.invasion.t = 4;
    delete h.state.invasion.shipKind;
    assert.ok(h.draw().some((r) => r.color === '#7a4aa8'));
  } finally { h.close(); }
});

test('tree and bin inspection animate from curiosity timing alone', () => {
  const h = harness();
  try {
    const curious = alien({ mode: 'wander', curiosity: { kind: 'tree', index: 0, phase: 'inspect', t: 0.9 } });
    h.state.invasion.aliens = [curious];
    let rectangles = h.draw();
    assert.ok(!rectangles.some((r) => r.color === '#d38ff2' || r.color === '#e7dc65'));
    curious.curiosity.t = 1;
    const before = JSON.stringify(h.state);
    rectangles = h.draw();
    assert.ok(rectangles.some((r) => r.color === '#d38ff2'));
    assert.ok(rectangles.some((r) => r.color === '#e7dc65'));
    assert.equal(JSON.stringify(h.state), before);
    curious.curiosity.kind = 'bin';
    rectangles = h.draw();
    assert.ok(!rectangles.some((r) => r.color === '#d38ff2'));
    assert.ok(rectangles.some((r) => r.color === '#e7dc65'));
    curious.curiosity.phase = 'travel';
    rectangles = h.draw();
    assert.ok(!rectangles.some((r) => r.color === '#d38ff2' || r.color === '#e7dc65'));
  } finally { h.close(); }
});

test('Curvinox retains its colors and attached dynamite', () => {
  const h = harness();
  try {
    h.state.invasion.aliens = [alien({ type: 'curvinox', look: 0 })];
    const rectangles = h.draw();
    assert.ok(rectangles.some((r) => r.color === '#3a6fd0'));
    assert.ok(!rectangles.some((r) => r.color === '#17171d'));
    h.state.invasion.aliens[0].dynamite = { remaining: 2, owner: 5 };
    assert.ok(h.draw(1.125).some((r) => r.color === '#fff080'));
  } finally { h.close(); }
});

test('alien faces change between idle and mirrored profiles', () => {
  const h = harness();
  try {
    for (const [type, color, width] of [
      ['doodlosaur', '#f2f1e8', 4],
      ['curvinox', '#000', 3],
      ['scoorvol', '#fff', 2],
      ['perveesaurus', '#231d2b', 3],
    ]) {
      const a = alien({ type, look: 0, mode: 'party' });
      h.state.invasion.aliens = [a];
      const fy = h.renderer.feetY(a.floor);
      const features = () => h.draw().filter((r) => r.color === color && r.width === width &&
        r.movedX >= a.x - 7 && r.movedX < a.x + 7 && r.movedY >= fy - 20 && r.movedY < fy);
      const idle = features();
      a.mode = 'wander';
      const right = features();
      a.face = -1;
      const left = features();
      assert.notDeepEqual(right, idle, `${type} idle differs from profile`);
      assert.notDeepEqual(left, right, `${type} faces both directions`);
    }
  } finally { h.close(); }
});

test('Perveesaurus fits below an elevator and aliens lift a foot on stairs', () => {
  const h = harness();
  try {
    const a = alien({ type: 'perveesaurus', mode: 'wander' });
    h.state.invasion.aliens = [a];
    const fy = h.renderer.feetY(a.floor);
    const body = h.draw().filter((r) => ['#baa0cf', '#593d65', '#c2b35e'].includes(r.color) &&
      r.movedX > a.x - 15 && r.movedX < a.x + 15 && r.movedY < fy);
    assert.ok(body.length);
    assert.ok(Math.min(...body.map((r) => r.movedY)) > fy - 20);
    for (const type of ['curvinox', 'scoorvol', 'doodlosaur', 'perveesaurus']) {
      Object.assign(a, { type, look: 0, stairsT: 0 });
      const ground = h.draw(1);
      a.stairsT = 0.5;
      const stairs = h.draw(1);
      // Check several animation frames, since only one step of the gait is raised.
      if (JSON.stringify(ground) === JSON.stringify(stairs)) {
        a.stairsT = 0;
        const nextGround = h.draw(1.2);
        a.stairsT = 0.5;
        assert.notDeepEqual(h.draw(1.2), nextGround, `${type} stair step`);
      }
    }
  } finally { h.close(); }
});

test('Mammoth Marauder and passengers render directional and stair poses', () => {
  const h = harness();
  try {
    const marauder = sim.addIncident(h.state, 'marauder', 4, 200, { targetFloor: 4, targetX: 250 });
    marauder.mode = 'roaming';
    marauder.face = 1;
    const right = h.draw();
    marauder.face = -1;
    assert.notDeepEqual(h.draw(), right);
    marauder.mode = 'stealing';
    assert.notDeepEqual(h.draw(), right);
    h.state.incidents = [];
    for (const kind of ['regular', 'dog', 'chicken', 'reindeer']) {
      h.state.people = [];
      const p = sim.spawnPerson(h.state, 2, 4, kind);
      Object.assign(p, { x: 200, state: 'walkIn', face: 1, stairsT: 0, stairsDir: 1 });
      const ground = h.draw(1);
      p.state = 'stairs';
      const before = JSON.stringify(h.state);
      const stairs = h.draw(1);
      assert.notDeepEqual(stairs, ground, `${kind} stair pose`);
      assert.equal(JSON.stringify(h.state), before);
    }
  } finally { h.close(); }
});

test('waiting passengers cycle through different idle poses without moving their feet', () => {
  const h = harness();
  try {
    h.state.people = [];
    const person = sim.spawnPerson(h.state, 2, 4, 'regular');
    Object.assign(person, { x: 200, state: 'waiting', face: 1 });
    const fy = h.renderer.feetY(person.floor);
    const sprite = (t) => h.draw(t).filter((r) =>
      r.x >= person.x - 6 && r.x < person.x + 7 && r.y >= fy - 16 && r.y < fy);
    const poses = [sprite(0.1), sprite(3.1), sprite(6.1)];
    assert.notDeepEqual(poses[0], poses[1]);
    assert.notDeepEqual(poses[1], poses[2]);
    const feet = (pose) => pose.filter((r) => r.color === '#171c28' && r.y === fy - 1);
    assert.deepEqual(feet(poses[0]), feet(poses[1]));
    assert.deepEqual(feet(poses[1]), feet(poses[2]));
  } finally { h.close(); }
});

test('Star Patrol faces forward at rest and has directional walking and stair poses', () => {
  const h = harness();
  try {
    const member = { id: 1, x: 170, floor: 1, face: 1, rank: 'member',
      hp: 100, maxHp: 100, state: 'active' };
    h.state.invasion.patrol = { phase: 'hunt', t: 1, members: [member] };
    const fy = h.renderer.feetY(member.floor);
    const eyes = () => h.draw().filter((r) => r.color === '#111' && r.width === 1 && r.height === 1 &&
      r.x >= member.x - 4 && r.x <= member.x + 4 && r.y >= fy - 16 && r.y < fy - 7);
    assert.equal(eyes().length, 2);
    member.order = { type: 'move', floor: 2, x: 170 };
    const right = eyes();
    assert.equal(right.length, 1);
    member.face = -1;
    const left = eyes();
    assert.equal(left.length, 1);
    assert.ok(left[0].x < right[0].x);
    const ground = h.draw().filter((r) => r.color === '#171c28' && r.x >= 165 && r.x <= 175 &&
      r.y >= fy - 3 && r.y < fy);
    member.stairsT = 0.5;
    const before = JSON.stringify(h.state);
    const stairs = h.draw().filter((r) => r.color === '#171c28' && r.x >= 165 && r.x <= 175 &&
      r.y >= fy - 3 && r.y < fy);
    assert.notDeepEqual(stairs, ground);
    assert.equal(JSON.stringify(h.state), before);
  } finally { h.close(); }
});

test('Santa and Grinch have mirrored profiles and retain front-facing idle poses', () => {
  const h = harness();
  try {
    for (const [type, color, width, height] of [
      ['santa', '#25262b', 2, 1],
      ['grinch', '#fff080', 3, 2],
    ]) {
      h.state.incidents = [];
      const inc = sim.addIncident(h.state, type, 4, 200);
      Object.assign(inc, { mode: 'roaming', face: 1, antic: null, strikeT: 0 });
      const feature = () => h.draw(0).filter((r) =>
        r.color === color && r.width === width && r.height === height &&
        r.movedX >= inc.x - 12 && r.movedX < inc.x + 12 &&
        r.movedY >= h.renderer.feetY(inc.floor) - 25 && r.movedY < h.renderer.feetY(inc.floor) - 8);
      const before = JSON.stringify(h.state);
      const right = feature();
      assert.equal(right.length, 1, `${type} has one visible eye in profile`);
      assert.equal(JSON.stringify(h.state), before);
      inc.face = -1;
      const left = feature();
      assert.equal(left.length, 1);
      assert.ok(Math.abs((right[0].movedX - inc.x) - (inc.x - left[0].movedX - left[0].renderedWidth)) < 1e-8);
      inc.mode = type === 'santa' ? 'harassing' : 'stealing';
      assert.equal(feature().length, 1, `${type} keeps its profile during interactions`);
      inc.mode = 'down';
      assert.equal(feature().length, 2, `${type} has two visible eyes when front-facing`);
    }
  } finally { h.close(); }
});

test('Perveesaurus has a bare head and an open hanging jaw in both profiles and at rest', () => {
  const h = harness();
  try {
    const a = alien({ type: 'perveesaurus', mode: 'wander' });
    h.state.invasion.aliens = [a];
    const before = JSON.stringify(h.state);
    const standing = h.draw();
    assert.ok(standing.some((r) => r.color === '#baa0cf'));
    const mouth = (rects) => rects.find((r) => r.color === '#321626' &&
      r.movedX >= a.x - 8 && r.movedX < a.x + 8);
    const right = mouth(standing);
    assert.ok(right && right.width === 8 && right.height >= 5);
    assert.ok(standing.some((r) => r.color === '#bf7188'));
    assert.ok(standing.some((r) => r.color === '#8b668f'));
    assert.ok(!standing.some((r) => r.color === '#776583'));
    assert.ok(!standing.some((r) => r.color === '#c2b35e' && r.width === 2 && r.height === 5));
    assert.equal(JSON.stringify(h.state), before);
    a.face = -1;
    const left = mouth(h.draw());
    assert.ok(Math.abs((right.movedX - a.x) - (a.x - left.movedX - left.renderedWidth)) < 1e-8);
    a.mode = 'party';
    assert.equal(mouth(h.draw()).width, 10);
    a.state = 'ko';
    const knockedOut = h.draw();
    assert.notDeepEqual(knockedOut.filter((r) => r.color === '#baa0cf'),
      standing.filter((r) => r.color === '#baa0cf'));
  } finally { h.close(); }
});

test('blast-knocked-out animals keep a visible recovery pose without changing state', () => {
  const h = harness();
  try {
    const dog = { id: 20, kind: 'dog', state: 'walkIn', floor: 2, x: 180, face: 1, mood: 100, patience: 100 };
    h.state.people.push(dog);
    const normal = h.draw();
    dog.blastKoT = 3;
    dog.blastRagT = 0.3;
    const before = JSON.stringify(h.state);
    const knockedOut = h.draw();
    assert.equal(JSON.stringify(h.state), before);
    assert.notDeepEqual(knockedOut, normal);
  } finally { h.close(); }
});

test('a hostage lock hides the captor and shows the toilet countdown until release', () => {
  const h = harness();
  try {
    const toilet = sim.toiletLocations(h.state)[0];
    const captor = alien({ type: 'perveesaurus', mode: 'wander', floor: toilet.floor, x: toilet.x,
      hostage: { phase: 'locked', toiletIndex: 0, hostageIds: [20], remaining: 300, attempted: false } });
    h.state.invasion.aliens = [captor];
    h.state.people.push({ id: 20, kind: 'celebrity', state: 'idle', gender: 'f', floor: toilet.floor,
      x: toilet.x, face: 1, mood: 100, patience: 100 });
    const before = JSON.stringify(h.state);
    const locked = h.draw();
    assert.equal(JSON.stringify(h.state), before);
    assert.ok(!locked.some((r) => r.color === '#baa0cf'));
    assert.ok(!locked.some((r) => r.color === '#a93e9e'));
    assert.ok(locked.some((r) => r.color === '#e3b94f'));
    captor.hostage.remaining = 59;
    const urgent = h.draw();
    assert.notDeepEqual(urgent, locked);
    captor.hostage.phase = 'travel';
    const released = h.draw();
    assert.ok(released.some((r) => r.color === '#baa0cf'));
    assert.ok(released.some((r) => r.color === '#a93e9e'));
    assert.ok(!released.some((r) => r.color === '#e3b94f'));
  } finally { h.close(); }
});

test('patrol covers ears, uses multi-barrel gun and explosion effects expire', () => {
  const h = harness();
  try {
    const member = { id: 1, x: 170, floor: 1, face: 1, rank: 'member', minigun: true };
    h.state.invasion.patrol = { phase: 'hunt', t: 1, members: [member] };
    assert.equal(h.draw().filter((r) => r.color === '#666d72').length, 3);
    member.coverEarsT = 2;
    assert.equal(h.draw().filter((r) => r.color === '#666d72').length, 0);
    h.renderer.addAlienExplosion({ floor: 1, x: 200, dir: 1, big: true });
    assert.equal(h.renderer.view.alienExplosions.length, 1);
    assert.ok(h.renderer.view.gore.some((p) => p.c === '#38bb83'));
    assert.ok(h.draw(1, 0.1).some((r) => r.color === '#f17935'));
    h.draw(2, 3);
    assert.equal(h.renderer.view.alienExplosions.length, 0);
    assert.equal(h.renderer.view.gore.length, 0);
    h.draw(3, 46);
    assert.equal(h.renderer.view.splats.length, 0);
  } finally { h.close(); }
});

test('Patrol damage appears at half HP, worsens at low HP and fallen members stop standing', () => {
  const h = harness();
  try {
    const member = { id: 1, x: 170, floor: 1, face: 1, rank: 'member', minigun: true,
      hp: 51, maxHp: 100, stamina: 100, maxStamina: 100, state: 'active' };
    h.state.invasion.patrol = { phase: 'hunt', t: 1, members: [member] };
    assert.ok(!h.draw().some((r) => r.color === '#a5464e'));
    member.hp = 50;
    const battered = h.draw();
    assert.ok(battered.some((r) => r.color === '#a5464e'));
    assert.ok(!battered.some((r) => r.color === '#713042'));
    member.hp = 20;
    const before = JSON.stringify(h.state);
    assert.ok(h.draw().some((r) => r.color === '#713042'));
    assert.equal(JSON.stringify(h.state), before);
    Object.assign(member, { hp: 0, state: 'dead', draggedBy: 20 });
    const fallen = h.draw();
    assert.ok(!fallen.some((r) => r.color === '#666d72'));
    assert.ok(fallen.some((r) => r.color === '#d7c6a1'));
    assert.notDeepEqual(fallen, battered);
    member.state = 'reviving';
    const hidden = h.draw();
    assert.ok(!hidden.some((r) => r.color === '#666d72' || r.color === '#d7c6a1' || r.color === '#8e283c'));
  } finally { h.close(); }
});

test('space ambulance arrives below B1 and treats hidden patients after the invasion ends', () => {
  const h = harness();
  try {
    const patient = { id: 1, x: config.LITTER_LIFT_X, floor: -1, rank: 'member',
      hp: 0, state: 'dead', maxHp: 100, stamina: 0, maxStamina: 100 };
    Object.assign(h.state.invasion, { phase: 'done', patrol: { phase: 'gone', members: [patient] } });
    h.state.spaceAmbulance = { phase: 'arriving', patientId: 1, queue: [], timer: 0, quote: null, quoteIndex: -1 };
    const approaching = h.draw().find((r) => r.color === '#d6e5ec' && r.width === 54);
    assert.ok(approaching);
    assert.equal(approaching.y, h.renderer.feetY(-2) - 30);
    h.state.spaceAmbulance.timer = config.TUNING.spaceAmbulanceArrival;
    const parked = h.draw().find((r) => r.color === '#d6e5ec' && r.width === 54);
    assert.equal(parked.x, config.LITTER_LIFT_X - 27);
    assert.ok(approaching.x > parked.x);
    Object.assign(h.state.spaceAmbulance, { phase: 'treating', timer: 10, quote: 'udało się', quoteIndex: 2 });
    patient.state = 'reviving';
    const before = JSON.stringify(h.state);
    const treating = h.draw();
    assert.equal(JSON.stringify(h.state), before);
    assert.ok(treating.some((r) => r.color === '#79e9dc'));
    assert.ok(treating.some((r) => r.color === '#fff8dc'));
    assert.ok(!treating.some((r) => r.color === '#8e283c'));
    h.state.invasion = null;
    assert.ok(h.draw().some((r) => r.color === '#d6e5ec' && r.width === 54));
    h.state.spaceAmbulance.phase = 'idle';
    assert.ok(!h.draw().some((r) => r.color === '#d6e5ec' && r.width === 54));
  } finally { h.close(); }
});

test('fatal alien blasts show body parts while blood-stain mess remains after particles fade', () => {
  const h = harness();
  try {
    h.state.incidents.push({ id: 50, type: 'mess', kind: 'blood stain', floor: 2, x: 180, responder: null });
    h.renderer.addAlienExplosion({ floor: 2, x: 180, big: true });
    assert.ok(!h.renderer.view.gore.some((p) => p.part));
    h.renderer.addAlienExplosion({ floor: 2, x: 180, big: true, dismember: true });
    assert.ok(h.renderer.view.gore.some((p) => p.part === 'head'));
    assert.ok(h.renderer.view.gore.some((p) => p.part === 'limb'));
    h.draw(4, 3);
    assert.equal(h.renderer.view.gore.length, 0);
    const after = h.draw(50, 46);
    assert.equal(h.renderer.view.splats.length, 0);
    assert.ok(after.some((r) => r.color === '#b72b41'));
    h.state.incidents.length = 0;
    assert.ok(!h.draw().some((r) => r.color === '#b72b41'));
  } finally { h.close(); }
});

test('broken dispensers and cabin complaints are visible only while active', () => {
  const h = harness();
  try {
    const dispenser = h.state.dispensers[0];
    dispenser.broken = true;
    const lift = h.state.elevators[0];
    h.state.invasion.aliens = [alien({
      lift: { id: lift.id, phase: 'riding' }, cabinSay: 'HELP', cabinSayT: 2,
    })];
    const visible = h.draw(1.25);
    assert.ok(visible.some((r) => r.color === '#ff4b45' && r.x === dispenser.x - 3));
    const cabinX = config.SHAFT_X0 + lift.idx * config.SHAFT_W + 12;
    const cabinY = config.ROOF_H + (config.FLOORS - 1 - lift.pos) * config.FLOOR_H + 2;
    assert.ok(visible.some((r) => r.color === '#fff8dc' && r.x === cabinX - 8 && r.y === cabinY - 11));
    assert.ok(!visible.some((r) => r.color === '#17171d'));
    dispenser.broken = false;
    h.state.invasion.aliens[0].cabinSayT = 0;
    const hidden = h.draw(1.25);
    assert.ok(!hidden.some((r) => r.color === '#ff4b45' && r.x === dispenser.x - 3));
    assert.ok(!hidden.some((r) => r.color === '#fff8dc' && r.x === cabinX - 8 && r.y === cabinY - 11));
  } finally { h.close(); }
});
