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
  assert.equal(s.money, 0);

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
    { base: config.UPGRADES.muzak.price, buy: (s) => sim.buyUpgrade(s, 'muzak') },
    { base: config.MODELS.steady.price, buy: (s) => sim.buyModel(s, 'steady', 0) },
    { base: config.ITEMS.coffee.price, buy: (s) => {
      Object.assign(s.crew[0], { floor: 0, x: config.DISPENSER_X });
      return sim.buyItem(s, s.crew[0].id, 0, 'coffee');
    } },
    { base: config.SERVICES.police.price, buy: (s) => {
      sim.addIncident(s, 'robber', 5, 100);
      return sim.callService(s, 'police');
    } },
  ];
  for (const action of actions) {
    const s = sim.createState(4);
    s.day = 10;
    const cost = sim.price(s, action.base);
    s.money = cost - 0.01;
    assert.equal(action.buy(s).ok, false);
    s.money = cost;
    assert.equal(action.buy(s).ok, true);
    assert.ok(Math.abs(s.money) < 1e-8);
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

test('a modest 36-shift budget sustains operating costs and buys fleet and building upgrades', () => {
  const s = sim.createState(1);
  const upgrades = Object.keys(config.UPGRADES);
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
    const upgrade = upgrades.find((key) => !s.upgrades[key] &&
      (!config.UPGRADES[key].unlock || s.day >= config.UPGRADES[key].unlock) &&
      s.money >= sim.price(s, config.UPGRADES[key].price));
    if (upgrade) assert.equal(sim.buyUpgrade(s, upgrade).ok, true);
    else {
      const cab = s.elevators.find((e) => !e.service && e.model === 'rattlebox');
      if (cab && s.money >= sim.price(s, config.MODELS.steady.price)) assert.equal(sim.buyModel(s, 'steady', cab.idx).ok, true);
    }
    if (day < config.TUNING.lastDay) sim.nextDay(s);
  }
  assert.ok(upgrades.every((key) => s.upgrades[key]));
  assert.ok(s.elevators.filter((e) => !e.service).every((e) => e.model === 'steady'));
  assert.equal(s.won, true);
});
