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

async function checkLayout() {
  const section = document.querySelector('#staff-section');
  const english = section.querySelector('p').textContent;
  KOE.locale.setLanguage('pl');
  const polish = KOE.locale.t(english);
  if (polish === english) throw new Error('Polish translation missing');

  for (const width of [320, 501, 600, 760, 761, 1280]) {
    const frame = document.createElement('iframe');
    frame.style.width = width + 'px';
    frame.style.height = '800px';
    frame.srcdoc = '<link rel="stylesheet" href="/style.css"><div class="game"><div class="layout"><aside class="sidebar">' +
      section.outerHTML + '</aside></div></div>';
    document.body.appendChild(frame);
    await new Promise((resolve) => { frame.onload = resolve; });
    const doc = frame.contentDocument;
    const panel = doc.querySelector('#staff-section');
    const description = panel.querySelector('p');
    for (const text of [english, polish, 'X'.repeat(100)]) {
      description.textContent = text;
      const bounds = panel.getBoundingClientRect();
      const range = doc.createRange();
      range.selectNodeContents(description);
      const lines = [...range.getClientRects()];
      if (!lines.length || bounds.left < 0 || bounds.right > width ||
          lines.some((line) => line.left < bounds.left + 10 || line.right > bounds.right - 10 ||
            line.top < bounds.top || line.bottom > bounds.bottom)) {
        throw new Error('Roster text outside padded panel at ' + width + 'px');
      }
    }
    const incidents = doc.importNode(document.querySelector('#incidents-section'), true);
    incidents.classList.add('collapsed');
    doc.querySelector('.sidebar').appendChild(incidents);
    const toggleDisplay = frame.contentWindow.getComputedStyle(incidents.querySelector('#toggle-incidents')).display;
    const bodyDisplay = frame.contentWindow.getComputedStyle(incidents.querySelector('#incident-content')).display;
    const mobile = frame.contentWindow.matchMedia('(max-width: 760px)').matches;
    if (mobile !== (toggleDisplay !== 'none') || mobile !== (bodyDisplay === 'none')) {
      throw new Error('Incident folding incorrect at ' + width + 'px');
    }
    frame.remove();
  }

  const crew = document.querySelector('#crew-section').cloneNode(true);
  const list = crew.querySelector('#crew-list');
  if (!list.querySelector('.crew-card')) throw new Error('Crew cards not rendered');
  list.insertAdjacentHTML('beforeend', '<div class="crew-card patrol-card">' +
    '<button class="crew-icon">🪖</button><span class="crew-copy">' +
    '<strong>SELECT WHOLE STAR PATROL</strong><small>Star Patrol captain</small>' +
    '<span class="crew-xp">MAX LEVEL · BONUS +12 · 12345/123456 XP TO BONUS</span>' +
    '<progress class="crew-progress" value="1" max="2"></progress>' +
    '<span class="crew-conditions"><button>USUŃ Z GRUPY</button><button>STOP AUTO ATTACK</button></span>' +
    '</span><span class="crew-health">HP 100/100<br>STA 100/100</span></div>');
  for (const width of [320, 375, 500, 501, 600, 760, 761, 1280]) {
    const frame = document.createElement('iframe');
    frame.style.width = width + 'px';
    frame.style.height = '800px';
    frame.srcdoc = '<link rel="stylesheet" href="/style.css"><div class="game"><div class="layout"><aside class="sidebar">' +
      crew.outerHTML + '</aside></div></div>';
    document.body.appendChild(frame);
    await new Promise((resolve) => { frame.onload = resolve; });
    const doc = frame.contentDocument;
    const panel = doc.querySelector('#crew-section').getBoundingClientRect();
    const cards = [...doc.querySelectorAll('.crew-card')];
    for (const card of cards) {
      const bounds = card.getBoundingClientRect();
      if (bounds.left < panel.left || bounds.right > panel.right || panel.left < 0 || panel.right > width) {
        throw new Error('Crew card outside panel at ' + width + 'px');
      }
      for (const child of card.querySelectorAll('.crew-icon, .crew-copy, .crew-health, .crew-conditions button')) {
        const rect = child.getBoundingClientRect();
        if (rect.left < bounds.left || rect.right > bounds.right) {
          throw new Error('Crew card content outside card at ' + width + 'px: ' + child.className);
        }
      }
      for (const text of card.querySelectorAll('.crew-copy strong, .crew-xp, .crew-conditions button')) {
        const range = doc.createRange();
        range.selectNodeContents(text);
        if ([...range.getClientRects()].some((rect) => rect.left < bounds.left || rect.right > bounds.right)) {
          throw new Error('Crew card text outside card at ' + width + 'px: ' + text.className);
        }
      }
    }
    frame.remove();
  }
}

test('staff description and crew cards stay inside their panels on mobile and desktop', {
  skip: !fs.existsSync(chrome), timeout: 30000,
}, async () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const run = `<script>(${checkLayout})().then(() => document.body.dataset.layoutTest='pass', e => document.body.dataset.layoutTest='FAIL: '+e.message);</script>`;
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'staff-layout-chrome-'));
  try {
    const { stdout } = await promisify(execFile)(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--user-data-dir=' + profile, '--virtual-time-budget=4000', '--dump-dom', `http://127.0.0.1:${server.address().port}/`], { maxBuffer: 8 * 1024 * 1024 });
    assert.equal(stdout.match(/data-layout-test="([^"]*)"/)?.[1], 'pass');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
