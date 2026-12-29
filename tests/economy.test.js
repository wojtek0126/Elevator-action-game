const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim, config } = globalThis.KOE;

test('prices rise each shift without compounding and retain service discounts', () => {
  const s = sim.createState(1);
  const prices = [];
  for (let day = 1; day <= config.TUNING.lastDay; day++) {
    s.day = day;
    prices.push(sim.price(s, config.ITEMS.coffee.price));
  }
  assert.equal(prices[0], 10);
  assert.equal(prices[35], 20.5);
  assert.ok(prices.every((value, i) => i === 0 || value > prices[i - 1]));
  s.upgrades.contract = true;
  assert.equal(sim.servicePrice(s, 'ambulance'), 86.1);
});

test('money displays whole dollars while purchases keep fractional precision', () => {
  const s = sim.createState(3);
  s.day = 36;
  s.upgrades.contract = true;
  sim.addIncident(s, 'injury', 5, 320, { severity: 'serious', victim: 'Patient' });
  const action = sim.crewActions(s, s.crew[0].id, 5, 320).find((item) => item.phone === 'ambulance');
  assert.ok(action.label.includes('($86)'));
  s.money = 86;
  assert.equal(sim.callService(s, 'ambulance').msg, 'Not enough money (price rounded for display: $86)');
  s.money = 86.1;
  assert.equal(sim.callService(s, 'ambulance').ok, true);
  assert.equal(s.money, 100); // First ambulance call achievement.
  s.money = 0;

  const cab = s.elevators[0];
  Object.assign(cab, { pos: 5, phase: 'idle', parts: { motor: 90, cable: 100, brakes: 100, doors: 100 } });
  const manager = s.crew[0];
  Object.assign(manager, { floor: 5, x: sim.doorX(cab.idx), item: { type: 'toolbox', uses: 1 } });
  assert.equal(sim.applyItem(s, manager, { elev: cab.id }), false);
  assert.ok(s.events.some((event) => event.text && event.text.includes('spare parts ($5).')));
  assert.equal(sim.formatMoney(20.5), '$21');
});

test('purchases charge the current shift price and reject insufficient funds', () => {
  const actions = [
    { base: config.HIRE_PRICE.janitor, buy: (s) => sim.hire(s, 'janitor') },
    { base: config.UPGRADES.muzak.price, price: sim.improvementPrice, buy: (s) => sim.buyUpgrade(s, 'muzak'), reward: 200 },
    { base: config.MODELS.steady.price, price: sim.improvementPrice, buy: (s) => sim.buyModel(s, 'steady', 0), reward: 200 },
    { base: config.ITEMS.coffee.price, buy: (s) => {
      Object.assign(s.crew[0], { floor: 0, x: config.DISPENSER_X });
      return sim.buyItem(s, s.crew[0].id, 0, 'coffee');
    } },
    { base: config.SERVICES.police.price, setup: (s) => sim.addIncident(s, 'robber', 5, 100),
      buy: (s) => sim.callService(s, 'police'), reward: 100 },
  ];
  for (const action of actions) {
    const s = sim.createState(4);
    s.day = 10;
    if (action.setup) action.setup(s);
    const cost = (action.price || sim.price)(s, action.base);
    s.money = cost - 0.01;
    assert.equal(action.buy(s).ok, false);
    s.money = cost;
    assert.equal(action.buy(s).ok, true);
    assert.ok(Math.abs(s.money - (action.reward || 0)) < 1e-8);
  }
});

test('toolbox and technician maintenance use the same increasing parts price', () => {
  for (const day of [1, 36]) {
    const s = sim.createState(30);
    s.day = day;
    s.money = 1000;
    const cab = s.elevators[0];
    Object.assign(cab, { pos: 5, phase: 'idle', parts: { motor: 90, cable: 100, brakes: 100, doors: 100 } });
    const manager = s.crew[0];
    Object.assign(manager, { floor: 5, x: sim.doorX(cab.idx), item: { type: 'toolbox', uses: 1 } });
    assert.equal(sim.applyItem(s, manager, { elev: cab.id }), true);
    assert.ok(Math.abs(s.money - (1000 - 10 * config.TUNING.repairCostPerPoint * sim.priceFactor(s))) < 1e-8);
    cab.parts.motor = 90;
    const tech = s.crew.find((c) => c.role === 'technician');
    Object.assign(tech, { floor: 5, x: sim.doorX(cab.idx), state: 'idle' });
    const before = s.money;
    sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
    const repaired = 90 - cab.parts.motor + config.TUNING.repairRate * 0.05;
    assert.ok(Math.abs(repaired) < 1e-8);
    assert.ok(Math.abs(before - s.money - config.TUNING.repairRate * 0.05 * config.TUNING.repairCostPerPoint * sim.priceFactor(s)) < 1e-8);
  }
});

test('a modest 36-shift budget can reserve operating costs and invest selectively', () => {
  const s = sim.createState(1);
  const upgrades = Object.keys(config.UPGRADES).filter((key) => !['fireSystems', 'securityBooth', 'emergencyLighting', 'survivalInstinct', 'fireInstinct', 'dumpAPoo', 'dumpAPee', 'vendingTraining', 'managerCarRespect1', 'managerCarRespect2', 'lootLust', 'recallCrew', 'patrolSelfPreservation', 'valeRolls', 'valeRocket'].includes(key) && !/^(bugExpert|ratExpert)/.test(key) && !key.startsWith('spectral') && !key.startsWith('multitasking') && !key.startsWith('fireHero'));
  for (let day = 1; day <= config.TUNING.lastDay; day++) {
    assert.equal(s.day, day);
    // Thirty 60-joy trips and 100 SHP per shift, before upgrades or event rewards.
    const joy = 30 * 60;
    const operating = ['rescue', 'ambulance', 'police', 'exorcist'].reduce((sum, kind) => sum + sim.servicePrice(s, kind), 0) +
      6 * sim.price(s, config.ITEMS.food.price) + 100 * config.TUNING.repairCostPerPoint * sim.priceFactor(s);
    s.money += joy / 8;
    assert.ok(s.money >= operating, `shift ${day}: cannot afford operating costs`);
    s.money -= operating;
    s.stats.joyDay = joy;
    s.stats.shpDay = 100;
    s.minutes = config.TUNING.shiftMinutes - 0.01;
    sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
    const reserve = operating * 1.03;
    const budget = s.money - reserve;
    const upgrade = upgrades.find((key) => !s.upgrades[key] &&
      (!key.startsWith('shower') && !key.startsWith('extraToilet') ||
        !s.construction || s.construction.phase === 'done') &&
      (!config.UPGRADES[key].unlock || s.day >= config.UPGRADES[key].unlock) &&
      (!config.UPGRADES[key].crewLevel || s.crew.some((c) => c.level >= config.UPGRADES[key].crewLevel)) &&
      (!config.UPGRADES[key].requires || s.upgrades[config.UPGRADES[key].requires]) &&
      budget >= sim.improvementPrice(s, config.UPGRADES[key].price));
    const cab = s.elevators.find((e) => !e.service && e.model === 'rattlebox');
    if (day % 3 === 0 && cab && budget >= sim.improvementPrice(s, config.MODELS.steady.price)) assert.equal(sim.buyModel(s, 'steady', cab.idx).ok, true);
    else if (upgrade) assert.equal(sim.buyUpgrade(s, upgrade).ok, true, `shift ${day}: ${upgrade}`);
    if (day < config.TUNING.lastDay) sim.nextDay(s);
  }
  const owned = upgrades.filter((key) => s.upgrades[key]).length;
  assert.ok(owned >= 5 && owned < upgrades.length);
  assert.equal(s.won, true);
});

test('shop improvements cost at least three times their previous prices', () => {
  const previous = { cctv: 500, contract: 450, blessed: 900, muzak: 300, lube: 650, scales: 350,
    cooling3: 400, cooling13: 400, refreshments: 350, recovery: 600 };
  for (const [key, price] of Object.entries(previous)) assert.ok(config.UPGRADES[key].price >= price * 3);
  for (const [key, price] of Object.entries({ steady: 600, titan: 1300, seraphim: 2600 })) {
    assert.ok(config.MODELS[key].price >= price * 3);
  }
});

test('shop prices rise faster later while ordinary prices keep their existing scale', () => {
  const s = sim.createState(9);
  const prices = [];
  for (let day = 1; day <= 36; day++) {
    s.day = day;
    prices.push(sim.improvementPrice(s, 1000));
  }
  assert.equal(prices[0], 1000);
  assert.equal(prices[35], 2662.5);
  for (let i = 2; i < prices.length; i++) assert.ok(prices[i] - prices[i - 1] > prices[i - 1] - prices[i - 2]);
  assert.equal(sim.price(s, 1000), 2050);
});

test('shop unlocks prevent early purchases and allow them on the advertised shift', () => {
  const starters = Object.values(config.UPGRADES).filter((item) => !item.crewLevel && !item.requires && (!item.unlock || item.unlock <= 1));
  assert.equal(starters.length, 57 + config.SHOWER.floors.length);
  for (const [key, item] of Object.entries(config.UPGRADES)) {
    if (!item.unlock || ['valeRolls', 'valeRocket', 'valeGrenades'].includes(key)) continue;
    const s = sim.createState(3);
    s.money = 100000;
    if (item.requires) s.upgrades[item.requires] = true;
    s.day = item.unlock - 1;
    assert.equal(sim.buyUpgrade(s, key).ok, false);
    s.day = item.unlock;
    assert.equal(sim.buyUpgrade(s, key).ok, true);
  }
  for (const key of ['titan', 'seraphim']) {
    const s = sim.createState(4);
    s.money = 100000;
    s.day = config.MODELS[key].unlock - 1;
    assert.equal(sim.buyModel(s, key, 0).ok, false);
    s.day++;
    assert.equal(sim.buyModel(s, key, 0).ok, true);
  }
  const old = sim.createState(5);
  old.upgrades.blessed = true;
  old.elevators[0].model = 'seraphim';
  const loaded = sim.deserialize(sim.serialize(old));
  assert.equal(loaded.upgrades.blessed, true);
  assert.equal(loaded.elevators[0].model, 'seraphim');
});

test('each staff expansion unlocks another hire per specialist role and persists', () => {
  const s = sim.createState(5);
  s.money = 100000;
  s.day = 3;
  s.upgrades.cctv = true;
  s.upgrades.securityBooth = true;
  for (const role of Object.keys(config.HIRE_PRICE)) {
    while (s.crew.filter((c) => c.role === role).length < config.MAX_PER_ROLE) {
      assert.equal(sim.hire(s, role).ok, true);
    }
    assert.equal(sim.hire(s, role).ok, false);
  }
  let state = s;
  for (const [key, day, limit] of [['staffing', 3, 4], ['staffing2', 16, 5], ['staffing3', 32, 6]]) {
    state.day = day - 1;
    assert.equal(sim.buyUpgrade(state, key).ok, false);
    state.day = day;
    assert.equal(sim.buyUpgrade(state, key).ok, true);
    state = sim.deserialize(sim.serialize(state));
    assert.equal(sim.maxCrewPerRole(state), limit);
    for (const role of Object.keys(config.HIRE_PRICE)) {
      assert.equal(sim.hire(state, role).ok, true);
      assert.equal(sim.hire(state, role).ok, false);
    }
  }
  assert.equal(state.crew.filter((c) => c.role === 'manager').length, 1);
});

test('SHP trims trip cash while positive tasks give scaled relief and a little joy', () => {
  const s = sim.createState(4);
  s.difficulty = 'hard';
  assert.equal(sim.shpCashPenalty(s), 0);
  s.shp = 1500;
  assert.equal(sim.shpCashPenalty(s), 0.15);
  s.shp = 9000;
  assert.equal(sim.shpCashPenalty(s), config.TUNING.shpCashPenaltyMax);
  s.shp = 2000;
  const joy = s.joyTotal;
  sim.positiveTask(s, 2);
  assert.equal(s.shp, 2000 - 2 - 8);
  assert.equal(s.joyTotal, joy + config.TUNING.positiveTaskJoy);
  s.shp = 0;
  sim.positiveTask(s, 2);
  assert.equal(s.shp, 0);
});

test('managers collect SHP-proof tips that persist and expire', () => {
  const s = sim.createState(5);
  s.shp = 5000;
  const manager = s.crew.find((c) => c.role === 'manager');
  s.cashTips.push({ id: s.nextId++, floor: manager.floor, x: manager.x + 60, money: 20, age: 0 });
  const action = sim.crewActions(s, manager.id, manager.floor, manager.x + 60).find((item) => item.intent?.type === 'collectTip');
  assert.ok(action);
  const loaded = sim.deserialize(sim.serialize(s));
  assert.equal(loaded.cashTips.length, 1);
  const money = s.money;
  const joy = s.joyTotal;
  const dailyJoy = s.stats.joyDay;
  manager.x += 60;
  sim.updateCashTips(s, 0.1);
  assert.equal(s.cashTips.length, 0);
  assert.equal(s.money, money + 20);
  assert.equal(s.joyTotal, joy + config.TUNING.positiveTaskJoy);
  assert.equal(s.stats.joyDay, dailyJoy + config.TUNING.positiveTaskJoy);
  assert.equal(s.shp, 5000);
  sim.updateCashTips(s, 0.1);
  assert.equal(s.joyTotal, joy + config.TUNING.positiveTaskJoy);
  loaded.cashTips[0].age = config.TUNING.tipSeconds - 0.05;
  sim.updateCashTips(loaded, 0.1);
  assert.equal(loaded.cashTips.length, 0);
  assert.equal(loaded.joyTotal, joy);
});

test('relief lovers can visit again at high SHP and every love event removes extra SHP', () => {
  const s = sim.createState(6);
  s.loversDay = s.day;
  assert.equal(sim.spawnLovers(s), null);
  s.shp = 1000;
  const date = sim.spawnLovers(s, true);
  assert.equal(date.relief, true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  const fresh = sim.createState(7);
  fresh.shp = 1000;
  assert.equal(sim.spawnLovers(fresh, true).relief, true);
  assert.equal(fresh.loversDay, 0);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(fresh)));
});

test('repeatedly disappointed passengers turn furious and only level 4+ security can handle them', () => {
  const s = sim.createState(8);
  const p = sim.spawnPerson(s, 0, 5, 'regular');
  p.disappointments = 1;
  assert.equal(sim.makeFurious(s, p), null);
  p.disappointments = config.TUNING.furiousAfter;
  const inc = sim.makeFurious(s, p);
  assert.equal(inc.type, 'furious');
  assert.equal(p.furious, true);
  const guard = { role: 'security', level: 3, hp: 100, stamina: 100 };
  assert.equal(sim.canHelp(guard, inc), false);
  guard.level = 4;
  assert.equal(sim.canHelp(guard, inc), true);
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
});

test('furious scuffles: staff always win and each contact rolls only once', () => {
  const s = sim.createState(9);
  const p = sim.spawnPerson(s, 0, 5, 'regular');
  p.disappointments = 2;
  const inc = sim.makeFurious(s, p);
  const staff = s.crew.find((c) => c.role === 'manager');
  p.state = 'walkIn';
  p.floor = staff.floor;
  p.x = staff.x;
  staff.state = 'idle';
  s.people = [p];
  let rolls = 0;
  for (let i = 0; i < 400 && p.state !== 'knockedOut'; i++) {
    inc.contacts = [];
    sim.furiousTrouble(s, inc, p);
    rolls++;
  }
  assert.equal(p.state, 'knockedOut');
  assert.equal(p.knockoutCause, 'furious');
  assert.notEqual(staff.state, 'knockedOut');
  assert.doesNotThrow(() => sim.deserialize(sim.serialize(s)));
  p.state = 'walkIn';
  inc.contacts = s.crew.map((c) => 'c' + c.id);
  const before = s.seed;
  sim.furiousTrouble(s, inc, p);
  assert.equal(s.seed, before);
  assert.ok(rolls > 0);
});

test('difficulty modes gate passenger fines, theft and SHP penalties independently', () => {
  for (const difficulty of ['casual', 'normal', 'hard', 'hardcore']) {
    const s = sim.createState(40);
    assert.equal(sim.setDifficulty(s, difficulty).ok, true);
    s.shp = 1500;
    assert.equal(sim.shpCashPenalty(s), ['hard', 'hardcore'].includes(difficulty) ? 0.15 : 0);
    s.money = 1500;
    const p = sim.spawnPerson(s, 8, 0, 'regular');
    Object.assign(p, { state: 'waiting', x: 45, patience: 0, replan: 10, elev: 'A' });
    sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
    assert.equal(s.money, ['normal', 'hardcore'].includes(difficulty) ? 500 : 1500);
    const robber = sim.addIncident(s, 'robber', 5, 320);
    s.money = 1000;
    robber.timer = 0.01;
    sim.advance(s, 0.05, { noPeople: true, noIncidents: true });
    assert.equal(s.money, difficulty === 'hardcore' ? 750 : 1000);
    assert.equal(sim.deserialize(sim.serialize(s)).difficulty, difficulty);
  }
});

test('new games default to casual, old saves retain hardcore and invalid modes are rejected', () => {
  const s = sim.createState(41);
  assert.equal(s.difficulty, 'casual');
  assert.equal(sim.setDifficulty(s, 'invalid').ok, false);
  assert.equal(s.difficulty, 'casual');
  const old = JSON.parse(sim.serialize(s));
  delete old.difficulty;
  assert.equal(sim.deserialize(JSON.stringify(old)).difficulty, 'hardcore');
  old.difficulty = 'invalid';
  assert.throws(() => sim.deserialize(JSON.stringify(old)));
});
