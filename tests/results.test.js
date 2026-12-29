import test from 'node:test';
import assert from 'node:assert/strict';
import { openAsBlob } from 'node:fs';
import { checkTags, findAiTags } from '../src/tags.js';
import { verdict } from '../src/verdict.js';

const tagsOf = async (name) => (await checkTags(await openAsBlob(new URL(`fixtures/${name}`, import.meta.url)))).status;

test('reads AI tags from real files', async () => {
  assert.equal(await tagsOf('note-only.mp3'), 'hint');
  assert.equal(await tagsOf('note-only.wav'), 'hint');
  assert.equal(await tagsOf('aigc.mp4'), 'hint');
});

test('leaves ordinary files alone, even a song named "Suno Sunrise"', async () => {
  for (const name of ['clean.mp3', 'clean.mp4', 'clean.webm']) assert.equal(await tagsOf(name), 'clear', name);
});

test('a file it cannot open is not called clean', async () => {
  assert.equal((await checkTags(new Blob(['hello']))).status, 'unknown');
});

test('finds the XMP source tag', async () => {
  const xmp = '<x:xmpmeta><a DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"/></x:xmpmeta>';
  assert.equal((await checkTags(new Blob([xmp]))).status, 'hint');
});

test('only counts tags that really say AI', () => {
  const hit = (id, value) => findAiTags([{ id, value }]).length;
  assert.equal(hit('TXXX:comment', 'Made with Suno'), 1);
  assert.equal(hit('COMM', { text: 'created by Udio' }), 1);
  assert.equal(hit('©too', 'Kling 3.0'), 1);
  assert.equal(hit('AIGC', '{"Label":"2"}'), 1);
  assert.equal(hit('TIT2', 'Made with Suno'), 0);
  assert.equal(hit('TPE1', 'Runway'), 0);
  assert.equal(hit('COMM', 'recorded on a runway in June'), 0);
  assert.equal(hit('COMM', 'this is not AI-generated'), 0);
  assert.equal(hit('TSSE', 'Lavf60'), 0);
});

test('hints never add up to proof', () => {
  const hint = { status: 'hint' };
  const clear = { status: 'clear' };
  assert.equal(verdict({ credentials: hint, tags: hint, spectrum: hint }).level, 'hint');
  assert.equal(verdict({ credentials: { status: 'found' }, tags: clear, spectrum: clear }).level, 'found');
  assert.match(verdict({ credentials: clear, tags: clear, spectrum: clear }).text, /doesn’t prove/);
});
