// Opens the built page in a real browser and checks each test file. Run with: npm run test:page
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const WANT = {
  // file: [overall, signed label, text tags]
  'signed-ai.mp3': ['found', 'found', 'clear'],
  'signed-ai.wav': ['found', 'found', 'hint'],
  'signed-ai.mp4': ['found', 'found', 'clear'],
  'signed-camera.mp4': ['clear', 'clear', 'clear'],
  'signed-then-edited.mp3': ['hint', 'hint', 'clear'],
  'note-only.mp3': ['hint', 'clear', 'hint'],
  'aigc.mp4': ['hint', 'clear', 'hint'],
  'clean.mp3': ['clear', 'clear', 'clear'],
  'clean.mp4': ['clear', 'clear', 'clear'],
  'clean.webm': ['clear', 'unknown', 'clear'],
};

const server = await preview({ preview: { port: 4179 } });
const browser = await chromium.launch();
const page = await browser.newPage();
const outside = [];
page.on('request', (r) => {
  const { hostname, protocol } = new URL(r.url());
  if (protocol.startsWith('http') && !['localhost', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(hostname)) outside.push(r.url());
});
page.on('console', (m) => ['warning', 'error'].includes(m.type()) && console.log('  page:', m.text()));
page.on('pageerror', (e) => console.log('  page error:', e.message));
let bad = 0;
try {
  await page.goto('http://localhost:4179/', { waitUntil: 'domcontentloaded' });
  for (const [name, want] of Object.entries(WANT)) {
    await page.setInputFiles('#file', fileURLToPath(new URL(`fixtures/${name}`, import.meta.url)));
    await page.waitForFunction((n) => !document.getElementById('result').hidden && document.getElementById('name').textContent === n, name, { timeout: 30000 });
    const got = await page.evaluate(() => [document.getElementById('verdict').dataset.level,
      ...['credentials', 'tags'].map((k) => document.querySelector(`[data-kind=${k}]`).dataset.status)]);
    const ok = String(got) === String(want);
    if (!ok) bad++;
    console.log(ok ? 'ok  ' : 'FAIL', name, got.join(', '), ok ? '' : `(wanted ${want.join(', ')})`);
    if (!ok || process.env.SHOW) console.log(await page.innerText('#checks'));
  }
  assert.deepEqual(outside, [], 'the page must not send anything out');
} finally {
  await browser.close();
  await server.close();
}
process.exit(bad ? 1 : 0);
