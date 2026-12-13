const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const root = path.resolve(__dirname, '..');
const chrome = process.env.CHROME_BIN || '/usr/bin/google-chrome';

function installFixture() {
  const sim = KOE.sim;
  const createState = sim.createState;
  const advance = sim.advance;
  sim.createState = () => {
    const state = createState(31);
    state.day = 2;
    state.money = 100000;
    for (let i = 0; i < 260; i++) advance(state, 0.25, { noPeople: true });
    const manager = state.crew.find((c) => c.role === 'manager');
    Object.assign(manager, { state: 'idle', floor: 0, x: 60, hp: 100, stamina: 100, goal: null, task: null });
    state.upgrades.starPatrol = true;
    const result = sim.callStarPatrol(state, manager.id);
    if (!result.ok) throw new Error(result.msg);
    state.invasion.patrol.phase = 'hunt';
    state.invasion.patrol.members.forEach((m, i) => Object.assign(m, { floor: 3 + i * 8, x: 180 + i * 25 }));
    Object.assign(state.upgrades, { patrolGrenades: true, patrolBomb: true, patrolDynamite: true, patrolPooMine: true });
    state.events = [];
    window.fixture.state = state;
    return state;
  };
  sim.advance = () => {};
  const createRenderer = KOE.render.create;
  KOE.render.create = (canvas) => (window.fixture.renderer = createRenderer(canvas));
  const patrolCommand = sim.patrolCommand;
  sim.patrolCommand = (state, id, command) => {
    window.fixture.commands.push({ id, ...command });
    if (['negotiate', 'doorBomb'].includes(command.type)) return patrolCommand(state, id, command);
    return { ok: true, msg: 'Order accepted' };
  };
  const callService = sim.callService;
  sim.callService = (state, service) => {
    window.fixture.services.push(service);
    return callService(state, service);
  };
  window.AudioContext = class {
    constructor() { this.state = 'running'; this.sampleRate = 8000; this.destination = {}; }
    createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
    createBufferSource() { return { connect() {}, start() { window.fixture.shots++; } }; }
    createGain() { return { gain: {}, connect() {} }; }
  };
}

async function exerciseUi() {
  const { state, renderer, commands, services } = window.fixture;
  const members = state.invasion.patrol.members;
  const cards = () => document.querySelectorAll('.patrol-card');
  const click = (node, detail = 1) => node.dispatchEvent(new MouseEvent('click', { bubbles: true, detail, clientX: 42, clientY: 100 }));
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const openAlien = () => {
    const alien = state.invasion.aliens[0];
    Object.assign(alien, { floor: 8, x: 200, state: 'active' });
    renderer.focusFloor(alien.floor, alien.x);
    const point = renderer.worldToScreen(alien.x, renderer.feetY(alien.floor) - 8);
    const rect = renderer.canvas.getBoundingClientRect();
    renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: rect.left + point.x, clientY: rect.top + point.y }));
    return alien;
  };
  const option = (text) => [...document.querySelectorAll('#context-menu button')].find((button) => button.textContent === text);

  click(cards()[0]);
  click(cards()[0], 2);
  check(document.querySelector('#canvas-hint').textContent.includes('whole Star Patrol'), 'group focus');
  for (const m of members) {
    const p = renderer.worldToScreen(m.x, renderer.feetY(m.floor) - 8);
    check(p.x >= 0 && p.x <= renderer.canvas.clientWidth && p.y >= 0 && p.y <= renderer.canvas.clientHeight, 'member outside group view');
  }
  const head = renderer.worldToScreen(members[0].x, renderer.feetY(members[0].floor) - 12);
  const rect = renderer.canvas.getBoundingClientRect();
  for (let i = 0; i < 2; i++) renderer.canvas.dispatchEvent(new PointerEvent('pointerup', {
    bubbles: true, button: 0, pointerType: 'touch', clientX: rect.left + head.x, clientY: rect.top + head.y,
  }));
  check(!renderer.view.selectedPatrol.includes(members[0].id) && renderer.view.selectedPatrol.length === 2, 'canvas double-tap selection');
  click(cards()[0]);
  const e = state.elevators[2];
  e.pos = 8.5;
  e.riders.push(members[0].id);
  members[0].lift = { id: e.id, phase: 'riding' };
  const heldIcon = cards()[1].querySelector('.crew-icon');
  heldIcon.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7 }));
  heldIcon.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7 }));
  heldIcon.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7 }));
  document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 8 }));
  state.events.push({ roofStrike: true, x: 200 });
  await new Promise((resolve) => setTimeout(resolve, 450));
  check(state.events.length === 0, 'scheduled event was not processed');
  check(heldIcon.isConnected, 'periodic update replaced a pressed icon');
  heldIcon.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7 }));
  click(cards()[1].querySelector('.crew-icon'));
  click(cards()[1].querySelector('.crew-icon'));
  check(renderer.view.cy === renderer.feetY(e.pos) - 8, 'rider focus height');
  check(renderer.view.cx === KOE.sim.doorX(e.idx), 'rider focus shaft');
  check(renderer.view.selectedPatrol.length === 1 && renderer.view.selectedPatrol[0] === members[0].id, 'individual selection');
  await new Promise((resolve) => setTimeout(resolve, 0));
  check(!heldIcon.isConnected, 'deferred crew update was not applied');
  check(cards()[1].textContent.includes('LV 1') && cards()[1].textContent.includes('0/10 XP'), 'level progress');
  Object.assign(members[0], { level: 2, xp: 18 });
  click(cards()[0]);
  check(cards()[1].textContent.includes('LV 2') && cards()[1].textContent.includes('8/15 XP'), 'cumulative XP progress');
  click(cards()[1].querySelector('.crew-icon'));
  check(document.querySelector('#special-forces-upgrade-list').children.length === 5, 'special forces upgrades');
  check(!document.querySelector('#shop-list').textContent.includes('Patrol Minigun'), 'upgrade leaked into general shop');

  const alien = openAlien();
  check(option('Throw grenade · 3s fuse') && option('Drop bomb · 6s fuse') && option('Use dynamite'), 'weapon options');
  option('Throw grenade · 3s fuse').click();
  check(commands.at(-1).type === 'grenade' && commands.at(-1).target === alien.id && commands.at(-1).fuse === 3, 'grenade command');
  openAlien();
  option('Drop bomb · 6s fuse').click();
  check(commands.at(-1).type === 'bomb' && commands.at(-1).fuse === 6, 'bomb command');
  openAlien();
  const fuse = document.querySelector('#context-menu input');
  fuse.value = '121';
  const count = commands.length;
  option('Use dynamite').click();
  check(commands.length === count && !document.querySelector('#context-menu').hidden, 'invalid fuse accepted');
  fuse.value = '120';
  option('Use dynamite').click();
  check(commands.at(-1).type === 'dynamite' && commands.at(-1).fuse === 120, 'dynamite command');
  document.querySelector('#patrol-mine').click();
  check(commands.at(-1).type === 'mine' && !('target' in commands.at(-1)), 'mine command');

  const multiIcon = cards()[1].querySelector('.crew-icon');
  multiIcon.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 10 }));
  multiIcon.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 11 }));
  multiIcon.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 10 }));
  state.events.push({ roofStrike: true, x: 200 });
  await new Promise((resolve) => setTimeout(resolve, 450));
  check(state.events.length === 0 && multiIcon.isConnected, 'second pointer was not protected');
  multiIcon.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 11 }));
  check(!multiIcon.isConnected, 'cancelled pointer did not flush pending update');

  const toilet = KOE.sim.toiletLocations(state)[0];
  const hostageAlien = state.invasion.aliens[0];
  Object.assign(hostageAlien, { type: 'perveesaurus', state: 'active', floor: toilet.floor, x: toilet.x,
    hostage: { phase: 'locked', toiletIndex: 0, hostageIds: [999], remaining: 137, attempted: false } });
  const openWc = () => {
    renderer.focusFloor(toilet.floor, toilet.x);
    const point = renderer.worldToScreen(toilet.x, renderer.feetY(toilet.floor) - 8);
    const rect = renderer.canvas.getBoundingClientRect();
    renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: rect.left + point.x, clientY: rect.top + point.y }));
  };
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const alienRow = [...document.querySelectorAll('#incident-list .incident-card')].find((row) => row.textContent.includes('Perveesaurus'));
  check(alienRow && alienRow.textContent.includes('hostages: 1') && alienRow.textContent.includes('137s'),
    'hostage incident status: ' + (alienRow?.textContent || document.querySelector('#incident-list').textContent) + ' · invasion ' + state.invasion.phase);
  let rescueButton = alienRow.querySelector('[aria-label="Rescue options for locked WC"]');
  check(rescueButton, 'accessible incident rescue control');
  rescueButton.focus();
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  rescueButton = document.activeElement;
  check(rescueButton.dataset.incidentFocus === 'alien-rescue-' + hostageAlien.id, 'rescue button lost keyboard focus');
  rescueButton.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 23 }));
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  check(rescueButton.isConnected, 'pressed rescue button was replaced');
  rescueButton.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 23 }));
  rescueButton.click();
  check(option('Captain: negotiate with alien') && !option('Captain: bomb empty WC'), 'incident rescue options');
  await new Promise((resolve) => setTimeout(resolve, 0));
  openWc();
  check(option('Captain: negotiate with alien') && !option('Captain: bomb empty WC'), 'occupied WC options');
  option('Captain: negotiate with alien').click();
  check(commands.at(-1).type === 'negotiate' && commands.at(-1).id === members[0].id &&
    commands.at(-1).target === hostageAlien.id && members[0].order?.type === 'negotiate', 'negotiation command');
  hostageAlien.hostage.attempted = true;
  openWc();
  check(!option('Captain: negotiate with alien') && option('Negotiation already attempted'), 'repeat negotiation allowed');
  hostageAlien.hostage.hostageIds = [];
  openWc();
  check(option('Captain: bomb empty WC') && !option('Captain: bomb empty WC').disabled, 'empty WC bomb unavailable');
  members[0].cooldowns.bomb = 1;
  openWc();
  check(option('Captain: bomb empty WC').disabled, 'cooling bomb enabled');
  members[0].cooldowns.bomb = 0;
  state.upgrades.patrolBomb = false;
  openWc();
  check(!option('Captain: bomb empty WC'), 'unowned bomb available');
  state.upgrades.patrolBomb = true;
  openWc();
  option('Captain: bomb empty WC').click();
  check(commands.at(-1).type === 'doorBomb' && commands.at(-1).id === members[0].id &&
    members[0].order?.type === 'doorBomb', 'door bomb command');
  hostageAlien.hostage.phase = 'negotiating';
  openWc();
  check(!option('Captain: bomb empty WC') && option('Negotiation in progress'), 'unsafe option during negotiation');
  option('Call police').click();
  check(services.at(-1) === 'police' && !!state.invasion.police, 'standard police dispatch');

  KOE.sim.addIncident(state, 'petcorpse', 5, 200, { animal: 'cat', animalId: null });
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const petRow = [...document.querySelectorAll('#incident-list .incident-card')].find((row) => row.textContent.includes('Deceased animal'));
  const petButton = petRow && [...petRow.querySelectorAll('button')].find((button) => button.textContent === 'PET CORONER');
  check(petButton && !petButton.disabled, 'pet coroner action unavailable');
  petButton.click();
  check(services.at(-1) === 'petCoroner' && state.responders.some((r) => r.kind === 'petCoroner'), 'pet coroner dispatch');

  const before = window.fixture.shots;
  state.events.push({ kind: 'sfx', sfx: 'gunfire' });
  await new Promise((resolve) => setTimeout(resolve, 450));
  check(window.fixture.shots === before + 1, 'gunfire event did not play audio');
  document.querySelector('#gunfire-sound').focus();
  const pauseLabel = document.querySelector('#pause').textContent;
  document.querySelector('#gunfire-sound').dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, code: 'Space', key: ' ' }));
  check(document.querySelector('#pause').textContent === pauseLabel, 'sound keyboard activation also paused the game');
  document.querySelector('#gunfire-sound').click();
  state.events.push({ kind: 'sfx', sfx: 'gunfire' });
  await new Promise((resolve) => setTimeout(resolve, 450));
  check(window.fixture.shots === before + 1, 'muted gunfire played audio');

  state.day = 1;
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const shopRow = (selector, name) => [...document.querySelectorAll(selector + ' .shop-row')]
    .find((row) => row.querySelector('strong').textContent.includes(name));
  check(!shopRow('#shop-list', 'Extra Toilets Tier 1').querySelector('button').disabled, 'tier 1 WC shift gate');
  check(shopRow('#shop-list', 'Extra Toilets Tier 2').querySelector('button').disabled, 'tier 2 WC prerequisite bypassed');
  check(!shopRow('#elevator-upgrade-list', 'Extra Elevator Stop').querySelector('button').disabled, 'elevator stop shift gate');
}

test('Star Patrol UI focuses, groups upgrades and issues weapon orders', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const fixture = `<script>window.fixture={commands:[],services:[],shots:0};(${installFixture})();</script>`;
  const run = `<script>(async () => { try { await (${exerciseUi})(); document.body.dataset.uiTest = 'pass'; } catch (e) { document.body.dataset.uiTest = 'FAIL: ' + e.message; } })();</script>`;
  const page = html.replace('<script src="js/app.js', fixture + '<script src="js/app.js').replace('</body>', run + '</body>');
  const server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://localhost').pathname;
    if (name === '/') { res.setHeader('content-type', 'text/html'); res.end(page); return; }
    const file = path.join(root, name);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.setHeader('content-type', name.endsWith('.js') ? 'text/javascript' : 'text/css');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const profile = path.join(root, '.patrol-ui-chrome-' + process.pid);
  try {
    const { stdout } = await promisify(execFile)(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--user-data-dir=' + profile, '--virtual-time-budget=4000', '--dump-dom', `http://127.0.0.1:${server.address().port}/`], { maxBuffer: 8 * 1024 * 1024 });
    assert.equal(stdout.match(/data-ui-test="([^"]*)"/)?.[1], 'pass');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
