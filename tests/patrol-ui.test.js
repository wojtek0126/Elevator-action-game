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
  window.fixture.createState = createState;
  const advance = sim.advance;
  window.fixture.advance = advance;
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
  const requestFrame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => {
    if (callback.name === 'frame') window.fixture.frame = callback;
    return requestFrame(callback);
  };
  const createRenderer = KOE.render.create;
  KOE.render.create = (canvas) => (window.fixture.renderer = createRenderer(canvas));
  const patrolCommand = sim.patrolCommand;
  window.fixture.patrolCommand = patrolCommand;
  sim.patrolCommand = (state, id, command) => {
    window.fixture.commands.push({ id, ...command });
    if (['negotiate', 'doorBomb', 'autoAttack'].includes(command.type)) return patrolCommand(state, id, command);
    return { ok: true, msg: 'Order accepted' };
  };
  sim.dragPatrolMember = (state, carrierId, memberId) => {
    window.fixture.drags.push({ carrierId, memberId });
    return { ok: true, msg: 'Recovery order accepted.' };
  };
  const callService = sim.callService;
  sim.callService = (state, service, ...args) => {
    window.fixture.services.push(service);
    return callService(state, service, ...args);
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
  const openAlien = (alienState = 'active') => {
    const alien = state.invasion.aliens[0];
    Object.assign(alien, { floor: 8, x: 200, state: alienState });
    delete alien.lift;
    state.invasion.patrol.holdFire = false;
    renderer.focusFloor(alien.floor, alien.x);
    const point = renderer.worldToScreen(alien.x, renderer.feetY(alien.floor) - 8);
    const rect = renderer.canvas.getBoundingClientRect();
    renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: rect.left + point.x, clientY: rect.top + point.y }));
    return alien;
  };
  const option = (text) => [...document.querySelectorAll('#context-menu button')].find((button) => button.textContent === text);

  const search = document.querySelector('#shop-search');
  const searchFor = (value) => {
    search.value = value;
    search.dispatchEvent(new Event('input', { bubbles: true }));
  };
  searchFor('  CANTEEN connection  ');
  check([...document.querySelectorAll('#shop-list .shop-row:not([hidden])')]
    .some((row) => row.textContent.includes('Canteen Connection')), 'building improvement search');
  check(document.querySelector('#special-forces-heading').closest('section').hidden, 'unmatched category hidden');
  KOE.locale.setLanguage('pl');
  searchFor('połączenie stołówki');
  check([...document.querySelectorAll('#shop-list .shop-row:not([hidden])')]
    .some((row) => row.textContent.includes('Canteen Connection')), 'translated search');
  KOE.locale.setLanguage('en');
  searchFor('minigun');
  check([...document.querySelectorAll('#special-forces-upgrade-list .shop-row:not([hidden])')]
    .some((row) => row.textContent.includes('Minigun')), 'patrol upgrade search');
  document.querySelector('#shop-elevator').dispatchEvent(new Event('change', { bubbles: true }));
  check([...document.querySelectorAll('#special-forces-upgrade-list .shop-row:not([hidden])')]
    .some((row) => row.textContent.includes('Minigun')), 'search persists across updates');
  searchFor('no-such-improvement');
  check(!document.querySelector('#shop-search-empty').hidden, 'empty search result');
  searchFor('');
  check(document.querySelector('#shop-search-empty').hidden &&
    !document.querySelector('#special-forces-heading').closest('section').hidden, 'clearing search restores categories');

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
  check(renderer.view.selectedPatrol.length === 1 && renderer.view.selectedPatrol[0] === members[0].id, 'canvas double-tap selects only that member');
  click(cards()[0]);
  click(cards()[2]);
  click(cards()[2], 2);
  check(renderer.view.selectedPatrol.length === 1 && renderer.view.selectedPatrol[0] === members[1].id,
    'roster double-click selects only that member');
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
  check(document.querySelector('#special-forces-upgrade-list').textContent.includes('Patrol Minigun') &&
    document.querySelector('#special-forces-upgrade-list').textContent.includes('Marcus Vale: Grenades'), 'special forces upgrades');
  check(!document.querySelector('#shop-list').textContent.includes('Patrol Minigun'), 'upgrade leaked into general shop');
  click(cards()[1].querySelector('.crew-icon'), 0);
  const training = [...document.querySelectorAll('#special-forces-upgrade-list .shop-row')]
    .find((row) => row.textContent.includes('Self-Preservation'));
  check(training && !training.querySelector('button').disabled, 'selected patrol training unavailable');
  training.querySelector('button').click();
  check(members[0].selfPreservation && !members[1].selfPreservation, 'training must apply only to selected member');
  check([...document.querySelectorAll('#special-forces-upgrade-list .shop-row')]
    .find((row) => row.textContent.includes('Self-Preservation')).querySelector('button').textContent === 'OWNED',
    'trained member should show owned');
  const autoAttack = () => cards()[1].querySelector('[data-act="autoAttack"]');
  check(autoAttack()?.getAttribute('aria-pressed') === 'false', 'auto attack must default off');
  autoAttack().focus();
  autoAttack().click();
  check(members[0].autoAttack && !members[1].autoAttack && !members[2].autoAttack, 'auto attack must be per member');
  check(autoAttack().getAttribute('aria-pressed') === 'true' && autoAttack().textContent === 'STOP AUTO ATTACK',
    'enabled auto attack is not reflected in roster');
  check(document.activeElement === autoAttack(), 'auto attack toggle lost keyboard focus');
  autoAttack().click();
  check(!members[0].autoAttack && autoAttack().getAttribute('aria-pressed') === 'false', 'auto attack did not switch off');

  const santa = KOE.sim.addIncident(state, 'santa', 7, 340);
  Object.assign(members[0], { level: 3, xp: 25 });
  const openNpc = () => {
    renderer.focusFloor(santa.floor, santa.x);
    const point = renderer.worldToScreen(santa.x, renderer.feetY(santa.floor) - 8);
    const rect = renderer.canvas.getBoundingClientRect();
    renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0,
      clientX: rect.left + point.x, clientY: rect.top + point.y }));
  };
  openNpc();
  check(option('Tytus · Knock out NPC') && option('Tytus · Intimidate NPC · 20 stamina') &&
    option('Tytus · Shoot holiday visitor'), 'holiday NPC actions missing');
  option('Tytus · Intimidate NPC · 20 stamina').click();
  check(commands.at(-1).type === 'npcIntimidate' && commands.at(-1).target === santa.id &&
    commands.at(-1).kind === 'incident', 'NPC action targeted the wrong actor');
  KOE.locale.setLanguage('pl');
  openNpc();
  check(option('Tytus · Zastrasz postać · 20 energii'), 'Polish NPC action missing');
  KOE.locale.setLanguage('en');
  state.incidents.splice(state.incidents.indexOf(santa), 1);
  const drunk = KOE.sim.spawnPerson(state, 7, 0, 'drunk');
  Object.assign(drunk, { floor: 7, x: 300, state: 'waiting' });
  const drunkIncident = state.incidents.find((inc) => inc.type === 'drunk' && inc.person === drunk.id);
  Object.assign(drunkIncident, { floor: 7, x: 350 });
  const clickFloor = (x) => {
    renderer.focusFloor(7, x);
    const point = renderer.worldToScreen(x, renderer.feetY(7) - 8);
    const rect = renderer.canvas.getBoundingClientRect();
    renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0,
      clientX: rect.left + point.x, clientY: rect.top + point.y }));
  };
  const pork = KOE.sim.addIncident(state, 'porkhead', 7, 250, { routine: 'done' });
  clickFloor(250);
  check(option('Tytus · Use dynamite'), 'Porkhead dynamite action missing');
  document.querySelector('#context-menu input').value = '12';
  option('Tytus · Use dynamite').click();
  check(commands.at(-1).type === 'dynamite' && commands.at(-1).kind === 'incident' &&
    commands.at(-1).target === pork.id && commands.at(-1).fuse === 12, 'Porkhead dynamite order is incorrect');
  KOE.locale.setLanguage('pl');
  clickFloor(250);
  check(option('Tytus · Użyj dynamitu'), 'Polish Porkhead dynamite action missing');
  KOE.locale.setLanguage('en');
  Object.assign(pork, { knockoutT: 30, knockoutCause: 'patrol' });
  clickFloor(250);
  check(option('Tytus · Use dynamite') && !option('Tytus · Knock out NPC'), 'unconscious Porkhead dynamite action missing');
  const cctvWasEnabled = state.upgrades.cctv;
  state.upgrades.cctv = false;
  const shaftX = KOE.sim.doorX(state.elevators.findIndex((e) => e.service));
  Object.assign(pork, { x: shaftX, floor: 14, porkShaft: { t: 1.75 } });
  state.events = [{ kind: 'alarm', floor: 29, x: shaftX, porkFallFocus: pork.id }];
  window.fixture.frame(performance.now());
  renderer.focusFloor(KOE.sim.porkShaftFloor(1.75), shaftX);
  const expectedPorkY = renderer.view.cy;
  renderer.focusFloor(5, shaftX);
  window.fixture.frame(performance.now() + 16);
  check(renderer.view.cy === expectedPorkY && document.querySelector('#canvas-hint').textContent.includes('Porkhead'),
    'camera did not follow the staff shaft drop without CCTV');
  state.events = [{ kind: 'info', floor: -2, x: shaftX, porkFallLanded: pork.id }];
  window.fixture.frame(performance.now() + 32);
  renderer.focusFloor(-2, shaftX);
  const landingY = renderer.view.cy;
  window.fixture.frame(performance.now() + 48);
  check(renderer.view.cy === landingY, 'camera did not stop at the impact');
  delete pork.porkShaft;
  state.incidents.splice(state.incidents.indexOf(pork), 1);
  const corpse = KOE.sim.addIncident(state, 'corpse', 14, shaftX, {
    victim: 'Porkhead', sceneVictim: true, crewVictim: null, timer: null,
  });
  const coroner = { id: state.nextId++, kind: 'coroner', inc: corpse.id, phase: 'escort',
    state: 'idle', floor: 29, x: shaftX, t: 0, work: 0, goal: null, porkDrop: { stage: 'fall', t: 2.25 } };
  corpse.escortedBy = coroner.id;
  corpse.state = 'escorted';
  state.responders.push(coroner);
  state.events = [{ kind: 'alarm', floor: 29, x: shaftX, porkFallFocus: corpse.id }];
  window.fixture.frame(performance.now() + 64);
  renderer.focusFloor(KOE.sim.porkShaftFloor(2.25), shaftX);
  const expectedCorpseY = renderer.view.cy;
  renderer.focusFloor(5, shaftX);
  window.fixture.frame(performance.now() + 80);
  check(renderer.view.cy === expectedCorpseY, 'camera did not follow the coroner shaft drop');
  state.events = [{ kind: 'info', floor: -2, x: shaftX, porkFallLanded: corpse.id }];
  window.fixture.frame(performance.now() + 96);
  state.responders.splice(state.responders.indexOf(coroner), 1);
  state.incidents.splice(state.incidents.indexOf(corpse), 1);
  state.upgrades.cctv = cctvWasEnabled;
  clickFloor(350);
  check(!option('Tytus · Knock out NPC'), 'stale linked incident offered a phantom target');
  clickFloor(300);
  check(option('Tytus · Knock out NPC'), 'linked visitor action missing');
  option('Tytus · Knock out NPC').click();
  check(commands.at(-1).type === 'npcKnockout' && commands.at(-1).kind === 'person' &&
    commands.at(-1).target === drunk.id, 'linked NPC menu targeted the incident instead of the person');
  state.incidents.splice(state.incidents.indexOf(drunkIncident), 1);
  state.people.splice(state.people.indexOf(drunk), 1);
  Object.assign(members[0], { level: 2, xp: 18 });

  const alien = openAlien();
  check(option('Throw grenade · 3s fuse') && option('Drop bomb · 6s fuse') && option('Use dynamite'), 'weapon options');
  check(option('Knock out alien'), 'alien knockout option missing');
  option('Knock out alien').click();
  check(commands.at(-1).type === 'alienKnockout' && commands.at(-1).target === alien.id, 'alien knockout order');
  openAlien('ko');
  check(option('Finish off KOed alien') && option('Put alien in rubbish bin') &&
    option('Drop alien down service shaft') && option('Drop alien down shaft with bomb'), 'alien disposal options');
  option('Drop alien down shaft with bomb').click();
  check(commands.at(-1).type === 'alienShaftBomb' && commands.at(-1).target === alien.id, 'bomb disposal order');
  KOE.locale.setLanguage('pl');
  openAlien('ko');
  check(option('Włóż kosmitę do kosza') && option('Zrzuć kosmitę do szybu serwisowego'), 'Polish alien disposal options');
  KOE.locale.setLanguage('en');
  openAlien();
  check(!option(members[0].name + ' · CQC execution'), 'CQC unlocked before level 3');
  Object.assign(members[0], { level: 3, xp: 25 });
  openAlien();
  check(option(members[0].name + ' · CQC execution'), 'level 3 CQC option missing');
  option(members[0].name + ' · CQC execution').click();
  check(commands.at(-1).type === 'execution' && commands.at(-1).id === members[0].id &&
    commands.at(-1).target === alien.id, 'CQC order targeted the wrong member or alien');
  Object.assign(members[0], { level: 2, xp: 18 });
  openAlien();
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
  renderer.focusFloor(6, 250);
  const minePoint = renderer.worldToScreen(250, renderer.feetY(6) - 8);
  const mineRect = renderer.canvas.getBoundingClientRect();
  renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0,
    clientX: mineRect.left + minePoint.x, clientY: mineRect.top + minePoint.y }));
  check(commands.at(-1).type === 'mine' && commands.at(-1).floor === 6 &&
    Math.abs(commands.at(-1).x - 250) < 1, 'mine destination command');

  const rightClick = (floor, x) => {
    renderer.focusFloor(floor, x);
    const point = renderer.worldToScreen(x, renderer.feetY(floor) - 8);
    const rect = renderer.canvas.getBoundingClientRect();
    renderer.canvas.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, button: 2, clientX: rect.left + point.x, clientY: rect.top + point.y,
    }));
  };
  const weaponKeys = ['patrolGrenades', 'patrolBomb', 'patrolDynamite', 'patrolPooMine'];
  weaponKeys.forEach((key) => { state.upgrades[key] = false; });
  state.invasion.patrol.holdFire = false;
  delete alien.lift;
  rightClick(alien.floor, alien.x);
  check(commands.at(-1).type === 'shoot' && commands.at(-1).target === alien.id, 'right-click did not attack alien');
  check(document.querySelector('#context-menu').hidden, 'single attack unnecessarily opened menu');
  state.upgrades.patrolGrenades = true;
  Object.assign(members[0], { level: 3, xp: 25 });
  click(cards()[1].querySelector('.crew-icon'));
  const beforeChoice = commands.length;
  rightClick(alien.floor, alien.x);
  check(commands.length === beforeChoice + 1 && commands.at(-1).type === 'shoot' && document.querySelector('#context-menu').hidden,
    'right-click with unlocked weapons did not attack directly');
  alien.state = 'ko';
  rightClick(alien.floor, alien.x);
  check(commands.at(-1).type === 'finish' && commands.at(-1).target === alien.id,
    'right-click on a KOed alien did not order a finish-off');
  alien.state = 'active';
  state.invasion.patrol.holdFire = true;
  const beforeCeasefire = commands.length;
  rightClick(alien.floor, alien.x);
  check(commands.length === beforeCeasefire && document.querySelector('#context-menu').hidden, 'right-click bypassed cease-fire');
  state.invasion.patrol.holdFire = false;
  Object.assign(members[0], { level: 2, xp: 18 });
  weaponKeys.forEach((key) => { state.upgrades[key] = true; });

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
  KOE.sim.addIncident(state, 'petcorpse', 6, 230, { animal: 'cat', animalId: null });
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const morgueButton = [...document.querySelectorAll('#incident-list button')]
    .find((button) => button.textContent === 'MORGUE PATROL');
  check(morgueButton && !morgueButton.disabled, 'Morgue Patrol action unavailable');
  morgueButton.click();
  check(services.at(-1) === 'morguepatrol' &&
    state.responders.filter((r) => r.kind === 'morguepatrol').length === 3, 'Morgue Patrol dispatch');
  check([...document.querySelectorAll('#incident-list button')]
    .filter((button) => button.textContent === 'MORGUE PATROL').every((button) => button.disabled),
  'duplicate Morgue Patrol call enabled');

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
  const manager = state.crew.find((c) => c.role === 'manager');
  click(document.querySelector('[data-crew-focus="crew-' + manager.id + '"]'));
  const otherAlien = state.invasion.aliens[1];
  Object.assign(otherAlien, { state: 'active', floor: 8, x: 200 });
  delete otherAlien.lift;
  const previousCommands = commands.length;
  rightClick(8, 200);
  check(commands.length === previousCommands + members.length &&
    commands.slice(previousCommands).every((command) => command.type === 'shoot' && command.target === otherAlien.id),
    'right-click without a Patrol selection did not use the whole squad');
  const train = (tier) => shopRow('#shop-list', 'Multitasking Tier ' + tier).querySelector('button');
  check(!train(1).disabled && train(2).disabled && train(3).disabled, 'multitasking prerequisites');
  train(1).click();
  check(manager.multitasking === 1 && !train(2).disabled && train(3).disabled, 'tier 1 purchase did not unlock tier 2');
  train(2).click();
  train(3).click();
  check(manager.multitasking === 3 && !document.querySelector('#multitasking-crew').disabled, 'per-worker training');
  if (!manager.multitaskingOn) document.querySelector('#multitasking-crew').click();
  rightClick(5, 210);
  rightClick(6, 210);
  rightClick(7, 210);
  check(manager.goal?.floor === 5 && manager.goalQueue.length === 2, 'right-click goals replaced instead of queuing');
  check(document.querySelector('#crew-detail').textContent.includes('2 queued goals'), 'pending goals not displayed');
  for (let floor = 8; floor <= 13; floor++) rightClick(floor, 290);
  check(manager.goalQueue.length === 8, 'tier 3 did not allow nine goals including the current order');
  rightClick(14, 290);
  check(manager.goalQueue.length === 8, 'right-click exceeded tier 3 capacity');
  document.querySelector('#multitasking-crew').click();
  check(!manager.multitaskingOn && manager.goalQueue.length === 0 && manager.goal?.floor === 5,
    'disabling multitasking interrupted current task or retained queue');
  const janitor = state.crew.find((c) => c.role === 'janitor');
  click(document.querySelector('[data-crew-focus="crew-' + janitor.id + '"]'));
  check(!train(1).disabled && train(2).disabled, 'another worker inherited purchased training');
  train(1).click();
  if (!janitor.multitaskingOn) document.querySelector('#multitasking-crew').click();
  rightClick(4, 290);
  const mess = KOE.sim.addIncident(state, 'mess', 5, 210);
  rightClick(5, 210);
  check(janitor.goal?.floor === 4 && janitor.goalQueue.length === 1,
    'right-click job interrupted the current goal');
  check(janitor.goalQueue[0].intent?.type === 'incident' && janitor.goalQueue[0].intent.id === mess.id,
    'right-click incident queued movement instead of the job');

  const fallen = members[0];
  Object.assign(fallen, { hp: 0, state: 'dead', floor: 9, x: 230, lift: null, draggedBy: null });
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  check(cards()[1].textContent.includes('Fallen: drag to rubbish collection'), 'fallen status missing from roster');
  check(!cards()[1].querySelector('[data-act="burger"]') && !cards()[1].querySelector('[data-act="trick"]'),
    'fallen member retained combat or food controls');
  check(!cards()[1].querySelector('[data-act="autoAttack"]'), 'fallen member retained auto attack control');
  cards()[1].querySelector('[data-act="drag"]').click();
  const recoveryOption = (carrier) => option(carrier.name + ' · Drag ' + fallen.name + ' to rubbish collection');
  check(recoveryOption(manager) && recoveryOption(members[1]) && !recoveryOption(fallen),
    'ordinary staff and surviving Patrol must be offered as carriers, never the corpse');
  recoveryOption(manager).click();
  check(window.fixture.drags.at(-1)?.carrierId === manager.id &&
    window.fixture.drags.at(-1)?.memberId === fallen.id, 'ordinary staff recovery command');
  rightClick(fallen.floor, fallen.x);
  recoveryOption(members[1]).click();
  check(window.fixture.drags.at(-1)?.carrierId === members[1].id, 'Patrol corpse right-click recovery command');
  document.querySelector('#context-menu').hidden = true;
  click(cards()[0]);
  check(!renderer.view.selectedPatrol.includes(fallen.id) && renderer.view.selectedPatrol.length === members.length - 1,
    'whole-squad selection included a corpse');
  const beforeLivingAttack = commands.length;
  weaponKeys.forEach((key) => { state.upgrades[key] = false; });
  state.invasion.patrol.holdFire = false;
  rightClick(otherAlien.floor, otherAlien.x);
  check(commands.length === beforeLivingAttack + members.length - 1 &&
    commands.slice(beforeLivingAttack).every((command) => command.id !== fallen.id), 'dead Patrol member received an attack');
  fallen.state = 'reviving';
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  check(cards()[1].textContent.includes('In space ambulance') && !cards()[1].querySelector('[data-act="drag"]'),
    'reviving patient was offered another pickup');
  state.invasion.patrol.phase = 'gone';
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  check(cards()[1]?.textContent.includes('In space ambulance'), 'recovering member disappeared after squad departure');

  state.invasion = null;
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  click(document.querySelector('[data-crew-focus="crew-' + janitor.id + '"]'));
  const bin = state.bins.find((b) => b.floor === 12);
  Object.assign(bin, { fill: 2, dirty: true });
  janitor.multitaskingOn = true;
  janitor.goalQueue = [];
  rightClick(bin.floor, bin.x);
  check(janitor.goalQueue.length === 1 && janitor.goalQueue[0].intent?.type === 'litter' &&
    janitor.goalQueue[0].intent.action === 'empty', 'right-click did not queue bin emptying ahead of cleaning choices');
  document.querySelector('#multitasking-crew').click();
  Object.assign(janitor, { state: 'idle', floor: bin.floor, x: bin.x, goal: null, task: null, follow: null });
  rightClick(bin.floor, bin.x);
  check(janitor.goal?.intent?.type === 'litter' && janitor.goal.intent.action === 'empty',
    'right-click did not directly order bin emptying');
  window.fixture.advance(state, 4, { noPeople: true, noIncidents: true });
  check(bin.fill === 0 && bin.dirty && janitor.litterLoad === 1, 'right-click job did not collect the bin bag');
  const previousGoal = janitor.goal;
  rightClick(bin.floor, bin.x);
  check(janitor.goal === previousGoal, 'right-click on an empty bin replaced the current assignment');
  check(document.querySelector('.toast').textContent.includes('No selected janitor'), 'empty bin did not report unavailability');
  bin.fill = 2;
  rightClick(bin.floor, bin.x);
  check(janitor.goal === previousGoal, 'a janitor with a full cart accepted another bin');

  const secondJanitor = KOE.sim.hire(state, 'janitor').crew;
  check(secondJanitor, 'could not hire a second janitor');
  Object.assign(janitor, { litterLoad: 0, state: 'idle', floor: bin.floor, x: bin.x,
    goal: { floor: 4, x: 200, intent: null }, multitaskingOn: true,
    goalQueue: [{ floor: 5, x: 200, intent: null }, { floor: 6, x: 200, intent: null }] });
  Object.assign(secondJanitor, { state: 'idle', floor: bin.floor, x: bin.x + 10, goal: null, task: null });
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  document.querySelector('[data-crew-focus="crew-' + secondJanitor.id + '"]').dispatchEvent(
    new MouseEvent('click', { bubbles: true, ctrlKey: true }));
  rightClick(bin.floor, bin.x);
  check(janitor.goalQueue.length === 2 && secondJanitor.goal?.intent?.action === 'empty',
    'full queue prevented another selected janitor from emptying the bin');
  click(document.querySelector('[data-crew-focus="crew-' + janitor.id + '"]'));
  const reservedGoal = janitor.goal;
  rightClick(bin.floor, bin.x);
  check(janitor.goal === reservedGoal && janitor.goalQueue.length === 2 &&
    document.querySelector('.toast').textContent.includes('No selected janitor'), 'reserved bin was accepted');

  click(document.querySelector('[data-crew-focus="crew-' + manager.id + '"]'));
  rightClick(bin.floor, bin.x);
  check(manager.goal?.floor === bin.floor && !manager.goal.intent, 'bin shortcut changed non-janitor movement');

  {
  const toilet = KOE.sim.toiletLocations(state).find((spot) => spot.floor === 17);
  const jam = KOE.sim.addIncident(state, 'toiletjam', toilet.floor, toilet.x);
  const dirty = KOE.sim.addIncident(state, 'mess', toilet.floor, toilet.x,
    { kind: 'dirty toilet', foul: true, dirt: { poo: 60, pee: 0, vomit: 0 } });
  Object.assign(secondJanitor, { state: 'hidden', goal: null, follow: null, task: null });
  Object.assign(janitor, { state: 'idle', floor: toilet.floor, x: toilet.x - 25,
    goal: null, follow: null, task: null, multitaskingOn: false, goalQueue: [] });
  click(document.querySelector('[data-crew-focus="crew-' + janitor.id + '"]'));
  rightClick(toilet.floor, toilet.x);
  check(janitor.goal?.intent?.id === jam.id, 'toilet right-click did not prioritize the jam');
  for (let i = 0; i < 30 && (state.incidents.includes(jam) || state.incidents.includes(dirty)); i++)
    window.fixture.advance(state, 1, { noPeople: true, noIncidents: true });
  check(!state.incidents.includes(jam) && !state.incidents.includes(dirty), 'janitor did not unblock and clean toilet');

  const dirtyOnly = KOE.sim.addIncident(state, 'mess', toilet.floor, toilet.x,
    { kind: 'dirty toilet', foul: true, dirt: { poo: 30, pee: 0, vomit: 0 } });
  Object.assign(janitor, { state: 'idle', floor: 4, x: 200, goal: { floor: 5, x: 200, intent: null },
    follow: null, task: null, multitaskingOn: true, goalQueue: [] });
  rightClick(toilet.floor, toilet.x);
  check(janitor.goalQueue[0]?.intent?.id === dirtyOnly.id, 'dirty toilet was not queued');

  const tech = state.crew.find((c) => c.role === 'technician');
  Object.assign(tech, { state: 'idle', floor: 5, x: 150, goal: null, task: null, follow: null,
    level: 3, xp: KOE.config.TUNING.crewXpThresholds[2], vendingTraining: true });
  click(document.querySelector('[data-crew-focus="crew-' + tech.id + '"]'));
  const lift = state.elevators[0];
  lift.riders = [];
  KOE.sim.breakdown(state, lift, 5);
  const malfunction = state.incidents.find((inc) => inc.type === 'malfunction' && inc.elev === lift.id);
  rightClick(malfunction.floor, malfunction.x);
  check(tech.goal?.intent?.id === malfunction.id, 'right-click did not order elevator repair');
  const dispenser = state.dispensers[0];
  dispenser.broken = true;
  const fault = KOE.sim.addIncident(state, 'dispenserfault', dispenser.floor, dispenser.x,
    { dispenser: state.dispensers.indexOf(dispenser) });
  rightClick(dispenser.floor, dispenser.x);
  check(tech.goal?.intent?.id === fault.id, 'right-click did not order dispenser repair');
  tech.multitasking = 1;
  tech.multitaskingOn = true;
  tech.goalQueue = [];
  const overheat = KOE.sim.addIncident(state, 'overheat', 13, 210);
  rightClick(overheat.floor, overheat.x);
  check(tech.goalQueue[0]?.intent?.id === overheat.id, 'technician repair did not queue');
  const lights = state.incidents.find((inc) => inc.type === 'lightsout') ||
    KOE.sim.addIncident(state, 'lightsout', -1, KOE.config.ENGINE_PANEL.x);
  rightClick(lights.floor, lights.x);
  check(tech.goalQueue[1]?.intent?.id === lights.id, 'right-click did not queue lights repair');
  const p = KOE.sim.spawnPerson(state, 6, 0, 'regular');
  lift.riders = [p.id];
  KOE.sim.breakdown(state, lift, 6);
  const trapped = state.incidents.find((inc) => inc.type === 'trapped' && inc.elev === lift.id);
  const beforeUnsafe = tech.goal;
  rightClick(trapped.floor, trapped.x);
  check(tech.goal === beforeUnsafe && tech.goalQueue.length === 2 &&
    document.querySelector('.toast').textContent.includes('Rescue trapped'),
    'trapped elevator bypassed rescue or replaced technician orders');
  }
  const fallingCab = state.elevators[1];
  fallingCab.pos = 5;
  KOE.sim.startFall(state, fallingCab);
  window.fixture.frame(performance.now());
  check(renderer.view.cy === renderer.feetY(fallingCab.pos) - 8 &&
    document.querySelector('#canvas-hint').textContent.includes('falling elevator'),
    'cable snap did not start camera tracking');
  fallingCab.pos = 1;
  renderer.focusElevator(fallingCab);
  const expectedFallY = renderer.view.cy;
  renderer.view.cy = renderer.feetY(5) - 8;
  window.fixture.frame(performance.now() + 16);
  check(renderer.view.cy === expectedFallY, 'camera did not follow descending elevator');
  const roaches = KOE.sim.addIncident(state, 'roaches', 0, 220);
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const bugCall = document.querySelector('[data-incident-focus="incident-action-' + roaches.id + '"]');
  check(bugCall && !bugCall.disabled && bugCall.textContent.includes('BUG PATROL'), 'infestation did not offer Bug Patrol');
  click(bugCall);
  check(services.at(-1) === 'bugpatrol' && state.responders.some((r) => r.kind === 'bugpatrol'),
    'infestation card did not dispatch Bug Patrol');
  const elevatorRatNest = KOE.sim.addIncident(state, 'ratinfestation', 0, 100, { elev: state.elevators[0].id });
  const elevatorRat = KOE.sim.addIncident(state, 'rat', 0, 108, {
    nestId: elevatorRatNest.id, elev: state.elevators[0].id,
  });
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const elevatorRatCall = document.querySelector('[data-incident-focus="incident-action-' + elevatorRat.id + '"]');
  check(elevatorRatCall && !elevatorRatCall.disabled && elevatorRatCall.textContent.includes('RODENT CONTROL'),
    'elevator rat did not route to Rodent Control');
  const rats = KOE.sim.addIncident(state, 'ratinfestation', 0, 244);
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const ratCall = document.querySelector('[data-incident-focus="incident-action-' + rats.id + '"]');
  check(ratCall && !ratCall.disabled && ratCall.textContent.includes('RODENT CONTROL'),
    'rat infestation did not offer Rodent Control');
  click(ratCall);
  check(services.at(-1) === 'rodentcontrol' && state.responders.some((r) => r.kind === 'rodentcontrol'),
    'rat infestation card did not dispatch Rodent Control');
  state.joyTotal = 100;
  state.shp = 10;
  const converter = () => [...document.querySelectorAll('.shop-row')]
    .find((row) => row.textContent.includes('Joy-to-SHP Converter'))?.querySelector('button');
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  check(converter() && !converter().disabled, 'converter purchase unavailable');
  click(converter());
  check(state.upgrades.joyConverter && converter().textContent === 'USE', 'converter purchase did not expose activation');
  click(converter());
  check(state.joyConversion.remaining === 600 && converter().disabled && converter().textContent.includes('ACTIVE'),
    'converter activation or active countdown missing');
}

async function exercisePatrolNpcExplosives() {
  const { state, renderer, commands } = window.fixture;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const captain = state.invasion.patrol.members[0];
  Object.assign(captain, { floor: 4, x: 200 });
  document.querySelector('.patrol-card').click();
  const openAt = (floor, x) => {
    renderer.focusFloor(floor, x);
    const point = renderer.worldToScreen(x, renderer.feetY(floor) - 8);
    const rect = renderer.canvas.getBoundingClientRect();
    renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0,
      clientX: rect.left + point.x, clientY: rect.top + point.y }));
  };
  const option = (text) => [...document.querySelectorAll('#context-menu button')]
    .find((button) => button.textContent === text);
  const boss = KOE.sim.addIncident(state, 'slimey', 4, 220, { mode: 'inspecting', hp: 300 });
  openAt(boss.floor, boss.x);
  check(option('Tytus · Throw grenade · 3s fuse') && option('Tytus · Drop bomb · 6s fuse') &&
    option('Tytus · Use dynamite'), 'Slimey explosives missing');
  option('Tytus · Drop bomb · 6s fuse').click();
  check(commands.at(-1).type === 'bomb' && commands.at(-1).kind === 'incident' &&
    commands.at(-1).target === boss.id, 'boss bomb command targeted the wrong actor');
  openAt(boss.floor, boss.x);
  document.querySelector('#context-menu input').value = '12';
  option('Tytus · Use dynamite').click();
  check(commands.at(-1).type === 'dynamite' && commands.at(-1).kind === 'incident' &&
    commands.at(-1).target === boss.id && commands.at(-1).fuse === 12,
  'boss dynamite command targeted the wrong actor');

  const civilian = KOE.sim.spawnPerson(state, 4, 0, 'regular');
  Object.assign(civilian, { floor: 4, x: 280, state: 'waiting' });
  openAt(civilian.floor, civilian.x);
  check(option('Tytus · Throw grenade · 3s fuse') && option('Tytus · Drop bomb · 6s fuse') &&
    option('Tytus · Use dynamite'), 'civilian explosives missing');
  option('Tytus · Throw grenade · 3s fuse').click();
  check(commands.at(-1).type === 'grenade' && commands.at(-1).kind === 'person' &&
    commands.at(-1).target === civilian.id, 'civilian grenade command targeted the wrong actor');
}

async function exerciseMobileCommands() {
  const { state, renderer, commands } = window.fixture;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const menu = document.querySelector('#context-menu');
  const canvas = renderer.canvas;
  const janitor = state.crew.find((c) => c.role === 'janitor');
  const technician = state.crew.find((c) => c.role === 'technician');
  const medic = KOE.sim.hire(state, 'medic').crew;
  state.day = 3;
  state.upgrades.cctv = true;
  state.upgrades.securityBooth = true;
  const security = KOE.sim.hire(state, 'security').crew;
  check(medic && security, 'specialist could not be hired');
  state.incidents = [];
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const select = (crew) => document.querySelector('[data-crew-focus="crew-' + crew.id + '"]').click();
  const tap = (floor, x, height = 4) => {
    renderer.focusFloor(floor, x);
    const point = renderer.worldToScreen(x, renderer.feetY(floor) - height);
    const rect = canvas.getBoundingClientRect();
    for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 7, pointerType: 'touch', button: 0,
      clientX: rect.left + point.x, clientY: rect.top + point.y,
    }));
  };
  const doubleTap = (floor, x, height) => {
    tap(floor, x, height);
    check(menu.hidden, 'first tap opened a menu before a double-tap');
    tap(floor, x, height);
  };

  Object.assign(janitor, { state: 'idle', floor: 3, x: 80, goal: null, task: null, follow: null });
  select(janitor);
  doubleTap(6, 250);
  check(janitor.goal?.floor === 6 && !janitor.goal.intent, 'double-tap did not move janitor');
  const mess = KOE.sim.addIncident(state, 'mess', 8, 240, { kind: 'litter' });
  doubleTap(mess.floor, mess.x);
  check(janitor.goal?.intent?.id === mess.id, 'double-tap did not assign litter cleanup');
  const bin = state.bins.find((b) => b.floor === 12);
  bin.fill = 2;
  doubleTap(bin.floor, bin.x);
  check(janitor.goal?.intent?.type === 'litter' && janitor.goal.intent.action === 'empty', 'double-tap did not empty bin');
  bin.fill = 0;
  bin.dirty = true;
  doubleTap(bin.floor, bin.x);
  check(janitor.goal?.intent?.type === 'litter' && janitor.goal.intent.action === 'clean', 'double-tap did not clean bin');
  const otherJanitor = KOE.sim.hire(state, 'janitor').crew;
  otherJanitor.goal = { floor: bin.floor, x: bin.x, intent: { type: 'litter', action: 'empty' } };
  const previousGoal = janitor.goal;
  doubleTap(bin.floor, bin.x);
  check(janitor.goal === previousGoal && document.querySelector('.toast').textContent.includes('No available action'),
    'unavailable cleanup silently replaced the current order');

  select(technician);
  const overheat = KOE.sim.addIncident(state, 'overheat', 13, 210);
  doubleTap(overheat.floor, overheat.x);
  check(technician.goal?.intent?.id === overheat.id, 'double-tap did not assign server repair');

  Object.assign(janitor, { state: 'idle', floor: 7, x: 250, hp: 30, goal: null, task: null, follow: null });
  Object.assign(medic, { state: 'idle', floor: 7, x: 120, goal: null, task: null, follow: null });
  select(medic);
  doubleTap(janitor.floor, janitor.x, 12);
  check(medic.goal?.intent?.type === 'heal' && medic.goal.intent.crew === janitor.id,
    'double-tapping an injured crew head did not order healing');
  Object.assign(janitor, { state: 'down', hp: 0, floor: 9, x: 250 });
  const injury = KOE.sim.addIncident(state, 'injury', janitor.floor, janitor.x,
    { crewVictim: janitor.id, victim: janitor.name, severity: 'serious' });
  doubleTap(janitor.floor, janitor.x);
  check(medic.goal?.intent?.id === injury.id, 'double-tap did not dispatch aid to downed crew');
  const visitorInjury = KOE.sim.addIncident(state, 'injury', 11, 240,
    { victim: 'Visitor', severity: 'light' });
  doubleTap(visitorInjury.floor, visitorInjury.x);
  check(medic.goal?.intent?.id === visitorInjury.id, 'double-tap did not order visitor treatment');

  select(security);
  const intruder = KOE.sim.addIncident(state, 'intruder', 15, 240);
  doubleTap(intruder.floor, intruder.x);
  check(security.goal?.intent?.id === intruder.id, 'double-tap did not order security to handle an intruder');

  select(technician);
  Object.assign(technician, { state: 'idle', floor: 10, x: 200, goal: null, task: null, follow: null, item: null });
  const cabinet = state.fireExtinguishers.find((c) => c.floor === 10);
  cabinet.stock = 1;
  doubleTap(cabinet.floor, cabinet.x);
  check(technician.goal?.intent?.type === 'extinguisher', 'double-tap did not send technician for the extinguisher');
  Object.assign(technician, { goal: null, state: 'idle', item: { type: 'extinguisher', uses: 5 } });
  const fire = KOE.sim.addIncident(state, 'fire', 10, 240);
  doubleTap(fire.floor, fire.x);
  check(technician.goal?.intent?.type === 'use' && technician.goal.intent.inc === fire.id,
    'double-tap did not use the carried extinguisher on the fire');
  state.incidents = state.incidents.filter((inc) => inc !== fire);
  Object.assign(technician, { goal: null, state: 'idle', floor: 7, x: 100, item: { type: 'medkit', uses: 1 } });
  Object.assign(janitor, { state: 'idle', floor: 7, x: 250, hp: 30, goal: null, task: null, follow: null });
  doubleTap(janitor.floor, janitor.x, 12);
  check(technician.goal?.intent?.type === 'use' && technician.goal.intent.crew === janitor.id,
    'double-tapping an injured head did not use the carried medkit');

  const patrol = state.invasion.patrol;
  patrol.phase = 'hunt';
  patrol.holdFire = false;
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  document.querySelectorAll('.patrol-card')[1].click();
  const alien = state.invasion.aliens[0];
  Object.assign(alien, { floor: 10, x: 250, state: 'active' });
  delete alien.lift;
  const before = commands.length;
  doubleTap(alien.floor, alien.x);
  check(commands.length === before + 1 && commands.at(-1).type === 'shoot' && commands.at(-1).target === alien.id,
    'double-tap did not order the selected patrol member to attack');

  select(janitor);
  tap(11, 280);
  check(menu.hidden, 'single tap opened before the double-tap window');
  await new Promise((resolve) => setTimeout(resolve, 400));
  check(!menu.hidden, 'single tap did not open actions');
  menu.hidden = true;
  tap(11, 280);
  canvas.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7, pointerType: 'touch' }));
  await new Promise((resolve) => setTimeout(resolve, 400));
  check(menu.hidden, 'cancelled gesture opened a menu');
  const rect = canvas.getBoundingClientRect();
  for (const [type, x] of [['pointerdown', 80], ['pointermove', 120], ['pointerup', 120]]) {
    canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', button: 0,
      clientX: rect.left + x, clientY: rect.top + 100 }));
  }
  await new Promise((resolve) => setTimeout(resolve, 400));
  check(menu.hidden, 'swipe opened a menu');
  tap(11, 280);
  const pinch = new Event('touchstart', { bubbles: true, cancelable: true });
  Object.defineProperty(pinch, 'touches', { value: [
    { clientX: rect.left + 80, clientY: rect.top + 100 },
    { clientX: rect.left + 120, clientY: rect.top + 100 },
  ] });
  canvas.dispatchEvent(pinch);
  await new Promise((resolve) => setTimeout(resolve, 400));
  check(menu.hidden, 'pinch opened a menu');
}

async function exerciseFireHeroUi() {
  const { state, renderer } = window.fixture;
  const sim = KOE.sim;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const select = (crew) => document.querySelector('[data-crew-focus="crew-' + crew.id + '"]').click();
  const row = (tier) => [...document.querySelectorAll('#shop-list .shop-row')]
    .find((node) => node.querySelector('strong').textContent.endsWith('Fire Hero IQ Zero ' + tier));
  const worker = state.crew.find((c) => c.role === 'manager');
  select(worker);
  check(!row('I').querySelector('button').disabled, 'tier one unavailable for selected staff');
  check(row('II').querySelector('button').disabled, 'tier two did not require tier one');
  row('I').querySelector('button').click();
  check(worker.fireHero === 1, 'training was not individual');
  check(!row('II').querySelector('button').disabled, 'tier two stayed locked after training');
  const fire = sim.addIncident(state, 'fire', 5, 250);
  select(worker);
  check(!document.querySelector('#fight-fire').disabled, 'trained empty-handed staff cannot get foam');
  renderer.focusFloor(fire.floor, fire.x);
  const tap = renderer.worldToScreen(fire.x, renderer.feetY(fire.floor) - 8);
  const rect = renderer.canvas.getBoundingClientRect();
  for (let i = 0; i < 2; i++) {
    for (const type of ['pointerdown', 'pointerup']) {
      renderer.canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 7,
        clientX: rect.left + tap.x, clientY: rect.top + tap.y, pointerType: 'touch' }));
    }
  }
  const action = [...document.querySelectorAll('#context-menu button')]
    .find((node) => node.textContent === 'Fire Hero: tackle selected fire area');
  check(action && !document.querySelector('#context-menu').hidden, 'Android fire tap did not offer Fire Hero');
  action.click();
  check(worker.fireJob?.floor === fire.floor && worker.fireJob.x === fire.x, 'selected fire area was not ordered');
  const other = state.crew.find((c) => c.role === 'janitor');
  select(other);
  check(!row('I').querySelector('button').disabled, 'another staff member incorrectly shares training');
  const member = state.invasion.patrol.members[0];
  document.querySelector('[data-crew-focus="patrol-card-' + member.id + '"]').click();
  check(['I', 'II', 'III', 'IV'].every((tier) => row(tier).querySelector('button').textContent === 'OWNED'),
    'Star Patrol does not show inherent tier four');
  Object.assign(worker, { floor: 5, x: 180, fireRollT: 0.3 });
  Object.assign(member, { floor: 5, x: 200, fireRollT: 0.3, burning: true });
  window.fixture.frame(performance.now());
  KOE.locale.setLanguage('pl');
  check(KOE.locale.t('Fire Hero: tackle selected fire area') !== 'Fire Hero: tackle selected fire area', 'missing Polish fire action');
  check(KOE.locale.t('Burning casualty') !== 'Burning casualty', 'missing Polish casualty label');
}

async function exerciseToiletValveUi() {
  const { state, renderer } = window.fixture;
  const worker = state.crew.find((c) => c.role === 'manager');
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  document.querySelector('[data-crew-focus="crew-' + worker.id + '"]').click();
  const row = (tier) => [...document.querySelectorAll('#shop-list .shop-row')]
    .find((node) => node.querySelector('strong').textContent.endsWith('Toilet Blow Valve ' + tier));
  for (const tier of ['I', 'II']) {
    const upgrade = row(tier), button = upgrade.querySelector('button');
    const requirements = upgrade.querySelector('.shop-requirements');
    check(requirements && requirements.textContent.includes('REQUIRES') &&
      button.textContent === 'LOCKED' && button.disabled &&
      button.getAttribute('aria-describedby') === requirements.id,
      'tier ' + tier + ' requirements are not associated with a short locked button');
    const copy = upgrade.querySelector('.shop-copy').getBoundingClientRect(), action = button.getBoundingClientRect();
    check(upgrade.scrollWidth <= upgrade.clientWidth &&
      (action.left >= copy.right || action.top >= copy.bottom),
      'tier ' + tier + ' requirements overlap or overflow');
  }
  Object.assign(state.upgrades, { canteenConnection: true, pooPotion: true });
  Object.assign(worker, { state: 'idle', floor: -1, x: KOE.config.TOILET_VALVE.x, dumpAPoo: true, goal: null });
  document.querySelector('[data-crew-focus="crew-' + worker.id + '"]').click();
  check(!row('I').querySelector('button').disabled, 'tier I should be available');
  check(row('II').querySelector('button').disabled, 'tier II should require tier I');
  row('I').querySelector('button').click();
  row('II').querySelector('button').click();
  check(worker.toiletValve === 2, 'tier training failed');
  renderer.focusFloor(-1, KOE.config.TOILET_VALVE.x);
  const point = renderer.worldToScreen(KOE.config.TOILET_VALVE.x + 9, renderer.feetY(-1) - 8);
  const rect = renderer.canvas.getBoundingClientRect();
  renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0,
    clientX: rect.left + point.x, clientY: rect.top + point.y }));
  const button = [...document.querySelectorAll('#context-menu button')]
    .find((node) => node.textContent.includes('Toilet Blow: WC 4'));
  check(button && !button.disabled, 'specific WC action missing');
  button.click();
  check(worker.goal?.intent?.type === 'toiletValve' && worker.goal.intent.floor === 4, 'valve order not issued');
  window.fixture.advance(state, 0.1, { noPeople: true, noIncidents: true });
  check(state.toiletValveSequence?.floor === 4, 'valve did not start');
  window.fixture.frame(performance.now());
  check(document.querySelector('#canvas-hint').textContent.includes('shaking a WC'), 'camera focus notification missing');
}

async function exerciseSlimeyControls() {
  const { state, renderer } = window.fixture;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const manager = state.crew.find((c) => c.role === 'manager');
  const selectManager = () => document.querySelector('[data-crew-focus="crew-' + manager.id + '"]').click();
  state.day = 7;
  selectManager();
  check(document.querySelector('#call-marcus-vale').disabled, 'Vale unlocked before his scene');
  state.valeUnlocked = true;
  selectManager();
  const money = state.money;
  document.querySelector('#call-marcus-vale').click();
  check(state.vale?.floor === 0 && state.money === money - 1000, 'Vale call did not charge and arrive at lobby');
  check(document.querySelector('#call-marcus-vale').disabled, 'repeat call was enabled');
  state.slimeyTriggered = true;
  const boss = KOE.sim.addIncident(state, 'slimey', 4, 200, { mode: 'inspecting', hp: 300 });
  const member = state.invasion.patrol.members[0];
  Object.assign(member, { floor: 4, x: 180 });
  state.slimeyGrenades.push({ id: state.nextId++, floor: 4, x: 180, remaining: 3 });
  check(KOE.sim.buyUpgrade(state, 'valeGrenades').ok, 'Vale grenade upgrade unavailable');
  Object.assign(state.vale, { floor: 4, x: 160, phase: 'active' });
  selectManager();
  renderer.focusFloor(4, 200);
  const point = renderer.worldToScreen(boss.x, renderer.feetY(boss.floor) - 8);
  const rect = renderer.canvas.getBoundingClientRect();
  renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0,
    clientX: rect.left + point.x, clientY: rect.top + point.y }));
  const throwButton = [...document.querySelectorAll('#context-menu button')]
    .find((button) => button.textContent === 'Marcus: throw grenade');
  check(throwButton, 'Vale grenade target action missing');
  throwButton.click();
  check(state.valeGrenades.length === 1, 'Vale grenade order was not issued');
  const card = document.querySelector('[data-crew-focus="patrol-card-' + member.id + '"]');
  const returnButton = card.querySelector('[data-act="returnPoo"]');
  check(returnButton, 'no grenade return action within reach');
  renderer.focusFloor(4, 200);
  renderer.draw(state, 0, 0);
  returnButton.click();
  check(state.slimeyDefeated && !state.incidents.includes(boss), 'return button did not deal instant 300 damage');
  check(state.vale.phase === 'leaving', 'Vale did not leave after boss defeat');
  check(!document.querySelector('[data-act="returnPoo"]'), 'expired return action remained visible');
  KOE.locale.setLanguage('pl');
  check(KOE.locale.t('Slimey') === 'Oślizg', 'boss Polish name');
}

async function exerciseValeExplosives() {
  const { state } = window.fixture;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const manager = state.crew.find((c) => c.role === 'manager');
  state.day = 7;
  state.valeUnlocked = true;
  check(KOE.sim.callMarcusVale(state, manager.id).ok, 'Marcus call failed');
  state.slimeyTriggered = true;
  const boss = KOE.sim.addIncident(state, 'slimey', 4, 200, { mode: 'inspecting', hp: 300 });
  Object.assign(state.vale, { floor: 4, x: 200, phase: 'active' });
  const refresh = () => document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  refresh();
  let fuse = document.querySelector('[data-crew-focus="vale-fuse"]');
  check(fuse && document.querySelector('[data-vale-act="bomb"]'), 'explosive controls missing');
  fuse.focus();
  fuse.value = '42';
  fuse.dispatchEvent(new Event('input', { bubbles: true }));
  refresh();
  check(fuse.isConnected && document.activeElement === fuse && fuse.value === '42', 'focused input was replaced');
  fuse.blur();
  refresh();
  fuse = document.querySelector('[data-crew-focus="vale-fuse"]');
  check(fuse.value === '42', 'fuse did not survive refresh');
  document.querySelector('[data-vale-act="dynamite"]').click();
  check(state.vale.weaponOrder?.type === 'dynamite' && state.vale.weaponOrder.id === boss.id &&
    state.vale.weaponOrder.fuse === 42, 'dynamite command was not issued');
  const floor = document.querySelector('[data-crew-focus="vale-mine-floor"]');
  floor.value = '-2';
  floor.dispatchEvent(new Event('input', { bubbles: true }));
  const x = document.querySelector('[data-crew-focus="vale-mine-x"]');
  x.value = '190';
  x.dispatchEvent(new Event('input', { bubbles: true }));
  document.querySelector('[data-vale-act="mine"]').click();
  check(state.vale.weaponOrder?.type === 'mine' && state.vale.weaponOrder.floor === -2 &&
    state.vale.weaponOrder.x === 190, 'mine command was not issued');
  KOE.locale.setLanguage('pl');
  refresh();
  check(document.querySelector('[data-vale-act="bomb"]').textContent.includes('BOMBA'), 'bomb label not translated');
}

async function exerciseValeCardLayout() {
  const { state } = window.fixture;
  const manager = state.crew.find((c) => c.role === 'manager');
  state.day = 7;
  state.valeUnlocked = true;
  if (!KOE.sim.callMarcusVale(state, manager.id).ok) throw new Error('Marcus call failed');
  state.valeXp = KOE.config.TUNING.valeXpThresholds.at(-1);
  Object.assign(state.vale, { floor: 4, x: 200, phase: 'active' });
  KOE.sim.addIncident(state, 'slimey', 4, 200, { mode: 'inspecting', hp: 300 });
  const refresh = () => document.querySelector('[data-crew-focus="crew-' + manager.id + '"]').click();

  for (const language of ['en', 'pl']) {
    KOE.locale.setLanguage(language);
    refresh();
    const source = document.querySelector('[data-crew-focus="vale-weapon"]').closest('.crew-card');
    for (const width of [320, 375, 500, 501, 600, 760, 761, 1280]) {
      const frame = document.createElement('iframe');
      frame.style.width = width + 'px';
      frame.style.height = '1000px';
      frame.srcdoc = '<link rel="stylesheet" href="/style.css"><div class="game"><div class="layout">' +
        '<aside class="sidebar"><section class="panel crew-panel"><div class="crew-list">' +
        source.outerHTML + '</div></section></aside></div></div>';
      document.body.appendChild(frame);
      await new Promise((resolve) => { frame.onload = resolve; });
      const doc = frame.contentDocument;
      const card = doc.querySelector('.crew-card');
      const weapon = card.querySelector('select');
      const action = card.querySelector('[data-vale-act="attack"]');
      const style = frame.contentWindow.getComputedStyle(weapon);
      if (weapon.getBoundingClientRect().height < 32 || style.borderTopStyle !== 'solid' ||
          style.colorScheme !== 'dark' || action.getBoundingClientRect().height < 32) {
        throw new Error('Marcus controls lack readable dark styling at ' + width + 'px');
      }
      weapon.focus();
      if (frame.contentWindow.getComputedStyle(weapon).outlineStyle !== 'solid') {
        throw new Error('Marcus dropdown lacks visible keyboard focus');
      }
      const bounds = card.getBoundingClientRect();
      const panel = doc.querySelector('.panel').getBoundingClientRect();
      if (bounds.left < panel.left || bounds.right > panel.right || panel.left < 0 || panel.right > width) {
        throw new Error('Marcus card outside panel at ' + width + 'px (' + language + ')');
      }
      for (const child of card.querySelectorAll('span, strong, small, progress, select, button, label, input')) {
        const rect = child.getBoundingClientRect();
        if (rect.left < bounds.left - 0.5 || rect.right > bounds.right + 0.5 ||
            rect.top < bounds.top - 0.5 || rect.bottom > bounds.bottom + 0.5 ||
            child.scrollWidth > child.clientWidth + 1) {
          throw new Error('Marcus content overflows at ' + width + 'px (' + language + '): ' +
            child.tagName + ' ' + child.getAttribute('data-crew-focus'));
        }
      }
      const groups = [...card.children].map((node) => node.getBoundingClientRect());
      for (let i = 0; i < groups.length; i++) {
        for (let j = i + 1; j < groups.length; j++) {
          const a = groups[i], b = groups[j];
          if (a.left < b.right - 0.5 && b.left < a.right - 0.5 &&
              a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) {
            throw new Error('Marcus card sections overlap at ' + width + 'px (' + language + ')');
          }
        }
      }
      frame.remove();
    }
  }
}

async function exercisePatrolCardLayout() {
  const { state } = window.fixture;
  const manager = state.crew.find((c) => c.role === 'manager');
  const refresh = () => document.querySelector('[data-crew-focus="crew-' + manager.id + '"]').click();
  for (const language of ['en', 'pl']) {
    KOE.locale.setLanguage(language);
    for (const trained of [false, true]) {
      state.invasion.patrol.members.forEach((member) => { state.doorCombatTraining[member.rank] = trained; });
      refresh();
      const source = document.querySelector('[data-crew-focus="patrol-card-' + state.invasion.patrol.members[0].id + '"]');
      for (const width of [320, 375, 500, 501, 760, 761, 1280]) {
        const frame = document.createElement('iframe');
        frame.style.width = width + 'px';
        frame.style.height = '1000px';
        frame.srcdoc = '<link rel="stylesheet" href="/style.css"><div class="game"><div class="layout">' +
          '<aside class="sidebar"><section class="panel crew-panel"><div class="crew-list">' +
          source.outerHTML + '</div></section></aside></div></div>';
        document.body.appendChild(frame);
        await new Promise((resolve) => { frame.onload = resolve; });
        const card = frame.contentDocument.querySelector('.patrol-card');
        const groupButton = card.querySelector('[data-act="group"]');
        const style = frame.contentWindow.getComputedStyle(groupButton);
        if (groupButton.getBoundingClientRect().height < 32 || style.borderTopStyle !== 'solid') {
          throw new Error('Patrol buttons lack readable styling at ' + width + 'px');
        }
        groupButton.focus();
        if (frame.contentWindow.getComputedStyle(groupButton).outlineStyle !== 'solid') {
          throw new Error('Patrol button lacks visible keyboard focus');
        }
        const bounds = card.getBoundingClientRect();
        const panel = frame.contentDocument.querySelector('.panel').getBoundingClientRect();
        if (bounds.left < panel.left || bounds.right > panel.right || panel.left < 0 || panel.right > width) {
          throw new Error('Patrol card outside panel at ' + width + 'px (' + language + ')');
        }
        for (const child of card.querySelectorAll('span, strong, small, progress, button')) {
          const rect = child.getBoundingClientRect();
          if (rect.left < bounds.left - 0.5 || rect.right > bounds.right + 0.5 ||
              rect.top < bounds.top - 0.5 || rect.bottom > bounds.bottom + 0.5 ||
              child.scrollWidth > child.clientWidth + 1) {
            throw new Error('Patrol content overflows at ' + width + 'px (' + language + '): ' +
              child.tagName + ' ' + child.getAttribute('data-crew-focus'));
          }
        }
        const groups = [...card.children].map((node) => node.getBoundingClientRect());
        for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
          const a = groups[i], b = groups[j];
          if (a.left < b.right - 0.5 && b.left < a.right - 0.5 &&
              a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) {
            throw new Error('Patrol card sections overlap at ' + width + 'px (' + language + ')');
          }
        }
        frame.remove();
      }
    }
  }
}

async function exerciseValeDropdowns() {
  const { state } = window.fixture;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const manager = state.crew.find((c) => c.role === 'manager');
  state.day = 7;
  state.valeUnlocked = true;
  state.valeXp = 25;
  state.upgrades.valeRocket = true;
  check(KOE.sim.callMarcusVale(state, manager.id).ok, 'Marcus call failed');
  Object.assign(state.vale, { floor: 4, x: 200, phase: 'active' });
  KOE.sim.addIncident(state, 'slimey', 4, 210, { mode: 'inspecting', hp: 300 });
  const other = KOE.sim.addIncident(state, 'slimey', 4, 220, { mode: 'inspecting', hp: 300 });
  const refresh = () => document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  refresh();

  for (const [focus, value] of [
    ['vale-weapon', 'rocket'],
    ['vale-attack-target', 'incident:' + other.id],
    ['vale-explosive-target', 'incident:' + other.id],
    ['vale-target', 'incident:' + other.id],
  ]) {
    const select = document.querySelector('[data-crew-focus="' + focus + '"]');
    check(select && [...select.options].some((option) => option.value === value), focus + ' option missing');
    select.focus();
    refresh();
    check(select.isConnected && document.activeElement === select, focus + ' replaced while open');
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    check(select.isConnected && select.value === value, focus + ' did not retain selection');
    if (focus === 'vale-weapon') check(state.vale.weapon === 'rocket', 'weapon selection not applied');
    select.blur();
    refresh();
    check(document.querySelector('[data-crew-focus="' + focus + '"]').value === value,
      focus + ' selection lost after refresh');
  }
  document.querySelector('[data-vale-act="attack"]').click();
  check(state.vale.attackOrder?.id === other.id, 'attack used wrong target');
  document.querySelector('[data-vale-act="bomb"]').click();
  check(state.vale.weaponOrder?.id === other.id, 'bomb used wrong target');
  document.querySelector('[data-vale-act="kungfuriior"]').click();
  check(other.valeKnockoutT > 0, 'Kungfuriior used wrong target');
}

async function exerciseActorSwitching() {
  const { state, renderer, commands } = window.fixture;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const manager = state.crew.find((c) => c.role === 'manager');
  const member = state.invasion.patrol.members[0];
  state.day = 7;
  state.valeUnlocked = true;
  state.upgrades.elevatorService = true;
  state.upgrades.managerOverride1 = true;
  check(KOE.sim.callMarcusVale(state, manager.id).ok, 'Marcus call failed');
  Object.assign(state.vale, { floor: 6, x: 250 });
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const card = () => document.querySelector('[data-crew-focus="vale-card"]');
  const staff = () => document.querySelector('[data-crew-focus="crew-' + manager.id + '"]');
  const patrol = () => document.querySelector('[data-crew-focus="patrol-card-' + member.id + '"]');
  const clickVale = () => card().dispatchEvent(new MouseEvent('click', {
    bubbles: true, detail: 1, clientX: 35, clientY: 100,
  }));
  staff().click();
  const elevatorService = () => [...document.querySelectorAll('.building-elevator-controls button')]
    .find((button) => button.textContent === 'CALL ELEVATOR SERVICE');
  check(!elevatorService().disabled, 'selected manager service is unavailable');
  document.querySelector('[data-crew-focus="vale-weapon"]').click();
  check(!renderer.view.selectedVale && renderer.view.selected === manager.id,
    'using a Marcus control unexpectedly changed the selection');
  const weapon = document.querySelector('[data-crew-focus="vale-weapon"]');
  weapon.focus();
  patrol().click();
  check(renderer.view.selectedPatrol.includes(member.id) && !renderer.view.selectedVale &&
    patrol().classList.contains('selected'), 'Patrol selection remained stuck after a Marcus dropdown');
  check(elevatorService().disabled, 'Patrol selection retained the manager elevator service');
  clickVale();
  check(renderer.view.selectedVale && !renderer.view.selectedPatrol.length && renderer.view.selected === null &&
    card().classList.contains('selected') && !staff().classList.contains('selected'),
  'Marcus did not replace the previous selection');
  check(document.querySelector('#sit-crew').disabled, 'previous staff controls stayed active');
  check(elevatorService().disabled && !document.querySelector('[aria-label^="Request manager priority"]'),
    'Marcus selection retained manager elevator controls');
  let moves = 0;
  const moveCrewTo = KOE.sim.moveCrewTo;
  KOE.sim.moveCrewTo = (...args) => { moves++; return moveCrewTo(...args); };
  renderer.canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
  check(moves === 0, 'Marcus selection issued an order to previously selected staff');
  KOE.sim.moveCrewTo = moveCrewTo;
  renderer.focusFloor(10, 200);
  clickVale();
  const focused = { x: renderer.view.cx, y: renderer.view.cy };
  renderer.focusFloor(state.vale.floor, state.vale.x);
  check(focused.x === renderer.view.cx && focused.y === renderer.view.cy, 'double-click did not focus Marcus');
  staff().click();
  check(!renderer.view.selectedVale && renderer.view.selected === manager.id && staff().classList.contains('selected'),
    'staff selection did not clear Marcus');
  check(!elevatorService().disabled, 'manager elevator service did not return after switching staff');
  renderer.focusFloor(10, 200);
  card().dispatchEvent(new PointerEvent('click', {
    bubbles: true, detail: 1, pointerType: 'touch', clientX: 35, clientY: 100,
  }));
  const tapped = { x: renderer.view.cx, y: renderer.view.cy };
  renderer.focusFloor(state.vale.floor, state.vale.x);
  check(tapped.x === renderer.view.cx && tapped.y === renderer.view.cy, 'tap did not focus Marcus');
  staff().click();
  const valePoint = renderer.worldToScreen(state.vale.x, renderer.feetY(state.vale.floor) - 12);
  const valeRect = renderer.canvas.getBoundingClientRect();
  renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0,
    clientX: valeRect.left + valePoint.x, clientY: valeRect.top + valePoint.y }));
  check(renderer.view.selectedVale && card().classList.contains('selected'), 'tower click did not select Marcus');
  renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0,
    clientX: valeRect.left + valePoint.x, clientY: valeRect.top + valePoint.y }));
  check(!renderer.view.selectedVale, 'second tower click did not deselect Marcus');
  renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0,
    clientX: valeRect.left + valePoint.x, clientY: valeRect.top + valePoint.y }));
  const at = (x) => {
    const p = renderer.worldToScreen(x, renderer.feetY(6) - 8);
    const r = renderer.canvas.getBoundingClientRect();
    return { clientX: r.left + p.x, clientY: r.top + p.y };
  };
  renderer.canvas.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true, cancelable: true, button: 2, ...at(180),
  }));
  check(state.vale.moveOrder?.floor === 6 && Math.abs(state.vale.moveOrder.x - 180) < 1,
    'right click did not move Marcus');
  const enemy = KOE.sim.addIncident(state, 'robber', 6, 330);
  for (const type of ['pointerup', 'pointerup', 'dblclick']) {
    const EventType = type === 'dblclick' ? MouseEvent : PointerEvent;
    renderer.canvas.dispatchEvent(new EventType(type, { bubbles: true, button: 0, ...at(enemy.x) }));
  }
  check(state.vale.attackOrder?.id === enemy.id && renderer.view.selectedVale,
    'double click did not attack the hostile human');
  const alien = state.invasion.aliens[0];
  Object.assign(alien, { floor: 6, x: 360, state: 'active', mode: 'wander', hostage: null,
    heldBy: null, fallen: false });
  delete alien.lift;
  for (let i = 0; i < 2; i++) {
    const tap = new PointerEvent('pointerup', { bubbles: true, button: 0, pointerType: 'touch', ...at(alien.x) });
    Object.defineProperty(tap, 'timeStamp', { value: 1000 + i * 100 });
    renderer.canvas.dispatchEvent(tap);
  }
  check(state.vale.attackOrder?.id === alien.id, 'double tap did not attack the alien');
  for (let i = 0; i < 2; i++) {
    const tap = new PointerEvent('pointerup', { bubbles: true, button: 0, pointerType: 'touch', ...at(120) });
    Object.defineProperty(tap, 'timeStamp', { value: 2000 + i * 100 });
    renderer.canvas.dispatchEvent(tap);
  }
  check(state.vale.moveOrder?.floor === 6 && Math.abs(state.vale.moveOrder.x - 120) < 1 &&
    !state.vale.attackOrder, 'double tap did not move Marcus');
  patrol().click();
  document.querySelector('[data-crew-focus="patrol-mine-' + member.id + '"]').click();
  staff().click();
  const point = renderer.worldToScreen(200, renderer.feetY(6) - 8);
  const rect = renderer.canvas.getBoundingClientRect();
  const before = commands.length;
  renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0,
    clientX: rect.left + point.x, clientY: rect.top + point.y }));
  check(commands.length === before, 'switching staff did not cancel Patrol mine placement');
  check(KOE.sim.buyDoorCombat(state, member.id).ok, 'Door Combat training failed');
  patrol().click();
  document.querySelector('[data-crew-focus="door-cover-' + member.id + '"]').click();
  let coverOrders = 0;
  const orderDoorCover = KOE.sim.orderDoorCover;
  KOE.sim.orderDoorCover = (...args) => { coverOrders++; return orderDoorCover(...args); };
  staff().click();
  renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0,
    clientX: rect.left + point.x, clientY: rect.top + point.y }));
  check(coverOrders === 0, 'switching staff did not cancel door placement');
  KOE.sim.orderDoorCover = orderDoorCover;
  card().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
  check(renderer.view.selectedVale && card().classList.contains('selected'), 'keyboard could not select Marcus');
  const pointerClick = async (node, pointerType) => {
    node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 31, pointerType, button: 0 }));
    node.focus();
    node.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 31, pointerType, button: 0 }));
    node.dispatchEvent(new PointerEvent('click', { bubbles: true, pointerId: 31, pointerType, detail: 1 }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  };
  await pointerClick(staff(), 'mouse');
  check(!renderer.view.selectedVale && staff().classList.contains('selected'), 'pointer click did not select staff');
  await pointerClick(card(), 'touch');
  check(renderer.view.selectedVale && card().classList.contains('selected'), 'pointer tap did not select Marcus');
  state.vale = null;
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  check(!renderer.view.selectedVale && renderer.view.selected === manager.id, 'departed Marcus left selection stuck');
}

async function exerciseSlimeyGroup() {
  const { state, renderer, advance } = window.fixture;
  state.day = 35;
  state.slimeyLastDay = 28;
  state.minutes = KOE.config.TUNING.shiftMinutes / 2;
  state.holidayRollDay = state.porkArrivalDay = 35;
  advance(state, 0.05, { noPeople: true });
  window.fixture.frame(performance.now() + 1000);
  const cards = [...document.querySelectorAll('#incident-list .incident-card')]
    .map((card) => card.textContent).filter((text) => text.includes('Slimey'));
  const bosses = cards.filter((text) => text.includes('HP:'));
  const slimeyGhosts = cards.filter((text) => text.includes('Ghost tier 4'));
  if (bosses.length !== 3 || slimeyGhosts.length !== 3 ||
      bosses.filter((text) => text.includes('Blue') && text.includes('/1225')).length !== 2 ||
      bosses.filter((text) => text.includes('Yellow') && text.includes('/1070')).length !== 1) {
    throw new Error('Final encounter cards do not show each boss color and maximum HP: ' + cards.join(' | '));
  }
  renderer.draw(state, 0, 0);
}

async function exerciseEndlessBoss() {
  const { state, renderer, advance, frame } = window.fixture;
  const resumed = window.fixture.createState(531);
  resumed.day = 36;
  resumed.minutes = KOE.config.TUNING.shiftMinutes - 0.01;
  advance(resumed, 0.05, { noPeople: true, noIncidents: true });
  if (!KOE.sim.continueToEndlessNight(resumed).ok) throw new Error('Continuation failed');
  resumed.minutes = 1140;
  resumed.money = 100000;
  Object.assign(state, resumed);
  advance(state, 0.01, { noPeople: true });
  const boss = state.incidents.find((inc) => inc.type === 'imperator');
  if (!boss) throw new Error('Imperator did not appear');
  state.valeUnlocked = true;
  const manager = state.crew.find((c) => c.role === 'manager');
  if (!KOE.sim.callMarcusVale(state, manager.id).ok) throw new Error('Marcus call failed');
  Object.assign(state.vale, { floor: boss.floor, x: boss.x - 20 });
  frame(performance.now() + 1000);
  const card = () => [...document.querySelectorAll('#incident-list .incident-card')]
    .find((node) => node.textContent.includes(boss.type === 'imperator' ? 'Ghost Imperator' : 'Suczygonov'));
  if (!card()?.textContent.includes('HP: 1500/1500')) throw new Error('Imperator health missing');
  const target = document.querySelector('[data-crew-focus="vale-attack-target"]');
  if (![...target.options].some((option) => option.value === 'incident:' + boss.id)) {
    throw new Error('Imperator missing from Marcus targets');
  }
  state.endlessNight.plasma.push({ id: state.nextId++, floor: boss.floor,
    x: boss.x - 20, fromX: boss.x, remaining: 2.8 });
  renderer.focusFloor(boss.floor, boss.x);
  renderer.draw(state, 0, 0);
  boss.hp = 1;
  state.valeShots.push({ floor: boss.floor, x: boss.x, ox: state.vale.x,
    remaining: 0.01, target: boss.id, hit: true, yOff: 7 });
  advance(state, 0.05, { noPeople: true, noIncidents: true });
  frame(performance.now() + 2000);
  if (!card()?.textContent.includes('HP: 6666/6666')) throw new Error('Werewolf health missing');
  renderer.draw(state, 0, 0);
  KOE.locale.setLanguage('pl');
  frame(performance.now() + 3000);
  if (![...document.querySelectorAll('#incident-list .incident-card')]
    .some((node) => node.textContent.includes('Suczygonow'))) throw new Error('Werewolf localization missing');
  KOE.locale.setLanguage('en');
  Object.assign(boss.werewolf, { phase: 'sit', remaining: 6 });
  state.endlessNight.venom.push({ id: state.nextId++, floor: boss.floor, x: boss.x - 20,
    fromX: boss.x, target: state.vale.id, remaining: 0.2, hit: false });
  frame(performance.now() + 4000);
  if (!card()?.textContent.includes('Sitting · venom')) throw new Error('Sitting venom status missing');
  renderer.draw(state, 0, 0);
  Object.assign(boss.werewolf, { phase: 'leap', remaining: 0.3,
    leap: { fromX: boss.x, toX: boss.x - 20 } });
  renderer.draw(state, 0, 0);
  Object.assign(boss.werewolf, { phase: 'walk', remaining: 8, leap: null });
  const shaft = KOE.sim.doorX(KOE.config.ELEVATORS.findIndex((e) => e.service));
  KOE.sim.addIncident(state, 'corpse', KOE.config.MIN_FLOOR, shaft, {
    victim: 'Porkhead', crewVictim: null, sceneVictim: true, timer: null,
    shaftDropper: manager.id, dumpDone: true, peeDone: true,
  });
  Object.assign(boss, { floor: KOE.config.MIN_FLOOR, x: shaft, stairsT: 0 });
  advance(state, 0.01, { noPeople: true, noIncidents: true });
  frame(performance.now() + 5000);
  if (!card()?.textContent.includes('Eating corpse') || !card().textContent.includes('120s')) {
    throw new Error('Eating timer missing from werewolf card');
  }
  renderer.focusFloor(boss.floor, boss.x);
  renderer.draw(state, 0, 0);
  if (!KOE.sim.buyUpgrade(state, 'roadworks').ok) throw new Error('Roadworks purchase failed');
  document.querySelector('[data-crew-focus="crew-' + manager.id + '"]').click();
  frame(performance.now() + 6000);
  const roadworks = document.querySelector('[data-upgrade="roadworks"] button');
  if (!roadworks || roadworks.disabled || !roadworks.textContent.includes('CALL ROADWORKS')) {
    throw new Error('Manager cannot call Roadworks from its improvement');
  }
  roadworks.click();
  if (!state.roadworks) throw new Error('Roadworks was not called');
  renderer.draw(state, 0, 0);
  delete state.roadworks;
  state.incidents = state.incidents.filter((inc) => inc.id !== boss.id);
  Object.assign(state.endlessNight, { phase: 'aftermath', bossStage: 'defeated', plasma: [], venom: [] });
  KOE.sim.step(state, 0, { noPeople: true, noIncidents: true });
  if (state.endlessNight.phase !== 'celebrating') throw new Error('Celebration did not begin');
  const crewCount = state.crew.length;
  document.querySelector('#hire').click();
  if (state.crew.length !== crewCount) throw new Error('Gameplay controls changed the frozen tower');
  renderer.focusFloor(0);
  renderer.draw(state, 0, 0);
  KOE.sim.step(state, 12, { noPeople: true, noIncidents: true });
  renderer.draw(state, 0, 0);
  KOE.sim.step(state, 108, { noPeople: true, noIncidents: true });
  frame(performance.now() + 7000);
  if (!state.won || !document.querySelector('#end-card').textContent.includes('CREDITS')) {
    throw new Error('Finale credits did not appear');
  }
  KOE.locale.setLanguage('pl');
  frame(performance.now() + 8000);
  if (!document.querySelector('#end-card').textContent.includes('TWÓRCY')) {
    throw new Error('Finale credits were not localized');
  }
}

async function exerciseEndlessContinuation() {
  const { state, frame } = window.fixture;
  const sim = KOE.sim;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  check(!document.querySelector('#continue-endless'), 'continuation offered before victory');
  state.day = KOE.config.TUNING.lastDay;
  state.minutes = KOE.config.TUNING.shiftMinutes - 0.01;
  sim.step(state, 0.05, { noPeople: true, noIncidents: true });
  check(state.won, 'final shift did not win');
  frame(performance.now() + 1000);
  check(document.querySelector('#continue-endless')?.disabled, 'backup was not required');
  document.querySelector('#backup-victory').focus();
  frame(performance.now() + 1500);
  check(document.activeElement.id === 'backup-victory', 'victory refresh lost keyboard focus');
  KOE.locale.setLanguage('pl');
  check(KOE.locale.t('CONTINUE TO ENDLESS NIGHT').includes('WIECZNĄ NOC'),
    'continuation controls are not localized');
  KOE.locale.setLanguage('en');

  const originalCreateURL = URL.createObjectURL;
  const originalClick = HTMLAnchorElement.prototype.click;
  const originalContinue = sim.continueToEndlessNight;
  let downloaded, filename, continued;
  URL.createObjectURL = (blob) => { downloaded = blob; return 'blob:completed-campaign'; };
  HTMLAnchorElement.prototype.click = function () { filename = this.download; };
  sim.continueToEndlessNight = (copy) => { continued = copy; return originalContinue(copy); };
  URL.createObjectURL = () => { throw new Error('test download failure'); };
  document.querySelector('#backup-victory').click();
  check(document.querySelector('#continue-endless').disabled && state.won, 'failed download allowed continuation');
  URL.createObjectURL = (blob) => { downloaded = blob; return 'blob:completed-campaign'; };
  document.querySelector('#backup-victory').click();
  check(!document.querySelector('#continue-endless').disabled && filename.startsWith('king-of-elevators-shift-36-'),
    'completed save download did not enable continuation');
  const backup = await downloaded.text();
  check(JSON.parse(backup).won && JSON.parse(backup).day === 36, 'backup is not a completed campaign');
  state.money++;
  document.querySelector('#continue-endless').click();
  check(document.querySelector('#continue-endless').disabled, 'changed campaign accepted a stale backup');
  document.querySelector('#backup-victory').click();
  const currentBackup = await downloaded.text();
  window.confirm = () => false;
  document.querySelector('#continue-endless').click();
  check(state.won && !continued, 'cancelled confirmation advanced the game');
  window.confirm = () => true;
  document.querySelector('#continue-endless').click();
  check(continued && continued !== state && continued.day === 37 && !continued.won &&
    continued.endlessNight.phase === 'approach', 'continuation did not create shift 37');
  check(state.won && sim.serialize(state) === currentBackup, 'original completed campaign changed');
  check(document.querySelector('#day').textContent.includes('ENDLESS NIGHT'), 'shift 37 label missing');
  continued.minutes = 1139.9;
  window.fixture.advance(continued, 0.05, { noPeople: true, noIncidents: true });
  check(continued.minutes === 1140 && continued.endlessNight.phase === 'night', 'night did not reach 01:00');
  check(sim.deserialize(sim.serialize(continued)).endlessNight.phase === 'night', 'shift 37 did not survive saving');

  const legacy = JSON.parse(currentBackup);
  delete legacy.casualties;
  delete legacy.ghostCredits;
  delete legacy.ghostMilestones;
  delete legacy.ghostEncounterDay;
  const files = new DataTransfer();
  files.items.add(new File([JSON.stringify(legacy)], 'old-win.json', { type: 'application/json' }));
  const input = document.querySelector('#load-file');
  input.files = files.files;
  input.dispatchEvent(new Event('change'));
  await new Promise((resolve) => setTimeout(resolve, 100));
  check(document.querySelector('#continue-endless')?.disabled, 'old won save did not offer safe continuation');
  document.querySelector('#backup-victory').click();
  document.querySelector('#continue-endless').click();
  check(continued.day === 37 && continued.endlessNight.phase === 'approach', 'old won save did not continue');
  URL.createObjectURL = originalCreateURL;
  HTMLAnchorElement.prototype.click = originalClick;
  sim.continueToEndlessNight = originalContinue;
}

async function exerciseBastardGrenade() {
  const { state, renderer, frame } = window.fixture;
  state.day = 13;
  state.minutes = KOE.config.BASTARD_WAVE.arrivalMinute;
  state.slimeyLastDay = 7;
  state.valeUnlocked = true;
  KOE.sim.step(state, 0, { noPeople: true });
  const bastard = state.incidents.find((inc) => inc.type === 'bastard');
  if (!bastard) throw new Error('Bastard encounter did not spawn');
  const manager = state.crew.find((c) => c.role === 'manager');
  if (!KOE.sim.callMarcusVale(state, manager.id).ok || !KOE.sim.buyUpgrade(state, 'valeGrenades').ok) {
    throw new Error('Marcus grenade setup failed');
  }
  Object.assign(bastard, { floor: 22, x: 200 });
  Object.assign(state.vale, { floor: 22, x: 160, phase: 'active' });
  frame(performance.now() + 1000);
  document.querySelector('[data-crew-focus="crew-' + manager.id + '"]').click();
  renderer.focusFloor(22, 200);
  const point = renderer.worldToScreen(bastard.x, renderer.feetY(22) - 8);
  const rect = renderer.canvas.getBoundingClientRect();
  renderer.canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0,
    clientX: rect.left + point.x, clientY: rect.top + point.y }));
  const button = [...document.querySelectorAll('#context-menu button')]
    .find((item) => item.textContent === 'Marcus: throw grenade');
  if (!button) throw new Error('Marcus grenade action missing for Bastard');
  button.click();
  if (state.valeGrenades.length !== 1) throw new Error('Marcus grenade order was not issued');
}

async function exerciseSagaGhosts() {
  const { state, renderer, frame } = window.fixture;
  state.minutes = 18 * 60;
  const ghost = KOE.sim.addIncident(state, 'ghost', 4, 200, { identity: 'ditrichVoss' });
  renderer.focusFloor(4, 200);
  renderer.draw(state, 0, 0);
  frame(performance.now() + 1000);
  const list = document.querySelector('#incident-list');
  if (!list.textContent.includes('Ditrich Voss ghost') ||
      !list.textContent.includes('Toxic vomit, rats and toilet haunting')) throw new Error('Ditrich ghost card missing');
  KOE.locale.setLanguage('pl');
  frame(performance.now() + 2000);
  if (!list.textContent.includes('Duch Ditricha Vossa') ||
      !list.textContent.includes('Toksyczne wymioty')) throw new Error('Polish Ditrich ghost card missing');
  if (ghost.tier !== 4) throw new Error('Ditrich ghost tier missing');
}

async function exerciseSlimeyPurge() {
  const { state, frame } = window.fixture;
  const boss = KOE.sim.addIncident(state, 'slimey', 4, 200);
  const bastardGhost = KOE.sim.addIncident(state, 'ghost', 4, 220, {
    identity: 'bastard2', slimeyGooGhost: true, slimeyBossId: null,
  });
  frame(performance.now() + 1000);
  const row = [...document.querySelectorAll('#shop-list .shop-row')]
    .find((item) => item.textContent.includes('Bon voyage to Scoorvoala'));
  if (!row || !row.querySelector('button').textContent.includes('1,000')) throw new Error('Fixed-price improvement missing');
  row.querySelector('button').click();
  const purge = document.querySelector('[data-incident-focus="purge-slimey-ghost-' + boss.ghostId + '"]');
  if (!purge || !purge.textContent.includes('750')) throw new Error('Slimey ghost purge button missing');
  if (document.querySelector('[data-incident-focus="purge-slimey-ghost-' + bastardGhost.id + '"]')) {
    throw new Error('Bastard ghost must not have a Slimey purge button');
  }
  const money = state.money;
  purge.click();
  if (state.money !== money - 750 || state.incidents.some((inc) => inc.id === boss.ghostId)) {
    throw new Error('Slimey ghost purge did not charge and remove the selected ghost');
  }
}

async function exerciseRaperozaurus() {
  const { state, renderer, createState, frame } = window.fixture;
  const encounter = createState(68);
  encounter.day = 3;
  encounter.shp = 3000;
  encounter.holidayRollDay = 3;
  KOE.sim.step(encounter, 0, { noPeople: true });
  Object.assign(state, encounter);
  const alien = state.invasion.aliens.find((a) => a.type === 'raperozaurus');
  if (!alien) throw new Error('Raperozaurus did not arrive');
  Object.assign(alien, { mode: 'wander', dropT: 0, floor: 2, x: 200 });
  renderer.focusFloor(2, 200);
  renderer.draw(state, 0, 0);
  frame(performance.now() + 100);
  if (!document.querySelector('#incident-list').textContent.includes('Raperozaurus')) throw new Error('English name missing');
  KOE.locale.setLanguage('pl');
  frame(performance.now() + 200);
  if (!document.querySelector('#incident-list').textContent.includes('Raperozaur')) throw new Error('Polish name missing');
  KOE.sim.addIncident(state, 'mess', 2, 180, { kind: 'graffiti', tag: 'HWDP' });
  renderer.draw(state, 0, 0);
}

async function exercisePanelDisclosures() {
  const { state, frame } = window.fixture;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 50));
  for (const id of ['achievement-count', 'staff-count']) {
    const badge = document.getElementById(id);
    const originalText = badge.textContent;
    badge.textContent = '123 / 456';
    const range = document.createRange();
    range.selectNodeContents(badge);
    const text = range.getBoundingClientRect();
    const box = badge.getBoundingClientRect();
    check(text.left - box.left >= 4.5 && box.right - text.right >= 4.5, id + ' text touches badge edges');
    badge.textContent = originalText;
  }
  const sections = ['staff-section', 'crew-section', 'dispensers-section', 'achievements-section', 'incidents-section', 'events-section'];
  for (const id of sections) {
    const section = document.getElementById(id);
    const button = section.querySelector('[data-panel-toggle]');
    const target = document.getElementById(button.getAttribute('aria-controls'));
    const style = getComputedStyle(button);
    check(style.borderTopWidth === '0px' && style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
      button.getBoundingClientRect().width === 32, id + ' chevron should be unboxed with its hit target intact');
    check(button.getAttribute('aria-expanded') === 'true' && !target.hidden, id + ' initially closed');
    button.click();
    check(button.getAttribute('aria-expanded') === 'false' && target.hidden, id + ' did not collapse');
    frame(performance.now());
    check(target.hidden, id + ' reopened during UI update');
    button.click();
    check(button.getAttribute('aria-expanded') === 'true' && !target.hidden, id + ' did not expand');
  }
  for (const id of ['fleet-section', 'shop-section']) {
    const panel = document.getElementById(id);
    const before = panel.open;
    panel.querySelector(':scope > summary').click();
    check(panel.open !== before, id + ' did not toggle');
    panel.open = true;
  }
  const shop = document.querySelector('#elevator-shop-heading').closest('details');
  shop.querySelector('summary').click();
  check(!shop.open, 'elevator shop did not collapse');
  const search = document.querySelector('#shop-search');
  search.value = shop.querySelector('.shop-row .shop-copy strong').textContent;
  search.dispatchEvent(new Event('input', { bubbles: true }));
  check(shop.open, 'search did not reveal matches in the elevator shop');
  search.value = '';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  const incidents = document.querySelector('#incidents-section');
  incidents.querySelector('#toggle-incidents').click();
  const jump = document.querySelector('#mobile-section');
  jump.value = 'incidents-section';
  jump.dispatchEvent(new Event('change'));
  check(!document.querySelector('#incident-content').hidden, 'jump did not open collapsed incident panel');
  const dispenserPanel = document.querySelector('#dispensers-section');
  const dispenserToggle = dispenserPanel.querySelector('[data-panel-toggle]');
  dispenserToggle.click();
  jump.value = 'dispensers-section';
  jump.dispatchEvent(new Event('change'));
  check(!document.querySelector('#dispensers-content').hidden, 'jump did not open dispensers');
  check(dispenserPanel.contains(document.querySelector('#restock-all')) &&
    dispenserPanel.contains(document.querySelector('#call-vending')) &&
    !document.querySelector('#crew-section').contains(dispenserPanel), 'dispenser controls are not separate from crew');
  if (innerWidth > 760) {
    const achievement = document.querySelector('#achievements-section').getBoundingClientRect();
    const log = document.querySelector('#events-section').getBoundingClientRect();
    check(Math.abs(log.top - achievement.bottom - 14) < 2, 'desktop log is not directly under achievements');
  }
  state.incidents = [];
  state.invasion.aliens.forEach((a) => { a.state = 'departed'; });
  for (let i = 0; i < 7; i++) KOE.sim.addIncident(state, 'mess', 0, 100 + i * 18, { kind: 'test mess' });
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  await nextFrame();
  const list = document.querySelector('#incident-list');
  check(list.querySelectorAll('.incident-card').length === 7, 'expected seven incident cards');
  check(!list.classList.contains('incident-scroll'), 'seven cards should not scroll');
  state.invasion.aliens[0].state = 'active';
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  await nextFrame();
  if (innerWidth > 760) {
    const cards = list.querySelectorAll('.incident-card');
    const seventh = cards[6].getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    check(list.classList.contains('incident-scroll') && list.scrollHeight > list.clientHeight,
      'eight desktop cards should scroll: ' + cards.length + ' cards, ' + list.className + ', ' +
      list.clientHeight + '/' + list.scrollHeight + ', max ' + list.style.maxHeight);
    check(Math.abs(bounds.bottom - seventh.bottom - parseFloat(getComputedStyle(list).paddingBottom)) < 2,
      'desktop list does not fit exactly seven cards');
    list.scrollTop = list.scrollHeight;
    const scroll = list.scrollTop;
    document.querySelector('#difficulty').dispatchEvent(new Event('change'));
    await nextFrame();
    check(Math.abs(list.scrollTop - scroll) < 2, 'UI update reset incident scroll');
    state.invasion.aliens[0].state = 'departed';
    document.querySelector('#difficulty').dispatchEvent(new Event('change'));
    await nextFrame();
    check(list.querySelectorAll('.incident-card').length === 7 &&
      !list.classList.contains('incident-scroll') && !list.style.maxHeight, 'scrolling remained after removal');
    const roster = document.querySelector('#staff-section');
    const rosterToggle = roster.querySelector('[data-panel-toggle]');
    rosterToggle.click();
    document.documentElement.requestFullscreen = undefined;
    document.querySelector('#tower-fullscreen').click();
    await nextFrame();
    const hudStaff = document.querySelector('[data-hud-section="staff-section"]');
    hudStaff.click();
    check(document.querySelector('#hud-content').contains(roster) && !document.querySelector('#staff-content').hidden,
      'fullscreen staff drawer did not open');
    document.querySelector('#hud-close').click();
    check(document.querySelector('#staff-content').hidden && rosterToggle.getAttribute('aria-expanded') === 'false',
      'closing drawer did not restore collapsed state');
    dispenserToggle.click();
    document.querySelector('[data-hud-section="dispensers-section"]').click();
    check(document.querySelector('#hud-content').contains(dispenserPanel) &&
      !document.querySelector('#dispensers-content').hidden, 'fullscreen dispensers drawer did not open');
    document.querySelector('#hud-close').click();
    check(document.querySelector('#dispensers-content').hidden &&
      dispenserToggle.getAttribute('aria-expanded') === 'false', 'dispenser drawer did not restore collapsed state');
    document.querySelector('#tower-fullscreen').click();
  } else {
    check(!list.classList.contains('incident-scroll') && !list.style.maxHeight, 'mobile list was constrained');
  }
}

async function runUiTest(exercise, dataset, windowSize = '1280,900') {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const fixture = `<script>window.fixture={commands:[],drags:[],services:[],shots:0};(${installFixture})();</script>`;
  const run = `<script>(async () => { try { await (${exercise})(); document.body.dataset.${dataset} = 'pass'; } catch (e) { document.body.dataset.${dataset} = 'FAIL: ' + e.message; } })();</script>`;
  const page = html.replace('<script src="js/app.js', fixture + '<script src="js/app.js').replace('</body>', run + '</body>');
  const server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://localhost').pathname;
    if (name === '/') { res.setHeader('content-type', 'text/html'); res.end(page); return; }
    const file = path.join(root, name);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.setHeader('content-type', name.endsWith('.js') ? 'text/javascript' : name.endsWith('.png') ? 'image/png' : 'text/css');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const profile = path.join(root, '.patrol-ui-chrome-' + process.pid + '-' + dataset);
  try {
    const { stdout } = await promisify(execFile)(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--window-size=' + windowSize, '--user-data-dir=' + profile, '--virtual-time-budget=6000', '--dump-dom', `http://127.0.0.1:${server.address().port}/`], { maxBuffer: 8 * 1024 * 1024, timeout: 25000 });
    const attribute = dataset.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
    assert.equal(stdout.match(new RegExp('data-' + attribute + '="([^"]*)"'))?.[1], 'pass');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

async function exerciseDoorCombat() {
  const { state, renderer, commands } = window.fixture;
  const sim = KOE.sim;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const refresh = () => document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const card = (id) => document.querySelector('[data-crew-focus="patrol-card-' + id + '"]');
  const action = (node, name) => node.querySelector('[data-door-act="' + name + '"]');
  const [first, second] = state.invasion.patrol.members;
  Object.assign(first, { floor: 4, x: 54 });
  Object.assign(second, { floor: 4, x: 200 });
  refresh();
  card(second.id).click();
  const money = state.money;
  action(card(first.id), 'buy').click();
  check(state.money === money - 1000 && state.doorCombatTraining.captain, 'individual purchase failed');
  action(card(first.id), 'cover').click();
  check(first.coverOrder?.x === 54 && !second.coverOrder, 'automatic cover went to the wrong selected actor');
  check(commands.length === 0, 'cover fell through to a selected Patrol command');
  window.fixture.advance(state, 0.02, { noPeople: true, noIncidents: true });
  refresh();
  check(first.doorCover?.x === 54, 'member did not enter the doorway');
  action(card(first.id), 'out').click();
  check(!first.doorCover, 'leave-cover button failed');

  state.valeUnlocked = true;
  check(sim.callMarcusVale(state, state.crew[0].id).ok, 'Marcus call failed');
  const marcus = state.vale;
  Object.assign(marcus, { floor: 4, x: 300 });
  refresh();
  action(document.querySelector('.vale-card'), 'buy').click();
  action(document.querySelector('.vale-card'), 'cover').click();
  check(marcus.coverOrder?.x === 300 && !second.coverOrder, 'Marcus cover used stale Patrol selection');
  window.fixture.advance(state, 0.02, { noPeople: true, noIncidents: true });
  refresh();
  check(marcus.doorCover?.x === 300, 'Marcus did not enter cover');
  const panel = document.querySelector('.vale-card');
  check(panel.scrollWidth <= panel.clientWidth + 1, 'Door Combat controls overflow the Marcus card');
  action(panel, 'out').click();
  check(!marcus.doorCover, 'Marcus could not leave cover');
}

async function exercisePatrolMinePlacement() {
  const { state, renderer, commands } = window.fixture;
  const sim = KOE.sim;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const refresh = () => document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const card = (member) => document.querySelector('[data-crew-focus="patrol-card-' + member.id + '"]');
  const placeButton = (member) => card(member).querySelector('[data-act="placeMine"]');
  const clickTower = (x, button = 0, pointerType = 'mouse') => {
    const point = renderer.worldToScreen(x, renderer.feetY(4) - 8);
    const rect = renderer.canvas.getBoundingClientRect();
    const coordinates = { bubbles: true, button, pointerType, clientX: rect.left + point.x, clientY: rect.top + point.y };
    renderer.canvas.dispatchEvent(new PointerEvent('pointerup', coordinates));
    if (button === 2) renderer.canvas.dispatchEvent(new MouseEvent('contextmenu', coordinates));
  };
  const [first, second] = state.invasion.patrol.members;
  Object.assign(first, { floor: 4, x: 200 });
  Object.assign(second, { floor: 4, x: 200 });
  state.invasion.aliens.forEach((alien) => { alien.state = 'ko'; alien.koT = 9999; });
  sim.patrolCommand = (s, id, command) => {
    commands.push({ id, ...command });
    return window.fixture.patrolCommand(s, id, command);
  };
  refresh();
  check(placeButton(first) && placeButton(second), 'mine placement must be on each member card');
  card(second).click();
  placeButton(first).click();
  check(document.querySelector('#canvas-hint').textContent.includes('Left-click'), 'placement instructions missing');
  renderer.focusFloor(4, 220);
  clickTower(230, 2);
  check(commands.length === 0 && !first.order && !second.order, 'right-click issued an order while placing');
  clickTower(230, 1);
  check(commands.length === 0, 'middle-click placed a mine');
  clickTower(230);
  check(commands.length === 1 && commands[0].id === first.id && commands[0].type === 'mine',
    'left-click did not target the member whose option was clicked');
  check(first.order?.type === 'plantMine' && !second.order, 'placement order used stale selection');
  window.fixture.advance(state, 3, { noPeople: true, noIncidents: true });
  const mine = state.invasion.explosives.find((charge) => charge.type === 'mine');
  check(mine && mine.owner === first.id && Math.abs(mine.x - 230) < 1, 'member did not plant at the clicked position');
  refresh();
  placeButton(first).click();
  clickTower(260);
  check(!first.order, 'cooldown failure created a new order');
  check(document.querySelector('#canvas-hint').textContent.includes('Left-click'), 'rejected placement should remain active');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check(document.querySelector('#canvas-hint').textContent.includes('cancelled'), 'Escape did not cancel placement');
  const commandCount = commands.length;
  card(first).click();
  placeButton(second).click();
  renderer.focusFloor(4, 220);
  clickTower(250, 0, 'touch');
  check(commands.length === commandCount + 1 && commands.at(-1).id === second.id &&
    second.order?.type === 'plantMine', 'touch placement did not target the chosen member');
  check(card(second).scrollWidth <= card(second).clientWidth + 1, 'mine control overflows the member card');
}

test('Patrol mine option places at a left-click or tap for the chosen member on desktop', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exercisePatrolMinePlacement, 'patrolMineDesktop');
});

test('Patrol mine option places at a tap on mobile', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exercisePatrolMinePlacement, 'patrolMineMobile', '390,844');
});

test('Door Combat controls target the explicit actor with mouse and touch on desktop', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseDoorCombat, 'doorCombatDesktop');
});

test('Door Combat controls fit and work on mobile', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseDoorCombat, 'doorCombatMobile', '390,844');
});

async function exercisePatrolDeselection() {
  const { state, renderer, commands } = window.fixture;
  const members = state.invasion.patrol.members;
  const cards = () => document.querySelectorAll('.patrol-card');
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  let time = 1000;
  const click = (node, options = {}, delay = 700) => {
    time += delay;
    const event = new MouseEvent('click', { bubbles: true, detail: 1, ...options });
    Object.defineProperty(event, 'timeStamp', { value: time });
    node.dispatchEvent(event);
  };
  const selected = (...indices) => {
    const ids = renderer.view.selectedPatrol;
    return ids.length === indices.length && indices.every((index) => ids.includes(members[index].id));
  };
  click(cards()[0]);
  click(cards()[2]);
  check(selected(1), 'clicking a grouped member should select them alone, like staff');
  click(cards()[0]);
  click(cards()[2].querySelector('[data-act="group"]'));
  check(selected(0, 2), 'Remove from group should remove only that member');
  check(!cards()[2].classList.contains('selected') && cards()[1].classList.contains('selected'),
    'roster did not reflect the updated selection');
  const target = renderer.worldToScreen(300, renderer.feetY(3) - 5);
  const rect = renderer.canvas.getBoundingClientRect();
  renderer.canvas.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true, button: 2, clientX: rect.left + target.x, clientY: rect.top + target.y,
  }));
  check(commands.length === 2 && commands.every((command) => command.id !== members[1].id),
    'deselected member received a group order');
  click(cards()[2], { ctrlKey: true });
  check(selected(0, 1, 2), 'Ctrl-click did not add the member back');
  click(cards()[1], { shiftKey: true });
  check(selected(1, 2), 'Shift-click did not remove the member');
  click(cards()[1]);
  check(selected(0), 'clicking an unselected member should select them alone');
  click(cards()[1]);
  check(selected(0), 'clicking a selected member should keep them selected, like staff');
  click(cards()[1].querySelector('[data-act="group"]'));
  check(selected(), 'Remove from group should clear the last selected member');
  click(cards()[0]);
  click(cards()[1]);
  click(cards()[1], {}, 100);
  check(selected(0), 'double-click should still select that member alone');
  check(document.querySelector('#canvas-hint').textContent.includes('Focused on ' + members[0].name),
    'double-clicking the card must also focus the selected member');

  click(cards()[0]);
  renderer.focusFloor(members[1].floor, members[1].x);
  const head = renderer.worldToScreen(members[1].x, renderer.feetY(members[1].floor) - 12);
  const canvasRect = renderer.canvas.getBoundingClientRect();
  const tap = (delay) => {
    time += delay;
    const event = new PointerEvent('pointerup', { bubbles: true, button: 0, pointerType: 'touch',
      clientX: canvasRect.left + head.x, clientY: canvasRect.top + head.y });
    Object.defineProperty(event, 'timeStamp', { value: time });
    renderer.canvas.dispatchEvent(event);
  };
  tap(700);
  check(selected(1), 'tapping a grouped member in the tower should select them alone, like staff');
  tap(100);
  check(selected(1), 'double-tapping a tower member should select them alone');
  check(renderer.view.zoom >= 3 * (renderer.view.dpr || 1) &&
    document.querySelector('#canvas-hint').textContent.includes('Focused on ' + members[1].name),
    'double-tapping a tower member must focus and zoom in on them');

  click(cards()[0]);
  const card = cards()[3];
  card.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
  check(selected(2), 'keyboard activation should select one member, like staff');
  cards()[3].dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', ctrlKey: true }));
  check(selected(), 'keyboard Ctrl+Enter should remove a selected member');
  cards()[3].dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', ctrlKey: true }));
  check(selected(2), 'keyboard Ctrl+Enter should add a member');
  cards()[3].dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
  check(selected(2), 'rapid keyboard activation should not be treated as a double-tap');
}

async function exerciseAndroidPatrolSelection() {
  const { state, renderer, patrolCommand } = window.fixture;
  const members = state.invasion.patrol.members;
  const cards = () => document.querySelectorAll('.patrol-card');
  const menu = document.querySelector('#context-menu');
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  KOE.sim.patrolCommand = patrolCommand;
  state.incidents = [];
  members.forEach((m) => Object.assign(m, { floor: 5, x: 200, lift: null, aboard: false, state: 'active' }));
  cards()[0].click();
  renderer.focusFloor(5, 200);
  const tap = (x, height = 4) => {
    const point = renderer.worldToScreen(x, renderer.feetY(5) - height);
    const rect = renderer.canvas.getBoundingClientRect();
    for (const type of ['pointerdown', 'pointerup']) renderer.canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, button: 0, pointerType: 'touch', pointerId: 7,
      clientX: rect.left + point.x, clientY: rect.top + point.y,
    }));
  };
  tap(200);
  check(!menu.hidden, 'overlapping patrol sprites need a touch-friendly member chooser');
  const choice = [...menu.querySelectorAll('button')].find((button) => button.textContent.includes(members[1].name));
  check(choice?.textContent.startsWith('Deselect'), 'chooser should offer to deselect the chosen member');
  choice.click();
  check(!renderer.view.selectedPatrol.includes(members[1].id) && renderer.view.selectedPatrol.length === 2,
    'tower chooser did not remove the intended member');
  check(!cards()[2].classList.contains('selected'), 'tower selection was not reflected in the roster');
  tap(300);
  tap(300);
  check(members[0].order?.type === 'move' && members[2].order?.type === 'move' && !members[1].order,
    'Android double-tap movement did not honor the separated selection');
  cards()[2].click();
  check(renderer.view.selectedPatrol.length === 1 && renderer.view.selectedPatrol[0] === members[1].id,
    'roster did not select the separated member alone');
  tap(80);
  tap(80);
  check(members[1].order?.x === 80 && members[0].order.x > 250 && members[2].order.x > 250,
    'individual Android order replaced the previous team orders');
  const before = members.map((m) => m.x);
  window.fixture.advance(state, 0.25, { noPeople: true, noIncidents: true });
  check(members[1].x < before[1] && members[0].x > before[0] && members[2].x > before[2],
    'the members did not physically separate in the tower');
  members[1].x = 80;
  renderer.focusFloor(5, 80);
  await new Promise((resolve) => setTimeout(resolve, 550));
  tap(80);
  check(renderer.view.selectedPatrol.length === 1 && renderer.view.selectedPatrol[0] === members[1].id,
    'tapping an isolated member should keep them selected');
  cards()[2].querySelector('[data-act="group"]').click();
  check(!renderer.view.selectedPatrol.length, 'Remove from group did not detach the final member');
  cards()[1].querySelector('[data-act="group"]').click();
  cards()[3].querySelector('[data-act="group"]').click();
  check(renderer.view.selectedPatrol.length === 2 && !renderer.view.selectedPatrol.includes(members[1].id),
    'touch group buttons must allow regrouping arbitrary members');
  members.forEach((m, i) => Object.assign(m, {
    x: 100 + i * 100, floor: 5, order: null, lift: null, stairsT: 0,
  }));
  cards()[0].click();
  renderer.focusFloor(5, 200);
  tap(200);
  check(renderer.view.selectedPatrol.length === 1 && renderer.view.selectedPatrol[0] === members[1].id,
    'ordinary tower tap must detach a member from a whole-squad selection');
  tap(50);
  tap(50);
  const soloX = members[1].x;
  window.fixture.advance(state, 0.25, { noPeople: true, noIncidents: true });
  check(members[1].x < soloX && members[0].x === 100 && members[2].x === 300,
    'ordinary selection followed by an Android order must move only the detached member');
}

async function exerciseAndroidPatrolFocus() {
  const { state, renderer } = window.fixture;
  const members = state.invasion.patrol.members;
  const canvas = renderer.canvas;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  let time = 1000;
  const dispatch = (node, type, options, delay = 700) => {
    time += delay;
    const event = type === 'click' ? new MouseEvent(type, { bubbles: true, detail: 1, ...options }) :
      new PointerEvent(type, { bubbles: true, button: 0, pointerType: 'touch', ...options });
    Object.defineProperty(event, 'timeStamp', { value: time });
    node.dispatchEvent(event);
  };
  const focused = (member) => {
    check(renderer.view.selectedPatrol.length === 1 && renderer.view.selectedPatrol[0] === member.id,
      'focusing a member must isolate their selection');
    check(renderer.view.zoom >= 3 * (renderer.view.dpr || 1), 'member focus must zoom in');
    check(document.querySelector('#canvas-hint').textContent.includes('Focused on ' + member.name),
      'member focus feedback missing');
    const point = renderer.worldToScreen(member.x, renderer.feetY(member.floor) - 8);
    check(point.x >= 0 && point.x <= canvas.clientWidth && point.y >= 0 && point.y <= canvas.clientHeight,
      'focused member is outside the visible tower');
  };
  for (const selector of ['.crew-copy', '.crew-icon']) {
    document.querySelector('[data-crew-focus="patrol-all"]').click();
    const card = () => document.querySelector('[data-crew-focus="patrol-card-' + members[1].id + '"]');
    dispatch(card().querySelector(selector), 'click', { clientX: 42, clientY: 100 });
    dispatch(card().querySelector(selector), 'click', { clientX: 42, clientY: 100 }, 100);
    focused(members[1]);
  }
  document.querySelector('[data-crew-focus="patrol-all"]').click();
  const member = members[2];
  renderer.view.zoom = 1;
  renderer.focusFloor(member.floor, member.x);
  const point = renderer.worldToScreen(member.x, renderer.feetY(member.floor) - 12);
  const rect = canvas.getBoundingClientRect();
  const coords = { clientX: rect.left + point.x, clientY: rect.top + point.y };
  dispatch(canvas, 'pointerup', coords);
  check(renderer.view.selectedPatrol.length === 1 && renderer.view.zoom === 1,
    'single tower tap must select without moving the camera');
  dispatch(canvas, 'pointerup', coords, 100);
  focused(member);
  members.forEach((m) => Object.assign(m, { floor: 5, x: 200, lift: null, aboard: false }));
  renderer.focusFloor(5, 200);
  const overlap = renderer.worldToScreen(200, renderer.feetY(5) - 12);
  dispatch(canvas, 'pointerup', { clientX: rect.left + overlap.x, clientY: rect.top + overlap.y });
  const focusChoice = [...document.querySelectorAll('#context-menu button')]
    .find((button) => button.textContent === 'FOCUS ' + members[0].name);
  check(focusChoice, 'overlapping members need a named single-member focus action');
  focusChoice.click();
  focused(members[0]);
}

async function exerciseCrewRecallAndFocus() {
  const { state, renderer } = window.fixture;
  const manager = state.crew.find((c) => c.role === 'manager');
  const worker = state.crew.find((c) => c.role === 'janitor');
  const member = state.invasion.patrol.members[1];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  let time = 1000;
  const tap = (selector, x, delay) => {
    time += delay;
    const node = document.querySelector(selector);
    check(node, 'missing roster card');
    const event = new MouseEvent('click', { bubbles: true, detail: 1, clientX: x, clientY: 100 });
    Object.defineProperty(event, 'timeStamp', { value: time });
    node.dispatchEvent(event);
  };
  Object.assign(worker, { state: 'idle', floor: 12, x: 220 });
  const workerCard = '[data-crew-focus="crew-' + worker.id + '"]';
  renderer.focusFloor(0, 40);
  tap(workerCard, 42, 700);
  check(!document.querySelector('#canvas-hint').textContent.includes('Focused on ' + worker.name),
    'single tap unexpectedly focused crew');
  tap(workerCard, 62, 100);
  check(document.querySelector('#canvas-hint').textContent.includes('Focused on ' + worker.name),
    'crew double-tap did not focus');
  const patrolCard = '[data-crew-focus="patrol-card-' + member.id + '"]';
  tap(patrolCard, 42, 700);
  tap(patrolCard, 70, 100);
  check(renderer.view.selectedPatrol.length === 1 && renderer.view.selectedPatrol[0] === member.id &&
    document.querySelector('#canvas-hint').textContent.includes('Focused on ' + member.name),
    'Patrol double-tap did not focus');
  tap('[data-crew-focus="crew-' + manager.id + '"]', 42, 700);
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const row = [...document.querySelectorAll('#shop-list .shop-row')]
    .find((item) => item.textContent.includes('Manager Training: Recall Crew'));
  check(row && !row.querySelector('button').disabled, 'manager recall training unavailable');
  row.querySelector('button').click();
  check(manager.recallCrew, 'manager was not trained');
  Object.assign(worker, { state: 'hidden', floor: 1, x: KOE.config.STAFF_HIDEOUT_X });
  manager.stamina = 20;
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const button = document.querySelector('#recall-crew');
  check(!button.hidden && !button.disabled, 'recall control not ready');
  button.click();
  check(worker.state === 'idle' && manager.stamina === 0, 'recall did not release worker');
  check(document.querySelector('#recall-crew').disabled, 'recall remained available without stamina');
}

async function exerciseCorpseLabels() {
  const { state } = window.fixture;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  state.incidents = [];
  const body = KOE.sim.addIncident(state, 'corpse', 5, 200, {
    victim: 'Suckodoodler', sceneVictim: true, crewVictim: null, timer: null,
  });
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const row = [...document.querySelectorAll('#incident-list .incident-card')]
    .find((card) => card.textContent.includes(body.victim));
  check(row?.textContent.includes('Deceased alien') && !row.textContent.includes('Deceased staff'),
    'alien corpse is labelled as deceased staff');
  row.querySelector('.focus-incident').click();
  check(document.querySelector('#canvas-hint').textContent.startsWith('Deceased alien'),
    'alien corpse focus still identifies deceased staff');
  KOE.locale.setLanguage('pl');
  check(KOE.locale.t('Deceased alien') === 'Martwy kosmita', 'alien corpse translation missing');
}

async function exercisePatrolStaffSwitch() {
  const { state, renderer, commands } = window.fixture;
  const members = state.invasion.patrol.members;
  const worker = state.crew.find((c) => c.role === 'janitor');
  const canvas = renderer.canvas;
  const cards = () => document.querySelectorAll('.patrol-card');
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const tapCard = async (card) => {
    for (const type of ['pointerdown', 'pointerup']) card.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 11, pointerType: 'touch', button: 0,
    }));
    card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  };
  const selectCrew = () => tapCard(document.querySelector('[data-crew-focus="crew-' + worker.id + '"]'));
  const tap = (member) => {
    renderer.focusFloor(member.floor, member.x);
    const point = renderer.worldToScreen(member.x, renderer.feetY(member.floor) - 12);
    const rect = canvas.getBoundingClientRect();
    for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 7, pointerType: 'touch', button: 0,
      clientX: rect.left + point.x, clientY: rect.top + point.y,
    }));
  };
  for (const [index, phase] of ['walking', 'waiting'].entries()) {
    const member = members[index];
    Object.assign(member, { floor: 5 + index, x: 200, aboard: false, state: 'active',
      lift: { id: state.elevators[0].id, leg: 10, phase, wait: 0 } });
    await tapCard(cards()[0]);
    await selectCrew();
    check(renderer.view.selectedPatrol.length === 0 && renderer.view.selected === worker.id,
      'staff selection should clear Patrol selection');
    tap(member);
    check(renderer.view.selectedPatrol.length === 1 && renderer.view.selectedPatrol[0] === member.id,
      'visible Patrol member ' + phase + ' for an elevator could not be selected after staff');
    check(renderer.view.selected === null && cards()[index + 1].classList.contains('selected'),
      'the tower and roster should show Patrol, not staff, as selected');
    const prior = commands.length;
    const target = renderer.worldToScreen(300, renderer.feetY(member.floor) - 4);
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, button: 2, clientX: rect.left + target.x, clientY: rect.top + target.y,
    }));
    check(commands.length === prior + 1 && commands.at(-1).id === member.id,
      'movement should target the reselected Patrol member, not staff');
  }
  await selectCrew();
  await tapCard(cards()[0]);
  check(renderer.view.selectedPatrol.length === 3 && renderer.view.selected === null,
    'whole Patrol must remain selectable after selecting staff');
  await selectCrew();
  await tapCard(cards()[2]);
  check(renderer.view.selectedPatrol.length === 1 && renderer.view.selectedPatrol[0] === members[1].id,
    'individual Patrol roster cards must remain selectable after selecting staff');
  members[1].hp = 0;
  document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  check(!renderer.view.selectedPatrol.length && renderer.view.selected === worker.id &&
    document.querySelector('[data-crew-focus="crew-' + worker.id + '"]').classList.contains('selected'),
    'losing the final selected Patrol member should restore the staff selection in both views');
}

async function exercisePatrolShiftRoster() {
  const { state, renderer, commands } = window.fixture;
  const patrol = state.invasion.patrol;
  const members = patrol.members;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const refresh = () => document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const card = (member) => document.querySelector('[data-crew-focus="patrol-card-' + member.id + '"]');
  const verifyCards = (status) => {
    for (const member of members) {
      check(card(member)?.textContent.includes(status), member.name + ' missing or incorrect status: ' + status);
    }
  };
  state.minutes = KOE.config.TUNING.shiftMinutes - 0.1;
  window.fixture.advance(state, 0.1, { noPeople: true, noIncidents: true });
  check(state.dayEnded && patrol.phase === 'hunt', 'active patrol did not reach shift end');
  refresh();
  for (const member of members) check(card(member), 'active member disappeared at shift end');
  document.querySelector('#next-shift').click();
  check(!state.dayEnded && state.day === 3 && patrol.phase === 'hunt', 'next shift did not retain the active patrol');
  for (const member of members) check(card(member), 'active member disappeared in the next shift');
  card(members[0]).click();
  check(renderer.view.selectedPatrol.includes(members[0].id), 'active member no longer selectable after next shift');
  const before = commands.length;
  const point = renderer.worldToScreen(310, renderer.feetY(members[0].floor) - 5);
  const rect = renderer.canvas.getBoundingClientRect();
  renderer.canvas.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true, button: 2, clientX: rect.left + point.x, clientY: rect.top + point.y,
  }));
  check(commands.length === before + 1 && commands.at(-1).id === members[0].id,
    'next-shift order did not reach the selected patrol member');
  patrol.phase = 'leaving';
  patrol.t = 0;
  members.forEach((m) => { m.aboard = false; m.grouped = true; m.order = null; });
  state.minutes = KOE.config.TUNING.shiftMinutes - 0.1;
  window.fixture.advance(state, 0.1, { noPeople: true, noIncidents: true });
  check(state.dayEnded && patrol.phase === 'leaving', 'returning patrol did not reach shift end');
  refresh();
  verifyCards('Returning to Eagle 5');
  check(!renderer.view.selectedPatrol.length && document.querySelector('[data-crew-focus="patrol-all"]').disabled,
    'returning members must not remain command-selected');
  check(!card(members[0]).querySelector('[data-act="group"]') &&
    !card(members[0]).querySelector('[data-act="autoAttack"]'), 'returning patrol offered combat controls');
  card(members[0]).click();
  check(!renderer.view.selectedPatrol.length && document.querySelector('#canvas-hint').textContent.includes('Focused on ' + members[0].name),
    'returning member should be focusable, not selectable for orders');
  const files = new DataTransfer();
  files.items.add(new File([KOE.sim.serialize(state)], 'patrol-shift.json', { type: 'application/json' }));
  const input = document.querySelector('#load-file');
  input.files = files.files;
  window.confirm = () => true;
  input.dispatchEvent(new Event('change'));
  await new Promise((resolve) => setTimeout(resolve, 100));
  verifyCards('Returning to Eagle 5');
  document.querySelector('#next-shift').click();
  verifyCards('Returning to Eagle 5');
}

async function exercisePatrolRosterPhases() {
  const { state, renderer } = window.fixture;
  const patrol = state.invasion.patrol;
  const members = patrol.members;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const refresh = () => document.querySelector('#difficulty').dispatchEvent(new Event('change'));
  const card = (member) => document.querySelector('[data-crew-focus="patrol-card-' + member.id + '"]');
  for (const [phase, status] of [
    ['landing', 'Arriving in Eagle 5'], ['deploy', 'Deploying in the tower'],
    ['leaving', 'Returning to Eagle 5'], ['takeoff', 'Aboard Eagle 5'], ['gone', 'Departed in Eagle 5'],
  ]) {
    patrol.phase = phase;
    members.forEach((m) => { m.aboard = phase === 'takeoff' || phase === 'gone'; });
    refresh();
    check(document.querySelector('[data-crew-focus="patrol-all"]').disabled, phase + ' permits group orders');
    for (const member of members) {
      check(card(member)?.textContent.includes(status), phase + ' lost a member or status');
      check(!card(member).querySelector('[data-act="group"]') && !card(member).querySelector('[data-act="autoAttack"]'),
        phase + ' shows an unavailable combat action');
    }
    if (phase === 'gone') {
      check(card(members[0]).querySelector('[data-focus-icon]').disabled, 'departed member cannot be focused');
      card(members[0]).click();
      check(!renderer.view.selectedPatrol.length, 'departed member cannot be selected');
    }
  }
  KOE.locale.setLanguage('pl');
  check(KOE.locale.t('Departed in Eagle 5') === 'Odleciał na pokładzie Eagle 5', 'Polish departure status missing');
}

async function exerciseScorecarderFall() {
  const { state, renderer, createState } = window.fixture;
  const sim = KOE.sim;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const shaftX = sim.doorX(state.elevators.findIndex((e) => e.service));
  const p = sim.spawnPerson(state, 14, 0, 'regular');
  Object.assign(p, { name: 'Scorecarder', scorecarder: true, hp: 45, x: shaftX,
    state: 'knockedOut', knockoutT: 25, knockoutState: 'walkIn', knockoutCause: 'manager',
    scorecarderShaft: { t: 1.5 } });
  state.upgrades.cctv = false;
  const photo = new Image();
  photo.src = 'assets/scorecarder.png';
  await photo.decode();
  const originalDrawImage = CanvasRenderingContext2D.prototype.drawImage;
  let photoMatrix;
  CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
    if (image instanceof HTMLImageElement && image.src.includes('scorecarder.png')) photoMatrix = this.getTransform();
    return originalDrawImage.call(this, image, ...args);
  };
  try {
    state.events = [{ kind: 'alarm', floor: 29, x: shaftX, scorecarderFallFocus: p.id }];
    window.fixture.frame(performance.now());
    for (const t of [0, 0.2, 0.5, 1.5, 2.1, 3.8]) {
      p.scorecarderShaft.t = t;
      photoMatrix = null;
      renderer.focusFloor(5, shaftX);
      window.fixture.frame(performance.now() + 16);
      const actualY = renderer.view.cy;
      renderer.focusFloor(sim.porkShaftFloor(t), shaftX);
      check(Math.abs(actualY - renderer.view.cy) < 1e-6, 'camera did not follow Scorecarder smoothly without CCTV');
      check(photoMatrix, 'falling Scorecarder photo was not drawn');
      for (const x of [-8, 8]) for (const y of [-14, 6]) {
        const worldX = photoMatrix.a * x + photoMatrix.c * y + photoMatrix.e;
        check(worldX >= shaftX - (KOE.config.SHAFT_W / 2 - 2) &&
          worldX <= shaftX + (KOE.config.SHAFT_W / 2 - 2), 'falling sprite extends outside the shaft');
      }
    }
    check(document.querySelector('#canvas-hint').textContent.includes('Scorecarder'), 'fall tracking hint missing');
    state.people.splice(state.people.indexOf(p), 1);
    state.events = [{ kind: 'alarm', floor: KOE.config.MIN_FLOOR, x: shaftX, scorecarderFallLanded: p.id }];
    window.fixture.frame(performance.now() + 32);
    const landingY = renderer.view.cy;
    renderer.focusFloor(KOE.config.MIN_FLOOR, shaftX);
    check(renderer.view.cy === landingY, 'camera did not stop at the impact');

    const saved = createState(72, { scorecarder: true });
    const savedPerson = saved.people.find((person) => person.scorecarder);
    Object.assign(savedPerson, { floor: 14, x: shaftX, state: 'knockedOut', knockoutT: 25,
      knockoutState: 'walkIn', knockoutCause: 'manager', scorecarderShaft: { t: 1.75 } });
    const input = document.querySelector('#load-file');
    const files = new DataTransfer();
    files.items.add(new File([sim.serialize(saved)], 'scorecarder.json', { type: 'application/json' }));
    input.files = files.files;
    window.confirm = () => true;
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    const loadedY = renderer.view.cy;
    renderer.focusFloor(sim.porkShaftFloor(1.75), shaftX);
    check(Math.abs(loadedY - renderer.view.cy) < 1e-6, 'loaded fall did not restore camera focus');
    check(document.querySelector('#canvas-hint').textContent.includes('Scorecarder'), 'loaded fall hint missing');
  } finally {
    CanvasRenderingContext2D.prototype.drawImage = originalDrawImage;
  }
}

async function exerciseDumpFall() {
  const { state, renderer, createState } = window.fixture;
  const sim = KOE.sim;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const shaftX = sim.doorX(state.elevators.findIndex((e) => e.service));
  const body = sim.addIncident(state, 'corpse', KOE.config.MIN_FLOOR, shaftX, {
    victim: 'Porkhead', crewVictim: null, sceneVictim: true, timer: null,
    shaftDropper: state.crew[0].id,
  });
  state.crew[0].dumpAPoo = true;
  state.crew[0].dumpAPee = true;
  renderer.focusFloor(body.floor, shaftX);
  const point = renderer.worldToScreen(shaftX, renderer.feetY(body.floor) - 4);
  const rect = renderer.canvas.getBoundingClientRect();
  renderer.canvas.dispatchEvent(new PointerEvent('pointerup', {
    bubbles: true, button: 0, clientX: rect.left + point.x, clientY: rect.top + point.y,
  }));
  check([...document.querySelectorAll('#context-menu button')].some((button) => button.textContent.includes('Load a dump')),
    'corpse menu does not offer Dump-a-poo');
  check([...document.querySelectorAll('#context-menu button')].some((button) => button.textContent.includes('Load a pee')),
    'corpse menu does not offer Dump-a-pee');
  document.querySelector('#context-menu').hidden = true;
  body.dumpFlight = { t: 1.5 };
  state.upgrades.cctv = false;
  state.events = [{ kind: 'info', floor: 29, x: shaftX, dumpFocus: body.id }];
  window.fixture.frame(performance.now());
  for (const t of [0.2, 1.5, 2.8]) {
    body.dumpFlight.t = t;
    renderer.focusFloor(5, shaftX);
    window.fixture.frame(performance.now() + 16);
    const actualY = renderer.view.cy;
    renderer.focusFloor(sim.porkShaftFloor(t), shaftX);
    check(Math.abs(actualY - renderer.view.cy) < 1e-6, 'camera did not follow the falling poo');
  }
  check(document.querySelector('#canvas-hint').textContent.includes('poo'), 'poo tracking hint missing');
  delete body.dumpFlight;
  body.dumpDone = true;
  body.peeFlight = { t: 1.5 };
  state.events = [{ kind: 'info', floor: 29, x: shaftX, dumpFocus: body.id }];
  window.fixture.frame(performance.now() + 32);
  for (const t of [0.2, 1.5, 2.8]) {
    body.peeFlight.t = t;
    renderer.focusFloor(5, shaftX);
    window.fixture.frame(performance.now() + 16);
    const actualY = renderer.view.cy;
    renderer.focusFloor(sim.porkShaftFloor(t), shaftX);
    check(Math.abs(actualY - renderer.view.cy) < 1e-6, 'camera did not follow the falling pee');
  }
  check(document.querySelector('#canvas-hint').textContent.includes('pee'), 'pee tracking hint missing');
  delete body.peeFlight;
  state.events = [{ kind: 'good', floor: KOE.config.MIN_FLOOR, x: shaftX, dumpLanded: body.id }];
  window.fixture.frame(performance.now() + 32);
  const landingY = renderer.view.cy;
  renderer.focusFloor(KOE.config.MIN_FLOOR, shaftX);
  check(renderer.view.cy === landingY, 'camera did not stop at the impact');

  const saved = createState(72);
  sim.addIncident(saved, 'corpse', KOE.config.MIN_FLOOR, shaftX, {
    victim: 'Porkhead', crewVictim: null, sceneVictim: true, timer: null,
    shaftDropper: saved.crew[0].id, dumpDone: true, peeFlight: { t: 1.75 },
  });
  const input = document.querySelector('#load-file');
  const files = new DataTransfer();
  files.items.add(new File([sim.serialize(saved)], 'pee.json', { type: 'application/json' }));
  input.files = files.files;
  window.confirm = () => true;
  input.dispatchEvent(new Event('change'));
  await new Promise((resolve) => setTimeout(resolve, 100));
  const loadedY = renderer.view.cy;
  renderer.focusFloor(sim.porkShaftFloor(1.75), shaftX);
  check(Math.abs(loadedY - renderer.view.cy) < 1e-6, 'loaded pee flight did not restore camera focus');
  check(document.querySelector('#canvas-hint').textContent.includes('pee'), 'loaded pee flight hint missing');
}

async function exerciseDispenserWait() {
  const { state, advance, frame } = window.fixture;
  const sim = KOE.sim;
  const worker = state.crew[0];
  const machine = state.dispensers[0];
  const menu = document.querySelector('#context-menu');
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  state.incidents = [];
  state.events = [];
  worker.bugExpert = 1;
  Object.assign(worker, { state: 'idle', floor: machine.floor, x: machine.x, goal: null, task: null, item: null, hp: 100, stamina: 100 });
  sim.addIncident(state, 'roaches', machine.floor, machine.x + 80);
  const arrive = () => {
    check(sim.performAction(state, worker.id, { floor: machine.floor, x: machine.x, intent: { type: 'dispenser', index: 0 } }), 'dispenser order failed');
    advance(state, 0.2, { noPeople: true, noIncidents: true });
    frame(performance.now());
    check(!menu.hidden && worker.goal?.intent?.type === 'dispenserWait', 'dispenser menu or waiting state missing');
  };
  arrive();
  advance(state, 3, { noPeople: true, noIncidents: true });
  check(worker.x === machine.x && worker.goal?.intent?.type === 'dispenserWait', 'worker left the open menu');
  const coffee = [...menu.querySelectorAll('button')].find((button) => button.textContent.includes('Coffee'));
  check(coffee, 'coffee option missing');
  coffee.click();
  check(menu.hidden && worker.item?.type === 'coffee' && !worker.goal, 'item selection did not purchase and release worker');
  worker.item = null;
  machine.cooldown = 0;
  document.querySelector('#dispenser-manager-sync').checked = true;
  arrive();
  const soldOut = [...menu.querySelectorAll('button')].find((button) => button.textContent.includes('Coffee'));
  check(soldOut?.classList.contains('out-of-stock') && soldOut.textContent.includes('Out of stock'), 'empty item is not marked');
  check(getComputedStyle(soldOut).color === 'rgb(255, 115, 115)', 'empty item text is not red');
  check(window.fixture.renderer.view.selected === worker.id, 'manager sync did not select manager');
  check(document.querySelector('#canvas-hint').textContent.includes(worker.name), 'manager sync did not focus manager');
  document.querySelector('.context-menu-backdrop').click();
  check(menu.hidden && !worker.goal, 'dismissing menu did not release worker');
  arrive();
  check(sim.moveCrewTo(state, worker.id, 3, 200), 'manual override failed');
  frame(performance.now() + 16);
  check(menu.hidden && worker.goal?.floor === 3, 'interrupted menu did not close or cancelled the new order');
  const second = state.crew[1];
  for (const actor of [worker, second]) {
    Object.assign(actor, { state: 'idle', floor: machine.floor, x: machine.x, goal: null, task: null, item: null, hp: 100, stamina: 100 });
    check(sim.performAction(state, actor.id, { floor: machine.floor, x: machine.x, intent: { type: 'dispenser', index: 0 } }), 'simultaneous dispenser order failed');
  }
  advance(state, 0.2, { noPeople: true, noIncidents: true });
  frame(performance.now() + 32);
  check(!menu.hidden && worker.goal?.intent?.type === 'dispenserWait' && second.goal?.intent?.type === 'dispenserWait',
    'simultaneous visitors did not both wait');
  document.querySelector('.context-menu-backdrop').click();
  frame(performance.now() + 48);
  check(!menu.hidden && second.goal?.intent?.type === 'dispenserWait', 'second visitor menu was lost');
  check(window.fixture.renderer.view.selected === worker.id, 'manager sync selected the purchasing worker instead of the manager');
  const liveCoffee = [...menu.querySelectorAll('button')].find((button) => button.textContent.includes('Coffee'));
  machine.stock.coffee = 1;
  frame(performance.now() + 64);
  check(!liveCoffee.classList.contains('out-of-stock'), 'open menu did not refresh replenished stock');
  document.querySelector('.context-menu-backdrop').click();
  check(!second.goal, 'second visitor remained stuck after dismissal');
}

async function exerciseDispenserStock() {
  const { state, frame } = window.fixture;
  const sim = KOE.sim;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  let time = performance.now();
  const refresh = () => { time += 1000; frame(time); };
  const stock = document.querySelector('#dispensers-content');
  const panelBounds = document.querySelector('#dispensers-section').getBoundingClientRect();
  const sync = document.querySelector('.dispenser-sync');
  const help = document.querySelector('#dispenser-sync-help');
  const helpToggle = sync.querySelector('details');
  const helpButton = helpToggle.querySelector('summary');
  check(sync.querySelector('input').getAttribute('aria-describedby') === help.id &&
    help.textContent.includes('worker who opened the menu still buys') &&
    help.textContent.includes('Turn it off'), 'manager sync instructions are missing');
  check(!helpToggle.open && help.getClientRects().length === 0, 'manager sync help should start hidden');
  const checked = sync.querySelector('input').checked;
  helpButton.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const helpBounds = help.getBoundingClientRect();
  check(helpToggle.open && helpBounds.width > 0 && helpBounds.left >= panelBounds.left &&
    helpBounds.right <= panelBounds.right, 'manager sync help popup is not visible inside the panel');
  check(sync.querySelector('input').checked === checked, 'opening help changed manager sync');
  helpButton.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  check(!helpToggle.open && help.getClientRects().length === 0, 'manager sync help did not close');
  const syncBounds = sync.getBoundingClientRect();
  const checkboxBounds = sync.querySelector('input').getBoundingClientRect();
  const textBounds = sync.querySelector('span').getBoundingClientRect();
  const improvementsBounds = document.querySelector('#dispenser-improvements').getBoundingClientRect();
  const improvementHeading = document.querySelector('#dispenser-improvements-heading');
  const improvementList = document.querySelector('#dispenser-improvements-list');
  check(improvementList.textContent === 'None' &&
    improvementList.getBoundingClientRect().top - improvementHeading.getBoundingClientRect().bottom >= 4,
    'installed improvements need space below the heading');
  check(checkboxBounds.left - panelBounds.left >= 12 && textBounds.right <= panelBounds.right - 12,
    'manager sync text touches dispenser panel edges');
  check(textBounds.left >= checkboxBounds.right && syncBounds.bottom <= improvementsBounds.top,
    'manager sync text overlaps adjacent content');
  check(Math.abs((checkboxBounds.top + checkboxBounds.bottom) / 2 - (textBounds.top + textBounds.bottom) / 2) <= 1,
    'manager sync checkbox and label are not aligned');
  const machines = () => [...document.querySelectorAll('#dispenser-stock-list > details')];
  const item = (index, name) => [...machines()[index].querySelectorAll('li')].find((row) => row.textContent.includes(name));
  machines()[0].open = true;
  machines()[1].open = true;
  check(machines().length === state.dispensers.length, 'not every dispenser is listed');
  check(machines()[0].querySelector('.dispenser-repair') && machines()[1].querySelector('.dispenser-restock'),
    'per-dispenser controls are missing');
  check(item(0, 'Black Coffee')?.textContent.includes('1 / 1'), 'initial coffee stock is missing');
  check(!item(0, 'Advanced Medikit'), 'locked items should not appear');
  check(!item(0, 'Fire Extinguisher'), 'cabinet items should not appear');
  const unchangedItem = item(0, 'Black Coffee');
  refresh();
  check(item(0, 'Black Coffee') === unchangedItem, 'unchanged stock was unnecessarily rebuilt');

  const machine = state.dispensers[0];
  const worker = state.crew[0];
  Object.assign(worker, { state: 'idle', floor: machine.floor, x: machine.x, item: null, hp: 100, stamina: 100 });
  check(sim.buyItem(state, worker.id, 0, 'coffee').ok, 'coffee purchase failed');
  refresh();
  check(item(0, 'Black Coffee').textContent.includes('0 / 1'), 'purchase did not update stock');
  check(item(0, 'Black Coffee').classList.contains('out-of-stock'), 'empty stock row is not marked');
  check(item(1, 'Black Coffee').textContent.includes('1 / 1'), 'other dispenser stock changed');
  check(!stock.hidden && machines()[0].open, 'stock update collapsed the overview');

  state.upgrades.betterDispensers = true;
  state.upgrades.dispenserBios = true;
  state.upgrades.advancedMedkits = true;
  refresh();
  check(item(0, 'Black Coffee').textContent.includes('0 / 2'), 'upgraded capacity is incorrect');
  check(document.querySelector('#dispenser-improvements').textContent.includes('Dispenser BIOS Update') &&
    document.querySelector('#dispenser-improvements').textContent.includes('Better Dispensers'), 'installed improvements are missing');
  check(improvementList.textContent.split('\n').includes('Dispenser BIOS Update') &&
    getComputedStyle(document.querySelector('#dispenser-improvements')).whiteSpace === 'pre-line', 'improvements are not listed on separate lines');
  check(item(0, 'Advanced Medikit')?.textContent.includes('1 / 2'), 'unlocked item is missing');
  sim.restock(state);
  refresh();
  check(item(0, 'Black Coffee').textContent.includes('2 / 2'), 'restock did not update stock');
  check(!item(0, 'Black Coffee').classList.contains('out-of-stock'), 'restocked item is still marked empty');
  const secondMachine = state.dispensers[1];
  const technician = state.crew.find((member) => member.role === 'technician');
  Object.assign(technician, { state: 'idle', floor: secondMachine.floor, x: secondMachine.x, hp: 100, stamina: 100, goal: null, task: null, follow: null,
    level: 3, xp: KOE.config.TUNING.crewXpThresholds[2], vendingTraining: true });
  secondMachine.broken = true;
  const fault = sim.addIncident(state, 'dispenserfault', secondMachine.floor, secondMachine.x, { dispenser: 1 });
  refresh();
  check(machines()[1].querySelector('summary').textContent.includes('Broken dispenser'), 'broken status missing');
  machines()[1].querySelector('.dispenser-restock').click();
  check(document.querySelector('.toast').textContent.includes('Repair this dispenser'), 'broken dispenser restock did not explain repair');
  machines()[1].querySelector('.dispenser-repair').click();
  check(technician.goal?.intent?.id === fault.id, 'repair did not target the selected dispenser');
  machines()[1].querySelector('.dispenser-repair').click();
  check(document.querySelector('.toast').textContent.includes('already assigned'), 'duplicate repair was not reported');
  const thirdMachine = state.dispensers[2];
  thirdMachine.broken = true;
  const thirdFault = sim.addIncident(state, 'dispenserfault', thirdMachine.floor, thirdMachine.x, { dispenser: 2 });
  state.achievements.unlocked['service:vendingrepair'] = true;
  refresh();
  const serviceCost = sim.servicePrice(state, 'vendingrepair');
  const moneyBeforeRepair = state.money;
  check(machines()[2].querySelector('.dispenser-paid-repair').textContent.includes('CALL REPAIR SERVICE'),
    'paid repair control is missing');
  machines()[2].querySelector('.dispenser-paid-repair').click();
  check(state.money === moneyBeforeRepair - serviceCost && thirdFault.responder &&
    state.responders.some((responder) => responder.kind === 'vendingrepair' && responder.inc === thirdFault.id),
    'paid repair did not charge and target the selected dispenser: ' + JSON.stringify({
      money: state.money, expected: moneyBeforeRepair - serviceCost, responder: thirdFault.responder,
      toast: document.querySelector('.toast')?.textContent,
    }));
  machines()[2].querySelector('.dispenser-paid-repair').click();
  check(state.money === moneyBeforeRepair - serviceCost, 'duplicate service call charged again');
  machine.stock.coffee = 0;
  secondMachine.stock.coffee = 0;
  refresh();
  machines()[0].querySelector('.dispenser-restock').click();
  check(state.crew.some((member) => member.goal?.intent?.type === 'restockDispenser' &&
    member.goal.intent.targets.length === 1 && member.goal.intent.targets[0] === 0), 'restock did not target the selected dispenser');
  KOE.locale.setLanguage('pl');
  refresh();
  await new Promise((resolve) => setTimeout(resolve, 0));
  check(help.textContent.includes('Przedmiot nadal kupuje pracownik'), 'manager sync instructions are not translated');
  check(helpButton.getAttribute('aria-label') === 'Pomoc dotycząca synchronizacji kierownika', 'manager sync help label is not translated');
  check(machines()[0].querySelector('.dispenser-repair').textContent === 'WEZWIJ TECHNIKA' &&
    machines()[0].querySelector('.dispenser-restock').textContent === 'UZUPEŁNIJ TEN AUTOMAT' &&
    machines()[0].querySelector('.dispenser-paid-repair').textContent.includes('WEZWIJ SERWIS NAPRAWCZY'),
    'dispenser controls are not translated');
  check(item(0, 'Czarna kawa')?.textContent.includes('0 / 2'), 'Polish item name is missing');
  check(machines()[0].querySelector('summary').textContent.includes('PIĘTRO'), 'Polish floor label is missing');
  KOE.locale.setLanguage('en');
  machine.stock.coffee = 0;
  state.upgrades.vendingSync = true;
  refresh();
  const restocker = state.crew.find((member) => member.goal?.intent?.type === 'restockDispenser');
  restocker.goal = null;
  restocker.state = 'idle';
  document.querySelector('#restock-all').click();
  check(state.crew.some((member) => member.goal?.intent?.type === 'restockDispenser'), 'restock button did not dispatch staff');
  document.querySelector('#call-vending').click();
  check(state.responders.some((responder) => responder.kind === 'vending'), 'vending service button did not dispatch service');
}

async function exerciseSlimeyAchievements() {
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const dialog = document.querySelector('#achievement-dialog');
  for (const id of ['incident:slimey', 'alienDefeat:slimey']) {
    const button = document.querySelector('[data-achievement="' + id + '"]');
    check(button, id + ' achievement is missing');
    button.click();
    check(dialog.open && document.querySelector('#achievement-dialog-description').textContent.includes('shift 7'),
      id + ' does not show its appearance rule');
    dialog.close();
  }
}

async function exerciseVendingTraining() {
  const { state } = window.fixture;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const row = () => [...document.querySelectorAll('#shop-list .shop-row')]
    .find((node) => node.querySelector('strong').textContent.endsWith('Vending Machine Training'));
  const select = (crew) => document.querySelector('[data-crew-focus="crew-' + crew.id + '"]').click();
  const manager = state.crew.find((c) => c.role === 'manager');
  const technician = state.crew.find((c) => c.role === 'technician');
  select(manager);
  check(row().querySelector('button').disabled, 'manager can buy technician training');
  Object.assign(technician, { state: 'idle', hp: 100, goal: null, task: null });
  select(technician);
  check(!row().querySelector('button').disabled, 'technician training is unavailable');
  row().querySelector('button').click();
  check(technician.vendingTraining === true && !manager.vendingTraining, 'training was not assigned to the technician');
  check(row().querySelector('button').textContent === 'OWNED', 'training purchase is not shown as owned');
}

test('Slimey achievements show their appearance rules', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseSlimeyAchievements, 'slimeyAchievements');
});

test('vending machine training is purchased for a selected technician', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseVendingTraining, 'vendingTraining');
});

test('dispenser menu keeps staff waiting until selection, dismissal or a new order', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseDispenserWait, 'dispenserWaitTest');
});

test('dispenser stock overview updates on desktop and mobile', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseDispenserStock, 'dispenserStockDesktop');
  await runUiTest(exerciseDispenserStock, 'dispenserStockMobile', '390,844');
});

test('Slimey UI calls Marcus and returns live poo grenades', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseSlimeyControls, 'slimeyControls');
});

test('Slimey controls work in a mobile-width window', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseSlimeyControls, 'slimeyMobileControls', '390,844');
});

test('Marcus explosive controls preserve input and issue orders', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseValeExplosives, 'valeExplosives');
  await runUiTest(exerciseValeExplosives, 'valeExplosivesMobile', '390,844');
});

test('Marcus card and controls fit mobile and desktop panels', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseValeCardLayout, 'valeCardLayout');
});

test('Patrol cards and door controls fit mobile and desktop panels', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exercisePatrolCardLayout, 'patrolCardLayout');
});

test('Marcus dropdowns stay usable during roster refreshes', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseValeDropdowns, 'valeDropdowns');
  await runUiTest(exerciseValeDropdowns, 'valeDropdownsMobile', '390,844');
});

test('Marcus, Patrol and staff selection switches safely on desktop and mobile', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseActorSwitching, 'actorSwitchDesktop');
  await runUiTest(exerciseActorSwitching, 'actorSwitchMobile', '390,844');
});

test('Star Patrol explosives can target bosses and human visitors', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exercisePatrolNpcExplosives, 'patrolNpcExplosives');
});

test('Slimey group UI displays each color and scaled health', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseSlimeyGroup, 'slimeyGroup');
});

test('Endless Night bosses render, show health and appear in Marcus controls', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseEndlessBoss, 'endlessBoss');
});

test('completed and legacy campaigns safely continue to Endless Night', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseEndlessContinuation, 'endlessContinuation');
});

test('Marcus grenade action can target a Bastard', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseBastardGrenade, 'bastardGrenade');
});

test('Ditrich ghost has a localized incident card and renders', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseSagaGhosts, 'sagaGhosts');
});

test('Slimey ghost purge is available only for eligible ghosts', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseSlimeyPurge, 'slimeyPurge');
});

test('Raperozaurus and graffiti render with localized incident name', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseRaperozaurus, 'raperozaurusUi');
});

test('panel disclosures and seven-card incident scrolling work on desktop', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exercisePanelDisclosures, 'panelDesktop');
});

test('panel disclosures work on mobile without constraining incident scrolling', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exercisePanelDisclosures, 'panelMobile', '390,844');
});

test('Star Patrol UI focuses, groups upgrades and issues weapon orders', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseUi, 'uiTest');
});

test('Star Patrol selects like staff and supports explicit grouping by roster, tower and keyboard', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exercisePatrolDeselection, 'patrolSelectionTest');
});

test('Android tower taps separate overlapping patrol members and issue independent real orders', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseAndroidPatrolSelection, 'androidPatrolSelectionTest', '390,844');
});

test('Android double-taps focus individual Patrol cards, icons and tower sprites', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseAndroidPatrolFocus, 'androidPatrolFocusTest', '390,844');
});

test('mobile crew cards focus on double-tap and the manager recalls hidden staff', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseCrewRecallAndFocus, 'crewRecallFocusTest', '390,844');
});

test('alien corpses have distinct incident labels and focus feedback', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseCorpseLabels, 'corpseLabelsTest');
});

test('Android can reselect visible Patrol members travelling to elevators after selecting staff', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exercisePatrolStaffSwitch, 'patrolStaffSwitchTest', '390,844');
});

test('Patrol roster survives shift transitions and loading while members return', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exercisePatrolShiftRoster, 'patrolShiftRosterTest', '390,844');
});

test('Patrol roster shows availability during arrival, departure and after leaving', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exercisePatrolRosterPhases, 'patrolRosterPhasesTest', '390,844');
});

test('Scorecarder fall is followed and fits inside the shaft, including after loading', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseScorecarderFall, 'scorecarderFallTest');
});

test('Dump-a-poo and pee flights are followed, including after loading', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseDumpFall, 'dumpFallTest');
});

test('mobile double-taps issue crew and patrol commands without breaking single taps', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseMobileCommands, 'mobileCommandsTest', '390,844');
});

test('Android Fire Hero UI trains individuals, targets fire and shows Patrol defaults', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseFireHeroUi, 'fireHeroUi', '412,915');
});

test('Toilet Blow valve can be trained and targeted through the UI', { skip: !fs.existsSync(chrome), timeout: 30000 }, async () => {
  await runUiTest(exerciseToiletValveUi, 'toiletValveUi');
});
