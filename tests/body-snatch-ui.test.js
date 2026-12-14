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
  sim.createState = () => {
    const state = createState(42);
    state.upgrades.bodySnatch = true;
    const carrier = state.crew[0];
    Object.assign(carrier, { floor: 4, x: 100, state: 'idle' });
    const target = sim.spawnPerson(state, 4, 8, 'regular');
    Object.assign(target, { x: 200, state: 'knockedOut', knockoutT: 20, knockoutState: 'walkIn', knockoutCause: 'patrol' });
    Object.assign(window.fixture, { state, carrier, target });
    return state;
  };
  sim.advance = () => {};
  const createRenderer = KOE.render.create;
  KOE.render.create = (canvas) => (window.fixture.renderer = createRenderer(canvas));
}

function exerciseUi() {
  const { state, carrier, target, renderer } = window.fixture;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  function clickFloor(x) {
    renderer.focusFloor(4, x);
    const point = renderer.worldToScreen(x, renderer.feetY(4) - 4);
    const rect = renderer.canvas.getBoundingClientRect();
    renderer.canvas.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, button: 0, clientX: rect.left + point.x, clientY: rect.top + point.y,
    }));
  }
  function chooseCarrier() {
    clickFloor(target.x);
    const button = [...document.querySelectorAll('#context-menu button')]
      .find((item) => item.textContent.includes(carrier.name + ' · Body Snatch'));
    check(button && !button.disabled, 'body snatch option unavailable');
    button.click();
  }
  chooseCarrier();
  document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
  check(state.bodySnatches.length === 0, 'cancellation created an order');
  chooseCarrier();
  clickFloor(275);
  check(state.bodySnatches.length === 1 && state.bodySnatches[0].target === target.id, 'drag order missing');
  check(state.bodySnatches[0].carrier === carrier.id && state.bodySnatches[0].floor === 4 &&
    Math.abs(state.bodySnatches[0].x - 275) < 1, 'wrong carrier or destination');
}

test('Body Snatch selects a carrier and destination and can be cancelled', {
  skip: !fs.existsSync(chrome), timeout: 30000,
}, async () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const fixture = `<script>window.fixture={};(${installFixture})();</script>`;
  const run = `<script>try { (${exerciseUi})(); document.body.dataset.uiTest='pass'; } catch (e) { document.body.dataset.uiTest='FAIL: '+e.message; }</script>`;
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
  const profile = path.join(root, '.body-snatch-ui-chrome-' + process.pid);
  try {
    const { stdout } = await promisify(execFile)(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--user-data-dir=' + profile, '--virtual-time-budget=4000', '--dump-dom', `http://127.0.0.1:${server.address().port}/`], { maxBuffer: 8 * 1024 * 1024 });
    assert.equal(stdout.match(/data-ui-test="([^"]*)"/)?.[1], 'pass');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
