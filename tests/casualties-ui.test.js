const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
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
    state.day = 16;
    const ghost = sim.addIncident(state, 'ghost', 4, 200, { tier: 1 });
    state.casualties = [
      { name: 'Linked', category: 'npc', floor: 4, x: 200, cause: 'Died', day: 1, minute: 0, tier: 1, ghost: 'spawned', ghostId: ghost.id },
      { name: 'Pending', category: 'npc', floor: 4, x: 200, cause: 'Died', day: 1, minute: 0, tier: 1, ghost: 'pending' },
      { name: 'Old save', category: 'npc', floor: 4, x: 200, cause: 'Died', day: 1, minute: 0, tier: 1, ghost: 'spawned' },
    ];
    Object.assign(window.fixture, { state, ghost });
    return state;
  };
  sim.advance = () => {};
  const createRenderer = KOE.render.create;
  KOE.render.create = (canvas) => {
    const renderer = createRenderer(canvas);
    const focusFloor = renderer.focusFloor;
    renderer.focusFloor = (floor, x) => {
      window.fixture.focus = { floor, x };
      return focusFloor(floor, x);
    };
    return renderer;
  };
}

function exerciseUi() {
  const { state, ghost } = window.fixture;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  let buttons = document.querySelectorAll('#casualties-list [data-focus-ghost]');
  check(buttons.length === 1, 'focus should appear only for a linked live ghost');
  Object.assign(ghost, { floor: 7, x: 240 });
  buttons[0].click();
  check(window.fixture.focus.floor === 7 && window.fixture.focus.x === 240, 'focus did not use current position');
  check(ghost.hidden, 'focusing a hidden ghost must not reveal it');
  document.querySelector('#switch-language').click();
  buttons = document.querySelectorAll('#casualties-list [data-focus-ghost]');
  check(buttons[0].textContent === 'POKAŻ DUCHA', 'focus label was not translated');
  state.incidents.splice(state.incidents.indexOf(ghost), 1);
  document.querySelector('#switch-language').click();
  check(!document.querySelector('#casualties-list [data-focus-ghost]'), 'focus remained after the ghost disappeared');
}

test('casualty focus follows linked ghost position and disappears when it is gone', {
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'casualties-ui-chrome-'));
  try {
    const { stdout } = await promisify(execFile)(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--user-data-dir=' + profile, '--virtual-time-budget=4000', '--dump-dom', `http://127.0.0.1:${server.address().port}/`], { maxBuffer: 8 * 1024 * 1024 });
    assert.equal(stdout.match(/data-ui-test="([^"]*)"/)?.[1], 'pass');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
