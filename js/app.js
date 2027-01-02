(function () {
  'use strict';
  const K = window.KOE;
  const C = K.config;
  const sim = K.sim;
  const locale = K.locale;
  const requestedLanguage = new URL(window.location.href).searchParams.get('lang');
  locale.setLanguage(requestedLanguage === 'pl' ? 'pl' : 'en');
  document.documentElement.lang = locale.getLanguage();
  const domLocale = locale.createDomLocalizer(document.documentElement);
  const canvas = document.getElementById('world');
  const renderer = K.render.create(canvas);
  const performanceControl = K.performance.create();
  let state = sim.createState(undefined, { scorecarder: true });
  let selectedCrew = state.crew[0].id;
  const extraSelected = new Set();
  const selectedPatrol = new Set();
  let selectedVale = false;
  const crewFloorChoices = {};
  let selectedValeTarget = '';
  let selectedValeAttackTarget = '';
  let selectedValeExplosiveTarget = '';
  let valeDynamiteFuse = '10';
  let valeMineFloor = '0';
  let valeMineX = '240';
  let trackedCrew = null;
  let trackedElevator = null;
  let trackedCctv = null;
  let paused = false;
  let speed = 1;
  let lastFrame = 0;
  let lastDraw = 0;
  let drawDelta = 0;
  let elapsed = 0;
  let lastUiUpdate = 0;
  let toastTimer = 0;
  let dragging = null;
  let bodySnatchSelection = null;
  let minePlacementMember = null;
  let lastEventCount = 0;
  let focusedGameOver = null;
  let celebrationActive = false;
  let completedCampaignBackup = null;
  let tenantFocus = null;
  let achievementSnapshot = '';
  let achievementFocusId = null;
  let lastCrewClick = null;
  let lastValeClick = null;
  let lastPatrolClick = null;
  let lastPatrolFocusClick = null;
  const crewPointers = new Map();
  const incidentPointers = new Map();
  let crewUpdatePending = false;
  let incidentUpdatePending = false;
  const elevatorUpgradeKeys = new Set(['engineRoom', 'engineOverride1', 'cabinHeaters', 'cabinHeaters2', 'cabinCooling', 'cabinCooling2', 'muzak', 'lube', 'scales', 'managerOverride1', 'managerOverride2', 'staffOverride', 'roofFans1', 'roofFans2', 'roofFans3', 'extraElevatorStop']);
  const patrolUpgradeKeys = new Set(['patrolMinigun', 'patrolMartialArts', 'patrolGrenades', 'patrolBomb', 'patrolDynamite', 'patrolPooMine', 'patrolSelfPreservation', 'valeRolls', 'valeRocket', 'valeGrenades']);
  const cabinAbilityNames = { oxygen: 'Oxygen regeneration', temperature: 'Temperature regulation', joy: 'Passenger joy', clean: 'Slow cleaning', repair: 'Slow repair',
    unjammable: 'Unjammable', claustro: 'Claustrophobic-friendly', fire: 'Fire-immune', cold: 'Cold-immune',     grandpa: 'Grandpa-friendly', seraphim: 'Seraphim-glassed', unbreacable: 'Unbrea-cable' };
  const tuningNames = { speed: 'Speed', oxygen: 'Oxygen', music: 'Music', motor: 'Motor', cable: 'Cable', brakes: 'Brakes', doors: 'Doors' };
  const tuningDescriptions = { speed: '+6% speed per tier', oxygen: 'Improves oxygen recovery', music: '+4% trip joy per tier',
    motor: '12% less normal motor wear per tier', cable: '12% less normal cable wear per tier',
    brakes: '12% less normal brake wear per tier', doors: '12% less normal door wear per tier' };

  const $ = (id) => document.getElementById(id);
  let dispenserMenu = null;
  const dispenserQueue = [];
  function closeMenu() {
    $('context-menu').hidden = true;
    if (dispenserMenu) {
      sim.releaseDispenser(dispenserMenu.state, dispenserMenu.crew, dispenserMenu.index);
      dispenserMenu = null;
    }
  }
  const menuBackdrop = document.createElement('div');
  menuBackdrop.className = 'context-menu-backdrop';
  menuBackdrop.setAttribute('aria-hidden', 'true');
  menuBackdrop.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
    menuBackdrop.setPointerCapture(event.pointerId);
  });
  menuBackdrop.addEventListener('pointerup', (event) => event.stopPropagation());
  menuBackdrop.addEventListener('pointercancel', () => { closeMenu(); });
  menuBackdrop.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    closeMenu();
  });
  const speedControls = document.querySelector('.speed-controls');
  const controlsAnchor = document.createComment('speed-controls');
  speedControls.before(controlsAnchor);

  function placeSpeedControls() {
    if (document.body.classList.contains('tower-mode')) document.querySelector('.topbar').appendChild(speedControls);
    else if (document.body.classList.contains('controls-pinned')) document.body.appendChild(speedControls);
    else controlsAnchor.after(speedControls);
  }
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const money = sim.formatMoney;
  let gunfireAudio = null;
  let gunfireEnabled = true;
  function unlockGunfireAudio() {
    if (!gunfireEnabled) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try {
      if (!gunfireAudio) gunfireAudio = new AudioContext();
      if (gunfireAudio.state === 'suspended') gunfireAudio.resume().catch(() => {});
    } catch (_) {
      gunfireAudio = null;
    }
  }
  function playGunfire() {
    const audio = gunfireAudio;
    if (!gunfireEnabled || !audio || audio.state !== 'running') return;
    try {
      const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.18), audio.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        const time = i / audio.sampleRate;
        const burst = time < 0.065 ? time : time >= 0.085 && time < 0.15 ? time - 0.085 : 1;
        samples[i] = (Math.random() * 2 - 1) * Math.exp(-burst * 60) * (burst < 1 ? 1 : 0);
      }
      const source = audio.createBufferSource();
      const gain = audio.createGain();
      source.buffer = buffer;
      gain.gain.value = 0.18;
      source.connect(gain);
      gain.connect(audio.destination);
      source.start();
    } catch (_) {
      // Audio may be unavailable or closed by the browser.
    }
  }
  const crewAvailability = (c) => c.state === 'dead' ? 'Deceased — call the coroner' : c.state === 'hidden' ? 'Hidden in staff floor · awaiting release' : c.state === 'hospital' ? 'At the hospital' : c.state === 'down' ? 'Down — needs help' : c.state === 'toilet' ? 'WC break · ' + Math.ceil(c.wcRemaining) + ' s left' : c.state === 'meal' ? 'Canteen meal · ' + Math.ceil(c.mealRemaining) + ' s left' : c.state === 'sleeping' ? 'Resting in lobby · ' + Math.ceil(c.sleepRemaining) + ' game min left' : c.exhausted ? 'Exhausted · going to lobby quarters' : c.fleeing ? 'Fleeing to lobby · job cancelled' : c.awaitingOrders ? 'Awaiting new orders in lobby' : c.goal && c.goal.intent && c.goal.intent.type === 'sleep' ? 'Going to lobby quarters' : c.goal && c.goal.intent && c.goal.intent.type === 'hide' ? 'Going to staff hideout' : c.goal?.intent?.type === 'restockDispenser' ? (c.goal.intent.stage === 'collect' ? 'Collecting restocking supplies on B1' : (c.goal.intent.kind === 'extinguisher' ? 'Restocking extinguisher cabinet · floor ' : 'Restocking dispenser · floor ') + sim.floorLabel(c.goal.floor)) : typeof c.task === 'number' ? 'Responding to incident' : c.task ? c.task.replace(':', ' ') : c.state === 'idle' ? 'Ready for orders' : c.goal ? 'On the way to floor ' + sim.floorLabel(c.goal.floor) : c.state;
  const crewInjury = (c) => state.incidents.find((inc) => inc.type === 'injury' && inc.crewVictim === c.id);
  function crewConditions(c) {
    if (c.state === 'dead') return [];
    const injury = crewInjury(c);
    const conditions = [];
    if (injury) conditions.push(injury.carAccident ? 'Pre-dead' : (injury.severity || 'serious') + ' injury');
    if (c.terrified > 0) conditions.push('Terrified');
    if (c.ghostRoaches) conditions.push('Ghost roaches');
    if (c.ghostGoo || c.ghostStench) conditions.push('Ghost filth');
    if (c.role === 'security' && c.donutT >= C.TUNING.donutCravingSeconds) conditions.push('Craving donuts');
    if (c.hurt > 0 && !injury) conditions.push('Hurt');
    if (c.exhausted && c.state !== 'sleeping') conditions.push('Exhausted');
    return conditions;
  }
  function crewStatus(c) {
    if (c.slimeyKnockoutT > 0) return locale.t('Knocked out by Slimey') + ' · ' + Math.ceil(c.slimeyKnockoutT) + 's';
    const trapped = state.elevators.find((e) => e.broken && e.riders.includes(c.id));
    if (trapped && c.state === 'dead') return 'Deceased in elevator ' + trapped.id + ' · call rescue team';
    if (trapped && c.state === 'riding') return 'Trapped in elevator ' + trapped.id + (c.hp <= 0 ? ' · unconscious' : '');
    const injury = crewInjury(c);
    if (injury) {
      if (injury.carAccident) return 'Pre-dead · needs revival';
      const severity = injury.severity || 'serious';
      const need = severity === 'serious' ? (injury.stabilized ? 'awaiting ambulance' : 'needs stabilization') :
        severity === 'medium' ? 'needs revival' : 'needs first aid';
      return severity + ' injury · ' + need;
    }
    const effects = crewConditions(c).filter((condition) => condition === 'Terrified' || condition === 'Hurt');
    return effects.concat(crewAvailability(c)).join(' · ');
  }

  function crewAidOptions(victim) {
    const helpers = sim.crewAidHelpers(state, victim.id);
    const dispatch = (id) => {
      const result = sim.dispatchCrewAid(state, victim.id, id);
      showToast(result.msg);
      updateUi();
    };
    return [{ label: 'Send nearest free medic or Advanced Medikit carrier', run: () => dispatch() }]
      .concat(helpers.map((c) => ({
        label: 'Send ' + c.name + (c.item?.type === 'advancedMedkit' ? ' (Advanced Medikit)' : ' (medic)'),
        run: () => dispatch(c.id),
      })));
  }

  function showToast(message) {
    let node = document.querySelector('.toast');
    if (!node) {
      node = document.createElement('div');
      node.className = 'toast';
      node.setAttribute('role', 'status');
      document.body.appendChild(node);
    }
    node.textContent = message;
    node.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { node.hidden = true; }, 2600);
  }

  function addLog(ev) {
    if (!ev || !ev.text) return;
    const list = $('event-log');
    const item = document.createElement('li');
    item.className = ev.kind || 'info';
    const time = document.createElement('time');
    time.textContent = sim.clockText(state) + ' · SHIFT ' + String(state.day).padStart(2, '0');
    item.append(time, document.createTextNode(ev.text));
    list.prepend(item);
    while (list.children.length > 18) list.lastElementChild.remove();
    if (Number.isFinite(ev.floor) && Number.isFinite(ev.x) && !ev.tenantRevolt) {
      renderer.addFloat(ev.text === 'LEVEL UP!' ? { ...ev, text: locale.t(ev.text) } : ev);
    }
  }

  function collectEvents() {
    let revoltMessage = null;
    for (const ev of state.events) {
      addLog(ev);
      if (ev.elevatorFall && !state.over) {
        tenantFocus = null;
        trackedCctv = null;
        trackedCrew = null;
        trackedElevator = ev.elevatorFall;
        canvas.scrollIntoView({ block: 'nearest' });
        $('canvas-hint').textContent = 'Following the falling elevator into the cemetery.';
        updateElevators();
      }
      if (ev.roofStrike && !state.over) {
        trackedCctv = null;
        trackedCrew = null;
        trackedElevator = null;
        updateCrew();
        updateElevators();
        renderer.focusFloor(C.FLOORS - 1, ev.x);
        canvas.scrollIntoView({ block: 'nearest' });
        $('canvas-hint').textContent = 'Incoming roof strike! Watch the roof, then help the injured tenants.';
      }
      if (ev.toiletValveFocus && !state.over) {
        tenantFocus = null;
        trackedCctv = null;
        trackedCrew = null;
        trackedElevator = null;
        renderer.focusFloor(ev.floor, ev.x);
        canvas.scrollIntoView({ block: 'nearest' });
        $('canvas-hint').textContent = locale.t('The toilet valve is shaking a WC!');
      }
      if (ev.towerFallFocus && !state.over) {
        trackedCrew = null;
        trackedElevator = null;
        trackedCctv = 'incident:' + ev.towerFallFocus;
        updateCrew();
        updateElevators();
        $('canvas-hint').textContent = 'Following Silas Voss down the service shaft.';
        canvas.scrollIntoView({ block: 'nearest' });
      }
      if (ev.porkFallFocus && !state.over) {
        tenantFocus = null;
        trackedCrew = null;
        trackedElevator = null;
        trackedCctv = 'incident:' + ev.porkFallFocus;
        updateCrew();
        updateElevators();
        $('canvas-hint').textContent = locale.t('Following Porkhead down the service shaft.');
        canvas.scrollIntoView({ block: 'nearest' });
      }
      if (ev.porkFallLanded && trackedCctv === 'incident:' + ev.porkFallLanded && !state.over) {
        trackedCctv = null;
        renderer.focusFloor(ev.floor, ev.x);
        updateCctv();
      }
      if (ev.dumpFocus && !state.over) {
        tenantFocus = null;
        trackedCrew = null;
        trackedElevator = null;
        trackedCctv = 'incident:' + ev.dumpFocus;
        updateCrew();
        updateElevators();
        const falling = state.incidents.find((inc) => inc.id === ev.dumpFocus);
        $('canvas-hint').textContent = locale.t(falling?.peeFlight ?
          'Following the falling pee down the service shaft.' : 'Following the falling poo down the service shaft.');
        canvas.scrollIntoView({ block: 'nearest' });
      }
      if (ev.dumpLanded && trackedCctv === 'incident:' + ev.dumpLanded && !state.over) {
        trackedCctv = null;
        renderer.focusFloor(ev.floor, ev.x);
        updateCctv();
      }
      if (ev.scorecarderFallFocus && !state.over) {
        tenantFocus = null;
        trackedCrew = null;
        trackedElevator = null;
        trackedCctv = 'person:' + ev.scorecarderFallFocus;
        updateCrew();
        updateElevators();
        $('canvas-hint').textContent = locale.t('Following Scorecarder down the service shaft.');
        canvas.scrollIntoView({ block: 'nearest' });
      }
      if (ev.scorecarderFallLanded && trackedCctv === 'person:' + ev.scorecarderFallLanded && !state.over) {
        trackedCctv = null;
        renderer.focusFloor(ev.floor, ev.x);
        updateCctv();
      }
      if (ev.towerSceneFocus && !state.over) {
        trackedCrew = null;
        trackedElevator = null;
        trackedCctv = null;
        renderer.focusFloor(ev.floor, ev.x);
        canvas.scrollIntoView({ block: 'nearest' });
      }
      if (ev.tenantRevolt && !state.over && state.upgrades.focusUnderPressure) {
        revoltMessage = ev.text;
      } else if (ev.tenantRevolt && !state.over) {
        const previous = tenantFocus ? tenantFocus.previous : {
          cx: renderer.view.cx, cy: renderer.view.cy, zoom: renderer.view.zoom,
        };
        tenantFocus = { id: ev.tenantRevolt, until: elapsed + 3, previous };
        revoltMessage = ev.text;
        canvas.scrollIntoView({ block: 'nearest' });
      }
      if (ev.impact) renderer.view.shake = 1.2;
      if (ev.crossover) renderer.addCrossover(ev);
      if (ev.kind === 'scuffle') renderer.addScuffle(ev);
      if (ev.kind === 'slap' || ev.kind === 'calming') renderer.addSlap(ev);
      if (ev.kind === 'blood') renderer.addBlood(ev);
      if (ev.kind === 'alienExplosion') renderer.addAlienExplosion(ev);
      if (ev.kind === 'slimeyReturn') renderer.addSlimeyReturn(ev);
      if (ev.kind === 'gunfire' || (ev.kind === 'sfx' && ev.sfx === 'gunfire')) playGunfire();
      if (ev.kind === 'animalCaught') renderer.addAnimalCatch(ev);
      if (ev.kind === 'vending') dispenserQueue.push({ state, event: ev });
      if (ev.kind === 'enginePanel') showEnginePanel(ev);
      if (ev.kind === 'temperaturePanel') showTemperaturePanel(ev);
      if (ev.kind === 'super' || ev.kind === 'alarm' || ev.kind === 'horror') {
        if (ev.text) showToast(ev.text);
      }
    }
    if (revoltMessage) showToast(revoltMessage);
    state.events.length = 0;
  }

  function dispenserItemLabel(machine, key) {
    return C.ITEMS[key].icon + ' ' + locale.t(C.ITEMS[key].name) + ' — ' + money(sim.price(state, C.ITEMS[key].price)) +
      (machine.stock[key] === 0 ? ' · ' + locale.t('Out of stock') : '');
  }

  function showDispenserOptions(ev) {
    const crew = state.crew.find((person) => person.id === ev.crew);
    const machine = state.dispensers[ev.dispenser];
    if (!crew || !machine || crew.goal?.intent?.type !== 'dispenserWait' || crew.goal.intent.index !== ev.dispenser) return;
    if ($('dispenser-manager-sync').checked) {
      const manager = state.crew.find((person) => person.role === 'manager' &&
        !['dead', 'hidden', 'hospital'].includes(person.state));
      if (manager) {
        extraSelected.clear();
        selectPatrol(null);
        selectedCrew = manager.id;
        renderer.view.selected = manager.id;
        renderer.view.selectedExtra = [];
        renderer.view.selectedPatrol = [];
        focusCrewMember(manager);
        updateCrew();
      } else showToast('No manager available to sync.');
    }
    const options = Object.keys(C.ITEMS).filter((key) => !C.ITEMS[key].cabinet && C.ITEMS[key].roles.includes(crew.role) &&
      (!C.ITEMS[key].requires || state.upgrades[C.ITEMS[key].requires]));
    openMenu(12, 12, options.map((key) => ({
      label: dispenserItemLabel(machine, key),
      dispenserItem: key,
      outOfStock: machine.stock[key] === 0,
      run: () => {
        const result = sim.buyItem(state, crew.id, ev.dispenser, key);
        showToast(result.msg);
      },
    })));
    dispenserMenu = { state, crew: crew.id, index: ev.dispenser };
  }

  function showEnginePanel(ev) {
    const crew = state.crew.find((person) => person.id === ev.crew);
    if (!sim.enginePanelReach(state, crew)) return;
    const faults = sim.engineFaults(state);
    const options = faults.length ? faults.map((e) => ({
      label: 'Elevator ' + e.id + ' · stuck · occupants: ' + e.riders.length,
      useful: false,
    })) : [{ label: 'No stuck elevators or trapped occupants.', useful: false }];
    options.push(state.upgrades.engineOverride1 ? {
      label: state.engineOverrideActive ? 'Disable engine override' : 'Enable engine override (+15% speed and wear)',
      run: () => showToast(sim.setEngineOverride(state, crew.id, !state.engineOverrideActive).msg),
    } : { label: 'Engine Override Tier 1 not purchased', useful: false });
    openMenu(12, 12, options);
  }

  function showTemperaturePanel(ev) {
    const crew = state.crew.find((person) => person.id === ev.crew);
    if (!sim.temperaturePanelReach(state, crew)) return;
    const options = [];
    for (const e of state.elevators) {
      for (const [mode, upgrade, label] of [['heat', 'cabinHeaters', 'Heat'], ['cool', 'cabinCooling', 'Cool']]) {
        if (!state.upgrades[upgrade]) continue;
        const status = e.temperatureBoost ? ' · ' + locale.t(e.temperatureBoost.mode === 'heat' ? 'Heating' : 'Cooling') + ' ' + Math.ceil(e.temperatureBoost.remaining) + 's' : '';
        options.push({
          label: locale.t(label) + ' ' + locale.t('Elevator') + ' ' + e.id + ' · ' + Math.round(e.temperature) + '°C' + status,
          useful: !e.possessed,
          run: () => showToast(sim.setTemperatureBoost(state, crew.id, e.id, mode).msg),
        });
      }
    }
    openMenu(12, 12, options);
  }

  function updateHeader() {
    if (document.activeElement !== $('difficulty')) $('difficulty').value = state.difficulty;
    $('day').textContent = state.endlessNight ?
      String(state.day).padStart(2, '0') + ' · ' + locale.t('ENDLESS NIGHT') :
      String(state.day).padStart(2, '0') + ' / ' + C.TUNING.lastDay;
    $('clock').textContent = sim.clockText(state);
    $('money').textContent = money(state.money);
    $('joy').textContent = Math.floor(state.joyTotal).toLocaleString();
    $('shp').textContent = Math.floor(state.shp).toLocaleString();
    const cashPenalty = Math.round(sim.shpCashPenalty(state) * 100);
    $('shp').title = cashPenalty ? locale.t('Trip cash reduced by SHP: -') + cashPenalty + '%' : '';
    $('shp').classList.toggle('shp-draining', cashPenalty > 0);
    const superPct = Math.min(100, Math.floor(state.superBar || 0));
    $('super').textContent = state.superBoostT > 0 ? 'ACTIVE · ' + Math.ceil(state.superBoostT) + 's' : state.superT > 0 ? 'ACTIVE' : superPct + '%';
    $('super-fill').style.width = (state.superBoostT > 0 || state.superT > 0 ? 100 : superPct) + '%';
    $('incident-count').textContent = state.incidents.length;
    $('hud-incident-count').textContent = state.incidents.length;
    document.querySelector('[data-hud-section="incidents-section"]').classList.toggle('has-incidents', state.incidents.length > 0);
    $('pause').textContent = paused ? '▶ RESUME' : 'Ⅱ PAUSE';
  }

  function addDoorCombatControls(card, actor) {
    const owned = state.doorCombatTraining[actor === state.vale ? 'vale' : actor.rank];
    const controls = document.createElement('span');
    controls.className = 'crew-conditions';
    const unavailable = state.over || state.won || state.dayEnded || actor.hp <= 0 ||
      (actor === state.vale ? actor.phase === 'leaving' : state.invasion.patrol.phase !== 'hunt');
    const actions = owned ? [['cover', actor.doorCover ? 'CHANGE COVER' : 'TAKE DOOR COVER'],
      ...(actor.coverOrder || actor.doorCover ? [['out', 'LEAVE DOOR COVER']] : [])] : [['buy', 'DOOR COMBAT · $1000']];
    for (const [action, label] of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.crewFocus = 'door-' + action + '-' + actor.id;
      button.dataset.doorAct = action;
      button.textContent = locale.t(label);
      button.disabled = !!unavailable;
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        if (action === 'cover') {
          cancelPendingCanvasTap();
          minePlacementMember = null;
          bodySnatchSelection = null;
          closeMenu();
          showToast(locale.t(sim.orderNearestDoorCover(state, actor.id).msg));
          updateCrew();
        } else {
          showToast(locale.t((action === 'buy' ? sim.buyDoorCombat(state, actor.id) :
            sim.exitDoorCover(state, actor.id)).msg));
        }
        updateCrew();
      });
      controls.appendChild(button);
    }
    if (actor.doorCover || actor.coverOrder || actor.doorKoT > 0) {
      const status = document.createElement('small');
      status.textContent = locale.t(actor.doorKoT > 0 ? 'Knocked out of cover' :
        actor.doorCover ? 'In door cover · handgun' : 'Moving to door cover');
      controls.appendChild(status);
    }
    card.appendChild(controls);
  }

  function updateCrew() {
    if (crewPointers.size) {
      crewUpdatePending = true;
      return;
    }
    if (document.activeElement?.matches('#crew-list :is(input, select)[data-crew-focus]')) return;
    crewUpdatePending = false;
    if (selectedVale && !state.vale) {
      selectedVale = false;
      renderer.view.selectedVale = false;
      renderer.view.selected = selectedCrew;
    }
    const wasTracking = trackedCrew !== null;
    if (trackedCrew !== selectedCrew) trackedCrew = null;
    const patrol = state.invasion?.patrol;
    if (patrol && (patrol.phase === 'hunt' || patrol.members.some((m) => m.hp <= 0))) {
      const hadPatrolSelection = selectedPatrol.size > 0;
      for (const id of selectedPatrol) {
        if (!patrol.members.some((m) => m.id === id && m.hp > 0 && m.state !== 'reviving')) selectedPatrol.delete(id);
      }
      renderer.view.selectedPatrol = [...selectedPatrol];
      if (hadPatrolSelection && !selectedPatrol.size) renderer.view.selected = selectedCrew;
    } else if (selectedPatrol.size) {
      selectPatrol(null);
    }
    const list = $('crew-list');
    const focusKey = list.contains(document.activeElement) ? document.activeElement.dataset.crewFocus : null;
    list.innerHTML = '';
    state.crew.forEach((c) => {
      const def = C.ROLES[c.role];
      const button = document.createElement('button');
      button.dataset.crewFocus = 'crew-' + c.id;
      button.title = locale.t('Click or tap to select. Double-click or double-tap to focus.');
      button.className = 'crew-card' + (!selectedVale && !selectedPatrol.size && (c.id === selectedCrew || extraSelected.has(c.id)) ? ' selected' : '') + (c.state === 'sleeping' ? ' resting' : '') + (c.state === 'hidden' ? ' hidden-crew' : '');
      const conditions = crewConditions(c).map((condition) => '<span class="crew-condition">' + escapeHtml(condition) + '</span>').join('');
      const levelCap = sim.crewLevelCap(c);
      const maxLevel = c.level >= levelCap;
      const previous = C.TUNING.crewXpThresholds[c.level - 1];
      const needed = maxLevel ? sim.crewBonusXpRequired(c) : C.TUNING.crewXpThresholds[c.level] - previous;
      const earned = maxLevel ? c.bonusXp : c.xp - previous;
      const xp = maxLevel ? 'MAX LEVEL' + (c.bonusLevels ? ' · BONUS +' + c.bonusLevels : '') +
        ' · ' + earned + '/' + needed + ' XP TO BONUS' : earned + '/' + needed + ' XP TO LV ' + (c.level + 1);
      const task = c.goal?.intent;
      const restocking = task?.type === 'restockDispenser' && task.stage === 'working';
      const spraying = task?.type === 'use' && task.progress !== undefined && c.item?.type === 'extinguisher';
      const workSeconds = spraying ? C.EXTINGUISH_SECONDS : C.RESTOCK_SECONDS;
      const restockLabel = locale.t(spraying ? 'Extinguishing progress' : 'Restocking progress') + ' · ' + (restocking || spraying ? Math.floor(task.progress / workSeconds * 100) : 0) + '%';
      button.innerHTML = '<span class="crew-icon">' + def.icon + '</span><span class="crew-copy"><strong>' + escapeHtml(c.name) + ' · LV ' + c.level + '</strong><small>' + escapeHtml(def.name) + ' · ' + escapeHtml(crewStatus(c)) + '</small><span class="crew-xp">' + xp + '</span><progress class="crew-progress" value="' + earned + '" max="' + needed + '" aria-label="' + escapeHtml(c.name) + ' level progress: ' + xp + '"></progress>' +
        (restocking || spraying ? '<span class="restock-label">' + escapeHtml(restockLabel) + '</span><progress class="restock-progress" value="' + task.progress + '" max="' + workSeconds + '" aria-label="' + escapeHtml(restockLabel) + '"></progress>' : '') +
        (conditions ? '<span class="crew-conditions">' + conditions + '</span>' : '') + '</span><span class="crew-health">HP ' + Math.ceil(c.hp) + '/' + sim.crewMax(c) + '<br><span' + (c.stamina <= 25 && c.state !== 'sleeping' ? ' class="low-stamina"' : '') + '>STA ' + Math.ceil(c.stamina) + '/' + sim.crewMax(c) + '</span></span>';
      button.addEventListener('click', (event) => {
        if (trackedElevator !== null || trackedCctv !== null) {
          trackedCctv = null;
          trackedElevator = null;
          $('canvas-hint').textContent = 'Tracking stopped · select crew or drag to pan.';
          updateElevators();
        }
        if (event.ctrlKey || event.shiftKey || event.metaKey) {
          lastCrewClick = null;
          toggleCrewSelect(c.id);
          updateCrew();
          return;
        }
        extraSelected.clear();
        renderer.view.selectedExtra = [];
        selectPatrol(null);
        selectedCrew = c.id;
        renderer.view.selected = c.id;
        updateElevators();
        const doubleClick = !event.altKey && event.detail > 0 && lastCrewClick && lastCrewClick.id === c.id &&
          event.timeStamp >= lastCrewClick.time && event.timeStamp - lastCrewClick.time <= 500 &&
          Math.hypot(event.clientX - lastCrewClick.x, event.clientY - lastCrewClick.y) <= 32;
        lastCrewClick = !event.altKey && event.detail > 0 && !doubleClick ?
          { id: c.id, time: event.timeStamp, x: event.clientX, y: event.clientY } : null;
        if (doubleClick) focusCrewMember(c);
        updateCrew();
      });
      list.appendChild(button);
    });
    if (state.valeUnlocked) {
      const m = state.vale;
      const level = sim.valeLevel(state.valeXp);
      const thresholds = C.TUNING.valeXpThresholds;
      const maxLevel = level === thresholds.length;
      const earned = maxLevel ? 1 : state.valeXp - thresholds[level - 1];
      const needed = maxLevel ? 1 : thresholds[level] - thresholds[level - 1];
      const xp = maxLevel ? locale.t('MAX LEVEL') + ' · ' + state.valeXp + ' XP' :
        earned + '/' + needed + ' XP ' + locale.t('TO LV') + ' ' + (level + 1);
      const targets = m && level >= 3 ? sim.valeKnockoutTargets(state) : [];
      const attackTargets = m ? sim.valeAttackTargets(state) : [];
      const explosiveTargets = m ? sim.valeExplosiveTargets(state) : [];
      const explosiveLabel = (type, label) => locale.t(label) + ' · ' + sim.patrolWeapons[type].stamina +
        ' STA · ' + locale.t('Cooldown') + ' ' + Math.ceil(state.valeWeaponCooldowns[type]) + 's' +
        (type === 'mine' ? '' : ' · ' + locale.t('Range') + ' ' + sim.patrolWeapons[type].range);
      if (!explosiveTargets.some((target) => target.kind + ':' + target.id === selectedValeExplosiveTarget)) {
        selectedValeExplosiveTarget = explosiveTargets.length ? explosiveTargets[0].kind + ':' + explosiveTargets[0].id : '';
      }
      if (!attackTargets.some((target) => target.kind + ':' + target.id === selectedValeAttackTarget)) {
        selectedValeAttackTarget = attackTargets.length ? attackTargets[0].kind + ':' + attackTargets[0].id : '';
      }
      const selectedTarget = targets.some((target) => target.kind + ':' + target.id === selectedValeTarget) ?
        selectedValeTarget : targets.length ? targets[0].kind + ':' + targets[0].id : '';
      selectedValeTarget = selectedTarget;
      const card = document.createElement('div');
      card.className = 'crew-card patrol-card vale-card' + (selectedVale ? ' selected' : '');
      card.dataset.crewFocus = 'vale-card';
      card.tabIndex = m ? 0 : -1;
      card.setAttribute('role', 'group');
      card.setAttribute('aria-label', 'Marcus Vale');
      card.title = locale.t('Click to select. Double-click or tap to focus.');
      card.innerHTML = '<span class="crew-icon">🔧</span><span class="crew-copy"><strong>Marcus Vale · LV ' + level +
        '</strong><small>' + escapeHtml(locale.t(!m ? 'Available to call' : m.phase === 'hiding' ? 'In hiding · on call' :
          m.phase === 'leaving' ? 'Returning to lobby' : 'Fighting')) + '</small><span class="crew-xp">' + xp +
        '</span><progress class="crew-progress" value="' + earned + '" max="' + needed +
        '" aria-label="' + escapeHtml(locale.t('Marcus Vale level progress') + ': ' + xp) + '"></progress></span>' +
        (m ? '<span class="crew-health">HP ' + Math.ceil(m.hp) + '/' + m.maxHp + '<br>STA ' +
          Math.ceil(m.stamina) + '/' + m.maxStamina + '</span>' : '') +
        (m ? '<span class="crew-conditions"><select data-crew-focus="vale-weapon" aria-label="' +
          escapeHtml(locale.t('Marcus weapon')) + '"' +
          (m.hp <= 0 || m.phase === 'leaving' ? ' disabled' : '') + '>' +
          [['auto', 'Automatic weapon'], ['pistol', 'Pistol'], ...(state.upgrades.valeRocket ? [['rocket', 'Rocket launcher']] : []),
            ...(state.upgrades.patrolMinigun ? [['minigun', 'Minigun']] : [])]
            .map(([value, label]) => '<option value="' + value + '"' + (m.weapon === value ? ' selected' : '') +
              '>' + escapeHtml(locale.t(label)) + '</option>').join('') + '</select></span>' : '') +
        (m ? '<span class="crew-conditions"><select data-crew-focus="vale-attack-target" aria-label="' +
          escapeHtml(locale.t('Marcus attack target')) + '">' +
          attackTargets.map((target) => '<option value="' + target.kind + ':' + target.id + '"' +
            (target.kind + ':' + target.id === selectedValeAttackTarget ? ' selected' : '') + '>' +
            escapeHtml(target.name + ' · floor ' + target.floor) + '</option>').join('') +
          '</select><button type="button" data-vale-act="attack"' +
          (!attackTargets.length || m.hp <= 0 || m.phase === 'leaving' || m.manualHidden ? ' disabled' : '') +
          '>' + escapeHtml(locale.t('ATTACK TARGET')) + '</button></span>' : '') +
        (m && (state.upgrades.patrolBomb || state.upgrades.patrolDynamite) ?
          '<span class="crew-conditions"><select data-crew-focus="vale-explosive-target" aria-label="' +
          escapeHtml(locale.t('Marcus explosive target')) + '">' +
          explosiveTargets.map((target) => '<option value="' + target.kind + ':' + target.id + '"' +
            (target.kind + ':' + target.id === selectedValeExplosiveTarget ? ' selected' : '') + '>' +
            escapeHtml(target.name + ' · floor ' + target.floor) + '</option>').join('') + '</select>' +
          (state.upgrades.patrolBomb ? '<button type="button" data-crew-focus="vale-bomb" data-vale-act="bomb" title="' +
            escapeHtml(locale.t('Placement range') + ': ' + sim.patrolWeapons.bomb.range) + '"' +
            (!explosiveTargets.length || m.hp <= 0 || m.phase === 'leaving' || m.manualHidden ||
              m.stamina < sim.patrolWeapons.bomb.stamina || state.valeWeaponCooldowns.bomb > 0 ? ' disabled' : '') + '>' +
            escapeHtml(explosiveLabel('bomb', 'BOMB')) + '</button>' : '') +
          (state.upgrades.patrolDynamite ? '<label>' + escapeHtml(locale.t('Fuse (s)')) +
            '<input type="number" min="3" max="120" step="1" data-crew-focus="vale-fuse" aria-label="' +
            escapeHtml(locale.t('Dynamite fuse seconds')) + '" value="' + escapeHtml(valeDynamiteFuse) + '">' +
            '</label><button type="button" data-crew-focus="vale-dynamite" data-vale-act="dynamite" title="' +
            escapeHtml(locale.t('Placement range') + ': ' + sim.patrolWeapons.dynamite.range) + '"' +
            (!explosiveTargets.length || m.hp <= 0 || m.phase === 'leaving' || m.manualHidden ||
              m.stamina < sim.patrolWeapons.dynamite.stamina || state.valeWeaponCooldowns.dynamite > 0 ? ' disabled' : '') + '>' +
            escapeHtml(explosiveLabel('dynamite', 'DYNAMITE')) + '</button>' : '') + '</span>' : '') +
        (m && state.upgrades.patrolPooMine ? '<span class="crew-conditions"><label>' + escapeHtml(locale.t('Floor')) +
          '<input type="number" min="-2" max="' +
          (C.FLOORS - 1) + '" step="1" data-crew-focus="vale-mine-floor" aria-label="' +
          escapeHtml(locale.t('Mine floor')) + '" value="' + escapeHtml(valeMineFloor) + '"></label>' +
          '<label>' + escapeHtml(locale.t('Position')) +
          '<input type="number" min="0" max="' + (C.WORLD_W - 1) + '" step="1" data-crew-focus="vale-mine-x" aria-label="' +
          escapeHtml(locale.t('Mine horizontal position')) + '" value="' + escapeHtml(valeMineX) + '"></label>' +
          '<button type="button" data-crew-focus="vale-mine" data-vale-act="mine"' +
          (m.hp <= 0 || m.phase === 'leaving' || m.manualHidden || m.stamina < sim.patrolWeapons.mine.stamina ||
            state.valeWeaponCooldowns.mine > 0 ? ' disabled' : '') + '>' +
          escapeHtml(explosiveLabel('mine', 'PLANT MINE')) + '</button></span>' : '') +
        (m && level >= 3 ? '<span class="crew-conditions"><select data-crew-focus="vale-target" aria-label="' +
          escapeHtml(locale.t('Kungfuriior target')) + '">' +
          targets.map((target) => '<option value="' + target.kind + ':' + target.id + '"' +
            (target.kind + ':' + target.id === selectedTarget ? ' selected' : '') + '>' +
            escapeHtml(target.name + ' · floor ' + target.floor) + '</option>').join('') +
          '</select><button type="button" data-vale-act="kungfuriior"' +
          (!targets.length || !['active', 'hiding'].includes(m.phase) || m.manualHidden || m.hp <= 0 ||
            m.stamina < C.TUNING.valeKungfuriiorStamina ? ' disabled' : '') +
          '>' + escapeHtml(locale.t('KUNGFURIIOR')) + '</button></span>' : '') +
        (m && level >= 5 ? '<span class="crew-conditions"><button type="button" data-crew-focus="vale-hide" data-vale-act="' +
          (m.manualHidden ? 'orderOut' : 'hide') + '"' +
          (!m.manualHidden && (!['active', 'hiding'].includes(m.phase) || m.hp <= 0 ||
            m.stamina < C.TUNING.valeHideStamina ||
            state.valeAbilityCooldowns.hide > 0) ? ' disabled' : '') + '>' +
          (m.manualHidden ? locale.t('ORDER OUT') : locale.t('HIDE') + (state.valeAbilityCooldowns.hide > 0 ?
            ' · ' + Math.ceil(state.valeAbilityCooldowns.hide) + 's' : '')) + '</button>' +
          (level >= 7 ? '<button type="button" data-crew-focus="vale-revival" data-vale-act="revival"' +
            (state.valeAbilityCooldowns.revival > 0 || m.stamina < C.TUNING.valeRevivalStamina ||
              (m.phase !== 'active' && m.phase !== 'hiding' && !m.woundedRetreat) ? ' disabled' : '') +
            '>' + escapeHtml(locale.t('REVIVAL')) + (state.valeAbilityCooldowns.revival > 0 ?
              ' · ' + Math.ceil(state.valeAbilityCooldowns.revival) + 's' : '') + '</button>' : '') +
          '</span>' : '');
      card.querySelector('[data-crew-focus="vale-target"]')?.addEventListener('change', (event) => {
        selectedValeTarget = event.target.value;
      });
      card.querySelector('[data-crew-focus="vale-attack-target"]')?.addEventListener('change', (event) => {
        selectedValeAttackTarget = event.target.value;
      });
      card.querySelector('[data-crew-focus="vale-explosive-target"]')?.addEventListener('change', (event) => {
        selectedValeExplosiveTarget = event.target.value;
      });
      card.querySelector('[data-crew-focus="vale-fuse"]')?.addEventListener('input', (event) => {
        valeDynamiteFuse = event.target.value;
      });
      card.querySelector('[data-crew-focus="vale-mine-floor"]')?.addEventListener('input', (event) => {
        valeMineFloor = event.target.value;
      });
      card.querySelector('[data-crew-focus="vale-mine-x"]')?.addEventListener('input', (event) => {
        valeMineX = event.target.value;
      });
      card.querySelector('[data-crew-focus="vale-weapon"]')?.addEventListener('change', (event) => {
        showToast(locale.t(sim.selectValeWeapon(state, event.target.value).msg));
        updateUi();
      });
      card.querySelectorAll('[data-vale-act]').forEach((button) => button.addEventListener('click', () => {
        let result;
        if (['bomb', 'dynamite'].includes(button.dataset.valeAct) && selectedValeExplosiveTarget) {
          const [kind, id] = selectedValeExplosiveTarget.split(':');
          result = sim.orderValeExplosive(state, { type: button.dataset.valeAct, kind, id: Number(id),
            fuse: valeDynamiteFuse === '' ? NaN : Number(valeDynamiteFuse) });
        } else if (button.dataset.valeAct === 'mine') {
          result = sim.orderValeExplosive(state, { type: 'mine',
            floor: valeMineFloor === '' ? NaN : Number(valeMineFloor),
            x: valeMineX === '' ? NaN : Number(valeMineX) });
        } else if (button.dataset.valeAct === 'attack' && selectedValeAttackTarget) {
          const [kind, id] = selectedValeAttackTarget.split(':');
          result = sim.orderValeAttack(state, kind, Number(id));
        } else if (button.dataset.valeAct === 'kungfuriior' && selectedValeTarget) {
          const [kind, id] = selectedValeTarget.split(':');
          result = sim.useValeKungfuriior(state, kind, Number(id));
        } else if (button.dataset.valeAct === 'hide') result = sim.useValeHide(state);
        else if (button.dataset.valeAct === 'orderOut') result = sim.orderValeOut(state);
        else if (button.dataset.valeAct === 'revival') result = sim.useValeRevival(state);
        if (result) showToast(locale.t(result.msg));
        updateUi();
      }));
      card.addEventListener('click', (event) => {
        if (!m || event.target.closest('button, input, select, label')) return;
        handleValeSelection(event);
      });
      card.addEventListener('keydown', (event) => {
        if (!m || event.target !== card || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        handleValeSelection(event);
      });
      if (m) addDoorCombatControls(card, m);
      list.appendChild(card);
    }
    if (patrol) {
      const activeMembers = patrol.members.filter((m) => m.hp > 0 && m.state !== 'reviving');
      const all = document.createElement('button');
      all.type = 'button';
      all.className = 'crew-card patrol-card' + (activeMembers.length && activeMembers.every((m) => selectedPatrol.has(m.id)) ? ' selected' : '');
      all.disabled = !activeMembers.length || patrol.phase !== 'hunt';
      all.dataset.crewFocus = 'patrol-all';
      all.setAttribute('aria-label', locale.t('Select whole Star Patrol. Double-click to focus the group.'));
      all.innerHTML = '<span class="crew-icon">🪖</span><span class="crew-copy"><strong>SELECT WHOLE STAR PATROL</strong><small>Double-click to focus the group</small></span>';
      all.addEventListener('click', (event) => {
        selectPatrol('all');
        if (event.detail === 0 || patrolFocusDoubleClick('all', event)) focusPatrol(activeMembers);
        else $('canvas-hint').textContent = 'Star Patrol selected · click to move, or click an alien or NPC for actions.';
        updateCrew();
      });
      list.appendChild(all);
      patrol.members.forEach((m) => {
        const card = document.createElement('div');
        card.className = 'crew-card patrol-card' + (selectedPatrol.has(m.id) ? ' selected' : '');
        const fallen = m.hp <= 0 || m.state === 'dead';
        const reviving = m.state === 'reviving';
        const ambulance = state.spaceAmbulance;
        const awaitingAmbulance = ambulance?.patientId === m.id || ambulance?.queue.includes(m.id);
        const assignedCarrier = m.rescueCarrier != null;
        const canFocus = !reviving && !m.aboard && (fallen || !['landing', 'takeoff', 'gone'].includes(patrol.phase));
        const phaseStatus = {
          landing: 'Arriving in Eagle 5',
          deploy: 'Deploying in the tower',
          leaving: m.aboard ? 'Aboard Eagle 5' : 'Returning to Eagle 5',
          takeoff: 'Aboard Eagle 5',
          gone: 'Departed in Eagle 5',
        }[patrol.phase];
        const order = reviving ? 'In space ambulance · ' +
          Math.ceil(Math.max(0, C.TUNING.spaceAmbulanceTreatment - ambulance.timer)) + 's' :
          fallen ? awaitingAmbulance ? 'Awaiting space ambulance' : m.draggedBy ? 'Being dragged to rubbish collection' :
          assignedCarrier ? 'Carrier on the way' : 'Fallen: drag to rubbish collection' :
          phaseStatus ? locale.t(phaseStatus) :
          m.eatT > 0 ? 'eating a hamburger' : m.order ?
            ({ npcKnockout: locale.t('Knock out NPC'), npcIntimidate: locale.t('Intimidate NPC · 20 stamina'),
              npcShoot: locale.t('Shoot holiday visitor') }[m.order.type] || m.order.type) : 'idle';
        const burger = patrol.phase === 'hunt' && !fallen && !reviving && m.stamina <= 0 && !(m.eatT > 0);
        const trick = patrol.phase === 'hunt' && !fallen && !reviving && m.rank === 'captain' && patrol.holdFire && !patrol.finale;
        const level = Math.max(1, Math.min(9, m.level || 1));
        const thresholds = C.TUNING.patrolXpThresholds || [0, 10, 25, 45, 70, 100, 140, 190, 250];
        const maxLevel = level === 9;
        const earned = Math.max(0, (m.xp || 0) - thresholds[level - 1]);
        const needed = maxLevel ? 1 : thresholds[level] - thresholds[level - 1];
        const xp = maxLevel ? 'MAX LEVEL · ' + (m.xp || 0) + ' XP' : earned + '/' + needed + ' XP TO LV ' + (level + 1);
        card.innerHTML = '<button type="button" class="crew-icon" data-focus-icon="true" data-crew-focus="patrol-icon-' + m.id + '" aria-label="' + escapeHtml(locale.t('Double-click to focus') + ' ' + m.name) + '" title="' + escapeHtml(locale.t('Double-click to focus')) + '"' + (canFocus ? '' : ' disabled') + '>🪖</button><span class="crew-copy"><strong>' + escapeHtml(m.name) + ' · LV ' + level + '</strong><small>Star Patrol ' + (m.rank === 'captain' ? 'captain' : 'recruit') + ' · ' + escapeHtml(order) + '</small><span class="crew-xp">' + xp + '</span><progress class="crew-progress" value="' + (maxLevel ? 1 : earned) + '" max="' + needed + '" aria-label="' + escapeHtml(m.name + ' level progress: ' + xp) + '"></progress>' +
          '<span class="crew-conditions">' + (fallen && !reviving && !assignedCarrier && !awaitingAmbulance ? '<button type="button" data-act="drag">SPACE AMBULANCE</button>' : '') +
          (!fallen && !reviving && patrol.phase === 'hunt' ? '<button type="button" data-act="group" data-crew-focus="patrol-group-' + m.id +
            '" aria-pressed="' + selectedPatrol.has(m.id) + '">' +
            locale.t(selectedPatrol.has(m.id) ? 'REMOVE FROM GROUP' : 'ADD TO GROUP') + '</button>' : '') +
          (!fallen && !reviving && patrol.phase === 'hunt' ? '<button type="button" data-act="autoAttack" data-crew-focus="patrol-auto-' + m.id +
            '" aria-pressed="' + !!m.autoAttack + '" title="' +
            escapeHtml(locale.t('Automatically shoot nearby visible aliens on the same floor when idle. Manual orders and cease-fires take priority.')) +
            '"' + (patrol.phase !== 'hunt' || state.over || state.won || state.dayEnded ? ' disabled' : '') + '>' +
            (m.autoAttack ? 'STOP AUTO ATTACK' : 'AUTO ATTACK') + '</button>' : '') +
          (!fallen && !reviving && patrol.phase === 'hunt' && state.upgrades.patrolPooMine ?
            '<button type="button" data-act="placeMine" data-crew-focus="patrol-mine-' + m.id + '"' +
            (state.over || state.won || state.dayEnded ? ' disabled' : '') + '>' +
            escapeHtml(locale.t('PLACE POO MINE')) + '</button>' : '') +
          (state.slimeyGrenades.some((g) => g.floor === m.floor && Math.abs(g.x - m.x) <= 12 &&
            state.incidents.some((i) => i.type === 'slimey' && i.hp > 0 && i.mode !== 'landing' &&
              (g.bossId === undefined || g.bossId === i.id))) &&
            !fallen && patrol.phase === 'hunt' ? '<button type="button" data-act="returnPoo">RETURN POO GRENADE</button>' : '') +
          (burger ? '<button type="button" data-act="burger">🍔 BURGER</button>' : '') + (trick ? '<button type="button" data-act="trick">ASK FOR TRICK</button>' : '') + '</span></span>' +
          '<span class="crew-health">HP ' + Math.ceil(m.hp) + '/' + m.maxHp + '<br>STA ' + Math.ceil(m.stamina) + '/' + m.maxStamina + '</span>';
        card.tabIndex = 0;
        addDoorCombatControls(card, m);
        card.setAttribute('role', 'group');
        card.setAttribute('aria-label', m.name + ' · Star Patrol');
        card.title = locale.t('Click or tap to select only this member. Double-click or double-tap to focus. Use group buttons to add or remove members.');
        card.dataset.crewFocus = 'patrol-card-' + m.id;
        card.addEventListener('click', (event) => {
          const act = event.target.dataset && event.target.dataset.act;
          if (act === 'returnPoo') {
            showToast(sim.returnSlimeyGrenade(state, m.id).msg);
          } else if (act === 'drag') {
            openPatrolRescueMenu(event.clientX, event.clientY, m);
          } else if (act === 'group') {
            handlePatrolSelection(m.id, { ctrlKey: true });
          } else if (act === 'autoAttack') {
            showToast(sim.patrolCommand(state, m.id, { type: 'autoAttack', enabled: !m.autoAttack }).msg);
          } else if (act === 'placeMine') {
            startPatrolMinePlacement(m);
          } else if (act) {
            showToast(sim.patrolCommand(state, m.id, { type: act }).msg);
          } else if (fallen || reviving) {
            if (canFocus) focusPatrol([m]);
          } else if (patrol.phase !== 'hunt') {
            if (canFocus) focusPatrol([m]);
          } else if (event.target.closest('[data-focus-icon]')) {
            if (event.detail === 0) {
              selectPatrol(m.id);
              focusPatrol([m]);
            } else {
              handlePatrolSelection(m.id, event);
            }
          } else {
            handlePatrolSelection(m.id, event);
          }
          updateCrew();
        });
        card.addEventListener('keydown', (event) => {
          if (event.target !== card || !['Enter', ' '].includes(event.key)) return;
          event.preventDefault();
          if (fallen || reviving) {
            if (!reviving) openPatrolRescueMenu(event.clientX || 20, event.clientY || 100, m);
            return;
          }
          if (patrol.phase !== 'hunt') {
            if (canFocus) focusPatrol([m]);
            return;
          }
          handlePatrolSelection(m.id, event);
          updateCrew();
        });
        list.appendChild(card);
      });
    }
    if (focusKey) Array.from(list.querySelectorAll('[data-crew-focus]')).find((el) => el.dataset.crewFocus === focusKey)?.focus({ preventScroll: true });
    $('patrol-mine').hidden = !(patrol?.phase === 'hunt' && state.upgrades.patrolPooMine && selectedPatrol.size);
    const c = selectedVale || selectedPatrol.size ? null : state.crew.find((person) => person.id === selectedCrew);
    if (!c || c.state === 'dead' || c.state === 'hidden' || c.state === 'hospital' || state.over) trackedCrew = null;
    if (wasTracking && trackedCrew === null) $('canvas-hint').textContent = 'Tracking stopped · select crew or drag to pan.';
    $('track-crew').disabled = !c || c.state === 'dead' || c.state === 'hidden' || c.state === 'hospital' || !!state.over;
    $('track-crew').textContent = trackedCrew === selectedCrew ? 'STOP TRACKING' : 'TRACK CREW';
    $('track-crew').setAttribute('aria-pressed', String(trackedCrew === selectedCrew));
    $('crew-detail').classList.toggle('muted', !c);
    $('crew-detail').textContent = c ? crewStatus(c) + '. ' + C.ROLES[c.role].skills +
      (c.role === 'security' ? ' Battle power: ' + sim.securityPower(c) + '.' : '') +
      (c.item ? ' Carrying: ' + C.ITEMS[c.item.type].name + '.' : '') +
      (c.torch ? ' Wearing an emergency torch.' : '') +
      (c.survivalInstinct ? ' Survival Instinct: avoids B2.' : '') +
      (c.lootLust ? (c.lootLustOn !== false ? ' Loot Lust: seeks collectibles.' : ' Loot Lust: disabled.') : '') +
      (c.multitasking ? ' Multitasking Tier ' + c.multitasking + ': ' + (c.goalQueue?.length || 0) + ' queued goals.' : '') +
      (c.carRespect ? ' Car Respect Tier ' + c.carRespect + '.' : '') +
      (c.careFloor !== null && c.careFloor !== undefined ? ' Looking after floor ' + sim.floorLabel(c.careFloor) + '.' : '') : 'Select a crew member to issue orders.';
    const unavailable = !c || c.exhausted || c.slimeyKnockoutT > 0 || ['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(c.state);
    const liftPicker = $('crew-elevator');
    if (!liftPicker.options.length) state.elevators.forEach((e) => {
      const option = document.createElement('option');
      option.value = e.id;
      option.textContent = e.id;
      liftPicker.appendChild(option);
    });
    liftPicker.value = c ? c.preferredLift : 'S';
    liftPicker.disabled = unavailable || !!state.over || state.dayEnded || state.won;
    liftPicker.title = 'Choose the same elevator for crew travelling together. Unserved routes use stairs.';
    $('occupy-crew').textContent = c && c.state === 'riding' ? 'LEAVE ELEVATOR' : 'BOARD AND STAY';
    $('occupy-crew').disabled = unavailable || !!state.over || state.dayEnded || state.won || c.state === 'stairs';
    $('occupy-crew').title = 'Stay aboard for shelter, or assign a destination. Six total occupants; crew are safe from floor hazards inside.';
    $('patrol-crew').textContent = c && c.patrol ? 'STOP PATROL' : 'AUTO-PATROL';
    $('patrol-crew').setAttribute('aria-pressed', String(!!c && c.patrol));
    const securityPatrol = c && c.role === 'security';
    $('patrol-crew').disabled = !c || (!c.patrol && (unavailable || (!securityPatrol && (!state.upgrades.patrol || c.level < 3))));
    $('patrol-crew').title = securityPatrol ? 'Security guards patrol from level 1. Manual orders take priority.' :
      'Requires Crew Auto-Patrol and crew level 3. Manual orders take priority.';
    const looting = !!c && !!c.lootLust && c.lootLustOn !== false;
    $('loot-lust-crew').textContent = looting ? 'STOP LOOT LUST' : 'LOOT LUST';
    $('loot-lust-crew').setAttribute('aria-pressed', String(looting));
    $('loot-lust-crew').disabled = !c || c.role !== 'manager' || !c.lootLust || !!state.over || state.dayEnded || state.won ||
      (!looting && unavailable);
    $('loot-lust-crew').title = 'Requires Loot Lust training. The manager seeks collectibles when idle; manual orders take priority.';
    const multitasking = !!c?.multitaskingOn;
    $('multitasking-crew').textContent = multitasking ? 'STOP MULTITASKING' : 'MULTITASKING';
    $('multitasking-crew').setAttribute('aria-pressed', String(multitasking));
    $('multitasking-crew').disabled = !c?.multitasking || !!state.over || state.dayEnded || state.won ||
      (!multitasking && unavailable);
    $('multitasking-crew').title = 'Right-click to queue up to 3, 6 or 9 goals. Disabling clears pending goals, not the current task.';
    $('animal-watch-crew').textContent = c && c.animalWatch ? 'STOP ANIMAL WATCH' : 'ANIMAL WATCH';
    $('animal-watch-crew').setAttribute('aria-pressed', String(!!c && c.animalWatch));
    $('animal-watch-crew').disabled = !c || c.role !== 'janitor' || !!state.over || state.dayEnded || state.won ||
      (!c.animalWatch && (unavailable || !state.upgrades.cctv || !state.upgrades.animalWatch));
    $('animal-watch-crew').title = 'Requires CCTV Cameras and Animal Watch. Janitors watch the whole tower; manual orders take priority.';
    const carePicker = $('care-floor');
    if (!carePicker.options.length) for (let f = C.FLOORS - 1; f >= C.MIN_FLOOR; f--) {
      if (f === C.STAFF_HIDEOUT_FLOOR) continue;
      const option = document.createElement('option');
      option.value = String(f);
      option.textContent = sim.floorLabel(f);
      carePicker.appendChild(option);
    }
    if (document.activeElement !== carePicker) {
      const caring = c && c.careFloor !== null && c.careFloor !== undefined;
      carePicker.value = String(caring ? c.careFloor : c && c.floor !== C.STAFF_HIDEOUT_FLOOR ? Math.round(c.floor) : carePicker.value);
    }
    const caring = !!c && c.careFloor !== null && c.careFloor !== undefined;
    $('care-floor-crew').textContent = caring ? 'STOP FLOOR CARE' : 'FLOOR CARE';
    $('care-floor-crew').setAttribute('aria-pressed', String(caring));
    $('care-floor-crew').disabled = !c || !!state.over || state.dayEnded || state.won || (!caring && (unavailable || !state.upgrades.floorCare));
    carePicker.disabled = !c || !!state.over || state.dayEnded || state.won || !state.upgrades.floorCare;
    $('care-floor-crew').title = 'Requires Floor Care. The selected staff member patrols the chosen floor and handles the jobs their role can do. Manual orders take priority.';
    $('sit-crew').textContent = c && c.state === 'seated' ? 'STAND UP' : 'SIT AND RECOVER';
    $('sit-crew').disabled = unavailable;
    $('wc-crew').disabled = unavailable || !!state.over || state.dayEnded || state.won ||
      c.state === 'toilet' || c.goal?.intent?.type === 'toilet';
    $('wc-crew').title = 'Visit a free WC for 15 seconds to recover 15 stamina. Three shared spaces per WC.';
    $('canteen-crew').textContent = c && c.mealDay === state.day ? 'MEAL USED THIS SHIFT' : 'EAT AT CANTEEN';
    $('canteen-crew').disabled = unavailable || !!state.over || state.dayEnded || state.won ||
      c.mealDay === state.day || c.state === 'meal' || c.goal?.intent?.type === 'meal';
    $('canteen-crew').title = 'Sit in the floor 2 canteen for 20 seconds to restore full HP, once per shift.';
    $('restock-all').disabled = !!state.over || state.dayEnded || state.won;
    $('restock-all').title = 'A free janitor or manager collects supplies from B1, then checks every dispenser.';
    $('call-vending').disabled = !c || c.role !== 'manager' || unavailable || !!state.over || state.dayEnded || state.won ||
      !state.upgrades.vendingSync || state.responders.some((r) => r.kind === 'vending');
    $('call-vending').title = 'Requires Vending Service Sync and an available manager. A technician refills each depleted machine in 5 seconds.';
    $('call-star-patrol').disabled = !c || c.role !== 'manager' || unavailable || !!state.over || state.dayEnded || state.won ||
      !state.upgrades.starPatrol ||
      (!state.incidents.some((i) => i.type === 'slimey' || ['bastard', 'imperator', 'suczygonov'].includes(i.type) && i.hp > 0) &&
        (!state.invasion || state.invasion.phase === 'done')) ||
      (!!state.invasion?.patrol && !(state.invasion.patrol.phase === 'gone' &&
        (state.invasion.patrol.retreat ? state.invasion.patrol.t >= 60 :
          state.incidents.some((i) => i.type === 'slimey' || ['bastard', 'imperator', 'suczygonov'].includes(i.type) && i.hp > 0)))) ||
      state.money < C.TUNING.starPatrolCost;
    $('call-star-patrol').title = 'Requires the Star Patrol improvement, an available manager and an active alien or Bastard encounter. Costs $' + C.TUNING.starPatrolCost + '.';
    $('call-marcus-vale').disabled = !c || c.role !== 'manager' || unavailable || !!state.over ||
      state.dayEnded || state.won || !state.valeUnlocked || !!state.vale ||
      state.valeCallDay === state.day || state.money < C.TUNING.valeCost;
    $('call-marcus-vale').title = locale.t('After his tower encounter, call Marcus once per shift for $1000. After the boss battle, later visits last until shift end.');
    $('restock-extinguishers').disabled = !!state.over || state.dayEnded || state.won;
    $('restock-extinguishers').title = 'A free janitor or manager collects supplies from B1, then checks every extinguisher cabinet.';
    $('pick-extinguisher').disabled = unavailable || !!c.item || !!state.over || state.dayEnded || state.won ||
      !state.fireExtinguishers.some((cabinet) => cabinet.stock);
    $('pick-extinguisher').title = 'Free red cabinets on floors L, 3, 5, 10, 13, 19, 25 and 29. Five foam charges; 3 seconds per fire unit; cabinets refill each shift.';
    $('fight-fire').disabled = unavailable || !(c.item?.type === 'extinguisher' || sim.fireHeroLevel(c) >= 1) || !state.incidents.some((inc) => inc.type === 'fire') ||
      !!state.over || state.dayEnded || state.won;
    $('fight-fire').textContent = c && c.item && c.item.type === 'extinguisher' ? 'USE FOAM · ' + c.item.uses + ' CHARGES' :
      sim.fireHeroLevel(c) >= 1 ? 'FIRE HERO · FETCH FOAM' : 'USE FOAM';
    $('sit-crew').title = 'Safe chairs on floors L, 5, 10, 19 and 25 restore a net 10 stamina per game hour. New orders make crew stand up.';
    const abilities = $('crew-abilities');
    abilities.innerHTML = '';
    if (c && c.state === 'down' && crewInjury(c)) {
      crewAidOptions(c).forEach((option) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'small-button';
        button.textContent = option.label;
        button.addEventListener('click', option.run);
        abilities.appendChild(button);
      });
    }
    if (c) Object.keys(C.CREW_ABILITIES).forEach((kind) => {
      const def = C.CREW_ABILITIES[kind];
      if (!def.levels[c.role]) return;
      const status = sim.crewAbilityStatus(state, c, kind);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'small-button';
      const ready = kind === 'exorcism' ? 'ONCE/SHIFT' : kind === 'speed' && c.speedBurst > 0 ? Math.ceil(c.speedBurst) + 's ACTIVE' : '30s COOLDOWN';
      const staminaCost = C.TUNING.crewAbilityStamina[def.levels[c.role]];
      button.textContent = def.name + ' · ' + staminaCost + ' STA · ' + (status.ok ? ready : status.msg);
      button.title = kind === 'revive' ? 'Travel to the nearest injured colleague and immediately treat or stabilize them. Serious injuries still need an ambulance.' :
        kind === 'speed' ? '+50% walking and climbing speed for 10 seconds.' :
        kind === 'exorcism' ? 'Clear all ordinary and basement ghosts once per shift.' : 'Call the usual responders for free; normal arrival time and treatment rules apply.';
      button.disabled = !status.ok;
      button.addEventListener('click', () => {
        const result = sim.useCrewAbility(state, c.id, kind);
        showToast(result.msg);
        updateUi();
      });
      abilities.appendChild(button);
    });
    $('rest-crew').disabled = unavailable || !!(c.goal && c.goal.intent && c.goal.intent.type === 'sleep');
    $('calm-crew').hidden = !c || !(c.terrified > 0) || !c.item || !['holywater', 'coffee'].includes(c.item.type);
    $('calm-crew').textContent = c && c.item && c.item.type === 'coffee' ? 'CALM WITH COFFEE' : 'CALM WITH HOLY WATER';
    $('calm-crew').disabled = unavailable;
    $('heal-self').hidden = !c || c.hp >= sim.crewMax(c) || !c.item || c.item.type !== 'medkit';
    $('heal-self').disabled = unavailable;
    $('hide-crew').disabled = unavailable || !!(c.goal && c.goal.intent && c.goal.intent.type === 'hide');
    $('resume-crew').hidden = !c || c.state !== 'hidden';
    const recallStatus = sim.recallCrewStatus(state, c);
    $('recall-crew').hidden = !c || c.role !== 'manager' || !c.recallCrew || selectedPatrol.size > 0;
    $('recall-crew').disabled = !recallStatus.ok;
    $('recall-crew').title = recallStatus.ok ? 'Recall all hidden crew for 20 stamina.' : recallStatus.msg;
    $('hire').disabled = state.over || state.won || !Object.keys(C.HIRE_PRICE).some((role) => sim.hireAvailability(state, role).ok);
    updateShop();
  }

  const emergencyFor = { slimey: 'police', bastard: 'police', corpse: 'coroner', petcorpse: 'petCoroner', trapped: 'rescue', injury: 'ambulance', intruder: 'police', robber: 'police', bum: 'police', drunk: 'police', drugvisitor: 'police', furious: 'police', scumbag: 'police', blobfish: 'police', dick: 'police', porkhead: 'police', santa: 'police', grinch: 'police', roofdamage: 'buildingrepair', fire: 'firebrigade', ghost: 'exorcist', shadow: 'exorcist', possessed: 'exorcist' };
  const securityFirstTypes = ['intruder', 'robber', 'bum', 'drunk', 'drugvisitor', 'furious', 'scumbag', 'marauder', 'disruptor', 'daniel', 'blobfish', 'dick', 'porkhead', 'santa', 'grinch'];
  function availableSecurity(inc) {
    return state.crew.filter((c) => c.role === 'security' && sim.canHelp(c, inc) && c.state !== 'down' && c.state !== 'hospital');
  }
  function incidentCandidates(inc) {
    if (inc.type === 'burning') return state.crew.filter((c) => c.item?.type === 'extinguisher' &&
      c.hp > 0 && !c.exhausted && !['dead', 'hidden', 'down', 'hospital', 'sleeping'].includes(c.state));
    if (securityFirstTypes.includes(inc.type)) {
      const guards = availableSecurity(inc);
      if (guards.length) return guards;
    }
    return state.crew.filter((c) => sim.canHelp(c, inc) && c.state !== 'down' && c.state !== 'hospital');
  }
  function emergencyServiceFor(inc) {
    const def = C.INCIDENTS[inc.type];
    if (inc.type === 'bastard') return 'police';
    if (inc.type === 'dispenserfault' && !incidentCandidates(inc).length) return 'vendingrepair';
    if (inc.type === 'slimey') return 'police';
    if (inc.type === 'burning') return incidentCandidates(inc).length ? null : 'firebrigade';
    if (inc.type === 'roaches') return 'bugpatrol';
    if (inc.type === 'ratinfestation' || inc.type === 'rat' && inc.elev) return 'rodentcontrol';
    if (inc.type === 'petcorpse') return 'petCoroner';
    if ((def.role === null && !availableSecurity(inc).length) ||
        (inc.type === 'ghost' && (inc.knockoutT > 0 ? !incidentCandidates(inc).length : inc.basement)) ||
        (inc.type === 'injury' && (inc.severity || 'serious') === 'serious' &&
          (inc.stabilized || (inc.carAccident && !incidentCandidates(inc).length)))) return emergencyFor[inc.type];
    if (['scumbag', 'blobfish', 'dick', 'porkhead', 'santa', 'grinch'].includes(inc.type) && !incidentCandidates(inc).length) return emergencyFor[inc.type];
    return null;
  }
  function incidentActionLabel(inc) {
    if (inc.type === 'dispenserfault' && emergencyServiceFor(inc) === 'vendingrepair') return 'REPAIR SERVICE';
    if (inc.type === 'slimey') return 'POLICE';
    if (inc.type === 'bastard') return 'POLICE';
    if (inc.type === 'burning') return incidentCandidates(inc).length ? 'EXTINGUISH' : 'FIRE BRIGADE';
    if (inc.type === 'roaches') return 'BUG PATROL';
    if (inc.type === 'ratinfestation') return 'RODENT CONTROL';
    if (inc.type === 'rat' && inc.elev) return 'RODENT CONTROL';
    if (inc.type === 'rat') return 'CATCH RAT';
    if (['towerEngineer', 'towerSaboteur'].includes(inc.type)) return 'SCRIPTED';
    if (inc.type === 'disruptor') return availableSecurity(inc).length ? 'SECURITY' : 'MANAGER · -50 HP';
    if (['scumbag', 'blobfish', 'dick', 'porkhead', 'santa', 'grinch'].includes(inc.type)) {
      return availableSecurity(inc).length ? 'SECURITY' : incidentCandidates(inc).length ? 'MANAGER KO' : 'POLICE';
    }
    if (inc.type === 'marauder') return 'SECURITY';
    if (inc.type === 'daniel') return availableSecurity(inc).length ? 'SECURITY' : 'MANAGER';
    if (securityFirstTypes.includes(inc.type)) {
      const service = emergencyServiceFor(inc);
      return availableSecurity(inc).length ? 'SECURITY' : service ? C.SERVICES[service].name.toUpperCase() : 'GO';
    }
    if (inc.type === 'roofdamage') return 'REPAIR CREW';
    if (inc.type === 'fire') return 'FIRE BRIGADE';
    if (inc.type === 'corpse') return 'CORONER';
    if (inc.type === 'petcorpse') return 'PET CORONER';
    if (inc.type === 'injury') return emergencyServiceFor(inc) === 'ambulance' ? 'AMBULANCE' : Number.isInteger(inc.crewVictim) ? 'HELP CREW' : 'MEDIC';
    if (inc.type === 'ghost' && inc.knockoutT > 0) return incidentCandidates(inc).length ? 'SWEEP' : 'EXORCIST';
    if (inc.type === 'ghost' && inc.basement) return 'EXORCIST';
    return 'GO';
  }
  function incidentActionDisabled(inc) {
    if (['towerEngineer', 'towerSaboteur'].includes(inc.type)) return 'This encounter plays out automatically.';
    if (inc.securityEscort !== undefined) return 'Security is escorting Santa out.';
    if (inc.responder !== null) return 'A responder is already assigned to this incident.';
    const service = emergencyServiceFor(inc);
    if (service) {
      const cost = sim.servicePrice(state, service);
      return state.money < cost ? 'Not enough money to call ' + C.SERVICES[service].name + ' (' + money(cost) + ').' : '';
    }
    return incidentCandidates(inc).length ? '' :
      "No available crew member meets this incident's role and level requirements.";
  }

  function respondTo(inc) {
    if (inc.type === 'burning') {
      const helpers = incidentCandidates(inc);
      helpers.sort((a, b) => Math.abs(a.floor - inc.floor) * C.WORLD_W + Math.abs(a.x - inc.x) -
        Math.abs(b.floor - inc.floor) * C.WORLD_W - Math.abs(b.x - inc.x));
      const helper = helpers[0];
      if (helper) {
        const action = sim.crewActions(state, helper.id, inc.floor, inc.x)
          .find((a) => a.intent?.type === 'use' && a.intent.inc === inc.id);
        if (action && sim.performAction(state, helper.id, action)) {
          showToast(helper.name + ' dispatched to extinguish the casualty.');
          updateUi();
          return;
        }
      }
    }
    const service = emergencyServiceFor(inc);
    if (service) {
      const result = sim.callService(state, service, undefined,
        ['bugpatrol', 'rodentcontrol', 'vendingrepair'].includes(service) ? inc.id : undefined);
      showToast(result.msg);
      updateUi();
      return;
    }
    const candidates = incidentCandidates(inc);
    const c = candidates.sort((a, b) => Math.abs(a.floor - inc.floor) - Math.abs(b.floor - inc.floor))[0];
    if (!c) {
      showToast('No available crew member can handle that incident.');
      return;
    }
    const action = sim.crewActions(state, c.id, inc.floor, inc.x).find((item) =>
      item.useful && item.intent && ['incident', 'knockout'].includes(item.intent.type) && item.intent.id === inc.id);
    if (action && sim.performAction(state, c.id, action)) {
      selectPatrol(null);
      if (trackedElevator !== null || trackedCctv !== null) {
        trackedCctv = null;
        trackedElevator = null;
        $('canvas-hint').textContent = 'Tracking stopped · select crew or drag to pan.';
      }
      selectedCrew = c.id;
      renderer.view.selected = c.id;
      showToast(c.name + ' dispatched to ' + C.INCIDENTS[inc.type].name.toLowerCase() + '.');
    } else {
      showToast('Unable to dispatch ' + c.name + ' to this incident.');
    }
    updateUi();
  }

  function chooseIncidentAssignment(incidentId, crewId, actionType) {
    const result = sim.dispatchIncident(state, incidentId, crewId, actionType);
    if (result.ok) {
      selectPatrol(null);
      trackedCctv = null;
      trackedElevator = null;
      selectedCrew = result.crew;
      renderer.view.selected = result.crew;
    }
    showToast(result.msg);
    updateUi();
  }

  function openIncidentAssignments(event, incidentId) {
    const choices = sim.incidentAssignments(state, incidentId);
    if (choices.length < 2) {
      showToast('Incident assignment options have changed. Please try again.');
      updateUi();
      return;
    }
    const options = [{ label: 'Assign nearest eligible staff member', run: () => chooseIncidentAssignment(incidentId) }];
    options.push(...choices.map((choice) => ({
      crewId: choice.crewId,
      label: choice.label,
      run: () => chooseIncidentAssignment(incidentId, choice.crewId, choice.intent.type),
    })));
    const rect = event.currentTarget.getBoundingClientRect();
    openMenu(rect.left, rect.bottom, options);
  }

  let incidentMeasureQueued = false;
  function measureIncidentList() {
    if (incidentMeasureQueued) return;
    incidentMeasureQueued = true;
    requestAnimationFrame(() => {
      incidentMeasureQueued = false;
      const list = $('incident-list');
      const cards = list.querySelectorAll(':scope > .incident-card');
      if (!window.matchMedia('(min-width: 761px)').matches || cards.length <= 7) {
        list.classList.remove('incident-scroll');
        list.style.removeProperty('max-height');
        return;
      }
      if (!list.getClientRects().length) return;
      const height = cards[6].getBoundingClientRect().bottom - list.getBoundingClientRect().top + list.scrollTop +
        parseFloat(getComputedStyle(list).paddingBottom);
      list.style.maxHeight = height + 'px';
      list.classList.add('incident-scroll');
    });
  }

  function setPanelExpanded(toggle, expanded) {
    $(toggle.getAttribute('aria-controls')).hidden = !expanded;
    toggle.setAttribute('aria-expanded', String(expanded));
    if (expanded && toggle.id === 'toggle-incidents') measureIncidentList();
  }

  function updateIncidents() {
    if (incidentPointers.size) {
      incidentUpdatePending = true;
      return;
    }
    incidentUpdatePending = false;
    const list = $('incident-list');
    const focusKey = list.contains(document.activeElement) ? document.activeElement.dataset.incidentFocus : null;
    const cleanupPrice = sim.servicePrice(state, 'ghostbusters');
    $('ghost-cleanup').textContent = '🚐 SPECTRAL CLEANUP · ' + money(cleanupPrice);
    $('ghost-cleanup').disabled = state.money < cleanupPrice || !state.incidents.some((inc) => inc.type === 'ghost' && inc.responder === null) ||
      state.responders.some((r) => r.kind === 'ghostbusters' && !['leaving', 'departing'].includes(r.phase));
    const cleaningPrice = sim.servicePrice(state, 'cleaning');
    $('call-cleaning').textContent = '🧼 CLEANING CREW · ' + money(cleaningPrice);
    $('call-cleaning').disabled = !state.upgrades.cleaningCrew1 || state.cleaningCallDay === state.day ||
      state.money < cleaningPrice || !!state.over || state.won || state.dayEnded ||
      state.responders.some((r) => r.kind === 'cleaning');
    const scrollTop = list.scrollTop;
    list.innerHTML = '';
    const aliens = state.invasion && state.invasion.phase !== 'done' ? state.invasion.aliens.filter((a) => !['dead', 'arrested', 'departed', 'hospital'].includes(a.state)) : [];
    if (!state.incidents.length && !aliens.length) {
      list.innerHTML = '<div class="empty-state">All quiet. Enjoy it while it lasts.</div>';
      measureIncidentList();
      return;
    }
    aliens.forEach((a) => {
      const name = KOE.locale.t(({ curvinox: 'Curvinox', curvidoodler: 'Curvidoodler', scoorvivij: 'Scoorvivij', scoorvol: 'Scoorvol', doodlosaur: 'Doodlosaur', perveesaurus: 'Perveesaurus', suckodoodler: 'Suckodoodler', raperozaurus: 'Raperozaurus', peselosaurus: 'Peselosaurus', grumpol: 'Grumpol' })[a.type] || 'Alien');
      const hostage = a.state === 'active' && ['locked', 'negotiating', 'breach'].includes(a.hostage?.phase) ? a.hostage : null;
      const status = a.burning ? 'On fire · HP ' + Math.ceil(a.hp) :
        a.burnInjury ? 'Burns · needs medical help' :
        a.state === 'ko' ? 'Knocked out · ' + Math.ceil(a.koT) + 's · arrest it!' :
        hostage ? 'Locked WC · hostages: ' + hostage.hostageIds.length + ' · ' + Math.ceil(hostage.remaining) + 's left' +
          (hostage.phase === 'negotiating' ? ' · Negotiating' : hostage.phase === 'breach' ? ' · Bomb breach in progress' : '') :
        ['peselosaurus', 'grumpol'].includes(a.type) ? KOE.locale.t('Allied visitor') + ' · HP ' + Math.max(0, a.hp) :
        a.hostage?.phase === 'wait' ? 'Waiting for an available WC' :
        a.mode === 'party' ? 'Partying in the canteen' : a.mode === 'flee' ? 'Fleeing to the roof' : a.mode === 'drop' ? 'Dropping in' : 'Harassing · HP ' + Math.max(0, a.hp);
      const row = document.createElement('div');
      row.className = 'incident-card';
      row.innerHTML = '<span class="incident-icon">👽</span><span class="incident-copy"><strong>' + name + '</strong><small>' + escapeHtml(sim.floorLabel(Math.round(a.floor))) + ' · Alien</small><small class="incident-status">' + escapeHtml(status) + '</small></span><span class="incident-actions"><button type="button" class="alien-police">POLICE</button><button type="button" class="focus-incident">FOCUS</button></span>';
      const policeBtn = row.querySelector('.alien-police');
      policeBtn.hidden = ['peselosaurus', 'grumpol'].includes(a.type);
      policeBtn.dataset.incidentFocus = 'alien-police-' + a.id;
      policeBtn.disabled = !!state.invasion.police || !!state.over || state.won || state.dayEnded;
      policeBtn.title = hostage ? 'Police answer other incidents first, if any.' : 'Send two police officers to knock out and arrest aliens.';
      policeBtn.addEventListener('click', () => {
        showToast((hostage ? sim.callService(state, 'police') : sim.callAlienPolice(state)).msg);
        updateUi();
      });
      if (hostage) {
        const rescue = document.createElement('button');
        rescue.type = 'button';
        rescue.textContent = 'RESCUE OPTIONS';
        rescue.dataset.incidentFocus = 'alien-rescue-' + a.id;
        rescue.setAttribute('aria-label', locale.t('Rescue options for locked WC'));
        rescue.addEventListener('click', (event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          openHostageMenu(rect.left, rect.bottom, a);
        });
        row.querySelector('.incident-actions').insertBefore(rescue, row.querySelector('.focus-incident'));
      }
      row.querySelector('.focus-incident').dataset.incidentFocus = 'alien-focus-' + a.id;
      row.querySelector('.focus-incident').addEventListener('click', () => {
        trackedCctv = null;
        trackedCrew = null;
        trackedElevator = null;
        updateCrew();
        updateElevators();
        if (state.over) return;
        renderer.focusFloor(a.floor, a.x);
        $('canvas-hint').textContent = name + ' on ' + sim.floorLabel(Math.round(a.floor));
        canvas.scrollIntoView({ block: 'nearest' });
      });
      list.appendChild(row);
    });
    state.incidents.slice().sort((a, b) => (a.deadline || Infinity) - (b.deadline || Infinity)).forEach((inc) => {
      const def = C.INCIDENTS[inc.type];
      const floorName = sim.floorLabel(Math.round(inc.floor));
      const deadline = Number.isFinite(inc.timer) && !inc.stabilized ? '<small class="incident-deadline">' + Math.ceil(inc.timer) + 's</small>' : '';
      const name = inc.type === 'injury' ? (inc.carAccident ? 'Car park accident · Pre-dead' : (inc.severity || 'serious') + ' injury') :
        inc.type === 'ghost' ? inc.staffGhost ? locale.t(C.STAFF_PROFESSIONS[inc.identity].name) + ' ghost' :
          inc.slimeyGooGhost && inc.identity === 'slimey' ? locale.t('Slimey Ghost') :
            ['bastard1', 'bastard2', 'bastard3', 'ditrichVoss'].includes(inc.identity) ?
              locale.t(({ bastard1: 'Bastard ghost I', bastard2: 'Bastard ghost II',
                bastard3: 'Bastard ghost III', ditrichVoss: 'Ditrich Voss ghost' })[inc.identity]) :
              C.GHOST_TIERS[inc.tier].name : ['imperator', 'suczygonov'].includes(inc.type) ?
                locale.t(sim.incidentName(inc)) : sim.incidentName(inc);
      const assigned = state.crew.filter((c) =>
        (c.goal?.intent && ((['incident', 'knockout'].includes(c.goal.intent.type) && c.goal.intent.id === inc.id) ||
          (c.goal.intent.type === 'use' && c.goal.intent.inc === inc.id))) ||
        c.follow === inc.id || (c.task === inc.id && sim.canHelp(c, inc)));
      const progress = def.work > 0 && inc.progress > 0 ? Math.min(100, Math.floor(inc.progress / def.work * 100)) : null;
      const responder = inc.responder !== null ? state.responders.find((r) => r.id === inc.responder) : null;
      let status = 'Awaiting response';
      if (inc.securityEscort !== undefined) {
        status = 'Security is escorting Santa out.';
      } else if (responder) {
        status = responder.phase === 'arriving' ? 'Responder arriving · ' + Math.ceil(responder.t) + 's' :
          responder.phase === 'knockedOut' ? 'Officer knocked out · ' + Math.ceil(responder.knockoutT) + 's' :
          responder.phase === 'escort' ? 'Transport to car park · floor ' + sim.floorLabel(responder.floor) :
          responder.phase === 'travel' ? 'Responder travelling · floor ' + sim.floorLabel(responder.floor) :
          responder.phase === 'work' ? 'Responder working' : 'Responder leaving';
        if (responder.pestVisit && !responder.pestVisit.pending) status += ' · ' + Math.ceil(responder.pestVisit.remaining) + 's ' + locale.t('visit remaining');
      } else if (assigned.length) {
        status = 'Assigned: ' + assigned.map((c) => c.name).join(', ');
        if (progress !== null) status += ' · ' + progress + '% complete';
        else if (assigned.every((c) => c.state === 'walk' || c.state === 'stairs' || c.state === 'waitLift' || c.state === 'riding')) status += ' · En route';
      } else if (progress !== null) {
        status = 'In progress · ' + progress + '% complete';
      }
      let detail = inc.knockoutT > 0 || inc.danielKnockoutT > 0 ? ' · Knocked out · ' + Math.ceil(inc.knockoutT || inc.danielKnockoutT) + 's left' :
        inc.type === 'corpse' ? ' · ' + inc.victim + ' · ' + (inc.age >= C.TUNING.corpseRotSeconds ? 'Rotting · flies · +SHP' : 'Awaiting collection') : inc.type === 'injury' ? ' · ' + (inc.victim || 'Injured person') + (inc.carAccident ? ' · medic / ambulance / Advanced Medikit' : '') : inc.type === 'mess' ? ' · ' + (inc.kind || 'mess') + (inc.dirt ? ' · Poo ' + inc.dirt.poo + '% · Pee ' + inc.dirt.pee + '% · Vomit ' + inc.dirt.vomit + '%' : '') :
        inc.type === 'roofdamage' ? ' · ' + state.roofScars.length + ' hits · max durability ' + sim.durabilityCap(state) + ' · ' + (inc.responder === null ? 'Fire risk · repairs needed' : 'Repair at shift end') :
        inc.type === 'fire' ? ' · STAGE ' + inc.intensity + ' · ' + (inc.cause || 'Fire spreading') :
        inc.type === 'drugvisitor' ? ' · ' + inc.mode + ' · +SHP' :
        inc.type === 'ghost' ? (inc.staffGhost ? ' · ' + locale.t('Harmless staff spirit; roams its workplace') :
          inc.identity === 'ditrichVoss' ? ' · ' + locale.t('Toxic vomit, rats and toilet haunting') +
            (inc.vossToilet.phase === 'haunting' ? ' · ' + locale.t('Haunting WC') : '') :
          inc.slimeyGooGhost ? ' · ' + locale.t('Spits stinky green goo') :
            ' · ' + locale.t('Ghost ability') + ': ' + locale.t(inc.attackKind || 'fright')) +
          (inc.basement ? ' · ' + (inc.hidden ? 'Hiding in basement' : inc.mode) + ' · ' +
            state.people.filter((p) => p.frozenBy === inc.id).length + ' frozen' : '') :
        inc.type === 'santa' ? ' · ' + (inc.santaWcT > 0 ? locale.t('Using WC') : inc.antic || inc.mode) + ' · ' + locale.t('Trees visited') + ': ' +
          inc.visitedTrees.length + '/' + state.furniture.filter((item) => item.kind === 'tree').length :
        ['blobfish', 'dick', 'porkhead'].includes(inc.type) ? ' · ' + (inc.antic || inc.mode) + ' · Harassed: ' + inc.harassed +
          (inc.type === 'porkhead' ? ' · ' + locale.t('Leaves at 17:00') :
            inc.departureMinute === undefined ? ' · Visit: ' + Math.max(0, Math.ceil(C.TUNING.harasserVisitSeconds - inc.age)) + 's left' :
              ' · Leaves at ' + String(Math.floor((inc.departureMinute + 360) / 60)).padStart(2, '0') + ':' +
              String((inc.departureMinute + 360) % 60).padStart(2, '0')) :
        inc.type === 'grinch' ? ' · ' + inc.mode + ' · Loot: ' + inc.loot :
        inc.type === 'daniel' ? ' · ' + inc.mode + ' · Stamina: ' + Math.ceil(inc.stamina) + '/100 · Visit: ' + Math.max(0, Math.ceil(C.TUNING.danielVisitSeconds - inc.age)) + 's left' :
        inc.type === 'scumbag' || inc.type === 'marauder' ? ' · ' + (inc.mode || 'roaming') +
          (inc.loot ? ' · Loot: ' + inc.loot : '') +
          (inc.type === 'marauder' ? ' · Stamina: ' + Math.ceil(inc.stamina) + '/100 · Visit: ' + Math.max(0, Math.ceil(C.TUNING.marauderVisitSeconds - inc.age)) + 's left' : '') : '';
      if (['santa', 'grinch', 'porkhead', 'blobfish', 'dick', 'slimey', 'bastard', 'imperator', 'suczygonov'].includes(inc.type)) {
        if (inc.type === 'slimey' && inc.tier > 1) detail += ' · ' + locale.t(['', '', 'Yellow', 'Red', 'Blue'][inc.tier]);
        if (inc.type === 'bastard') detail += ' · ' + locale.t(inc.bastard.weapon);
        detail += ' · HP: ' + (inc.type === 'slimey' ? Math.ceil(inc.hp) : inc.hp) + '/' + (inc.type === 'slimey' ? sim.slimeyMaxHp(inc) :
          inc.type === 'bastard' ? sim.bastardMaxHp(inc) :
            inc.type === 'imperator' ? 1500 : inc.type === 'suczygonov' ? 6666 :
            inc.type === 'santa' ? 45 : inc.type === 'grinch' ? 75 : inc.type === 'porkhead' ? 50 : 35);
      }
      if (inc.type === 'suczygonov') {
        detail += ' · ' + locale.t(({ walk: 'Walking', run: 'Running', sit: 'Sitting · venom',
          leap: 'Leaping', hunt: 'Following corpse bait', eating: 'Eating corpse' })[inc.werewolf.phase]);
        if (inc.werewolf.phase === 'eating') detail += ' · ' + Math.ceil(inc.werewolf.remaining) + 's';
      }
      if (inc.type === 'ghost') {
        const fighters = responder?.kind === 'ghostbusters' && responder.team ?
          state.responders.filter((r) => r.team === responder.team && r.inc === inc.id &&
            !['leaving', 'standby', 'box', 'departing'].includes(r.phase)).length : 1;
        detail = ' · Ghost tier ' + inc.tier + ' · Cleanup success: ' +
          Math.round(sim.spectralChance(state, inc.tier, Math.max(1, fighters)) * 100) + '%' + detail;
        if (inc.haunting) detail += ' · ' + locale.t('Haunting');
      }
      const multipleAssignments = state.upgrades.managementIntelligence && sim.incidentAssignments(state, inc.id).length > 1;
      const action = multipleAssignments ? 'ASSIGN ▾' : incidentActionLabel(inc);
      const actionDisabled = multipleAssignments ? '' : incidentActionDisabled(inc);
      const row = document.createElement('div');
      row.className = 'incident-card';
      row.innerHTML = '<span class="incident-icon">' + def.icon + '</span><span class="incident-copy"><strong>' + escapeHtml(name) + '</strong><small>' + escapeHtml(floorName) + (inc.elev ? ' · Cab ' + escapeHtml(inc.elev) : '') + escapeHtml(detail) + '</small><small class="incident-status">' + escapeHtml(status) + '</small></span><span class="incident-actions"><button type="button">' + action + '</button><button type="button" class="focus-incident">FOCUS</button></span>';
      row.querySelector('button').dataset.incidentFocus = 'incident-action-' + inc.id;
      row.querySelector('.focus-incident').dataset.incidentFocus = 'incident-focus-' + inc.id;
      if (actionDisabled) {
        row.querySelector('button').disabled = true;
        row.querySelector('button').title = actionDisabled;
      }
      if (inc.responder !== null && responder) {
        row.querySelector('button').textContent = inc.type === 'roofdamage' ? 'BOOKED' : 'ON WAY';
      }
      if (deadline) row.querySelector('.incident-copy').insertAdjacentHTML('beforeend', deadline);
      row.querySelector('button').addEventListener('click', (event) => {
        if (multipleAssignments) openIncidentAssignments(event, inc.id);
        else respondTo(inc);
      });
      if (multipleAssignments && emergencyServiceFor(inc)) {
        const serviceButton = document.createElement('button');
        serviceButton.type = 'button';
        serviceButton.dataset.incidentFocus = 'incident-service-' + inc.id;
        serviceButton.textContent = incidentActionLabel(inc);
        const reason = incidentActionDisabled(inc);
        serviceButton.disabled = !!reason;
        serviceButton.title = reason;
        serviceButton.addEventListener('click', () => respondTo(inc));
        row.querySelector('.incident-actions').insertBefore(serviceButton, row.querySelector('.focus-incident'));
      }
      if (inc.type === 'ghost' && inc.identity === 'slimey' && inc.slimeyGooGhost && state.upgrades.bonVoyageScoorvoala) {
        const purge = document.createElement('button');
        purge.type = 'button';
        purge.textContent = locale.t('PURGE SLIMEY GHOST') + ' · ' + money(C.TUNING.slimeyGhostPurgePrice);
        purge.dataset.incidentFocus = 'purge-slimey-ghost-' + inc.id;
        purge.disabled = !!state.over || state.won || state.dayEnded || state.money < C.TUNING.slimeyGhostPurgePrice;
        purge.addEventListener('click', () => {
          showToast(sim.purgeSlimeyGhost(state, inc.id).msg);
          updateUi();
        });
        row.querySelector('.incident-actions').insertBefore(purge, row.querySelector('.focus-incident'));
      }
      if (['corpse', 'petcorpse'].includes(inc.type)) {
        const morgueButton = document.createElement('button');
        morgueButton.type = 'button';
        morgueButton.textContent = locale.t('MORGUE PATROL');
        morgueButton.title = locale.t('Collect all corpses in one pickup') + ' · ' + money(sim.servicePrice(state, 'morguepatrol'));
        morgueButton.disabled = !!state.over || state.won || state.dayEnded ||
          state.money < sim.servicePrice(state, 'morguepatrol') || state.responders.some((r) => r.kind === 'morguepatrol');
        morgueButton.addEventListener('click', () => {
          showToast(sim.callService(state, 'morguepatrol').msg);
          updateUi();
        });
        row.querySelector('.incident-actions').insertBefore(morgueButton, row.querySelector('.focus-incident'));
      }
      const focus = () => {
        trackedCctv = ['towerEngineer', 'towerSaboteur'].includes(inc.type) || inc.sceneVictim ? 'incident:' + inc.id : null;
        trackedCrew = null;
        trackedElevator = null;
        updateCrew();
        updateElevators();
        if (state.over) return;
        const elevator = inc.elev && state.elevators.find((e) => e.id === inc.elev);
        renderer.focusFloor(elevator ? elevator.pos : inc.floor, inc.x);
        $('canvas-hint').textContent = name + ' on ' + floorName;
        canvas.scrollIntoView({ block: 'nearest' });
      };
      row.querySelector('.focus-incident').addEventListener('click', focus);
      row.addEventListener('click', (event) => {
        if (!event.target.closest('button')) focus();
      });
      list.appendChild(row);
    });
    list.scrollTop = scrollTop;
    measureIncidentList();
    if (focusKey) Array.from(list.querySelectorAll('[data-incident-focus]')).find((el) => el.dataset.incidentFocus === focusKey)?.focus({ preventScroll: true });
  }

  function updateElevators() {
    const list = $('elevator-list');
    if (list.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;
    list.innerHTML = '';
    const globalControls = document.createElement('div');
    globalControls.className = 'fleet-actions building-elevator-controls';
    const selectedManager = selectedVale || selectedPatrol.size ? null :
      state.crew.find((c) => c.id === selectedCrew && c.role === 'manager');
    for (const [label, upgrade, method] of [
      ['CALL ELEVATOR SERVICE', 'elevatorService', 'callElevatorService'],
      ['DISPATCH ELEVATOR CREW', 'elevatorServiceCrew', 'callElevatorServiceCrew']
    ]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'small-button';
      button.textContent = label;
      const called = upgrade === 'elevatorService' ?
        state.elevatorServiceCallDay === state.day || state.responders.some((r) => r.kind === 'elevatorCleaning') :
        state.elevatorServiceCrewCallDay === state.day || state.responders.some((r) => r.kind === 'elevatorCleaning' || r.kind === 'elevatorCleaningCrew');
      button.disabled = !state.upgrades[upgrade] || !selectedManager || called || !!state.over || !!state.won || !!state.dayEnded;
      button.addEventListener('click', () => {
        const result = sim[method](state, selectedCrew);
        showToast(result.msg);
        updateUi();
      });
      globalControls.appendChild(button);
    }
    for (const [label, action] of [['STOP ALL ELEVATORS', 'stop'], ['RELEASE ALL STOPS', 'release']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'small-button';
      button.textContent = label;
      button.disabled = !!state.over || !!state.won || !!state.dayEnded;
      button.addEventListener('click', () => {
        const result = sim.controlAllElevators(state, action);
        showToast(result.msg);
        updateUi();
      });
      globalControls.appendChild(button);
    }
    list.appendChild(globalControls);
    state.elevators.forEach((e, index) => {
      const tuningCrew = state.responders.find((r) => r.kind === 'elevatorTuning' && r.cleanTarget === e.id);
      const tuningStatus = e.autoReturn === 'tuning' ?
        'TUNING · ' + (tuningCrew?.phase === 'work' ?
          Math.max(0, Math.ceil(C.ELEVATOR_TUNING_SECONDS - tuningCrew.work)) + 's' :
          tuningCrew?.phase === 'arriving' ? 'CREW ARRIVING' : 'CREW EN ROUTE') : '';
      const status = tuningStatus || (e.falling ? 'FALLING' : state.fireLockdown ? 'FIRE LOCKDOWN' : e.broken ? 'BROKEN' : e.possessed ? 'HAUNTED' : e.dateT > 0 ? 'LOVE · ' + Math.ceil(e.dateT) + 's' : e.manualStop ? 'EMERGENCY STOP' : e.oos ? 'SERVICE' : Math.round(e.pos) === e.pos ? 'FLOOR ' + sim.floorLabel(Math.round(e.pos)) : 'MOVING');
      const row = document.createElement('div');
      row.className = 'fleet-row' + (trackedElevator === e.id ? ' tracked' : '');
      const parts = C.PARTS.map((part) => part + ' ' + Math.floor(e.parts[part])).join(' · ');
      const weakest = Math.max(0, Math.min(100, sim.minPart(e)));
      const abilities = Array.isArray(e.abilities) && e.abilities.length ? e.abilities.map((kind) =>
        (cabinAbilityNames[kind] || kind) + (kind === 'repair' && e.repairPart ? ' (' + (tuningNames[e.repairPart] || e.repairPart) + ')' : '')).join(' · ') : 'None';
      const oxygen = Number.isFinite(e.oxygen) ? Math.round(e.oxygen) + '%' : '—';
      const temperature = Number.isFinite(e.temperature) ? Math.round(e.temperature) + '°C' : '—';
      const cabinName = e.cabinTitle || C.MODELS[e.model].name;
      row.innerHTML = '<span class="fleet-id">' + escapeHtml(e.id) + '</span><span class="fleet-name">' + escapeHtml(e.name) + '<small class="fleet-durability">Cabin: ' + escapeHtml(cabinName) + '<br>Weakest part ' + Math.floor(weakest) + '/100 · ceiling ' + sim.durabilityCap(state) + '<br>' + escapeHtml(parts) + '<br>Reinforcement ' + e.reinforcement + '/' + C.TUNING.elevatorReinforcementMax + '<br>Oxygen ' + oxygen + ' · Temperature ' + temperature + '<br>Abilities: ' + escapeHtml(abilities) + '</small><progress class="fleet-progress" value="' + weakest + '" max="100" aria-label="Elevator ' + escapeHtml(e.id) + ' weakest part durability ' + Math.floor(weakest) + ' of 100; current ceiling ' + sim.durabilityCap(state) + '"></progress></span><span class="fleet-status' + (e.broken || e.falling || e.possessed ? ' broken' : '') + '">' + escapeHtml(status) + '</span><span class="fleet-actions"><button type="button" class="track-elevator" aria-label="' + (trackedElevator === e.id ? 'Stop tracking elevator ' : 'Track elevator ') + escapeHtml(e.id) + '" aria-pressed="' + (trackedElevator === e.id) + '">' + (trackedElevator === e.id ? 'STOP' : 'TRACK') + '</button><button type="button" class="fix-elevator" aria-label="Dispatch nearest technician to elevator ' + escapeHtml(e.id) + '">FIX</button><button type="button" class="service-elevator">' + (e.oos ? 'OPEN' : 'CLOSE') + '</button></span>';
      const track = row.querySelector('.track-elevator');
      track.disabled = !!state.over;
      track.addEventListener('click', () => {
        if (state.over) return;
        trackedCctv = null;
        if (trackedElevator === e.id) {
          trackedElevator = null;
          $('canvas-hint').textContent = 'Tracking stopped · drag to pan the building.';
        } else {
          trackedCrew = null;
          trackedElevator = e.id;
          renderer.focusElevator(e);
          $('canvas-hint').textContent = 'Tracking elevator ' + e.id + ' · drag to stop tracking.';
          canvas.scrollIntoView({ block: 'nearest' });
        }
        updateCrew();
        updateElevators();
      });
      const fix = row.querySelector('.fix-elevator');
      fix.disabled = !!state.over || state.won;
      fix.addEventListener('click', () => {
        const result = sim.dispatchElevatorTechnician(state, index);
        showToast(result.msg);
        updateUi();
      });
      const service = row.querySelector('.service-elevator');
      service.disabled = e.falling || ['tuning', 'pest'].includes(e.autoReturn);
      service.addEventListener('click', () => {
        if (sim.setOutOfService(state, index, !e.oos)) showToast('Elevator ' + e.id + (e.oos ? ' returned to service.' : ' taken out of service.'));
        else showToast('Elevator ' + e.id + ' cannot be controlled right now.');
        updateUi();
      });
      const clean = document.createElement('button');
      clean.type = 'button';
      clean.textContent = 'CLEAN';
      clean.setAttribute('aria-label', 'Dispatch janitor to clean elevator ' + e.id);
      clean.disabled = !!state.over || state.won || state.dayEnded;
      clean.addEventListener('click', () => {
        const result = sim.dispatchElevatorJanitor(state, index);
        showToast(result.msg);
        updateUi();
      });
      row.querySelector('.fleet-actions').appendChild(clean);
      const rename = document.createElement('button');
      rename.type = 'button';
      rename.textContent = 'RENAME';
      rename.setAttribute('aria-label', 'Rename elevator ' + e.id);
      rename.addEventListener('click', () => {
        const name = window.prompt(locale.t('New elevator name (1–24 characters):'), e.name);
        if (name === null) return;
        const result = sim.renameElevator(state, index, name);
        showToast(result.msg);
        updateUi();
      });
      row.querySelector('.fleet-actions').appendChild(rename);
      const selectedWorker = selectedVale || selectedPatrol.size ? null : state.crew.find((c) => c.id === selectedCrew);
      const staffPriority = selectedWorker && selectedWorker.role !== 'manager';
      if (selectedWorker && (staffPriority ? state.upgrades.staffOverride : state.upgrades.managerOverride1)) {
        const priority = document.createElement('button');
        priority.type = 'button';
        const cancelling = e.managerOverride?.manager === selectedCrew;
        priority.textContent = cancelling ? 'CANCEL PRIORITY' : staffPriority ? 'STAFF PRIORITY' : 'MANAGER PRIORITY';
        priority.setAttribute('aria-label', (cancelling ? 'Cancel priority for elevator ' : staffPriority ? 'Request staff priority for elevator ' : 'Request manager priority for elevator ') + e.id);
        priority.addEventListener('click', () => {
          const result = staffPriority ? sim.requestStaffOverride(state, selectedCrew, e.id) : sim.requestManagerOverride(state, selectedCrew, e.id);
          showToast(result.msg);
          updateUi();
        });
        row.querySelector('.fleet-actions').appendChild(priority);
      }
      if (e.riders.some((id) => {
        const person = sim.getAgent(state, id);
        return person && ((person.role && person.state === 'riding' && person.hp > 0) ||
          (state.invasion?.patrol?.members || []).includes(person) && person.state === 'active' && person.hp > 0);
      })) {
        const controls = document.createElement('div');
        controls.className = 'crew-controls';
        const picker = document.createElement('select');
        picker.setAttribute('aria-label', 'Destination floor for elevator ' + e.id);
        e.floors.forEach((f) => {
          const option = document.createElement('option');
          option.value = String(f);
          option.textContent = sim.floorLabel(f);
          picker.appendChild(option);
        });
        picker.value = String(e.floors.includes(crewFloorChoices[e.id]) ? crewFloorChoices[e.id] :
          e.floors.reduce((best, f) => Math.abs(f - e.pos) < Math.abs(best - e.pos) ? f : best, e.floors[0]));
        picker.addEventListener('change', () => { crewFloorChoices[e.id] = Number(picker.value); });
        controls.appendChild(picker);
        for (const [label, action] of [['GO TO FLOOR', 'floor'], ['EMERGENCY STOP', 'stop'], ['FIX EMERGENCY STOP', 'fixStop'], ['OPEN DOORS', 'open'], ['CLOSE DOORS', 'close']]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'small-button';
          button.textContent = label;
          button.addEventListener('click', () => {
            const result = sim.controlOccupiedElevator(state, index, action, Number(picker.value));
            showToast(result.msg);
            updateUi();
          });
          controls.appendChild(button);
        }
        for (const riderId of e.riders) {
          const rider = sim.getAgent(state, riderId);
          if (!rider || rider.role) continue;
          const name = rider.name || C.INCIDENTS[rider.type]?.name || rider.type || 'Rider';
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'small-button';
          button.textContent = 'REMOVE ' + name;
          button.setAttribute('aria-label', 'Remove ' + name + ' from elevator ' + e.id);
          button.addEventListener('click', () => {
            const result = sim.controlOccupiedElevator(state, index, 'remove', undefined, riderId);
            showToast(result.msg);
            updateUi();
          });
          controls.appendChild(button);
        }
        row.appendChild(controls);
      }
      if (e.customName) row.querySelector('.fleet-name').setAttribute('data-no-localize-name', '');
      list.appendChild(row);
    });
  }

  function filterShop() {
    const query = $('shop-search').value.trim().toLocaleLowerCase();
    let matches = 0;
    $('shop-section').querySelectorAll('.shop-row').forEach((row) => {
      const parts = [...row.querySelectorAll('.shop-copy strong, .shop-copy small')].map((node) => node.textContent);
      const searchable = parts.concat(parts.map((part) => locale.t(part))).join(' ').toLocaleLowerCase();
      row.hidden = !!query && !searchable.includes(query);
      if (!row.hidden) matches++;
    });
    for (const id of ['elevator-shop-heading', 'special-forces-heading']) {
      const section = $(id).closest('section');
      section.hidden = !!query && !section.querySelector('.shop-row:not([hidden])');
      if (id === 'elevator-shop-heading' && query && !section.hidden) section.querySelector('details').open = true;
    }
    $('building-shop-heading').hidden = !!query && !$('shop-list').querySelector('.shop-row:not([hidden])');
    $('shop-search-empty').hidden = !query || matches > 0;
  }

  function updateShop() {
    const list = $('shop-list');
    const elevatorUpgrades = $('elevator-upgrade-list');
    const patrolUpgrades = $('special-forces-upgrade-list');
    list.innerHTML = '';
    elevatorUpgrades.innerHTML = '';
    patrolUpgrades.innerHTML = '';
    const trainee = selectedVale || selectedPatrol.size ? null : state.crew.find((c) => c.id === selectedCrew);
    const patrolTrainee = selectedPatrol.size === 1 ? state.invasion?.patrol?.members.find((m) => selectedPatrol.has(m.id)) : null;
    Object.keys(C.UPGRADES).forEach((key) => {
      if (key === 'divineReset') return;
      const item = C.UPGRADES[key];
      const respect = key === 'managerCarRespect1' || key === 'managerCarRespect2';
      const multitaskingTier = /^multitasking[1-3]$/.test(key) ? Number(key.slice(-1)) : 0;
      const fireHeroTier = /^fireHero[1-4]$/.test(key) ? Number(key.slice(-1)) : 0;
      const pestTier = /^(bugExpert|ratExpert)[1-3]$/.test(key) ? Number(key.slice(-1)) : 0;
      const valveTier = /^toiletValve[12]$/.test(key) ? Number(key.slice(-1)) : 0;
      const pestField = key.startsWith('bugExpert') ? 'bugExpert' : 'ratExpert';
      const individual = key === 'survivalInstinct' || key === 'fireInstinct' || key === 'vendingTraining' || ['dumpAPoo', 'dumpAPee'].includes(key) || respect || key === 'lootLust' || key === 'recallCrew' || !!multitaskingTier || !!fireHeroTier || !!pestTier || !!valveTier;
      const patrolTraining = key === 'patrolSelfPreservation';
      const owned = valveTier ? (trainee?.toiletValve || 0) >= valveTier : pestTier ? (trainee?.[pestField] || 0) >= pestTier : fireHeroTier ? sim.fireHeroLevel(patrolTrainee || trainee) >= fireHeroTier :
        patrolTraining ? patrolTrainee?.selfPreservation : multitaskingTier ? trainee?.multitasking >= multitaskingTier :
        respect ? trainee?.carRespect >= (key === 'managerCarRespect2' ? 2 : 1) :
        key === 'lootLust' ? trainee?.lootLust : key === 'recallCrew' ? trainee?.recallCrew : ['dumpAPoo', 'dumpAPee'].includes(key) ? trainee?.[key] :
        key === 'fireInstinct' ? trainee?.fireInstinct : key === 'vendingTraining' ? trainee?.vendingTraining : individual ? trainee?.survivalInstinct : state.upgrades[key];
      const crewLocked = item.crewLevel && !state.crew.some((c) => c.level >= item.crewLevel);
      const prerequisiteLocked = valveTier ? !trainee?.dumpAPoo || !state.upgrades.canteenConnection || !state.upgrades.pooPotion || (trainee?.toiletValve || 0) < valveTier - 1 : pestTier ? (trainee?.[pestField] || 0) < pestTier - 1 : fireHeroTier ? sim.fireHeroLevel(patrolTrainee || trainee) < fireHeroTier - 1 :
        (multitaskingTier ? (trainee?.multitasking || 0) < multitaskingTier - 1 :
        (item.requires && !state.upgrades[item.requires])) ||
        (key === 'managerCarRespect2' && !(trainee?.carRespect >= 1));
      const valeLocked = ['valeRolls', 'valeRocket', 'valeGrenades'].includes(key) && !state.valeUnlocked;
      const locked = (item.unlock && state.day < item.unlock) || crewLocked || prerequisiteLocked ||
        valeLocked;
      const cost = item.fixedPrice ? item.price : sim.improvementPrice(state, item.price);
      const row = document.createElement('div');
      row.className = 'shop-row';
      row.dataset.upgrade = key;
      const requiredLabel = valveTier === 1 ? 'REQUIRES DUMP-A-POO, CANTEEN CONNECTION AND POO-TION' :
        valveTier === 2 ? 'REQUIRES DUMP-A-POO, CANTEEN CONNECTION, POO-TION AND PREVIOUS TIER' : pestTier > 1 ? 'REQUIRES PREVIOUS TIER' : fireHeroTier > 1 ? 'REQUIRES FIRE HERO TIER ' + (fireHeroTier - 1) :
        multitaskingTier > 1 ? 'REQUIRES MULTITASKING TIER ' + (multitaskingTier - 1) :
        key === 'managerCarRespect2' ? 'REQUIRES CAR RESPECT TIER 1' :
        item.requires ? 'REQUIRES ' + C.UPGRADES[item.requires].name.toUpperCase() : '';
      row.innerHTML = '<span class="shop-copy"><strong>' + item.icon + ' ' + escapeHtml(item.name) + '</strong><small>' + escapeHtml(item.desc) + '</small></span><button type="button">' + (owned ? 'OWNED' : valeLocked ? 'COMPLETE MARCUS VALE SCENE' : locked ? prerequisiteLocked ? requiredLabel : crewLocked ? 'CREW LV ' + item.crewLevel : 'SHIFT ' + item.unlock : money(cost)) + '</button>';
      const button = row.querySelector('button');
      if (!owned && !valeLocked && locked && prerequisiteLocked && requiredLabel) {
        const requirements = document.createElement('small');
        requirements.className = 'shop-requirements';
        requirements.textContent = locale.t(requiredLabel);
        row.querySelector('.shop-copy').appendChild(requirements);
        button.textContent = locale.t('LOCKED');
        button.setAttribute('aria-describedby', 'requirements-' + key);
        requirements.id = 'requirements-' + key;
      }
      button.disabled = owned || locked || state.money < cost ||
        (patrolTraining && (!patrolTrainee || patrolTrainee.state !== 'active' || state.invasion?.patrol?.phase !== 'hunt' || state.over || state.won || state.dayEnded)) ||
        (individual && (!trainee || trainee.hp <= 0 || state.over || state.won || state.dayEnded)) ||
        ((respect || key === 'lootLust' || key === 'recallCrew') && trainee?.role !== 'manager') ||
        (key === 'vendingTraining' && (trainee?.role !== 'technician' || ['dead', 'hospital', 'down'].includes(trainee.state)));
      if (owned && key === 'emergencyResponse') {
        const on = state.emergencyResponseOn !== false;
        button.textContent = on ? 'ON · DISABLE' : 'OFF · ENABLE';
        button.disabled = false;
      }
      button.addEventListener('click', () => {
        const result = owned && key === 'emergencyResponse' ?
          sim.setEmergencyResponse(state, state.emergencyResponseOn === false) :
          owned && key === 'roadworks' ? sim.callRoadworks(state, selectedCrew) :
          owned && key === 'joyConverter' ? sim.useJoyConversion(state) :
          owned && /^inspiration[1-4]$/.test(key) ?
            sim.useInspiration(state, key) : patrolTraining ? sim.trainPatrolSelfPreservation(state, patrolTrainee?.id) : sim.buyUpgrade(state, key, selectedCrew);
        showToast(result.msg);
        updateUi();
      });
      if (owned && /^inspiration[1-4]$/.test(key)) {
        button.textContent = state.inspirationUsed[key] === state.day ? 'USED THIS SHIFT' : 'USE';
        button.disabled = state.inspirationUsed[key] === state.day || !!state.over || state.won || state.dayEnded;
      }
      if (owned && key === 'joyConverter') {
        const conversion = state.joyConversion;
        button.textContent = conversion.remaining > 0 ? 'ACTIVE · ' + Math.ceil(conversion.remaining) + 's' :
          conversion.usedDay === state.day ? 'USED THIS SHIFT' : 'USE';
        button.disabled = conversion.remaining > 0 || conversion.usedDay === state.day ||
          state.joyTotal < 10 || state.shp <= 0 || !!state.over || state.won || state.dayEnded;
      }
      if (owned && key === 'roadworks') {
        button.textContent = state.roadworks ? 'ROADWORKS UNDERWAY' : 'CALL ROADWORKS';
        button.disabled = !!state.roadworks || !!state.over || state.won || state.dayEnded ||
          trainee?.role !== 'manager' || !state.incidents.some((inc) =>
            inc.type === 'suczygonov' && inc.werewolf?.phase === 'eating');
      }
      (patrolUpgradeKeys.has(key) ? patrolUpgrades : elevatorUpgradeKeys.has(key) ? elevatorUpgrades : list).appendChild(row);
    });
    const purgeRow = document.createElement('div');
    purgeRow.className = 'shop-row';
    purgeRow.innerHTML = '<span class="shop-copy"><strong>' + escapeHtml(locale.t('Purge Coffin')) +
      ' · ' + money(C.TUNING.coffinPurgePrice) + '</strong><small>' +
      escapeHtml(locale.t('Purge one selected casualty and remove their ghost. Charged per coffin.')) +
      '</small></span><button type="button">' + escapeHtml(locale.t('SELECT COFFIN')) + '</button>';
    purgeRow.querySelector('button').addEventListener('click', () => {
      const section = $('casualties-section');
      const hudToggle = document.querySelector('[data-hud-section="casualties-section"]');
      if (document.body.classList.contains('tower-mode') && hudToggle.getAttribute('aria-expanded') !== 'true') hudToggle.click();
      section.open = true;
      section.scrollIntoView({ block: 'start' });
    });
    list.appendChild(purgeRow);

    const picker = $('shop-elevator');
    const options = JSON.stringify(state.elevators.map((e) => [e.id, e.name, e.service, e.customName]));
    if (picker.dataset.options !== options && document.activeElement !== picker) {
      const previous = picker.value;
      picker.innerHTML = '';
      state.elevators.forEach((e) => {
        const option = document.createElement('option');
        option.value = e.id;
        option.textContent = e.id + ' · ' + e.name + (e.service ? ' · Service' : '');
        if (e.customName) option.setAttribute('data-no-localize-name', '');
        picker.appendChild(option);
      });
      if (state.elevators.some((e) => e.id === previous)) picker.value = previous;
      picker.dataset.options = options;
    }
    const index = state.elevators.findIndex((e) => e.id === picker.value);
    const elevator = state.elevators[index];
    const floorPicker = $('construction-floor');
    $('construction-stop-controls').hidden = !state.upgrades.extraElevatorStop;
    const floors = elevator && !elevator.service ? Array.from({ length: C.FLOORS - 2 }, (_, i) => i + 2)
      .filter((floor) => !elevator.floors.includes(floor)) : [];
    const floorOptions = floors.join(',');
    if (floorPicker.dataset.options !== floorOptions && document.activeElement !== floorPicker) {
      const previous = floorPicker.value;
      floorPicker.innerHTML = '';
      floors.forEach((floor) => {
        const option = document.createElement('option');
        option.value = String(floor);
        option.textContent = sim.floorLabel(floor);
        floorPicker.appendChild(option);
      });
      if (floors.includes(Number(previous))) floorPicker.value = previous;
      floorPicker.dataset.options = floorOptions;
    }
    const job = state.construction;
    floorPicker.disabled = !!job || !floors.length;
    $('start-construction').disabled = !state.upgrades.extraElevatorStop || !!job || !floors.includes(Number(floorPicker.value)) || !!state.over || state.won || state.dayEnded;
    const phaseLabels = { arriving: 'Builders arriving', setup: 'Setting up signs', working: 'Drilling', replacement: 'Awaiting replacement builders', done: 'Complete' };
    const phaseDurations = { arriving: C.CONSTRUCTION.arrival, setup: C.CONSTRUCTION.setup, working: C.CONSTRUCTION.work, replacement: C.CONSTRUCTION.replacement };
    const paused = job && ['setup', 'working'].includes(job.phase) &&
      (state.fireLockdown || state.incidents.some((inc) => inc.type === 'fire' && inc.floor === job.floor));
    $('construction-status').textContent = job ? (job.type === 'toilet' ? locale.t('Installing extra toilet') :
      job.type === 'shower' ? locale.t('Installing shower') :
      locale.t('Elevator') + ' ' + job.elev) + ' · ' + locale.t('FLOOR') + ' ' + sim.floorLabel(job.floor) +
      ' · ' + locale.t(phaseLabels[job.phase]) +
      (phaseDurations[job.phase] ? ' · ' + Math.floor(100 * job.progress / phaseDurations[job.phase]) + '%' : '') +
      (paused ? ' · ' + locale.t('Paused for fire safety') : '') :
      state.upgrades.extraElevatorStop ? locale.t(floors.length ? 'Select an unserved floor.' : 'No available floors for this elevator.') : '';
    const models = $('model-list');
    const mystery = $('mystery-list');
    const tuning = $('tuning-list');
    models.innerHTML = '';
    mystery.innerHTML = '';
    tuning.innerHTML = '';
    if (!elevator) {
      filterShop();
      return;
    }
    Object.keys(C.MODELS).forEach((key) => {
      const model = C.MODELS[key];
      const locked = model.unlock && state.day < model.unlock;
      const installed = elevator.model === key;
      const notForSale = key === 'rattlebox';
      const cost = sim.improvementPrice(state, model.price);
      const row = document.createElement('div');
      row.className = 'shop-row';
      const label = installed ? 'INSTALLED' : notForSale ? 'NOT FOR SALE' : locked ? 'SHIFT ' + model.unlock : money(cost);
      row.innerHTML = '<span class="shop-copy"><strong>🛗 ' + escapeHtml(model.name) + '</strong><small>' + escapeHtml(model.desc) + '<br>Speed ×' + model.speed + ' · Wear ×' + model.wear.toFixed(2) + ' · Breakdown ×' + model.breaks.toFixed(2) + ' · Joy ×' + model.joy.toFixed(2) + '</small></span><button type="button">' + label + '</button>';
      const button = row.querySelector('button');
      button.setAttribute('aria-label', 'Install ' + model.name + ' in elevator ' + elevator.id + ' · ' + label);
      button.disabled = installed || notForSale || !!locked || state.money < cost;
      button.addEventListener('click', () => {
        const result = sim.buyModel(state, key, index);
        showToast(result.msg);
        updateUi();
      });
      models.appendChild(row);
    });
    const mysteryCost = sim.improvementPrice(state, C.MYSTERY_PRICE);
    const mysteryRow = document.createElement('div');
    mysteryRow.className = 'shop-row';
    mysteryRow.innerHTML = '<span class="shop-copy"><strong>Mystery cabin</strong><small>Possible abilities</small></span><button type="button">' + money(mysteryCost) + '</button>';
    const mysteryButton = mysteryRow.querySelector('button');
    mysteryButton.setAttribute('aria-label', 'Buy mystery cabin for elevator ' + elevator.id + ' · ' + money(mysteryCost));
    mysteryButton.disabled = state.money < mysteryCost;
    mysteryButton.addEventListener('click', () => {
      const result = sim.buyMysteryElevator(state, index, $('mystery-repair-part').value);
      showToast(result.msg);
      updateUi();
    });
    mystery.appendChild(mysteryRow);
    Object.keys(tuningNames).forEach((kind) => {
      const tier = elevator.tuning?.[kind] || 0;
      const maxed = tier >= 3;
      const cost = sim.improvementPrice(state, C.TUNING_PRICES[kind] * (tier + 1));
      const tuningBusy = state.responders.some((r) => r.kind === 'elevatorTuning');
      const row = document.createElement('div');
      row.className = 'shop-row';
      row.innerHTML = '<span class="shop-copy"><strong>' + escapeHtml(tuningNames[kind]) + '</strong><small>Current tier ' + tier + '/3 · ' + escapeHtml(tuningDescriptions[kind]) + '</small></span><button type="button">' + (maxed ? 'MAX' : money(cost)) + '</button>';
      const button = row.querySelector('button');
      button.setAttribute('aria-label', 'Tune ' + tuningNames[kind] + ' for elevator ' + elevator.id + ' · ' + (maxed ? 'MAX' : money(cost)));
      button.disabled = maxed || state.money < cost || tuningBusy || elevator.oos || !!elevator.autoReturn ||
        elevator.broken || elevator.possessed || elevator.falling || elevator.riders.length > 0 || state.fireLockdown;
      if (tuningBusy) button.title = 'The tuning crew is already servicing an elevator.';
      else if (elevator.autoReturn === 'tuning') button.title = 'The selected elevator is reserved for tuning.';
      button.addEventListener('click', () => {
        const result = sim.tuneElevator(state, index, kind);
        showToast(result.msg);
        updateUi();
      });
      tuning.appendChild(row);
    });
    filterShop();
  }

  function downloadSave(data, day) {
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    try {
      link.href = url;
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const id = Array.from(window.crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
      link.download = 'king-of-elevators-shift-' + day + '-' + timestamp + '-' + id + '.json';
      document.body.appendChild(link);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    } finally {
      link.remove();
    }
  }

  function showEndCard() {
    const card = $('end-card');
    if (state.over) {
      card.classList.remove('victory-card');
      card.classList.add('game-over-card');
      card.innerHTML = '<div><span class="eyebrow">SHIFT ' + state.over.day + ' · ' + escapeHtml(state.over.clock) + '</span><h2>THE BUILDING HAS FALLEN</h2><p>' + escapeHtml(state.over.text || state.over.reason) + '</p><button id="restart">TRY AGAIN</button></div>';
      card.hidden = false;
      $('restart').addEventListener('click', () => {
        completedCampaignBackup = null;
        state = sim.createState(undefined, { scorecarder: true });
        minePlacementMember = null;
        tenantFocus = null;
        trackedCctv = null;
        trackedCrew = null;
        trackedElevator = null;
        selectPatrol(null);
        extraSelected.clear();
        renderer.view.selectedExtra = [];
        selectedCrew = state.crew[0].id;
        lastEventCount = 0;
        $('event-log').innerHTML = '';
        card.hidden = true;
        paused = false;
        focusedGameOver = null;
        renderer.view.selected = selectedCrew;
        renderer.view.zoom = 3 * (renderer.view.dpr || 1);
        renderer.focusFloor(0);
        updateUi();
      });
    } else if (state.won) {
      const focusedId = card.contains(document.activeElement) ? document.activeElement.id : '';
      const scrollTop = card.scrollTop;
      const eligible = state.day === C.TUNING.lastDay && !state.endlessNight;
      card.classList.remove('game-over-card');
      card.classList.add('victory-card');
      card.innerHTML = state.endlessNight?.phase === 'complete' ?
        '<div><div class="victory-crown" aria-hidden="true">👑</div><span class="eyebrow">' +
        escapeHtml(locale.t('ENDLESS NIGHT COMPLETE')) + '</span><h2>' + escapeHtml(locale.t('THE END')) +
        '</h2><p>' + escapeHtml(locale.t('The tower is safe.')) + '</p><h3>' +
        escapeHtml(locale.t('CREDITS')) + '</h3><p>Elevator King<br>Del Wojtas Studio</p><button id="restart">' +
        escapeHtml(locale.t('RULE AGAIN')) + '</button></div>' :
        '<div><div class="victory-crown" aria-hidden="true">👑</div><span class="eyebrow">ALL ' + C.TUNING.lastDay + ' SHIFTS COMPLETE</span><h2>CONGRATULATIONS!</h2><p class="victory-title">You are the King of Elevators!</p><p>Through breakdowns, ghosts and countless journeys, you kept the tower moving. The crown is yours.</p><p>' + state.stats.delivered.toLocaleString() + ' trips completed · ' + Math.floor(state.joyTotal).toLocaleString() + ' total joy<br>Final shift bonus: ' + money(state.summary.bonus) + ' / ' + money(sim.bonusCap(state.summary.day)) + '</p>' + (eligible ? '<p>' +
        escapeHtml(locale.t('Download your completed campaign before continuing to Endless Night.')) +
        '</p><button id="backup-victory">' + escapeHtml(locale.t('DOWNLOAD COMPLETED SAVE')) +
        '</button> <button id="continue-endless"' + (completedCampaignBackup?.source === state ? '' : ' disabled') +
        '>' + escapeHtml(locale.t('CONTINUE TO ENDLESS NIGHT')) + '</button>' : '') +
        '<p><button id="restart">RULE AGAIN</button></p></div>';
      card.hidden = false;
      const backupButton = $('backup-victory');
      if (backupButton) {
        backupButton.addEventListener('click', () => {
          let data;
          try {
            data = sim.serialize(state);
            downloadSave(data, state.day);
          } catch (error) {
            console.error('Could not download completed campaign:', error);
            showToast(locale.t('Could not download the completed campaign. Please try again.'));
            return;
          }
          completedCampaignBackup = { source: state, data };
          updateUi();
          showToast(locale.t('Download started. Save the file before continuing.'));
        });
        $('continue-endless').addEventListener('click', () => {
          if (completedCampaignBackup?.source !== state || sim.serialize(state) !== completedCampaignBackup.data) {
            completedCampaignBackup = null;
            updateUi();
            showToast(locale.t('The campaign changed. Download a new completed save first.'));
            return;
          }
          if (!window.confirm(locale.t('Have you saved the downloaded campaign? Start Endless Night now?'))) return;
          let next;
          try {
            next = sim.deserialize(completedCampaignBackup.data);
            const result = sim.continueToEndlessNight(next);
            if (!result.ok) {
              showToast(locale.t(result.msg));
              return;
            }
          } catch (error) {
            console.error('Could not continue completed campaign:', error);
            showToast(locale.t('Could not continue the completed campaign.'));
            return;
          }
          closeMenu();
          state = next;
          completedCampaignBackup = null;
          minePlacementMember = null;
          bodySnatchSelection = null;
          tenantFocus = trackedCctv = trackedCrew = trackedElevator = null;
          selectPatrol(null);
          extraSelected.clear();
          renderer.view.selectedExtra = [];
          selectedCrew = state.crew[0].id;
          renderer.view.selected = selectedCrew;
          renderer.focusFloor(0);
          paused = false;
          lastFrame = 0;
          updateUi();
          showToast(locale.t('Endless Night begins.'));
        });
      }
      $('restart').addEventListener('click', () => {
        completedCampaignBackup = null;
        state = sim.createState(undefined, { scorecarder: true });
        minePlacementMember = null;
        trackedCctv = null;
        trackedCrew = null;
        trackedElevator = null;
        selectPatrol(null);
        extraSelected.clear();
        renderer.view.selectedExtra = [];
        selectedCrew = state.crew[0].id;
        lastEventCount = 0;
        focusedGameOver = null;
        renderer.view.selected = selectedCrew;
        renderer.view.zoom = 3 * (renderer.view.dpr || 1);
        renderer.focusFloor(0);
        $('event-log').innerHTML = '';
        card.hidden = true;
        paused = false;
        updateUi();
      });
      if (focusedId && $(focusedId) && !$(focusedId).disabled) $(focusedId).focus({ preventScroll: true });
      card.scrollTop = scrollTop;
    } else if (state.dayEnded) {
      const scrollTop = card.scrollTop;
      card.classList.remove('game-over-card');
      card.classList.remove('victory-card');
      const upgrades = state.elevators.map((e) => {
        const maxed = e.reinforcement >= C.TUNING.elevatorReinforcementMax;
        const done = e.reinforcementDay === state.day;
        const cost = sim.reinforcementPrice(state, e);
        const label = maxed ? 'MAX' : done ? 'UPGRADED' : 'REINFORCE · ' + money(cost);
        return '<div class="night-upgrade"><span>' + escapeHtml(e.id) + ' · tier ' + e.reinforcement + '/' + C.TUNING.elevatorReinforcementMax + '</span><button type="button" data-reinforce="' + e.idx + '"' + (maxed || done || state.money < cost ? ' disabled' : '') + '>' + label + '</button></div>';
      }).join('');
      card.innerHTML = '<div><span class="eyebrow">SHIFT ' + state.summary.day + ' COMPLETE</span><h2>THE NIGHT IS YOURS</h2><p>' + state.summary.delivered + ' trips completed · ' + money(state.summary.money) + ' earned</p><p>' + Math.round(state.summary.joy).toLocaleString() + ' joy − ' + state.summary.shp + ' SHP · ' + money(state.summary.bonus) + ' / ' + money(sim.bonusCap(state.summary.day)) + ' bonus</p><p>Reinforce each elevator once per shift for 10% less normal wear per tier. Cash: ' + money(state.money) + '</p><div class="night-upgrades">' + upgrades + '</div><button id="next-shift">START SHIFT ' + String(state.day + 1).padStart(2, '0') + '</button></div>';
      card.hidden = false;
      card.scrollTop = scrollTop;
      card.querySelectorAll('[data-reinforce]').forEach((button) => {
        button.addEventListener('click', () => {
          const result = sim.reinforceElevator(state, Number(button.dataset.reinforce));
          showToast(result.msg);
          updateUi();
        });
      });
      $('next-shift').addEventListener('click', () => {
        sim.nextDay(state);
        card.hidden = true;
        updateUi();
      });
    } else {
      card.classList.remove('game-over-card');
      card.classList.remove('victory-card');
      card.hidden = true;
    }
  }

  function updateAchievements() {
    const snapshot = locale.getLanguage() + JSON.stringify(state.achievements);
    if (snapshot === achievementSnapshot) return;
    achievementSnapshot = snapshot;
    const focusedAchievement = document.activeElement.closest('.achievement-button');
    const focusedId = focusedAchievement && focusedAchievement.dataset.achievement;
    const progress = state.achievements;
    $('achievement-count').textContent = Object.keys(progress.unlocked).length + ' / ' + sim.ACHIEVEMENTS.length;
    const groups = [...new Set(sim.ACHIEVEMENTS.map((achievement) => achievement.group))];
    $('achievement-list').innerHTML = groups.map((group) => {
      const entries = sim.ACHIEVEMENTS.filter((achievement) => achievement.group === group).map((achievement) => {
        const done = !!progress.unlocked[achievement.id];
        let label = (achievement.action ? locale.t(achievement.action) + ': ' : '') + locale.t(achievement.label);
        if (achievement.number) label += ' ' + achievement.number;
        if (achievement.id === 'toilet:10') label += ' (' + progress.toilets + '/10)';
        if (achievement.id === 'presents:50') label += ' (' + progress.presents + '/50)';
        return '<li class="' + (done ? 'done' : '') + '"><button type="button" class="achievement-button" data-achievement="' + escapeHtml(achievement.id) + '"><span class="achievement-mark" aria-label="' +
          escapeHtml(locale.t(done ? 'Completed' : 'Not completed')) + '">' + (done ? '✓' : '○') + '</span><span>' +
          escapeHtml(label) + '</span><span class="achievement-reward">+$' + achievement.reward + '</span></button></li>';
      }).join('');
      if (focusedId) {
        const replacement = [...$('achievement-list').querySelectorAll('.achievement-button')]
          .find((button) => button.dataset.achievement === focusedId);
        if (replacement) replacement.focus();
      }
      return '<div class="achievement-group"><h3>' + escapeHtml(locale.t(group)) + '</h3><ul>' + entries + '</ul></div>';
    }).join('');
  }

  function updateStaffRoster() {
    const active = new Map(state.people.filter((p) => p.staffId).map((p) => [p.staffId, p]));
    $('staff-count').textContent = state.staff.filter((m) => !m.dead).length + ' / ' + state.staff.length;
    for (const [profession, def] of Object.entries(C.STAFF_PROFESSIONS)) {
      let group = document.getElementById('staff-' + profession);
      if (!group) {
        group = document.createElement('details');
        group.id = 'staff-' + profession;
        group.innerHTML = '<summary></summary><div></div>';
        $('staff-list').appendChild(group);
      }
      const members = state.staff.filter((m) => m.profession === profession);
      const summary = locale.t(def.name) + ': ' + members.filter((m) => !m.dead).length + ' / ' + def.count;
      if (group.firstElementChild.textContent !== summary) group.firstElementChild.textContent = summary;
      const html = members.map((member) => {
        const person = active.get(member.id);
        const shift = C.STAFF_SHIFTS[member.shift];
        const status = member.dead ? 'Deceased' : person ? person.state === 'injured' ? 'Injured' :
          person.dining ? 'Canteen / WC' : person.staffActivity === 'coffee' ? 'Coffee' :
          person.staffActivity === 'leaving' ? 'Leaving' : person.state !== 'visitorSpot' ? 'On the way' :
          C.STAFF_PROFESSIONS[member.profession].activity : 'Off site';
        return '<p>' + escapeHtml(member.name) + ' · ' + shift.start + ':00–' + shift.end + ':00<br>' +
          escapeHtml(locale.t(status)) + ' · ' + locale.t('FLOOR') + ' ' + sim.floorLabel(person ? person.floor : member.workFloor) + '</p>';
      }).join('');
      if (group.lastElementChild.innerHTML !== html) group.lastElementChild.innerHTML = html;
    }
  }

  function updateDispenserStock() {
    const list = $('dispenser-stock-list');
    const installed = ['betterDispensers', 'dispenserBios', 'advancedMedkits', 'vendingSync']
      .filter((key) => state.upgrades[key]).map((key) => locale.t(C.UPGRADES[key].name));
    const heading = locale.t('Installed improvements') + ':';
    const improvements = installed.length ? installed.join('\n') : locale.t('None');
    if ($('dispenser-improvements-heading').textContent !== heading) $('dispenser-improvements-heading').textContent = heading;
    if ($('dispenser-improvements-list').textContent !== improvements) $('dispenser-improvements-list').textContent = improvements;
    const items = Object.entries(C.ITEMS)
      .filter(([, item]) => !item.cabinet && (!item.requires || state.upgrades[item.requires]));
    state.dispensers.forEach((dispenser, index) => {
      let details = list.children[index];
      if (!details) {
        details = document.createElement('details');
        details.innerHTML = '<summary></summary><div class="dispenser-actions"><button type="button" class="small-button dispenser-repair"></button><button type="button" class="small-button dispenser-paid-repair"></button><button type="button" class="small-button dispenser-restock"></button></div><ul></ul>';
        details.querySelector('.dispenser-repair').addEventListener('click', () => {
          showToast(sim.dispatchDispenserTechnician(state, index).msg);
          updateUi();
        });
        details.querySelector('.dispenser-repair').title = 'Requires an available level 3 technician with Vending Machine Training.';
        details.querySelector('.dispenser-paid-repair').addEventListener('click', () => {
          const fault = state.incidents.find((inc) => inc.type === 'dispenserfault' && inc.dispenser === index);
          const result = fault ? sim.callService(state, 'vendingrepair', undefined, fault.id) :
            { msg: 'This dispenser is not broken.' };
          showToast(result.msg);
          updateUi();
        });
        details.querySelector('.dispenser-restock').addEventListener('click', () => {
          const result = state.dispensers[index].broken ?
            { msg: 'Repair this dispenser before restocking.' } : sim.dispatchRestock(state, 'dispenser', index);
          showToast(result.msg);
          updateUi();
        });
        list.appendChild(details);
      }
      const snapshot = JSON.stringify([locale.getLanguage(), dispenser.floor, dispenser.broken, sim.servicePrice(state, 'vendingrepair'),
        items.map(([key]) => [key, dispenser.stock[key], sim.dispenserCapacity(state, key)])]);
      if (details.dataset.stockSnapshot === snapshot) return;
      details.dataset.stockSnapshot = snapshot;
      const heading = locale.t('FLOOR') + ' ' + sim.floorLabel(dispenser.floor) +
        (dispenser.broken ? ' · ' + locale.t('Broken dispenser') : '');
      if (details.firstElementChild.textContent !== heading) details.firstElementChild.textContent = heading;
      details.querySelector('.dispenser-repair').textContent = locale.t('CALL TECHNICIAN');
      details.querySelector('.dispenser-paid-repair').textContent = locale.t('CALL REPAIR SERVICE') + ' · ' + money(sim.servicePrice(state, 'vendingrepair'));
      details.querySelector('.dispenser-restock').textContent = locale.t('RESTOCK THIS DISPENSER');
      const html = items.map(([key, item]) => '<li' + (dispenser.stock[key] === 0 ? ' class="out-of-stock"' : '') +
          '><span>' + item.icon + ' ' + escapeHtml(locale.t(item.name)) +
          '</span><span>' + dispenser.stock[key] + ' / ' + sim.dispenserCapacity(state, key) + '</span></li>').join('');
      if (details.lastElementChild.innerHTML !== html) details.lastElementChild.innerHTML = html;
    });
  }

  function updateUi() {
    updateHeader();
    $('casualties-count').textContent = state.casualties.length;
    const casualtiesHtml = state.casualties.length ? state.casualties.slice().reverse().map((entry, reversedIndex) => {
      const minute = (Math.floor(entry.minute) + C.TUNING.shiftStartHour * 60) % (24 * 60);
      const clock = String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
      const ghost = entry.ghost === 'spawned' && state.incidents.find((inc) => inc.type === 'ghost' && inc.id === entry.ghostId);
      return '<p><strong>' + escapeHtml(entry.name) + '</strong> · ' + escapeHtml(locale.t(entry.category)) +
        '<br>' + escapeHtml(locale.t('Shift')) + ' ' + entry.day + ' · ' + clock + ' · ' +
        escapeHtml(sim.floorLabel(Math.round(entry.floor))) + ' · ' + escapeHtml(locale.t(entry.cause)) +
        '<br>' + escapeHtml(locale.t('Ghost')) + ': ' + escapeHtml(locale.t(entry.ghost)) +
        ' · ' + escapeHtml(locale.t('Tier')) + ' ' + entry.tier +
        '<br>' + (ghost ? '<button type="button" class="small-button" data-focus-ghost="' + ghost.id + '">' +
          escapeHtml(locale.t('FOCUS GHOST')) + '</button> ' : '') +
        '<button type="button" class="small-button" data-purge-coffin="' + (state.casualties.length - 1 - reversedIndex) + '"' +
        (entry.ghost === 'purged' || state.money < sim.coffinPurgePrice(state) || state.over || state.won || state.dayEnded ? ' disabled' : '') +
        '>' + escapeHtml(locale.t(entry.ghost === 'purged' ? 'Purged' : 'Purge Coffin')) +
        (entry.ghost === 'purged' ? '' : ' · ' + money(sim.coffinPurgePrice(state))) + '</button></p>';
    }).join('') :
      escapeHtml(locale.t('No casualties'));
    if ($('casualties-list').innerHTML !== casualtiesHtml) $('casualties-list').innerHTML = casualtiesHtml;
    updateStaffRoster();
    updateCrew();
    updateDispenserStock();
    updateIncidents();
    updateElevators();
    updateAchievements();
    updateCctv();
    $('fire-systems').disabled = !state.upgrades.fireSystems || state.sprinklerDay === state.day || !!state.over || state.won || state.dayEnded ||
      !state.incidents.some((inc) => inc.type === 'fire' && C.FLOOR_TYPES[inc.floor] !== 'servers');
    $('fire-systems').textContent = state.sprinklerDay === state.day ? 'CEILING SPRINKLERS · USED THIS SHIFT' : 'CEILING SPRINKLERS · ONCE/SHIFT';
    $('fire-systems').title = state.upgrades.fireSystems ?
      'Extinguishes every non-server fire at once. Server rooms need foam or the Fire Brigade.' :
      'Disabled: purchase Fire Systems in Improvements to unlock ceiling sprinklers.';
    showEndCard();
  }

  function cctvTargets() {
    const characters = ['cat', 'intruder', 'robber', 'bum', 'scumbag', 'marauder', 'disruptor', 'daniel', 'blobfish', 'dick', 'porkhead', 'santa', 'grinch', 'bastard', 'imperator', 'suczygonov', 'ghost', 'shadow', 'towerEngineer', 'towerSaboteur'];
    return state.people.map((person) => ({
      key: 'person:' + person.id, agent: person, name: person.name, person: true,
    })).concat(state.incidents.filter((inc) => (characters.includes(inc.type) || inc.sceneVictim) && !inc.hidden).map((inc) => ({
      key: 'incident:' + inc.id, agent: inc, name: inc.sceneVictim ? inc.victim :
        inc.type === 'ghost' ? C.GHOST_TIERS[inc.tier].name :
          inc.type === 'bastard' ? inc.bastard.name : C.INCIDENTS[inc.type].name, person: false,
    }))).concat((state.invasion?.aliens || []).filter((alien) => !['dead', 'arrested'].includes(alien.state)).map((alien) => ({
      key: 'alien:' + alien.id, agent: alien, name: alien.name || 'Alien', person: false,
    })), (state.invasion?.patrol?.members || []).filter((member) => member.hp > 0 && state.invasion.patrol.phase !== 'gone').map((member) => ({
      key: 'patrol:' + member.id, agent: member, name: member.name, person: true,
    })));
  }

  function porkFallTime(inc) {
    if (inc.porkShaft) return inc.porkShaft.t;
    const escort = inc.escortedBy && state.responders.find((r) => r.id === inc.escortedBy);
    return escort?.porkDrop?.stage === 'fall' ? escort.porkDrop.t : null;
  }

  function focusCctv(target) {
    const shaftFlight = target.agent.dumpFlight || target.agent.peeFlight;
    if (shaftFlight) {
      renderer.focusFloor(sim.porkShaftFloor(shaftFlight.t), target.agent.x);
      return true;
    }
    if (target.agent.scorecarderShaft) {
      renderer.focusFloor(sim.porkShaftFloor(target.agent.scorecarderShaft.t), target.agent.x);
      return true;
    }
    if (target.agent.lift?.phase === 'riding') {
      const elevator = state.elevators.find((e) => e.id === target.agent.lift.id);
      if (!elevator) return false;
      renderer.focusElevator(elevator);
      return true;
    }
    if (target.person) return renderer.focusCrew(state, target.agent);
    const fall = porkFallTime(target.agent);
    if (fall !== null) {
      renderer.focusFloor(sim.porkShaftFloor(fall), target.agent.x);
      return true;
    }
    renderer.focusFloor(target.agent.floor, target.agent.x);
    return true;
  }

  function updateCctv() {
    const enabled = !!state.upgrades.cctv;
    $('cctv-controls').hidden = !enabled;
    const allTargets = cctvTargets();
    const targets = enabled ? allTargets : [];
    if (trackedCctv && (!allTargets.some((target) => target.key === trackedCctv) || state.over)) {
      trackedCctv = null;
      $('canvas-hint').textContent = 'CCTV tracking stopped · target no longer available.';
    }
    const select = $('cctv-target');
    // Native mobile pickers must keep their options unchanged until focus leaves.
    if (document.activeElement !== select) {
      const selected = trackedCctv || select.value;
      const options = targets.map((target) => '<option value="' + target.key + '">' +
        escapeHtml(locale.t(target.name)) + (target.agent.kind === 'dog' ? ' · ' + escapeHtml(locale.t(C.DOG_BREEDS[target.agent.breed].name)) : '') +
        ' · ' + locale.t('FLOOR') + ' ' + sim.floorLabel(Math.round(target.agent.floor)) +
        ' · #' + target.agent.id + '</option>').join('');
      const html = options || '<option value="">' + locale.t('No animals or NPCs in view.') + '</option>';
      if (select.innerHTML !== html) select.innerHTML = html;
      if (targets.some((target) => target.key === selected)) select.value = selected;
      select.disabled = !targets.length || !!state.over;
    }
    $('track-cctv').disabled = !targets.length || !!state.over;
    $('track-cctv').textContent = trackedCctv ? 'STOP TRACKING' : 'TRACK';
    $('track-cctv').setAttribute('aria-pressed', String(trackedCctv !== null));
  }

  function openMenu(clientX, clientY, options, context) {
    closeMenu();
    const menu = $('context-menu');
    menu.innerHTML = '';
    if (!options.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No actions available here.';
      menu.appendChild(empty);
    }
    options.forEach((option) => {
      let fuseInput;
      if (option.fuse) {
        const label = document.createElement('label');
        label.textContent = locale.t('Dynamite fuse (3–120 seconds)');
        fuseInput = document.createElement('input');
        fuseInput.type = 'number';
        fuseInput.min = '3';
        fuseInput.max = '120';
        fuseInput.step = '1';
        fuseInput.value = '3';
        fuseInput.setAttribute('aria-label', locale.t('Dynamite fuse (3–120 seconds)'));
        label.appendChild(fuseInput);
        menu.appendChild(label);
      }
      const button = document.createElement('button');
      button.className = 'action-option';
      if (option.outOfStock) button.classList.add('out-of-stock');
      if (option.dispenserItem) button.dataset.dispenserItem = option.dispenserItem;
      const worker = option.crewId !== undefined && state.crew.find((person) => person.id === option.crewId);
      if (worker) {
        const name = document.createElement('span');
        name.setAttribute('data-no-localize-name', '');
        name.textContent = worker.name;
        button.append(name, document.createTextNode(' · ' + option.label));
      } else button.textContent = option.label;
      button.disabled = option.useful === false;
      if (option.reason) button.title = option.reason;
      button.addEventListener('click', () => {
        if (fuseInput && (!fuseInput.value || !fuseInput.validity.valid)) {
          showToast('Choose a whole-number fuse from 3 to 120 seconds.');
          fuseInput.focus();
          return;
        }
        const available = !context || option.crewId === undefined ||
          sim.crewContextActions(state, context.floor, context.x, context.selectedId, context.clickedCrewId)
            .some((candidate) => JSON.stringify(candidate) === JSON.stringify(option));
        if (!available) showToast('That action is no longer available.');
        else if (option.run) option.run(fuseInput ? Number(fuseInput.value) : undefined);
        else if (option.restockKind) showToast(sim.dispatchRestock(state, option.restockKind, option.restockIndex, option.crewId).msg);
        else {
          const c = state.crew.find((person) => person.id === (option.crewId === undefined ? selectedCrew : option.crewId));
          if (c) {
            if (option.boardElev) showToast(sim.occupyCrewElevator(state, c.id, option.boardElev).msg);
            else if (sim.performAction(state, c.id, option)) showToast(option.label);
            else showToast('That action could not be completed.');
          }
        }
        closeMenu();
        updateUi();
      });
      menu.appendChild(button);
    });
    document.body.appendChild(menu);
    document.body.appendChild(menuBackdrop);
    menu.style.position = 'fixed';
    menu.hidden = false;
    menu.style.left = Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, clientX)) + 'px';
    menu.style.top = Math.max(8, Math.min(window.innerHeight - menu.offsetHeight - 8, clientY)) + 'px';
  }

  // Right click: every selected staff member walks to the clicked spot.
  // Shift/Ctrl+click adds or removes staff from the multi-selection used by orders.
  function toggleCrewSelect(id) {
    selectPatrol(null);
    if (id === selectedCrew) {
      const next = [...extraSelected][0];
      if (next === undefined) return;
      extraSelected.delete(next);
      selectedCrew = next;
      renderer.view.selected = next;
    } else if (extraSelected.has(id)) {
      extraSelected.delete(id);
    } else {
      extraSelected.add(id);
    }
    renderer.view.selectedExtra = [...extraSelected];
    updateElevators();
  }

  // id null clears, 'all' selects the whole squad, additive (Ctrl/Shift) toggles one member.
  function selectPatrol(id, additive) {
    if (document.activeElement?.matches('#crew-list :is(input, select)[data-crew-focus]')) {
      document.activeElement.blur();
    }
    minePlacementMember = null;
    bodySnatchSelection = null;
    cancelPendingCanvasTap();
    selectedVale = false;
    renderer.view.selectedVale = false;
    lastValeClick = null;
    lastPatrolClick = null;
    if (id === 'all') {
      selectedPatrol.clear();
      (state.invasion?.patrol?.members || []).filter((m) => m.hp > 0 && m.state !== 'reviving')
        .forEach((m) => selectedPatrol.add(m.id));
    } else if (id === null) {
      selectedPatrol.clear();
    } else if (additive) {
      if (selectedPatrol.has(id)) selectedPatrol.delete(id);
      else selectedPatrol.add(id);
    } else {
      selectedPatrol.clear();
      selectedPatrol.add(id);
    }

    renderer.view.selectedPatrol = [...selectedPatrol];
    renderer.view.selected = selectedPatrol.size ? null : selectedCrew;
    if (selectedPatrol.size) {
      extraSelected.clear();
      renderer.view.selectedExtra = [];
    }
    updateElevators();
  }

  function handleValeSelection(event) {
    const m = state.vale;
    if (!m) return;
    const pointer = event.type !== 'keydown' && (event.type !== 'click' || event.detail > 0);
    const doubleClick = pointer && lastValeClick && event.timeStamp >= lastValeClick.time &&
      event.timeStamp - lastValeClick.time <= 500 &&
      Math.hypot(event.clientX - lastValeClick.x, event.clientY - lastValeClick.y) <= 32;
    selectPatrol(null);
    selectedVale = true;
    renderer.view.selectedVale = true;
    renderer.view.selected = null;
    extraSelected.clear();
    renderer.view.selectedExtra = [];
    tenantFocus = trackedCrew = trackedElevator = trackedCctv = null;
    lastValeClick = pointer && !doubleClick ? { time: event.timeStamp, x: event.clientX, y: event.clientY } : null;
    $('canvas-hint').textContent = locale.t('Marcus selected · right click or double tap to move; double click an enemy to attack.');
    lastCrewClick = null;
    if (doubleClick || event.pointerType === 'touch' || event.type === 'keydown') focusPatrol([m]);
    else updateElevators();
    updateCrew();
  }

  function handlePatrolSelection(id, event) {
    const modified = event.ctrlKey || event.shiftKey || event.metaKey;
    const keyboard = event.type === 'keydown';
    const pointer = event.type !== 'click' || event.detail > 0;
    const doubleTap = !keyboard && pointer && !modified && !event.altKey && lastPatrolClick?.id === id &&
      event.type === lastPatrolClick.type &&
      event.timeStamp - lastPatrolClick.time >= 0 && event.timeStamp - lastPatrolClick.time <= 500 &&
      Math.hypot(event.clientX - lastPatrolClick.x, event.clientY - lastPatrolClick.y) <= 32;
    if (doubleTap) {
      selectPatrol(id);
    } else {
      selectPatrol(id, modified);
      lastPatrolClick = modified || keyboard || event.altKey || !pointer ? null :
        { id, time: event.timeStamp, type: event.type, x: event.clientX, y: event.clientY };
    }
    $('canvas-hint').textContent = selectedPatrol.size ?
      locale.t('Star Patrol selected · click to move, or click an alien or NPC for actions.') :
      locale.t('Star Patrol selection cleared.');
    if (doubleTap) focusPatrol(state.invasion.patrol.members.filter((m) => m.id === id));
    updateCrew();
  }

  function patrolFocusDoubleClick(key, event) {
    const previous = lastPatrolFocusClick;
    const eligible = event.detail > 0 && !event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey;
    const doubleClick = eligible && previous && previous.key === key &&
      event.timeStamp >= previous.time && event.timeStamp - previous.time <= 500 &&
      Math.abs(event.clientX - previous.x) <= 8 && Math.abs(event.clientY - previous.y) <= 8;
    lastPatrolFocusClick = eligible && !doubleClick ? { key, time: event.timeStamp, x: event.clientX, y: event.clientY } : null;
    return !!doubleClick;
  }

  function focusPatrol(members) {
    if (state.over || !members.length) {
      showToast('Unable to locate the Star Patrol.');
      return;
    }
    const positions = members.map((member) => {
      if (member.lift?.phase === 'riding') {
        const elevator = state.elevators.find((e) => e.id === member.lift.id && e.riders.includes(member.id));
        return elevator ? { x: C.SHAFT_X0 + elevator.idx * C.SHAFT_W + C.SHAFT_W / 2, floor: elevator.pos, y: renderer.feetY(elevator.pos) - 8 } : null;
      }
      return { x: member.x, floor: member.floor, y: renderer.feetY(member.floor) - 8 };
    });
    if (positions.some((pos) => !pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y))) {
      showToast('Unable to locate the Star Patrol.');
      return;
    }
    tenantFocus = null;
    trackedCrew = null;
    trackedElevator = null;
    trackedCctv = null;
    if (members.length === 1) {
      renderer.view.zoom = Math.max(renderer.view.zoom, 3 * (renderer.view.dpr || 1));
      renderer.focusFloor(positions[0].floor, positions[0].x);
    } else {
      const xs = positions.map((p) => p.x);
      const ys = positions.map((p) => p.y);
      const minX = Math.min(...xs) - 20, maxX = Math.max(...xs) + 20;
      const minY = Math.min(...ys) - 24, maxY = Math.max(...ys) + 24;
      const zoom = Math.min(canvas.width / (maxX - minX), canvas.height / (maxY - minY), 5 * (renderer.view.dpr || 1));
      renderer.view.zoom = zoom;
      const hw = canvas.width / zoom / 2, hh = canvas.height / zoom / 2;
      renderer.view.cx = hw >= C.WORLD_W / 2 ? C.WORLD_W / 2 : Math.max(hw, Math.min(C.WORLD_W - hw, (minX + maxX) / 2));
      renderer.view.cy = hh * 2 >= C.WORLD_H + 40 ? (C.WORLD_H - 20) / 2 :
        Math.max(hh - 30, Math.min(C.WORLD_H - hh + 10, (minY + maxY) / 2));
    }
    $('canvas-hint').textContent = members.length === 1 ? 'Focused on ' + members[0].name + ' · drag to pan the building.' :
      'Focused on the whole Star Patrol · drag to pan the building.';
    canvas.scrollIntoView({ block: 'nearest' });
    updateElevators();
  }

  function patrolWeaponOrder(type, target, fuse) {
    const members = (state.invasion?.patrol?.members || []).filter((m) =>
      m.hp > 0 && m.state !== 'reviving' && selectedPatrol.has(m.id));
    if (!members.length) {
      showToast('Select a Star Patrol member.');
      return;
    }
    const command = { type };
    if (target !== undefined) command.target = target;
    if (fuse !== undefined) command.fuse = fuse;
    const results = members.map((m) => sim.patrolCommand(state, m.id, command));
    showToast((results.find((r) => !r.ok) || results[0]).msg);
    updateCrew();
  }

  function openHostageMenu(x, y, alien) {
    const h = alien.hostage;
    if (alien.state !== 'active' || !h || !['locked', 'negotiating', 'breach'].includes(h.phase)) return;
    const patrol = state.invasion?.patrol;
    const captain = patrol?.phase === 'hunt' && patrol.members.find((member) =>
      member.rank === 'captain' && member.hp > 0 && member.state !== 'reviving');
    const unavailable = !captain || !!patrol.finale || captain.eatT > 0 || captain.stamina <= 0 ||
      !!state.over || state.won || state.dayEnded;
    const options = [{
      label: 'Call police',
      reason: 'Police answer other incidents first, if any.',
      useful: !state.invasion.police && !state.over && !state.won && !state.dayEnded,
      run: () => { showToast(sim.callService(state, 'police').msg); updateUi(); },
    }];
    if (h.phase === 'locked') {
      if (!h.attempted) options.push({
        label: 'Captain: negotiate with alien',
        useful: !unavailable,
        reason: unavailable ? 'An available Star Patrol captain is required.' : '',
        run: () => { showToast(sim.patrolCommand(state, captain.id, { type: 'negotiate', target: alien.id }).msg); updateUi(); },
      });
      if (!h.hostageIds.length && state.upgrades.patrolBomb) options.push({
        label: 'Captain: bomb empty WC',
        useful: !unavailable && captain.stamina >= 20 && !(captain.cooldowns?.bomb > 0),
        reason: 'Requires an empty WC, Patrol Bomb, 20 stamina and a ready bomb. The squad waits at least six tiles away.',
        run: () => { showToast(sim.patrolCommand(state, captain.id, { type: 'doorBomb', target: alien.id }).msg); updateUi(); },
      });
      if (h.attempted) options.push({ label: 'Negotiation already attempted', useful: false });
    } else {
      options.push({ label: h.phase === 'negotiating' ? 'Negotiation in progress' : 'Bomb breach in progress', useful: false });
    }
    openMenu(x, y, options);
    $('canvas-hint').textContent = 'Locked WC · hostages: ' + h.hostageIds.length + ' · ' + Math.ceil(h.remaining) + 's left.';
  }

  function openPatrolRescueMenu(x, y, member) {
    if (member.hp > 0 || member.state === 'reviving') return;
    const ambulance = state.spaceAmbulance;
    if (member.rescueCarrier != null || ambulance?.patientId === member.id || ambulance?.queue.includes(member.id)) {
      openMenu(x, y, [{ label: member.rescueCarrier != null ? 'Carrier on the way' : 'Awaiting space ambulance', useful: false }]);
      return;
    }
    const available = !state.over && !state.won && !state.dayEnded;
    const staff = state.crew.filter((c) => c.hp > 0 && !c.exhausted &&
      !['dead', 'down', 'hidden', 'hospital', 'sleeping'].includes(c.state));
    const patrol = state.invasion?.patrol;
    const survivors = (patrol?.members || []).filter((m) =>
      m.id !== member.id && m.hp > 0 && m.stamina > 0 && m.state !== 'reviving' && !m.aboard &&
      !(m.eatT > 0) && !patrol.finale && !patrol.retreat);
    const options = [...staff, ...survivors].map((carrier) => ({
      label: carrier.name + ' · Drag ' + member.name + ' to rubbish collection',
      useful: available,
      run: () => { showToast(sim.dragPatrolMember(state, carrier.id, member.id).msg); updateUi(); },
    }));
    options.push(...bodySnatchOptions({ kind: 'patrol', id: member.id, name: member.name }));
    openMenu(x, y, options);
    $('canvas-hint').textContent = 'Deliver fallen Star Patrol to rubbish collection for space ambulance revival.';
  }

  function fallenPatrolAt(point, floor) {
    return state.invasion?.patrol?.members.find((m) => m.hp <= 0 && m.state !== 'reviving' &&
      m.lift?.phase !== 'riding' && m.floor === floor && Math.abs(m.x - point.x) <= 12);
  }

  function bodySnatchAt(point, floor) {
    if (!state.upgrades.bodySnatch) return null;
    return sim.bodySnatchTargets(state).filter((target) => target.floor === floor && Math.abs(target.x - point.x) < 9)
      .sort((a, b) => Math.abs(a.x - point.x) - Math.abs(b.x - point.x))[0] || null;
  }

  function bodySnatchOptions(target) {
    if (!state.upgrades.bodySnatch || !target ||
        !sim.bodySnatchTargets(state).some((t) => t.kind === target.kind && t.id === target.id)) return [];
    const patrol = state.invasion?.patrol;
    const carriers = [...state.crew.filter((c) => c.hp > 0 && !c.exhausted &&
      !['dead', 'down', 'hidden', 'hospital', 'sleeping'].includes(c.state)),
    ...(patrol?.phase === 'hunt' ? patrol.members.filter((m) =>
      m.state === 'active' && m.hp > 0 && m.stamina > 0 && !m.aboard && !m.lift && !(m.eatT > 0)) : [])];
    return carriers.filter((carrier) => carrier.id !== target.id).map((carrier) => ({
      label: carrier.name + ' · Body Snatch ' + target.name,
      run: () => {
        bodySnatchSelection = { carrier: carrier.id, kind: target.kind, target: target.id };
        minePlacementMember = null;
        $('canvas-hint').textContent = 'Click a destination for Body Snatch, or press Escape to cancel.';
      },
    }));
  }

  // Orders for the selected Star Patrol members: move (right click) or, on left click, move to the clicked spot.
  function fireHeroMenu(event, point, floor) {
    const fire = state.incidents.find((inc) => inc.type === 'fire' && inc.floor === floor && Math.abs(inc.x - point.x) <= 24);
    if (!fire) return false;
    const actors = selectedPatrol.size ? (state.invasion?.patrol?.members || []).filter((m) => selectedPatrol.has(m.id)) :
      state.crew.filter((c) => c.id === selectedCrew || extraSelected.has(c.id));
    const heroes = actors.filter((a) => a.hp > 0 && sim.fireHeroLevel(a) >= 1);
    if (!heroes.length) return false;
    openMenu(event.clientX, event.clientY, [{
      label: 'Fire Hero: tackle selected fire area', icon: C.ITEMS.extinguisher.icon, useful: true,
      run: () => {
        const results = heroes.map((a) => sim.startFireHero(state, a.id, fire.id));
        showToast((results.find((r) => !r.ok) || results[0]).msg);
        updateUi();
      },
    }]);
    return true;
  }

  function patrolOrderAt(point, floor, stairs) {
    const p = state.invasion?.patrol;
    const members = (p?.members || []).filter((member) =>
      member.hp > 0 && member.state !== 'reviving' && selectedPatrol.has(member.id));
    if (!members.length) return false;
    const team = members.length > 1 ? members.map((member) => member.id) : null;
    const msgs = members.map((m, i) => sim.patrolCommand(state, m.id,
      { type: 'move', floor, x: point.x + (i - (members.length - 1) / 2) * 12, team, stairs: !!stairs }));
    showToast((msgs.find((r) => !r.ok) || msgs[0]).msg);
    updateCrew();
    return true;
  }

  // Left click on an alien (also a knocked-out one) opens attack / trick / finish-off actions.
  function patrolAlienMenu(event, point, floor, quick = false) {
    const p = state.invasion?.patrol;
    if (p?.phase !== 'hunt') return false;
    const alien = (state.invasion.aliens || []).find((a) => a.floor === floor && a.lift?.phase !== 'riding' &&
      !['locked', 'negotiating', 'breach'].includes(a.hostage?.phase) && Math.abs(a.x - point.x) < 9 &&
      !a.inBin && !a.shaftDrop && a.state !== 'dead' && a.state !== 'arrested' && a.state !== 'gone');
    if (!alien) return false;
    const living = p.members.filter((m) => m.hp > 0 && m.state !== 'reviving');
    const chosen = living.filter((m) => selectedPatrol.has(m.id));
    const squad = chosen.length ? chosen : living;
    if (!squad.length) {
      showToast('No living Star Patrol members are available.');
      return true;
    }
    const team = squad.length > 1 ? squad.map((m) => m.id) : null;
    const order = (type) => () => {
      const single = ['alienKnockout', 'alienBin', 'alienShaft', 'alienShaftBomb'].includes(type);
      const msgs = [];
      for (const m of squad) {
        const result = sim.patrolCommand(state, m.id, { type, target: alien.id, team: single ? null : team });
        msgs.push(result);
        if (single && result.ok) break;
      }
      showToast((msgs.find((r) => r.ok) || msgs[0]).msg);
      updateCrew();
    };
    if (quick) {
      if (p.holdFire && alien.state === 'active' && !['peselosaurus', 'grumpol'].includes(alien.type)) showToast('Hold fire! Ask the last alien for a trick.');
      else order(alien.state === 'ko' ? 'finish' : 'shoot')();
      closeMenu();
      return true;
    }
    const options = [];
    options.push(...bodySnatchOptions(bodySnatchAt(point, floor)));
    if (alien.state === 'ko') {
      options.push({ label: 'Finish off KOed alien', run: order('finish') });
      options.push({ label: locale.t('Put alien in rubbish bin'), run: order('alienBin') });
      options.push({ label: locale.t('Drop alien down service shaft'), run: order('alienShaft') });
      if (state.upgrades.patrolBomb) options.push({ label: locale.t('Drop alien down shaft with bomb'), run: order('alienShaftBomb') });
    } else if (!p.holdFire || ['peselosaurus', 'grumpol'].includes(alien.type)) {
      options.push({ label: 'Attack alien', run: order('shoot') });
      options.push({ label: locale.t('Knock out alien'), run: order('alienKnockout') });
    }
    if ((!p.holdFire || alien.state === 'ko' || ['peselosaurus', 'grumpol'].includes(alien.type)) && !p.finale && !alien.heldBy) {
      squad.filter((m) => m.level >= 3).forEach((m) => options.push({
        label: m.name + ' · CQC execution',
        run: () => { showToast(sim.patrolCommand(state, m.id, { type: 'execution', target: alien.id }).msg); updateCrew(); },
      }));
    }
    if (chosen.length && (!p.holdFire || alien.state === 'ko' || ['peselosaurus', 'grumpol'].includes(alien.type)) && !p.finale) {
      if (state.upgrades.patrolGrenades) options.push({ label: 'Throw grenade · 3s fuse', run: () => patrolWeaponOrder('grenade', alien.id, 3) });
      if (state.upgrades.patrolBomb) options.push({ label: 'Drop bomb · 6s fuse', run: () => patrolWeaponOrder('bomb', alien.id, 6) });
      if (state.upgrades.patrolDynamite) options.push({ label: 'Use dynamite', fuse: true, run: (fuse) => patrolWeaponOrder('dynamite', alien.id, fuse) });
    }
    if (p.holdFire && !p.finale && !['peselosaurus', 'grumpol'].includes(alien.type)) {
      options.push({
        label: 'Ask for trick',
        run: () => {
          // the captain walks up to ask; the chosen team members close in on the alien too
          const res = sim.patrolCommand(state, p.members[0].id, { type: 'trick', target: alien.id, team });
          if (res.ok) {
            squad.filter((m) => m !== p.members[0]).forEach((m) => sim.patrolCommand(state, m.id, { type: 'goto', target: alien.id, team }));
          }
          showToast(res.msg);
          updateCrew();
        },
      });
    }
    openMenu(event.clientX, event.clientY, options, null);
    $('canvas-hint').textContent = 'Choose an action for the Star Patrol.';
    return true;
  }

  function patrolNpcMenu(event, point, floor) {
    const patrol = state.invasion?.patrol;
    if (!selectedPatrol.size || patrol?.phase !== 'hunt') return false;
    const candidates = [
      ...state.people.map((target) => ({ target, kind: 'person' })),
      ...state.incidents.filter((target) => target.person === undefined).map((target) => ({ target, kind: 'incident' })),
    ].filter(({ target, kind }) => target.floor === floor && Math.abs(target.x - point.x) < 9 &&
      (sim.patrolNpcTarget(state, kind, target.id) ||
        state.upgrades.patrolDynamite && sim.patrolNpcTarget(state, kind, target.id, false, true)))
      .sort((a, b) => Math.abs(a.target.x - point.x) - Math.abs(b.target.x - point.x));
    if (!candidates.length) return false;
    const { target, kind } = candidates[0];
    const members = patrol.members.filter((m) => selectedPatrol.has(m.id) && m.state === 'active' && m.hp > 0);
    if (!members.length) return false;
    const options = bodySnatchOptions(bodySnatchAt(point, floor));
    const activeTarget = !!sim.patrolNpcTarget(state, kind, target.id);
    for (const m of members) {
      const add = (type, label) => options.push({
        label: m.name + ' · ' + locale.t(label),
        run: () => { showToast(sim.patrolCommand(state, m.id, { type, kind, target: target.id }).msg); updateCrew(); },
      });
      if (activeTarget) {
        if (!['slimey', 'bastard', 'imperator', 'suczygonov'].includes(target.type)) add('npcKnockout', 'Knock out NPC');
        if (!['slimey', 'bastard', 'imperator', 'suczygonov'].includes(target.type) && m.rank === 'captain' && m.level >= 3) add('npcIntimidate', 'Intimidate NPC · 20 stamina');
        if (kind === 'incident' && ['santa', 'grinch', 'porkhead', 'blobfish', 'dick', 'slimey', 'bastard', 'imperator', 'suczygonov'].includes(target.type)) {
          add('npcShoot', ['blobfish', 'dick'].includes(target.type) ? 'Shoot ' + C.INCIDENTS[target.type].name :
            ['imperator', 'suczygonov'].includes(target.type) ? 'Shoot ' + C.INCIDENTS[target.type].name :
            target.type === 'slimey' ? 'Shoot Slimey' : target.type === 'bastard' ? 'Shoot ' + target.bastard.name :
              target.type === 'porkhead' ? 'Shoot Porkhead' : 'Shoot holiday visitor');
        }
      }
      const addExplosive = (type, label, fuse) => options.push({
        label: m.name + ' · ' + locale.t(label),
        ...(fuse ? { fuse: true } : {}),
        run: (chosenFuse) => {
          const command = { type, kind, target: target.id };
          if (fuse) command.fuse = chosenFuse;
          showToast(sim.patrolCommand(state, m.id, command).msg);
          updateCrew();
        },
      });
      if (activeTarget && state.upgrades.patrolGrenades)
        addExplosive('grenade', 'Throw grenade · 3s fuse');
      if (activeTarget && state.upgrades.patrolBomb)
        addExplosive('bomb', 'Drop bomb · 6s fuse');
      if ((activeTarget || target.type === 'porkhead') && state.upgrades.patrolDynamite)
        addExplosive('dynamite', 'Use dynamite', true);
    }
    openMenu(event.clientX, event.clientY, options, null);
    $('canvas-hint').textContent = locale.t('Choose a Star Patrol NPC action.');
    return true;
  }

  // Left click on the ground with patrol members selected offers "Move here" for the whole selection.
  function patrolMoveMenu(event, point, floor) {
    const count = [...selectedPatrol].length;
    if (!count || state.invasion?.patrol?.phase !== 'hunt') return false;
    const who = count > 1 ? ' (whole team)' : '';
    openMenu(event.clientX, event.clientY, [
      { label: 'Move here' + who, run: () => patrolOrderAt(point, floor) },
      { label: 'Move here by stairs' + who, run: () => patrolOrderAt(point, floor, true) },
    ], null);
    $('canvas-hint').textContent = 'Choose Move here, or right click a spot to move at once.';
    return true;
  }

  function sendSelectedCrewTo(event, touchQuick = false) {
    const rect = canvas.getBoundingClientRect();
    const point = renderer.screenToWorld(event.clientX - rect.left, event.clientY - rect.top);
    const floor = renderer.floorAt(point.y);
    if (selectedVale) {
      const target = touchQuick && valeTargetAt(point, floor);
      const result = target ? sim.orderValeAttack(state, target.kind, target.id) :
        sim.orderValeMove(state, floor, point.x);
      showToast(locale.t(result.msg));
      closeMenu();
      updateCrew();
      return;
    }
    const fallen = fallenPatrolAt(point, floor);
    if (fallen) {
      openPatrolRescueMenu(event.clientX, event.clientY, fallen);
      return;
    }
    const hostageAlien = (state.invasion?.aliens || []).find((a) => {
      const h = a.hostage;
      const toilet = h && sim.toiletLocations(state)[h.toiletIndex];
      return a.state === 'active' && h && ['locked', 'negotiating', 'breach'].includes(h.phase) &&
        toilet?.floor === floor && Math.abs(toilet.x - point.x) < 12;
    });
    if (hostageAlien) {
      openHostageMenu(event.clientX, event.clientY, hostageAlien);
      return;
    }
    if (fireHeroMenu(event, point, floor)) return;
    if ((!touchQuick || selectedPatrol.size) && patrolAlienMenu(event, point, floor, true)) return;
    if (selectedPatrol.size && patrolOrderAt(point, floor)) {
      closeMenu();
      return;
    }
    const manager = state.crew.find((c) => c.id === selectedCrew && c.role === 'manager');
    const selected = state.crew.find((c) => c.id === selectedCrew);
    const workers = [selectedCrew, ...extraSelected].map((id) => state.crew.find((c) => c.id === id)).filter(Boolean);
    const toilet = sim.toiletLocations(state).find((spot) => spot.floor === floor && Math.abs(spot.x - point.x) < 14);
    const toiletIssue = toilet && state.incidents.find((inc) => inc.floor === floor && inc.type === 'toiletjam') ||
      toilet && state.incidents.find((inc) => inc.floor === floor && inc.type === 'mess' && inc.kind === 'dirty toilet');
    const repairs = state.incidents.filter((inc) => !inc.hidden && inc.floor === floor &&
      ['malfunction', 'dispenserfault', 'overheat', 'lightsout', 'showerjam'].includes(inc.type) && Math.abs(inc.x - point.x) < 14)
      .sort((a, b) => Math.abs(a.x - point.x) - Math.abs(b.x - point.x));
    const trapped = state.incidents.find((inc) => inc.type === 'trapped' && inc.floor === floor &&
      Math.abs(inc.x - point.x) < 14);
    const issue = workers.some((c) => c.role === 'janitor') && toiletIssue ? toiletIssue :
      workers.some((c) => c.role === 'technician') ? (trapped || repairs[0]) : null;
    if (issue) {
      const role = ['toiletjam', 'mess'].includes(issue.type) ? 'janitor' : 'technician';
      const elevator = issue.elev && state.elevators.find((e) => e.id === issue.elev);
      const unsafe = issue.type === 'trapped' || (elevator && (elevator.falling || elevator.possessed ||
        state.incidents.some((inc) => inc.type === 'trapped' && inc.elev === elevator.id)));
      const candidates = workers.filter((c) => c.role === role)
        .map((worker) => ({
          worker,
          action: sim.crewActions(state, worker.id, issue.floor, issue.x).find((action) =>
            action.intent?.type === 'incident' && action.intent.id === issue.id && action.useful !== false),
        }))
        .filter(({ worker, action }) => action && !state.incidents.some((inc) => inc.id === issue.id && inc.responder !== null) &&
          !state.crew.some((other) => other !== worker &&
            (other.goal?.intent?.id === issue.id || other.follow === issue.id || other.task === issue.id)))
        .sort((a, b) => Math.abs(a.worker.floor - floor) * C.FLOOR_H + Math.abs(a.worker.x - issue.x) -
          Math.abs(b.worker.floor - floor) * C.FLOOR_H - Math.abs(b.worker.x - issue.x));
      closeMenu();
      let message = unsafe ? 'Rescue trapped passengers and clear hazards before repairing this elevator.' :
        'No selected staff member can handle this job.';
      if (!unsafe) for (const { worker, action } of candidates) {
        const result = worker.multitaskingOn ? sim.queueCrewAction(state, worker.id, action) :
          { ok: sim.performAction(state, worker.id, action), msg: action.label };
        if (result.ok) {
          message = result.msg;
          break;
        }
        message = worker.multitaskingOn ? result.msg : 'That action could not be completed.';
      }
      showToast(message);
      updateUi();
      return;
    }
    const bin = state.bins.find((b) => b.floor === floor && Math.abs(b.x - point.x) < 18);
    const janitors = workers.filter((c) => c.role === 'janitor');
    if (bin && janitors.length && (!touchQuick || bin.fill > 0 || !bin.dirty)) {
      const candidates = janitors.map((c) => ({
        worker: c,
        action: sim.crewActions(state, c.id, floor, bin.x).find((a) =>
          a.intent?.type === 'litter' && a.intent.action === 'empty' && a.useful !== false),
      })).filter(({ action }) => action)
        .sort((a, b) => Math.abs(a.worker.floor - floor) * C.FLOOR_H + Math.abs(a.worker.x - bin.x) -
          Math.abs(b.worker.floor - floor) * C.FLOOR_H - Math.abs(b.worker.x - bin.x));
      closeMenu();
      let message = 'No selected janitor can empty this bin.';
      for (const { worker, action } of candidates) {
        const result = worker.multitaskingOn ? sim.queueCrewAction(state, worker.id, action) :
          { ok: sim.performAction(state, worker.id, action), msg: action.label };
        if (result.ok) {
          message = result.msg;
          break;
        }
        message = worker.multitaskingOn ? result.msg : 'That action could not be completed.';
      }
      showToast(message);
      updateUi();
      return;
    }
    if (touchQuick && selected && !extraSelected.size) {
      const victim = state.crew.find((c) => c.state === 'down' && c.floor === floor &&
        Math.abs(c.x - point.x) < 12 && crewInjury(c));
      if (victim && sim.crewAidHelpers(state, victim.id).some((c) => c.id === selected.id)) {
        closeMenu();
        showToast(sim.dispatchCrewAid(state, victim.id, selected.id).msg);
        updateUi();
        return;
      }
      const jobs = { janitor: ['mess', 'toiletjam'], technician: ['malfunction', 'dispenserfault', 'overheat', 'lightsout', 'showerjam'], medic: ['injury'] };
      // Carried items aim at their target, not where the crew member stands (extinguishers keep their distance).
      const actionX = (action) => {
        const inc = action.intent?.type === 'use' && action.intent.inc !== undefined &&
          state.incidents.find((i) => i.id === action.intent.inc);
        return inc ? inc.x : action.x;
      };
      const isQuickJob = (action) => Math.abs(actionX(action) - point.x) <= (action.intent?.type === 'use' ? 16 : 12) &&
          (['heal', 'catchAnimal', 'extinguisher', 'use', 'pooPotion'].includes(action.intent?.type) ||
            (action.intent?.type === 'litter' && action.intent.action === 'clean') ||
            (action.intent?.type === 'incident' &&
              state.incidents.some((inc) => inc.id === action.intent.id && !inc.hidden &&
                (jobs[selected.role]?.includes(inc.type) || (selected.role === 'security' && sim.canHelp(selected, inc))))));
      const candidates = sim.crewActions(state, selected.id, floor, point.x).filter(isQuickJob);
      const quick = sim.crewContextActions(state, floor, point.x, selected.id)
        .filter((action) => action.crewId === selected.id && action.useful !== false && isQuickJob(action));
      // The item in hand wins over the bare-handed version of the same job.
      const actions = quick.some((action) => action.intent?.type === 'use') ?
        quick.filter((action) => action.intent?.type === 'use') : quick;
      const perform = (action) => {
        if (!sim.crewContextActions(state, floor, point.x, selected.id)
          .some((candidate) => JSON.stringify(candidate) === JSON.stringify(action))) {
          showToast('That action is no longer available.');
          updateUi();
          return;
        }
        const result = selected.multitaskingOn && action.intent?.type !== 'pooPotion' ?
          sim.queueCrewAction(state, selected.id, action) :
          { ok: sim.performAction(state, selected.id, action) };
        showToast(result.ok ? result.msg || action.label : result.msg || 'That action could not be completed.');
        updateUi();
      };
      if (actions.length === 1) {
        closeMenu();
        perform(actions[0]);
        return;
      }
      if (actions.length > 1) {
        openMenu(event.clientX, event.clientY, actions.map((action) => ({ label: action.label, run: () => perform(action) })));
        return;
      }
      if (candidates.length) {
        closeMenu();
        showToast('No available action for the selected staff member.');
        return;
      }
    }
    if (selected?.multitaskingOn && !extraSelected.size) {
      const actions = sim.crewActions(state, selected.id, floor, point.x)
        .filter((action) => action.intent?.type !== 'pooPotion' && action.useful !== false && (action.intent || action.inc !== undefined) &&
          Math.abs(action.x - point.x) <= 12);
      const queue = (action) => {
        showToast(sim.queueCrewAction(state, selected.id, action).msg);
        updateUi();
      };
      if (actions.length === 1) {
        queue(actions[0]);
        closeMenu();
        return;
      }
      if (actions.length > 1) {
        openMenu(event.clientX, event.clientY, actions.map((action) => ({ label: action.label, run: () => queue(action) })));
        return;
      }
    }
    const targetAction = manager && sim.crewActions(state, manager.id, floor, point.x)
      .filter((action) => ['openGift', 'openTreeGift', 'catchAnimal', 'collectCelebrityBag', 'pooPotion'].includes(action.intent?.type) &&
        action.useful !== false && Math.abs(action.x - point.x) <= 10)
      .sort((a, b) => Math.abs(a.x - point.x) - Math.abs(b.x - point.x))[0];
    if (targetAction) {
      closeMenu();
      showToast(manager.multitaskingOn && targetAction.intent?.type !== 'pooPotion' ?
        sim.queueCrewAction(state, manager.id, targetAction).msg :
        sim.performAction(state, manager.id, targetAction) ? targetAction.label : 'That action could not be completed.');
      updateUi();
      return;
    }
    const ids = [selectedCrew, ...extraSelected].filter((id) => state.crew.some((c) => c.id === id));
    const results = ids.map((id) => {
      const c = state.crew.find((person) => person.id === id);
      return { id, result: c.multitaskingOn ? sim.queueCrewAction(state, id, { floor, x: point.x }) :
        { ok: sim.moveCrewTo(state, id, floor, point.x) } };
    });
    const moved = results.filter(({ result }) => result.ok).map(({ id }) => id);
    closeMenu();
    if (!moved.length) {
      showToast(results.find(({ result }) => result.msg)?.result.msg || 'Selected staff cannot move right now.');
      return;
    }
    const names = moved.map((id) => state.crew.find((c) => c.id === id).name);
    showToast(results.find(({ result }) => !result.ok && result.msg)?.result.msg ||
      results.find(({ result }) => result.msg)?.result.msg ||
      names.join(', ') + (names.length > 1 ? ' are' : ' is') + ' heading to floor ' + sim.floorLabel(floor) + '.');
    updateUi();
  }

  function focusCrewMember(c) {
    if (state.over || ['dead', 'hidden', 'hospital'].includes(c.state) || !renderer.focusCrew(state, c)) {
      showToast('Unable to locate that crew member.');
      return;
    }
    tenantFocus = null;
    trackedCrew = null;
    trackedElevator = null;
    trackedCctv = null;
    $('canvas-hint').textContent = 'Focused on ' + c.name + ' · drag to pan the building.';
    canvas.scrollIntoView({ block: 'nearest' });
    updateElevators();
  }

  function crewHeadAt(point, floor) {
    return state.crew.find((c) => {
      if (['hospital', 'hidden', 'sleeping', 'riding', 'toilet', 'dead', 'down'].includes(c.state) || c.floor !== floor) return false;
      let feet = renderer.feetY(c.floor);
      if (c.state === 'stairs') feet -= Math.round((c.stairsT / C.TUNING.stairsSecondsPerFloor) * C.FLOOR_H * (c.stairsDir || 0));
      return Math.abs(c.x - point.x) <= 6 && point.y >= feet - 20 && point.y <= feet - 8;
    });
  }

  function patrolMembersAt(point, floor, touch) {
    const radius = touch ? Math.max(7, 18 * (renderer.view.dpr || 1) / renderer.view.zoom) : 7;
    return (state.invasion?.patrol?.phase === 'hunt' ? state.invasion.patrol.members : []).filter((m) =>
      m.hp > 0 && m.state !== 'reviving' && m.floor === floor && m.lift?.phase !== 'riding' && !m.aboard &&
      Math.abs(m.x - point.x) <= radius && point.y >= renderer.feetY(m.floor) - 22 &&
      point.y <= renderer.feetY(m.floor) - (touch ? 0 : 6))
      .sort((a, b) => Math.abs(a.x - point.x) - Math.abs(b.x - point.x));
  }

  function valeAt(point, floor, touch) {
    const m = state.vale;
    if (!m || m.manualHidden || m.doorCover || m.floor !== floor) return false;
    const radius = touch ? Math.max(7, 18 * (renderer.view.dpr || 1) / renderer.view.zoom) : 7;
    return Math.abs(m.x - point.x) <= radius && point.y >= renderer.feetY(m.floor) - 22 &&
      point.y <= renderer.feetY(m.floor) - (touch ? 0 : 6);
  }

  function valeTargetAt(point, floor) {
    return sim.valeAttackTargets(state).filter((target) =>
      target.floor === floor && Math.abs(target.x - point.x) < 9)
      .sort((a, b) => Math.abs(a.x - point.x) - Math.abs(b.x - point.x))[0];
  }

  function handleCanvasClick(event) {
    if (dragging && dragging.moved) return;
    const rect = canvas.getBoundingClientRect();
    const point = renderer.screenToWorld(event.clientX - rect.left, event.clientY - rect.top);
    const floor = renderer.floorAt(point.y);
    if (minePlacementMember !== null) {
      const result = sim.patrolCommand(state, minePlacementMember, { type: 'mine', floor, x: point.x });
      if (result.ok) {
        minePlacementMember = null;
        $('canvas-hint').textContent = locale.t('Poo mine location selected.');
      }
      showToast(locale.t(result.msg));
      updateCrew();
      return;
    }
    if (bodySnatchSelection) {
      const selection = bodySnatchSelection;
      bodySnatchSelection = null;
      showToast(sim.startBodySnatch(state, selection.carrier, selection.kind, selection.target, floor, point.x).msg);
      $('canvas-hint').textContent = 'Choose a staff member and action on floor ' + sim.floorLabel(floor) + '.';
      updateUi();
      return;
    }
    const fallen = fallenPatrolAt(point, floor);
    if (fallen) {
      openPatrolRescueMenu(event.clientX, event.clientY, fallen);
      return;
    }
    const lockedToilet = sim.toiletLocations(state).find((spot) => spot.floor === floor && spot.lockedBy != null && Math.abs(spot.x - point.x) < 14);
    const hostageAlien = lockedToilet && state.invasion?.aliens.find((alien) => alien.id === lockedToilet.lockedBy &&
      ['locked', 'negotiating', 'breach'].includes(alien.hostage?.phase));
    if (hostageAlien) {
      openHostageMenu(event.clientX, event.clientY, hostageAlien);
      return;
    }
    if (selectedVale && valeTargetAt(point, floor)) {
      closeMenu();
      return;
    }
    const patrolHits = patrolMembersAt(point, floor, event.pointerType === 'touch');
    if (event.pointerType === 'touch' && patrolHits.length > 1) {
      lastPatrolClick = null;
      openMenu(event.clientX, event.clientY, patrolHits.flatMap((member) => [{
        label: locale.t(selectedPatrol.has(member.id) ? 'Deselect' : 'Select') + ' ' + member.name,
        run: () => handlePatrolSelection(member.id, { ctrlKey: true }),
      }, {
        label: locale.t('FOCUS') + ' ' + member.name,
        run: () => { selectPatrol(member.id); focusPatrol([member]); updateCrew(); },
      }]));
      return;
    }
    const patrolHead = patrolHits[0];
    if (patrolHead) {
      handlePatrolSelection(patrolHead.id, event);
      closeMenu();
      updateCrew();
      return;
    }
    if (valeAt(point, floor, event.pointerType === 'touch')) {
      if (selectedVale) {
        selectPatrol(null);
        updateCrew();
      } else handleValeSelection(event);
      closeMenu();
      return;
    }
    const headHit = crewHeadAt(point, floor);
    if (headHit && (event.shiftKey || event.ctrlKey || event.metaKey)) {
      toggleCrewSelect(headHit.id);
      closeMenu();
      updateCrew();
      return;
    }
    const sprayer = selectedVale ? null : state.crew.find((c) => c.id === selectedCrew);
    const sprayingHead = headHit && sprayer?.item?.type === 'bugspray' && headHit.ghostRoaches &&
      sim.crewActions(state, sprayer.id, floor, point.x).some((action) =>
        action.intent?.type === 'use' && action.intent.crew === headHit.id);
    if (headHit && !sprayingHead) {
      trackedCctv = null;
      selectPatrol(null);
      extraSelected.clear();
      renderer.view.selectedExtra = [];
      selectedCrew = headHit.id;
      renderer.view.selected = headHit.id;
      updateElevators();
      closeMenu();
      $('canvas-hint').textContent = headHit.name + ' selected · click a destination to issue an order.';
      updateCrew();
      return;
    }
    if (selectedVale) {
      closeMenu();
      $('canvas-hint').textContent = locale.t('Marcus selected · right click or double tap to move; double click an enemy to attack.');
      return;
    }
    const onShaft = point.x >= C.SHAFT_X0 && point.x < C.SHAFT_X0 + C.SHAFT_W * state.elevators.length;
    if (fireHeroMenu(event, point, floor)) return;
    if (patrolAlienMenu(event, point, floor)) return;
    if (patrolNpcMenu(event, point, floor)) return;
    const bodyTarget = bodySnatchAt(point, floor);
    if (selectedPatrol.size && !bodyTarget && patrolMoveMenu(event, point, floor)) return;
    const panelClick = state.upgrades.engineRoom && floor === C.ENGINE_PANEL.floor &&
      Math.abs(point.x - C.ENGINE_PANEL.x) < 14;
    const fireSwitchClick = state.upgrades.fireSwitch && floor === C.ENGINE_PANEL.floor &&
      Math.abs(point.x - C.ENGINE_PANEL.x) < 14;
    const valveClick = floor === C.TOILET_VALVE.floor && Math.abs(point.x - C.TOILET_VALVE.x) < 14;
    const temperaturePanelClick = (state.upgrades.cabinHeaters || state.upgrades.cabinCooling) &&
      floor === C.TEMPERATURE_PANEL.floor && Math.abs(point.x - C.TEMPERATURE_PANEL.x) < 14;
    const divineClick = floor === C.DIVINE_SWITCH.floor &&
      Math.abs(point.x - C.DIVINE_SWITCH.x) < 14;
    const dispenserClick = state.dispensers.some((d) => d.floor === floor && Math.abs(point.x - d.x) < 8);
    const cabinetClick = state.fireExtinguishers.some((d) => d.floor === floor && Math.abs(point.x - d.x) < 8);
    const victim = state.crew.find((c) => c.state === 'down' && c.floor === floor &&
      Math.abs(c.x - point.x) < 9 && crewInjury(c));
    const crew = state.crew.find((c) => !['hospital', 'hidden', 'sleeping', 'riding', 'toilet'].includes(c.state) &&
      !(onShaft && c.id === selectedCrew) && !(panelClick && c.id === selectedCrew && c.role === 'technician') &&
      !(fireSwitchClick && c.id === selectedCrew) &&
      !(temperaturePanelClick && c.id === selectedCrew && c.role === 'technician') &&
      !(divineClick && c.id === selectedCrew) &&
      !(valveClick && c.id === selectedCrew && c.toiletValve) &&
      !((dispenserClick || cabinetClick) && c.id === selectedCrew) &&
      c.floor === floor && Math.abs(c.x - point.x) < 9);
    const context = { floor, x: point.x, selectedId: selectedCrew, clickedCrewId: crew?.id };
    const actions = sim.crewContextActions(state, floor, point.x, selectedCrew, crew?.id);
    if (state.vale && state.upgrades.valeGrenades) {
      const boss = state.incidents.find((inc) => inc.hp > 0 &&
        (['bastard', 'imperator', 'suczygonov'].includes(inc.type) || inc.type === 'slimey' && inc.mode !== 'landing') &&
        inc.floor === floor && Math.abs(inc.x - point.x) < 20);
      const alien = (state.invasion?.aliens || []).find((a) => a.state === 'active' &&
        !['peselosaurus', 'grumpol'].includes(a.type) && a.floor === floor && Math.abs(a.x - point.x) < 16);
      const target = boss || alien;
      if (target) actions.unshift({
        label: locale.t('Marcus: throw grenade'),
        run: () => { showToast(locale.t(sim.throwValeGrenade(state, boss ? 'incident' : 'alien', target.id).msg)); updateUi(); },
      });
    }
    actions.unshift(...bodySnatchOptions(bodyTarget));
    if (crew && !victim) actions.unshift({
      label: 'Select ' + crew.name,
      run: () => {
        trackedCctv = null;
        selectPatrol(null);
        extraSelected.clear();
        renderer.view.selectedExtra = [];
        selectedCrew = crew.id;
        renderer.view.selected = crew.id;
        updateElevators();
        $('canvas-hint').textContent = crew.name + ' selected · click a destination to issue an order.';
        updateCrew();
      },
    });
    if (victim) actions.unshift(...crewAidOptions(victim));
    actions.push(...sim.restockActions(state, floor, point.x));
    openMenu(event.clientX, event.clientY, actions, context);
    $('canvas-hint').textContent = 'Choose a staff member and action on floor ' + sim.floorLabel(floor) + '.';
  }

  let suppressTapUntil = 0;
  let pendingCanvasTap = null;
  function cancelPendingCanvasTap() {
    if (pendingCanvasTap) window.clearTimeout(pendingCanvasTap.timer);
    pendingCanvasTap = null;
  }

  function handleCanvasTouch(event) {
    if (minePlacementMember !== null) {
      cancelPendingCanvasTap();
      handleCanvasClick(event);
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const point = renderer.screenToWorld(event.clientX - rect.left, event.clientY - rect.top);
    const floor = renderer.floorAt(point.y);
    const head = crewHeadAt(point, floor);
    const healer = selectedVale ? null : state.crew.find((c) => c.id === selectedCrew);
    const healingHead = head && healer && (head.id !== healer.id || healer.item?.type === 'bugspray') &&
      sim.crewActions(state, healer.id, floor, point.x).some((action) =>
        (action.intent?.type === 'heal' || action.intent?.type === 'use') &&
        action.intent.crew === head.id && action.useful !== false);
    if (!(selectedVale && valeTargetAt(point, floor)) &&
        (patrolMembersAt(point, floor, true).length || valeAt(point, floor, true) ||
        (head && !healingHead) || bodySnatchSelection)) {
      cancelPendingCanvasTap();
      handleCanvasClick(event);
      return;
    }
    const previous = pendingCanvasTap;
    const doubleTap = previous && event.timeStamp >= previous.time &&
      event.timeStamp - previous.time <= 350 &&
      Math.hypot(event.clientX - previous.event.clientX, event.clientY - previous.event.clientY) <= 32;
    cancelPendingCanvasTap();
    if (doubleTap) {
      sendSelectedCrewTo(event, true);
      return;
    }
    const tap = {
      clientX: event.clientX, clientY: event.clientY, timeStamp: event.timeStamp,
      ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, metaKey: event.metaKey,
    };
    pendingCanvasTap = { event: tap, time: event.timeStamp, timer: window.setTimeout(() => {
      pendingCanvasTap = null;
      handleCanvasClick(tap);
    }, 350) };
  }

  function setupCanvas() {
    renderer.resize();
    renderer.view.selected = selectedCrew;
    renderer.focusFloor(0);
    const lockedAreas = '#world, #context-menu, #staff-section, #crew-section, #casualties-section, ' +
      '#dispensers-section, #incidents-section, #fleet-section, #shop-section';
    for (const type of ['click', 'pointerdown', 'pointerup', 'contextmenu', 'keydown', 'change']) {
      document.addEventListener(type, (event) => {
        if (state.endlessNight?.phase !== 'celebrating' ||
            (type === 'keydown' && ['Tab', 'Escape'].includes(event.key)) ||
            !event.target.closest?.(lockedAreas)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      }, true);
    }
    let touchStart = null;
    canvas.addEventListener('pointerdown', (event) => {
      tenantFocus = null;
      if (event.button !== 0) return;
      if (event.pointerType === 'touch') touchStart = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      if (event.pointerType === 'touch' && window.matchMedia('(max-width: 760px)').matches && !canvas.classList.contains('tower-pan-enabled')) return;
      dragging = { x: event.clientX, y: event.clientY, cx: renderer.view.cx, cy: renderer.view.cy, moved: false };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (touchStart?.id === event.pointerId && Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) > 10) {
        touchStart.moved = true;
        cancelPendingCanvasTap();
      }
      if (!dragging) return;
      const dx = event.clientX - dragging.x;
      const dy = event.clientY - dragging.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) dragging.moved = true;
      if (dragging.moved) {
        cancelPendingCanvasTap();
        if (trackedCrew !== null || trackedElevator !== null || trackedCctv !== null) {
          trackedCctv = null;
          trackedCrew = null;
          trackedElevator = null;
          $('canvas-hint').textContent = 'Tracking stopped · drag to pan the building.';
          updateCrew();
          updateElevators();
        }
        renderer.view.cx = dragging.cx - dx / renderer.view.zoom;
        renderer.view.cy = dragging.cy - dy / renderer.view.zoom;
        renderer.clampView();
      }
    });
    canvas.addEventListener('pointerup', (event) => {
      const wasDrag = (dragging && dragging.moved) || (touchStart?.id === event.pointerId && touchStart.moved);
      dragging = null;
      if (touchStart?.id === event.pointerId) touchStart = null;
      if (event.button !== 0 || pinch || performance.now() < suppressTapUntil) return;
      if (!wasDrag) {
        if (event.pointerType === 'touch') handleCanvasTouch(event);
        else handleCanvasClick(event);
      }
    });
    canvas.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      cancelPendingCanvasTap();
      if (minePlacementMember !== null) return;
      sendSelectedCrewTo(event);
    });
    canvas.addEventListener('dblclick', (event) => {
      if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
      const rect = canvas.getBoundingClientRect();
      const point = renderer.screenToWorld(event.clientX - rect.left, event.clientY - rect.top);
      if (selectedVale) {
        const target = valeTargetAt(point, renderer.floorAt(point.y));
        if (target) {
          showToast(locale.t(sim.orderValeAttack(state, target.kind, target.id).msg));
          closeMenu();
          updateCrew();
        }
        return;
      }
      const c = crewHeadAt(point, renderer.floorAt(point.y));
      if (c) {
        focusCrewMember(c);
        updateCrew();
      }
    });
    canvas.addEventListener('pointercancel', () => { dragging = null; touchStart = null; cancelPendingCanvasTap(); });
    let pinch = null;
    const touchDistance = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
    canvas.addEventListener('touchstart', (event) => {
      if (event.touches.length !== 2) return;
      event.preventDefault();
      cancelPendingCanvasTap();
      dragging = null;
      touchStart = null;
      tenantFocus = null;
      const [a, b] = event.touches;
      const rect = canvas.getBoundingClientRect();
      const mx = (a.clientX + b.clientX) / 2 - rect.left;
      const my = (a.clientY + b.clientY) / 2 - rect.top;
      pinch = { distance: touchDistance(a, b), zoom: renderer.view.zoom, world: renderer.screenToWorld(mx, my) };
      closeMenu();
    }, { passive: false });
    canvas.addEventListener('touchmove', (event) => {
      if (!pinch || event.touches.length !== 2) return;
      event.preventDefault();
      const [a, b] = event.touches;
      const rect = canvas.getBoundingClientRect();
      const mx = (a.clientX + b.clientX) / 2 - rect.left;
      const my = (a.clientY + b.clientY) / 2 - rect.top;
      renderer.view.zoom = pinch.zoom * touchDistance(a, b) / pinch.distance;
      renderer.clampView();
      const now = renderer.screenToWorld(mx, my);
      renderer.view.cx += pinch.world.x - now.x;
      renderer.view.cy += pinch.world.y - now.y;
      renderer.clampView();
    }, { passive: false });
    const endPinch = (event) => {
      if (!pinch) return;
      if (event.touches.length < 2) {
        pinch = null;
        suppressTapUntil = performance.now() + 350;
      }
    };
    canvas.addEventListener('touchend', endPinch);
    canvas.addEventListener('touchcancel', endPinch);
    window.addEventListener('scroll', cancelPendingCanvasTap, { capture: true, passive: true });
    canvas.addEventListener('wheel', (event) => {
      tenantFocus = null;
      event.preventDefault();
      renderer.view.zoom *= event.deltaY < 0 ? 1.12 : 0.89;
      renderer.clampView();
    }, { passive: false });
    window.addEventListener('resize', () => {
      renderer.resize();
      if (state.over && state.over.location) renderer.focusGameOver(state.over.location);
    });
  }

  function setupControls() {
    setupTowerMode();
    $('achievement-list').addEventListener('click', (event) => {
      const button = event.target.closest('[data-achievement]');
      if (!button) return;
      const achievement = sim.ACHIEVEMENTS.find((item) => item.id === button.dataset.achievement);
      if (!achievement) return;
      achievementFocusId = achievement.id;
      const title = (achievement.action ? locale.t(achievement.action) + ': ' : '') +
        locale.t(achievement.label) + (achievement.number ? ' ' + achievement.number : '');
      $('achievement-dialog-title').textContent = title;
      $('achievement-dialog-description').textContent = locale.achievementDescription(achievement);
      const done = !!state.achievements.unlocked[achievement.id];
      let status = locale.t(done ? 'Completed' : 'Not completed') + ' · +$' + achievement.reward;
      if (achievement.id === 'toilet:10') status += ' · ' + state.achievements.toilets + '/10';
      if (achievement.id === 'presents:50') status += ' · ' + state.achievements.presents + '/50';
      $('achievement-dialog-status').textContent = status;
      $('achievement-dialog').showModal();
    });
    $('achievement-dialog').addEventListener('close', () => {
      const button = [...$('achievement-list').querySelectorAll('.achievement-button')]
        .find((item) => item.dataset.achievement === achievementFocusId);
      if (button) button.focus();
      achievementFocusId = null;
    });
    $('switch-language').textContent = locale.getLanguage() === 'en' ? 'POLSKI' : 'ENGLISH';
    $('switch-language').addEventListener('click', () => {
      const next = locale.getLanguage() === 'en' ? 'pl' : 'en';
      locale.setLanguage(next);
      document.documentElement.lang = next;
      const url = new URL(window.location.href);
      url.searchParams.set('lang', next);
      window.history.replaceState(null, '', url);
      $('switch-language').textContent = next === 'en' ? 'POLSKI' : 'ENGLISH';
      domLocale.refresh();
      updateUi();
      showToast('Language changed. Your running game is unchanged.');
    });
    $('casualties-list').addEventListener('click', (event) => {
      const focus = event.target.closest('[data-focus-ghost]');
      if (focus) {
        const ghost = state.incidents.find((inc) => inc.type === 'ghost' && inc.id === Number(focus.dataset.focusGhost));
        if (!ghost || state.over) return;
        trackedCctv = null;
        trackedCrew = null;
        trackedElevator = null;
        updateCrew();
        updateElevators();
        renderer.focusFloor(ghost.floor, ghost.x);
        $('canvas-hint').textContent = locale.t('Ghost') + ' · ' + sim.floorLabel(Math.round(ghost.floor));
        canvas.scrollIntoView({ block: 'nearest' });
        return;
      }
      const button = event.target.closest('[data-purge-coffin]');
      if (!button || button.disabled) return;
      const result = sim.purgeCoffin(state, Number(button.dataset.purgeCoffin));
      showToast(result.msg);
      updateUi();
    });
    $('mobile-section').addEventListener('change', (event) => {
      const section = $(event.target.value);
      if (section.tagName === 'DETAILS') section.open = true;
      const toggle = section.querySelector('[data-panel-toggle]');
      if (toggle) setPanelExpanded(toggle, true);
      closeMenu();
      section.scrollIntoView({ block: 'start' });
    });
    let sectionSyncQueued = false;
    const syncMobileSection = () => {
      sectionSyncQueued = false;
      if (!window.matchMedia('(max-width: 760px)').matches) return;
      const select = $('mobile-section');
      const navBottom = document.querySelector('.mobile-nav').getBoundingClientRect().bottom;
      const threshold = navBottom + Math.max(24, (window.innerHeight - navBottom) * 0.35);
      let current = null;
      let currentTop = -Infinity;
      for (const option of select.options) {
        const section = $(option.value);
        if (!section || !section.getClientRects().length) continue;
        const rect = section.getBoundingClientRect();
        if (rect.top <= threshold && rect.bottom > navBottom && rect.top > currentTop) {
          current = option.value;
          currentTop = rect.top;
        }
      }
      if (current && select.value !== current) select.value = current;
    };
    const queueSectionSync = () => {
      if (sectionSyncQueued) return;
      sectionSyncQueued = true;
      requestAnimationFrame(syncMobileSection);
    };
    window.addEventListener('scroll', queueSectionSync, { passive: true });
    window.addEventListener('resize', queueSectionSync);
    window.addEventListener('resize', measureIncidentList);
    queueSectionSync();
    document.querySelectorAll('[data-panel-toggle]').forEach((toggle) => {
      toggle.addEventListener('click', () => setPanelExpanded(toggle, toggle.getAttribute('aria-expanded') !== 'true'));
    });
    $('tower-pan').addEventListener('click', () => {
      const enabled = canvas.classList.toggle('tower-pan-enabled');
      $('tower-pan').setAttribute('aria-pressed', String(enabled));
      $('tower-pan').textContent = enabled ? 'SCROLL PAGE' : 'MOVE TOWER';
      $('canvas-hint').textContent = enabled ? 'Tower movement enabled · drag to explore. Choose SCROLL PAGE to exit.' : 'Page scrolling enabled · tap the tower for crew actions.';
      closeMenu();
    });
    $('save-game').addEventListener('click', () => {
      try {
        downloadSave(sim.serialize(state), state.day);
        showToast('Save file downloaded.');
      } catch (error) {
        console.error('Could not download save file:', error);
        showToast(locale.t('Could not download save file. Please try again.'));
      }
    });
    $('load-game').addEventListener('click', () => $('load-file').click());
    $('load-file').addEventListener('change', async (event) => {
      const input = event.target;
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        showToast('Save file is too large (maximum 2 MB).');
        return;
      }
      let loaded;
      try {
        loaded = sim.deserialize(await file.text());
      } catch (error) {
        console.error('Could not load save file:', error);
        showToast('Could not load save: invalid or incompatible file.');
        return;
      }
      if (!window.confirm(locale.t('Load this save? Your current unsaved progress will be replaced.'))) return;
      completedCampaignBackup = null;
      state = loaded;
      minePlacementMember = null;
      tenantFocus = null;
      trackedCctv = null;
      trackedCrew = null;
      trackedElevator = null;
      paused = true;
      lastFrame = 0;
      selectPatrol(null);
      extraSelected.clear();
      renderer.view.selectedExtra = [];
      selectedCrew = state.crew[0].id;
      focusedGameOver = null;
      renderer.view.selected = selectedCrew;
      renderer.view.floats = [];
      renderer.view.gore = [];
      renderer.view.splats = [];
      renderer.view.gorePop = [];
      renderer.view.animalCatches = [];
      renderer.view.crossovers = [];
      renderer.view.scuffles = [];
      renderer.view.slaps = [];
      renderer.view.shake = 0;
      renderer.view.zoom = 3 * (renderer.view.dpr || 1);
      renderer.focusFloor(0);
      if (state.towerEncounter && state.towerEncounter.elapsed >= 42) {
        const falling = state.incidents.find((inc) => inc.id === state.towerEncounter.saboteur);
        if (falling) {
          trackedCctv = 'incident:' + falling.id;
          renderer.focusFloor(falling.floor, falling.x);
        }
      }
      const fallingPork = state.incidents.find((inc) => porkFallTime(inc) !== null);
      const fallingScorecarder = state.people.find((p) => p.scorecarderShaft);
      const fallingDump = state.incidents.find((inc) => inc.dumpFlight || inc.peeFlight);
      if (fallingDump) {
        trackedCctv = 'incident:' + fallingDump.id;
        focusCctv({ agent: fallingDump, person: false });
      } else if (fallingPork) {
        trackedCctv = 'incident:' + fallingPork.id;
        focusCctv({ agent: fallingPork, person: false });
      } else if (fallingScorecarder) {
        trackedCctv = 'person:' + fallingScorecarder.id;
        focusCctv({ agent: fallingScorecarder, person: true });
      }
      if (state.over && state.over.location) renderer.focusGameOver(state.over.location);
      closeMenu();
      $('event-log').innerHTML = '';
      $('canvas-hint').textContent = fallingDump ? locale.t(fallingDump.peeFlight ?
        'Following the falling pee down the service shaft.' : 'Following the falling poo down the service shaft.') :
        fallingPork ? locale.t('Following Porkhead down the service shaft.') :
        fallingScorecarder ? locale.t('Following Scorecarder down the service shaft.') :
        trackedCctv ? 'Following Silas Voss down the service shaft.' :
        'Save loaded and paused. Select a crew member, then click a floor to send them there.';
      updateUi();
      showToast('Save loaded. The game is paused.');
    });
    $('pause').addEventListener('click', () => { paused = !paused; updateHeader(); });
    document.querySelectorAll('.speed-button').forEach((button) => {
      button.addEventListener('click', () => {
        speed = Number(button.dataset.speed);
        document.querySelectorAll('.speed-button').forEach((other) => other.classList.toggle('active', other === button));
      });
    });
    $('zoomIn').addEventListener('click', () => { renderer.view.zoom *= 1.2; renderer.clampView(); });
    $('zoomOut').addEventListener('click', () => { renderer.view.zoom /= 1.2; renderer.clampView(); });
    $('focusLobby').addEventListener('click', () => {
      trackedCctv = null;
      trackedCrew = null;
      trackedElevator = null;
      updateCrew();
      updateElevators();
      if (!state.over) renderer.focusFloor(0);
      $('canvas-hint').textContent = 'Lobby · select crew, then click a destination.';
    });
    $('track-crew').addEventListener('click', () => {
      const c = state.crew.find((person) => person.id === selectedCrew);
      if (!c || c.state === 'dead' || c.state === 'hidden' || c.state === 'hospital' || state.over) return;
      trackedCctv = null;
      if (trackedCrew === c.id) {
        trackedCrew = null;
        $('canvas-hint').textContent = 'Tracking stopped · drag to pan the building.';
      } else if (renderer.focusCrew(state, c)) {
        trackedElevator = null;
        trackedCrew = c.id;
        $('canvas-hint').textContent = 'Tracking ' + c.name + ' · drag to stop tracking.';
        canvas.scrollIntoView({ block: 'nearest' });
      } else {
        showToast('Unable to locate that crew member.');
      }
      updateCrew();
      updateElevators();
    });
    $('cctv-target').addEventListener('blur', updateCctv);
    $('cctv-target').addEventListener('change', () => {
      if (trackedCctv) {
        trackedCctv = null;
        $('canvas-hint').textContent = 'Tracking stopped · drag to pan the building.';
        updateCctv();
      }
    });
    $('track-cctv').addEventListener('click', () => {
      if (trackedCctv) {
        trackedCctv = null;
        $('canvas-hint').textContent = 'Tracking stopped · drag to pan the building.';
      } else {
        if (!state.upgrades.cctv || state.over) return;
        const target = cctvTargets().find((entry) => entry.key === $('cctv-target').value);
        if (!target || !focusCctv(target)) {
          showToast('CCTV tracking stopped · target no longer available.');
          return;
        }
        trackedCrew = null;
        trackedElevator = null;
        trackedCctv = target.key;
        $('canvas-hint').textContent = 'Tracking ' + target.name + ' · drag to stop tracking.';
        canvas.scrollIntoView({ block: 'nearest' });
      }
      updateUi();
    });
    $('ghost-cleanup').addEventListener('click', () => {
      const result = sim.callService(state, 'ghostbusters');
      showToast(result.msg);
      updateUi();
    });
    $('call-cleaning').addEventListener('click', () => {
      const result = sim.callCleaningCrew(state);
      showToast(result.msg);
      updateUi();
    });
    $('patrol-crew').addEventListener('click', () => {
      const c = state.crew.find((person) => person.id === selectedCrew);
      const result = sim.setCrewPatrol(state, selectedCrew, c ? !c.patrol : true);
      showToast(result.msg);
      updateUi();
    });
    $('loot-lust-crew').addEventListener('click', () => {
      const c = state.crew.find((person) => person.id === selectedCrew);
      const result = sim.setLootLust(state, selectedCrew, c ? c.lootLustOn === false : true);
      showToast(result.msg);
      updateUi();
    });
    $('multitasking-crew').addEventListener('click', () => {
      const c = state.crew.find((person) => person.id === selectedCrew);
      showToast(sim.setMultitasking(state, selectedCrew, !c?.multitaskingOn).msg);
      updateUi();
    });
    $('animal-watch-crew').addEventListener('click', () => {
      const c = state.crew.find((person) => person.id === selectedCrew);
      const result = sim.setAnimalWatch(state, selectedCrew, c ? !c.animalWatch : true);
      showToast(result.msg);
      updateUi();
    });
    $('care-floor').addEventListener('change', () => {
      const c = state.crew.find((person) => person.id === selectedCrew);
      if (c && c.careFloor !== null && c.careFloor !== undefined) showToast(sim.setFloorCare(state, selectedCrew, Number($('care-floor').value)).msg);
      updateUi();
    });
    $('care-floor-crew').addEventListener('click', () => {
      const c = state.crew.find((person) => person.id === selectedCrew);
      const caring = !!c && c.careFloor !== null && c.careFloor !== undefined;
      const result = sim.setFloorCare(state, selectedCrew, caring ? null : Number($('care-floor').value));
      showToast(result.msg);
      updateUi();
    });
    $('sit-crew').addEventListener('click', () => {
      const result = sim.sitCrew(state, selectedCrew);
      showToast(result.msg);
      updateUi();
    });
    $('wc-crew').addEventListener('click', () => {
      const result = sim.visitToilet(state, selectedCrew);
      showToast(result.msg);
      updateUi();
    });
    $('canteen-crew').addEventListener('click', () => {
      const result = sim.visitCrewCanteen(state, selectedCrew);
      showToast(result.msg);
      updateUi();
    });
    $('restock-all').addEventListener('click', () => {
      const result = sim.dispatchRestock(state, 'dispenser');
      showToast(result.msg);
      updateUi();
    });
    $('call-vending').addEventListener('click', () => {
      const result = sim.callVendingService(state, selectedCrew);
      showToast(result.msg);
      updateUi();
    });
    $('call-star-patrol').addEventListener('click', () => {
      const result = sim.callStarPatrol(state, selectedCrew);
      showToast(result.msg);
      updateUi();
    });
    $('call-marcus-vale').addEventListener('click', () => {
      showToast(sim.callMarcusVale(state, selectedCrew).msg);
      updateUi();
    });
    $('restock-extinguishers').addEventListener('click', () => {
      const result = sim.dispatchRestock(state, 'extinguisher');
      showToast(result.msg);
      updateUi();
    });
    $('crew-elevator').addEventListener('change', () => {
      const result = sim.setCrewElevator(state, selectedCrew, $('crew-elevator').value);
      showToast(result.msg);
      updateUi();
    });
    $('occupy-crew').addEventListener('click', () => {
      const result = sim.occupyCrewElevator(state, selectedCrew, $('crew-elevator').value);
      showToast(result.msg);
      updateUi();
    });
    $('pick-extinguisher').addEventListener('click', () => {
      const result = sim.pickFireExtinguisher(state, selectedCrew);
      showToast(result.msg);
      updateUi();
    });
    $('fight-fire').addEventListener('click', () => {
      const result = sim.fightFire(state, selectedCrew);
      showToast(result.msg);
      updateUi();
    });
    $('fire-systems').addEventListener('click', () => {
      const result = sim.useFireSystems(state);
      showToast(result.msg);
      updateUi();
    });
    $('rest-crew').addEventListener('click', () => {
      const c = state.crew.find((person) => person.id === selectedCrew);
      if (c && sim.performAction(state, c.id, { intent: { type: 'sleep' } })) showToast(c.name + ' is heading to the lobby staff quarters.');
      else showToast('That staff member cannot be sent to rest.');
      updateUi();
    });
    $('calm-crew').addEventListener('click', () => {
      const c = state.crew.find((person) => person.id === selectedCrew);
      const coffee = c && c.item && c.item.type === 'coffee';
      if (sim.performAction(state, selectedCrew, { calm: true })) showToast(coffee ? 'Fear cleared. Coffee restores ' + C.TUNING.coffeeStamina + ' stamina and boosts speed.' : 'Fear cleared. One dose of holy water used.');
      else showToast('An available, terrified crew member needs to carry coffee or holy water first.');
      updateUi();
    });
    $('heal-self').addEventListener('click', () => {
      if (sim.performAction(state, selectedCrew, { selfHeal: true })) showToast('First-aid kit used. Restored up to 60 HP.');
      else showToast('An available, injured crew member needs to carry a first-aid kit first.');
      updateUi();
    });
    $('hide-crew').addEventListener('click', () => {
      if (sim.performAction(state, selectedCrew, { intent: { type: 'hide' } })) showToast('Heading to the floor 1 staff hideout.');
      else showToast('Only available staff can enter the hideout.');
      updateUi();
    });
    $('resume-crew').addEventListener('click', () => {
      if (sim.performAction(state, selectedCrew, { resume: true })) showToast('Released from the hideout. Ready for new orders.');
      else showToast('Select a hidden crew member to resume duty.');
      updateUi();
    });
    $('recall-crew').addEventListener('click', () => {
      showToast(sim.recallCrew(state, selectedPatrol.size ? null : selectedCrew).msg);
      updateUi();
    });
    $('hire').addEventListener('click', () => {
      const roles = Object.keys(C.HIRE_PRICE);
      openMenu($('hire').getBoundingClientRect().left, $('hire').getBoundingClientRect().bottom + 4, roles.map((role) => {
        const availability = sim.hireAvailability(state, role);
        return {
          label: C.ROLES[role].icon + ' Hire ' + C.ROLES[role].name + ' — ' + money(sim.price(state, C.HIRE_PRICE[role])) +
            (availability.ok ? '' : ' · ' + availability.msg),
          useful: availability.ok,
          run: () => {
            const result = sim.hire(state, role);
            showToast(result.msg);
            if (result.crew) {
              selectPatrol(null);
              if (trackedElevator !== null || trackedCctv !== null) {
                trackedCctv = null;
                trackedElevator = null;
                $('canvas-hint').textContent = 'Tracking stopped · select crew or drag to pan.';
              }
              selectedCrew = result.crew.id;
              renderer.view.selected = selectedCrew;
            }
            updateUi();
          },
        };
      }));
    });
    document.addEventListener('pointerdown', (event) => {
      if (event.target !== canvas) cancelPendingCanvasTap();
      unlockGunfireAudio();
      if (event.target.closest('#crew-list')) crewPointers.set(event.pointerId, {});
      if (event.target.closest('#incident-list')) incidentPointers.set(event.pointerId, {});
      if (!event.target.closest('.context-menu') && event.target.id !== 'hire') closeMenu();
    });
    const releasePanelPointer = (pointers, event, deferred, update) => {
      const token = pointers.get(event.pointerId);
      if (!token) return;
      const release = () => {
        if (pointers.get(event.pointerId) !== token) return;
        pointers.delete(event.pointerId);
        if (!pointers.size) update();
      };
      if (deferred) setTimeout(release, 0);
      else release();
    };
    const releasePointers = (event, deferred) => {
      releasePanelPointer(crewPointers, event, deferred, () => { if (crewUpdatePending) updateCrew(); });
      releasePanelPointer(incidentPointers, event, deferred, () => { if (incidentUpdatePending) updateIncidents(); });
    };
    document.addEventListener('pointerup', (event) => releasePointers(event, true));
    document.addEventListener('pointercancel', (event) => releasePointers(event, false));
    window.addEventListener('blur', () => {
      crewPointers.clear();
      incidentPointers.clear();
      if (crewUpdatePending) updateCrew();
      if (incidentUpdatePending) updateIncidents();
    });
    window.addEventListener('keydown', (event) => {
      unlockGunfireAudio();
      if ($('achievement-dialog').open) return;
      if (event.code === 'Space' && !event.defaultPrevented && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName) &&
          !document.activeElement.classList.contains('achievement-button')) {
        event.preventDefault();
        paused = !paused;
        updateHeader();
      }
      if (event.key === 'Escape') {
        closeMenu();
        if (minePlacementMember !== null) {
          minePlacementMember = null;
          $('canvas-hint').textContent = locale.t('Poo mine placement cancelled.');
        }
        if (bodySnatchSelection) {
          bodySnatchSelection = null;
          $('canvas-hint').textContent = 'Body Snatch cancelled.';
        }
      }
    });
  }

  function setupTowerMode() {
    const desktop = window.matchMedia('(min-width: 761px)');
    const button = $('tower-fullscreen');
    const drawer = $('hud-drawer');
    const hud = $('tower-hud');
    const content = $('hud-content');
    const contextMenu = $('context-menu');
    const contextMenuHome = contextMenu.parentElement;
    const topbar = document.querySelector('.topbar');
    let activeSection = null;
    let fullscreenOwned = false;
    let entering = false;
    let previousScroll = 0;
    let previousZoom = 0;
    let windowedZoom = 0;
    const sections = new Map(Array.from(hud.querySelectorAll('[data-hud-section]'), (toggle) => {
      const section = $(toggle.dataset.hudSection);
      const anchor = document.createComment(section.id);
      section.before(anchor);
      return [section.id, { section, anchor, toggle, open: section.open }];
    }));

    function closeDrawer(returnFocus = false) {
      if (!activeSection) return;
      const { section, anchor, toggle, open, panelExpanded } = sections.get(activeSection);
      anchor.after(section);
      if (section.tagName === 'DETAILS') section.open = open;
      const panelToggle = section.querySelector('[data-panel-toggle]');
      if (panelToggle) setPanelExpanded(panelToggle, panelExpanded);
      toggle.setAttribute('aria-expanded', 'false');
      drawer.hidden = true;
      activeSection = null;
      closeMenu();
      if (returnFocus) toggle.focus();
    }

    function leaveTowerMode() {
      if (!document.body.classList.contains('tower-mode')) return;
      closeDrawer();
      document.body.classList.remove('tower-mode');
      placeSpeedControls();
      measurePinnedControls();
      hud.hidden = true;
      button.textContent = 'FULL SCREEN';
      button.setAttribute('aria-pressed', 'false');
      closeMenu();
      contextMenuHome.appendChild(contextMenu);
      contextMenu.style.removeProperty('position');
      contextMenu.style.removeProperty('left');
      contextMenu.style.removeProperty('top');
      renderer.view.zoom = previousZoom;
      renderer.resize();
      window.scrollTo(0, previousScroll);
      button.focus({ preventScroll: true });
    }

    button.addEventListener('click', async () => {
      if (entering) return;
      if (document.body.classList.contains('tower-mode')) {
        if (fullscreenOwned && document.fullscreenElement) {
          try {
            await document.exitFullscreen();
          } catch (error) {
            console.error('Could not exit fullscreen:', error);
            showToast('Could not exit full screen. Press Escape to leave browser full screen.');
          }
        }
        leaveTowerMode();
        return;
      }
      if (!desktop.matches) return;
      entering = true;
      previousScroll = window.scrollY;
      previousZoom = renderer.view.zoom;
      windowedZoom = renderer.view.zoom / canvas.width;
      document.body.classList.add('tower-mode');
      placeSpeedControls();
      document.body.appendChild(contextMenu);
      hud.hidden = false;
      button.textContent = 'EXIT FULL SCREEN';
      button.setAttribute('aria-pressed', 'true');
      closeMenu();
      renderer.resize();
      renderer.view.zoom = windowedZoom * canvas.width;
      renderer.clampView();
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          try {
            await document.documentElement.requestFullscreen();
            fullscreenOwned = true;
            if (!desktop.matches) {
              await document.exitFullscreen();
              leaveTowerMode();
            }
          } catch (error) {
            console.error('Could not enter fullscreen:', error);
            showToast('Browser full screen is unavailable. Tower mode fills this window instead.');
          }
        } else showToast('Browser full screen is unavailable. Tower mode fills this window instead.');
      }
      entering = false;
    });
    sections.forEach(({ section, toggle }, id) => {
      toggle.addEventListener('click', () => {
        if (activeSection === id) {
          closeDrawer(true);
          return;
        }
        closeDrawer();
        const entry = sections.get(id);
        entry.open = section.open;
        const panelToggle = section.querySelector('[data-panel-toggle]');
        entry.panelExpanded = panelToggle?.getAttribute('aria-expanded') === 'true';
        content.appendChild(section);
        if (section.tagName === 'DETAILS') section.open = true;
        if (panelToggle) setPanelExpanded(panelToggle, true);
        activeSection = id;
        drawer.hidden = false;
        drawer.scrollTop = 0;
        toggle.setAttribute('aria-expanded', 'true');
        $('hud-close').focus({ preventScroll: true });
      });
    });
    $('hud-close').addEventListener('click', () => closeDrawer(true));
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && fullscreenOwned) {
        fullscreenOwned = false;
        leaveTowerMode();
      }
      renderer.resize();
    });
    desktop.addEventListener('change', async () => {
      if (desktop.matches) return;
      leaveTowerMode();
      if (fullscreenOwned && document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch (error) {
          console.error('Could not exit fullscreen after resizing:', error);
          showToast('Press Escape to leave browser full screen.');
        }
      }
    });
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !document.body.classList.contains('tower-mode')) return;
      if ($('achievement-dialog').open) return;
      if (!$('context-menu').hidden) return;
      if (activeSection) closeDrawer(true);
      else if (!document.fullscreenElement) leaveTowerMode();
    }, true);
    new ResizeObserver(() => renderer.resize()).observe(canvas.parentElement);
    new ResizeObserver(() => {
      if (document.body.classList.contains('tower-mode')) {
        document.body.style.setProperty('--tower-hud-top', Math.max(87, Math.ceil(topbar.getBoundingClientRect().bottom + 12)) + 'px');
      }
    }).observe(topbar);
  }

  function frame(now) {
    const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.1) : 0;
    lastFrame = now;
    const active = !document.hidden && !paused && !state.over && !state.won && !state.dayEnded;
    const performance = performanceControl.sample(now, active);
    renderer.setQuality(performance.quality);
    if (performance.cleanup && state.endlessNight?.phase !== 'celebrating' && sim.removeOldestMesses(state)) {
      const message = 'Low FPS: up to seven oldest messes removed to improve performance.';
      addLog({ kind: 'info', text: message });
      showToast(locale.t(message));
    }
    elapsed += dt;
    if (!paused && !state.over && !state.won && !state.dayEnded) sim.advance(state, dt * speed);
    const celebrating = state.endlessNight?.phase === 'celebrating';
    if (celebrating && !celebrationActive) {
      cancelPendingCanvasTap();
      dragging = null;
      closeMenu();
      tenantFocus = null;
      trackedCrew = trackedElevator = trackedCctv = null;
      renderer.focusFloor(0);
    }
    celebrationActive = celebrating;
    if (dispenserMenu) {
      const crew = state.crew.find((person) => person.id === dispenserMenu.crew);
      if (dispenserMenu.state !== state || crew?.goal?.intent?.type !== 'dispenserWait' ||
          crew.goal.intent.index !== dispenserMenu.index || crew.state !== 'idle') closeMenu();
      else {
        const machine = state.dispensers[dispenserMenu.index];
        $('context-menu').querySelectorAll('[data-dispenser-item]').forEach((button) => {
          const key = button.dataset.dispenserItem;
          button.classList.toggle('out-of-stock', machine.stock[key] === 0);
          const label = dispenserItemLabel(machine, key);
          if (button.textContent !== label) button.textContent = label;
        });
      }
    }
    if (state.over && state.over !== focusedGameOver) {
      trackedCrew = null;
      trackedElevator = null;
      focusedGameOver = state.over;
      if (state.over.location) renderer.focusGameOver(state.over.location);
      closeMenu();
      updateUi();
    }
    collectEvents();
    while (!dispenserMenu && $('context-menu').hidden && dispenserQueue.length) {
      const next = dispenserQueue.shift();
      if (next.state === state) showDispenserOptions(next.event);
    }
    const fallingElevator = !celebrating && !state.over && state.elevators.find((e) => e.falling);
    if (fallingElevator) {
      tenantFocus = null;
      trackedCctv = null;
      trackedCrew = null;
      trackedElevator = fallingElevator.id;
      if (fallingElevator.pos <= C.MIN_FLOOR - 0.5) renderer.view.shake = Math.max(renderer.view.shake, 0.7);
    }
    if (trackedCctv !== null) {
      const target = cctvTargets().find((entry) => entry.key === trackedCctv);
      const scripted = target && (['towerEngineer', 'towerSaboteur'].includes(target.agent.type) ||
        target.agent.sceneVictim || target.agent.scorecarderShaft || porkFallTime(target.agent) !== null);
      if ((!state.upgrades.cctv && !scripted) || state.over || trackedCrew !== null || trackedElevator !== null || !target || !focusCctv(target)) {
        trackedCctv = null;
        $('canvas-hint').textContent = 'CCTV tracking stopped · target no longer available.';
        updateCctv();
      }
    }
    if (trackedCrew !== null) {
      const c = state.crew.find((person) => person.id === trackedCrew);
      if (!c || c.state === 'dead' || c.state === 'hidden' || c.state === 'hospital' || state.over) {
        updateCrew();
      } else if (!renderer.focusCrew(state, c)) {
        trackedCrew = null;
        $('canvas-hint').textContent = 'Tracking stopped · crew location unavailable.';
        showToast('Tracking stopped: unable to locate that crew member.');
        updateCrew();
      }
    } else if (trackedElevator !== null) {
      const e = state.elevators.find((elevator) => elevator.id === trackedElevator);
      if (e && !state.over) renderer.focusElevator(e);
      else {
        trackedElevator = null;
        $('canvas-hint').textContent = 'Tracking stopped · elevator location unavailable.';
        updateElevators();
      }
    }
    if (tenantFocus) {
      const person = state.people.find((p) => p.id === tenantFocus.id);
      if (state.over || elapsed >= tenantFocus.until || !person) {
        if (!state.over) {
          Object.assign(renderer.view, tenantFocus.previous);
          renderer.clampView();
        }
        tenantFocus = null;
      } else {
        renderer.view.zoom = Math.max(renderer.view.zoom, 3 * (renderer.view.dpr || 1));
        renderer.focusCrew(state, person);
      }
    }
    drawDelta += dt;
    if (performance.quality > 0 || !lastDraw || now - lastDraw >= 32) {
      renderer.draw(state, elapsed, drawDelta);
      drawDelta = 0;
      lastDraw = now;
    }
    if (now - lastUiUpdate > 350) {
      updateUi();
      lastUiUpdate = now;
    }
    requestAnimationFrame(frame);
  }

  setupCanvas();
  document.addEventListener('visibilitychange', () => performanceControl.resetSample());
  setupControls();
  $('gunfire-sound').addEventListener('click', () => {
    gunfireEnabled = !gunfireEnabled;
    $('gunfire-sound').textContent = gunfireEnabled ? 'GUNFIRE SOUND: ON' : 'GUNFIRE SOUND: OFF';
    $('gunfire-sound').setAttribute('aria-pressed', String(gunfireEnabled));
    if (gunfireEnabled) unlockGunfireAudio();
  });
  function startPatrolMinePlacement(member) {
    if (state.invasion?.patrol?.phase !== 'hunt' || !state.upgrades.patrolPooMine ||
        !member || member.state !== 'active' || member.hp <= 0) return;
    cancelPendingCanvasTap();
    minePlacementMember = member.id;
    bodySnatchSelection = null;
    closeMenu();
    $('canvas-hint').textContent = locale.t('Left-click or tap a location for the poo mine · Escape cancels.');
  }
  $('patrol-mine').addEventListener('click', () => {
    const member = (state.invasion?.patrol?.members || []).find((m) =>
      selectedPatrol.has(m.id) && m.state === 'active' && m.hp > 0);
    startPatrolMinePlacement(member);
  });
  $('difficulty').addEventListener('change', () => {
    showToast(sim.setDifficulty(state, $('difficulty').value).msg);
    updateUi();
  });
  function measurePinnedControls() {
    if (document.body.classList.contains('controls-pinned')) {
      document.body.style.setProperty('--pinned-controls-height', Math.ceil(document.querySelector('.speed-controls').getBoundingClientRect().height) + 'px');
    }
  }
  $('pin-controls').addEventListener('click', () => {
    const pinned = document.body.classList.toggle('controls-pinned');
    $('pin-controls').setAttribute('aria-pressed', String(pinned));
    placeSpeedControls();
    measurePinnedControls();
  });
  window.addEventListener('resize', measurePinnedControls);
  new ResizeObserver(measurePinnedControls).observe(document.querySelector('.speed-controls'));
  function measurePinnedMeters() {
    if (document.body.classList.contains('meters-pinned')) {
      document.body.style.setProperty('--pinned-meter-height', Math.ceil($('status-strip').getBoundingClientRect().height) + 'px');
    }
  }
  $('pin-meters').addEventListener('click', () => {
    const pinned = document.body.classList.toggle('meters-pinned');
    $('pin-meters').setAttribute('aria-pressed', String(pinned));
    measurePinnedMeters();
  });
  window.addEventListener('resize', measurePinnedMeters);
  $('shop-elevator').addEventListener('change', updateShop);
  $('shop-search').addEventListener('input', filterShop);
  $('shop-elevator').addEventListener('blur', updateShop);
  $('construction-floor').addEventListener('blur', updateShop);
  $('start-construction').addEventListener('click', () => {
    const index = state.elevators.findIndex((e) => e.id === $('shop-elevator').value);
    const floor = Number($('construction-floor').value);
    const result = sim.startElevatorConstruction(state, index, floor);
    showToast(result.msg);
    updateUi();
  });
  updateUi();
  requestAnimationFrame(frame);
})();
