const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/config.js');
require('../js/sim.js');

const { sim, config } = globalThis.KOE;

function finishShift(state) {
  state.minutes = config.TUNING.shiftMinutes - 0.01;
  sim.advance(state, 0.05, { noPeople: true, noIncidents: true });
}

test('completed shift pays exactly half the difference and only once', () => {
  const state = sim.createState(1);
  state.stats.joyDay = 101;
  state.stats.shpDay = 20;
  state.stats.moneyDay = 10;
  finishShift(state);
  assert.equal(state.summary.bonus, 40.5);
  assert.equal(state.money, config.TUNING.startMoney + 40.5);
  assert.equal(state.stats.moneyDay, 50.5);
  assert.equal(state.summary.money, 50.5);
  sim.advance(state, 1, { noPeople: true, noIncidents: true });
  assert.equal(state.money, config.TUNING.startMoney + 40.5);
  sim.nextDay(state);
  assert.equal(state.stats.moneyDay, 0);
  assert.equal(state.money, config.TUNING.startMoney + 40.5);
});

test('bonus cannot become a penalty when SHP exceeds joy', () => {
  const state = sim.createState(1);
  state.stats.joyDay = 10;
  state.stats.shpDay = 30;
  finishShift(state);
  assert.equal(state.summary.bonus, 0);
  assert.equal(state.money, config.TUNING.startMoney);
});

test('final shift also awards and records the bonus', () => {
  const state = sim.createState(1);
  state.day = config.TUNING.lastDay;
  state.stats.joyDay = 200;
  state.stats.shpDay = 40;
  finishShift(state);
  assert.equal(state.won, true);
  assert.equal(state.summary.bonus, 80);
  assert.equal(state.money, config.TUNING.startMoney + 80 + 1000);
});

test('bonus caps change at shifts 4 and 10 and cap cash, not joy', () => {
  for (const [day, cap] of [[1, 3000], [3, 3000], [4, 5000], [9, 5000], [10, 10000], [36, 10000]]) {
    const state = sim.createState(day);
    state.day = day;
    state.stats.joyDay = 25000;
    state.stats.shpDay = 100;
    finishShift(state);
    assert.equal(state.summary.bonus, cap);
    assert.equal(state.summary.joy, 25000);
    const reward = day % 3 ? 0 : day === config.TUNING.lastDay ? 1000 : 200;
    assert.equal(state.money, config.TUNING.startMoney + cap + reward);
  }
});

test('exactly one shift of elapsed time completes the campaign on the final shift', () => {
  const state = sim.createState(1);
  state.day = config.TUNING.lastDay;
  sim.advance(state, config.TUNING.shiftMinutes / config.TUNING.gameMinutesPerSecond, { noPeople: true, noIncidents: true });
  assert.equal(state.won, true);
  assert.equal(state.minutes, config.TUNING.shiftMinutes);
  assert.equal(sim.deserialize(sim.serialize(state)).won, true);
});

test('game over does not award a completion bonus', () => {
  const state = sim.createState(1);
  state.stats.joyDay = 100;
  const elevator = state.elevators[0];
  sim.startFall(state, elevator);
  Object.assign(elevator, { pos: config.MIN_FLOOR - 1.99, fallV: 10 });
  finishShift(state);
  assert.ok(state.over);
  assert.equal(state.summary, null);
  assert.equal(state.money, config.TUNING.startMoney);
});

test('explicit Endless Night continuation preserves a won save and freezes only the shift clock', () => {
  let state = sim.createState(1);
  state.day = config.TUNING.lastDay;
  state.stats.joyDay = 200;
  finishShift(state);
  const completed = sim.serialize(state);
  const money = state.money;
  assert.equal(sim.continueToEndlessNight(state).ok, true);
  assert.equal(state.day, config.TUNING.lastDay + 1);
  assert.equal(state.money, money);
  assert.equal(sim.deserialize(completed).won, true);
  assert.equal(sim.continueToEndlessNight(state).ok, false);
  state = sim.deserialize(sim.serialize(state));
  state.minutes = 1140 - 0.1;
  state.valeAbilityCooldowns.hide = 10;
  sim.advance(state, 0.05, { noPeople: true, noIncidents: true });
  assert.equal(state.minutes, 1140);
  assert.equal(state.endlessNight.phase, 'night');
  state = sim.deserialize(sim.serialize(state));
  sim.advance(state, 1, { noPeople: true, noIncidents: true });
  assert.equal(state.minutes, 1140);
  assert.ok(state.valeAbilityCooldowns.hide < 9);
  assert.equal(state.won, false);
  assert.equal(sim.deserialize(sim.serialize(state)).endlessNight.phase, 'night');
});

test('Endless Night save rejects malformed phase, timer and day combinations', () => {
  const state = sim.createState(1);
  state.day = config.TUNING.lastDay;
  finishShift(state);
  sim.continueToEndlessNight(state);
  const save = sim.serialize(state);
  for (const corrupt of [
    (s) => { delete s.endlessNight; },
    (s) => { s.endlessNight.phase = 'night'; },
    (s) => { s.endlessNight.ghosts.remaining = -1; },
    (s) => { s.endlessNight.ghosts.cursor = 1.5; },
  ]) {
    const invalid = JSON.parse(save);
    corrupt(invalid);
    assert.throws(() => sim.deserialize(JSON.stringify(invalid)));
  }
});
