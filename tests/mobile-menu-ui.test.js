const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const root = path.resolve(__dirname, '..');
const chrome = process.env.CHROME_BIN || '/usr/bin/google-chrome';

function exerciseMenu() {
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const menu = document.querySelector('#context-menu');
  const pin = document.querySelector('#pin-meters');
  const hire = document.querySelector('#hire');
  const canvas = document.querySelector('#world');
  pin.click();
  check(pin.getAttribute('aria-pressed') === 'true', 'meters not pinned');
  hire.click();
  const backdrop = document.querySelector('.context-menu-backdrop');
  backdrop.setPointerCapture = () => {};
  check(!menu.hidden, 'hire menu did not open');
  const rect = pin.getBoundingClientRect();
  const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  check(hit === backdrop, 'backdrop does not cover pinned controls');
  const originalPin = pin.getAttribute('aria-pressed');
  let canvasUps = 0;
  canvas.addEventListener('pointerup', () => canvasUps++);
  for (const type of ['pointerdown', 'pointerup']) {
    hit.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', button: 0 }));
    check(!menu.hidden, 'menu closed before the pointer gesture finished');
  }
  hit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  check(menu.hidden && pin.getAttribute('aria-pressed') === originalPin && canvasUps === 0,
    'outside tap activated another control');
  check(getComputedStyle(backdrop).display === 'none', 'closed menu left an active backdrop');
  pin.click();
  check(pin.getAttribute('aria-pressed') === 'false', 'next tap did not reach underlying control');

  canvas.scrollIntoView();
  hire.click();
  const canvasRect = canvas.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  let canvasPoint;
  for (let y = Math.max(0, canvasRect.top) + 10; y < Math.min(innerHeight, canvasRect.bottom) && !canvasPoint; y += 20) {
    for (let x = Math.max(0, canvasRect.left) + 10; x < Math.min(innerWidth, canvasRect.right); x += 20) {
      if ((x < menuRect.left || x > menuRect.right || y < menuRect.top || y > menuRect.bottom) &&
          document.elementFromPoint(x, y) === backdrop) {
        canvasPoint = { x, y };
        break;
      }
    }
  }
  check(canvasPoint, 'backdrop does not cover the tower');
  for (const type of ['pointerdown', 'pointerup']) {
    document.elementFromPoint(canvasPoint.x, canvasPoint.y).dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 9, pointerType: 'touch', button: 0,
      clientX: canvasPoint.x, clientY: canvasPoint.y,
    }));
  }
  backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  check(menu.hidden && canvasUps === 0, 'outside tap also reached the tower');

  hire.click();
  const option = menu.querySelector('button:not(:disabled)');
  check(option && document.elementFromPoint(
    option.getBoundingClientRect().left + 5, option.getBoundingClientRect().top + 5
  ) === option, 'menu options are not above the backdrop');
  option.click();
  check(menu.hidden && getComputedStyle(backdrop).display === 'none', 'choosing an option did not close the menu');

  hire.click();
  backdrop.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 8, pointerType: 'touch' }));
  check(menu.hidden && getComputedStyle(backdrop).display === 'none', 'cancelled gesture left the backdrop active');
}

test('mobile outside taps dismiss actions without activating underlying controls', {
  skip: !fs.existsSync(chrome), timeout: 30000,
}, async () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const run = `<script>try { (${exerciseMenu})(); document.body.dataset.menuTest='pass'; } catch (e) { document.body.dataset.menuTest='FAIL: '+e.message; }</script>`;
  const page = html.replace('</body>', run + '</body>');
  const server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://localhost').pathname;
    if (name === '/') { res.setHeader('content-type', 'text/html'); res.end(page); return; }
    const file = path.join(root, name);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.setHeader('content-type', name.endsWith('.js') ? 'text/javascript' : 'text/css');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mobile-menu-chrome-'));
  try {
    const { stdout } = await promisify(execFile)(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--window-size=390,844', '--user-data-dir=' + profile, '--virtual-time-budget=4000', '--dump-dom',
      `http://127.0.0.1:${server.address().port}/`], { maxBuffer: 8 * 1024 * 1024 });
    assert.equal(stdout.match(/data-menu-test="([^"]*)"/)?.[1], 'pass');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
