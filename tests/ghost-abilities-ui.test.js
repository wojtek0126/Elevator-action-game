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
  const advance = sim.advance;
  sim.createState = () => {
    const state = createState(42);
    const sprayer = state.crew[0];
    Object.assign(sprayer, { floor: 4, x: 200, state: 'idle', item: { type: 'bugspray', uses: 1 } });
    const target = state.crew[1];
    Object.assign(target, { floor: 4, x: 220, state: 'idle', ghostRoaches: true });
    Object.assign(window.fixture, { state, sprayer, target, advance });
    return state;
  };
  sim.advance = () => {};
  const createRenderer = KOE.render.create;
  KOE.render.create = (canvas) => (window.fixture.renderer = createRenderer(canvas));
}

function exerciseUi() {
  const { state, sprayer, target, renderer, advance } = window.fixture;
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  check(document.querySelector('#crew-list').textContent.includes('Ghost roaches'), 'crew infestation not displayed');
  renderer.focusFloor(4, target.x);
  const point = renderer.worldToScreen(target.x, renderer.feetY(4) - 12);
  const rect = renderer.canvas.getBoundingClientRect();
  renderer.canvas.dispatchEvent(new PointerEvent('pointerup', {
    bubbles: true, button: 0, clientX: rect.left + point.x, clientY: rect.top + point.y,
  }));
  const option = [...document.querySelectorAll('#context-menu button')]
    .find((button) => button.textContent.includes('Clear ghost roaches on ' + target.name));
  check(option, 'spray action not available when clicking the crew head');
  option.click();
  advance(state, 0.1, { noPeople: true, noIncidents: true });
  check(!target.ghostRoaches && !sprayer.item, 'spray action did not clear the infestation');
}

test('clicking an infested crew member offers a working Bug Spray action', {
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ghost-abilities-ui-'));
  try {
    const { stdout } = await promisify(execFile)(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--user-data-dir=' + profile, '--virtual-time-budget=4000', '--dump-dom', `http://127.0.0.1:${server.address().port}/`], { maxBuffer: 8 * 1024 * 1024 });
    assert.equal(stdout.match(/data-ui-test="([^"]*)"/)?.[1], 'pass');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
