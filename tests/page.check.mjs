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

async function showFile(on, name) {
  await on.setInputFiles('#file', fileURLToPath(new URL(`fixtures/${name}`, import.meta.url)));
  await on.waitForFunction((n) => !document.getElementById('result').hidden && document.getElementById('name').textContent === n, name, { timeout: 30000 });
  return on.innerText('#checks');
}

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
    await showFile(page, name);
    const got = await page.evaluate(() => [document.getElementById('verdict').dataset.level,
      ...['credentials', 'tags'].map((k) => document.querySelector(`[data-kind=${k}]`).dataset.status)]);
    const ok = String(got) === String(want);
    if (!ok) bad++;
    console.log(ok ? 'ok  ' : 'FAIL', name, got.join(', '), ok ? '' : `(wanted ${want.join(', ')})`);
    if (!ok || process.env.SHOW) console.log(await page.innerText('#checks'));
  }
  // The same file again, on a page whose list of known signers includes the test signer.
  assert.match(await showFile(page, 'signed-ai.mp4'), /isn’t on our list/);
  const trusting = await browser.newPage();
  await trusting.route('**/trust/anchors.pem', (route) => route.fulfill({ path: fileURLToPath(new URL('fixtures/test-root.pem', import.meta.url)) }));
  await trusting.goto('http://localhost:4179/', { waitUntil: 'domcontentloaded' });
  assert.match(await showFile(trusting, 'signed-ai.mp4'), /is on the list of known signers/);
  const noList = await browser.newPage();
  await noList.route('**/trust/anchors.pem', (route) => route.fulfill({ status: 404 }));
  await noList.goto('http://localhost:4179/', { waitUntil: 'domcontentloaded' });
  assert.match(await showFile(noList, 'signed-ai.mp4'), /was not checked/);
  console.log('ok   known signer, unknown signer, no list');
  assert.deepEqual(outside, [], 'the page must not send anything out');
} finally {
  await browser.close();
  await server.close();
}
process.exit(bad ? 1 : 0);
