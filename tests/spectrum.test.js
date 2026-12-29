import test from 'node:test';
import assert from 'node:assert/strict';
import { findPattern, RATE } from '../src/spectrum.js';

// Repeatable random numbers, so a failure can be repeated.
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Stand-in for played music: changing chords with overtones, plus drum-like noise bursts.
function playedMusic(seed, seconds = 20) {
  const r = random(seed);
  const out = new Float32Array(seconds * RATE);
  const beat = Math.floor(RATE * (0.35 + r() * 0.3));
  for (let at = 0; at < out.length; at += beat) {
    for (let n = 0; n < 3; n++) {
      const f = 110 * 2 ** (Math.floor(r() * 30) / 12);
      for (let h = 1; h * f < 18000; h++) {
        // A spinning point gives the same wave as Math.sin, much faster.
        const turn = (2 * Math.PI * f * h) / RATE;
        const fade = Math.exp(-3 / beat);
        const c = Math.cos(turn) * fade;
        const s = Math.sin(turn) * fade;
        const phase = r() * 7;
        let x = (0.1 / h) * Math.cos(phase);
        let y = (0.1 / h) * Math.sin(phase);
        for (let i = 0; i < beat && at + i < out.length; i++) {
          out[at + i] += y;
          const next = x * c - y * s;
          y = x * s + y * c;
          x = next;
        }
      }
    }
    for (let i = 0; i < beat && at + i < out.length; i++) out[at + i] += (r() - 0.5) * 0.1 * Math.exp((-12 * i) / beat);
  }
  return out;
}

// Stand-in for an AI decoder: random features pushed through transposed convolutions, with a bias
// and a ReLU at each layer. This is the mechanism the paper describes.
function decoded(seed, strides, seconds = 20) {
  const r = random(seed);
  let x = Float32Array.from({ length: Math.ceil((seconds * RATE) / strides.reduce((a, b) => a * b)) }, () => r());
  for (const s of strides) {
    const kernel = Float32Array.from({ length: s * 2 }, () => r() - 0.3);
    const y = new Float32Array(x.length * s);
    for (let i = 0; i < x.length; i++) {
      for (let k = 0; k < kernel.length && i * s + k < y.length; k++) y[i * s + k] += Math.max(0, x[i]) * kernel[k];
    }
    let peak = 0;
    for (const v of y) peak = Math.max(peak, Math.abs(v));
    for (let i = 0; i < y.length; i++) y[i] = y[i] / peak + (r() - 0.5) * 0.3;
    x = y;
  }
  return x;
}

// The limits in spectrum.js were set with seeds 1 to 34. These use other seeds.
test('finds most patterns that upsampling layers leave', () => {
  let found = 0;
  let total = 0;
  for (const strides of [[8, 8, 8], [8, 8, 4, 2], [5, 4, 4, 4]]) {
    for (let seed = 101; seed <= 110; seed++, total++) found += findPattern(decoded(seed, strides)) === 'pattern';
  }
  console.log(`found ${found} of ${total}`);
  assert.ok(found / total >= 0.7, `found ${found} of ${total}`);
});

test('does not flag changing chords and drums', () => {
  for (let seed = 101; seed <= 108; seed++) assert.equal(findPattern(playedMusic(seed)), 'none', `seed ${seed}`);
});

test('does not flag plain noise', () => {
  const r = random(9);
  assert.equal(findPattern(Float32Array.from({ length: RATE * 30 }, () => r() - 0.5)), 'none');
});

test('says so when it cannot judge', () => {
  const r = random(5);
  assert.equal(findPattern(new Float32Array(RATE * 3)), 'short');
  assert.equal(findPattern(new Float32Array(RATE * 30)), 'short');
  const muffled = new Float32Array(RATE * 30);
  const poles = new Float64Array(8);
  for (let i = 0; i < muffled.length; i++) {
    let v = r() - 0.5;
    for (let p = 0; p < 8; p++) v = poles[p] += 0.1 * (v - poles[p]);
    muffled[i] = v * 5;
  }
  assert.equal(findPattern(muffled), 'dull');
});
