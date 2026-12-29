import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { averageSpectrum, judge, RATE } from '../src/spectrum.js';

// Average pitch loudness of real songs that were kept out of training. No song can be rebuilt from these.
const songs = JSON.parse(readFileSync(new URL('fixtures/spectra.json', import.meta.url)));

test('tells Suno and Udio songs from human songs', () => {
  for (const { made, db } of songs) assert.equal(judge(Float64Array.from(db)), made === 'ai' ? 'pattern' : 'none');
});

test('finds a tone at the right pitch', () => {
  const hz = (300 * RATE) / 8192;
  const db = averageSpectrum(Float32Array.from({ length: RATE * 12 }, (_, i) => Math.sin((2 * Math.PI * hz * i) / RATE)));
  assert.equal(db.indexOf(Math.max(...db)), 300);
});

test('does not flag plain noise', () => {
  let seed = 9;
  const noise = Float32Array.from({ length: RATE * 20 }, () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  assert.equal(judge(averageSpectrum(noise)), 'none');
});

test('says so when it cannot judge', () => {
  assert.equal(judge(averageSpectrum(new Float32Array(RATE * 3).fill(0.1))), 'short');
  assert.equal(judge(averageSpectrum(new Float32Array(RATE * 30))), 'short'); // silence
  const muffled = Float64Array.from({ length: 4096 }, (_, k) => (k < 1300 ? 20 : -90));
  assert.equal(judge(muffled), 'dull');
});
