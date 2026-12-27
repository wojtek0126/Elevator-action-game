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
  const createState = KOE.sim.createState;
  KOE.sim.createState = (...args) => {
    const state = createState(...args);
    state.dayEnded = true;
    state.summary = { day: 1, delivered: 0, money: 0, joy: 1234.999999999998, shp: 12, bonus: 0 };
    return state;
  };
  KOE.sim.advance = () => {};
}

function checkSummary() {
  const comparison = document.querySelector('#end-card p:nth-of-type(2)').textContent;
  if (!comparison.includes('1,235 joy − 12 SHP')) {
    throw new Error('end-of-shift comparison should show whole-number totals: ' + comparison);
  }
}

test('end-of-shift joy and SHP comparison omits decimals', {
  skip: !fs.existsSync(chrome), timeout: 30000,
}, async () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const fixture = `<script>(${installFixture})();</script>`;
  const run = `<script>try { (${checkSummary})(); document.body.dataset.uiTest='pass'; } catch (e) { document.body.dataset.uiTest='FAIL: '+e.message; }</script>`;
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'shift-summary-chrome-'));
  try {
    const { stdout } = await promisify(execFile)(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--user-data-dir=' + profile, '--virtual-time-budget=4000', '--dump-dom', `http://127.0.0.1:${server.address().port}/`], { maxBuffer: 8 * 1024 * 1024 });
    assert.equal(stdout.match(/data-ui-test="([^"]*)"/)?.[1], 'pass');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
