// Looks for evenly spaced spikes in the high part of the sound. Many AI music models build audio
// with "upsampling" layers that leave this pattern behind.
// Idea: Afchar et al., "A Fourier Explanation of AI-music Artifacts", ISMIR 2025, arXiv 2506.19108.
// This is our own simple version. It has not been measured on a large set of real songs.

export const RATE = 48000;
const SIZE = 8192;
const BLOCKS = 6;
const LOW = 5000;
const HIGH = 16000;

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    for (let k = 0; k < half; k++) {
      const wr = Math.cos((-2 * Math.PI * k) / len);
      const wi = Math.sin((-2 * Math.PI * k) / len);
      for (let i = k; i < n; i += len) {
        const j = i + half;
        const xr = re[j] * wr - im[j] * wi;
        const xi = re[j] * wi + im[j] * wr;
        re[j] = re[i] - xr; im[j] = im[i] - xi;
        re[i] += xr; im[i] += xi;
      }
    }
  }
}

const median = (list) => {
  const s = Float64Array.from(list).sort();
  return s[s.length >> 1];
};

function averageDb(samples, from, to) {
  const sum = new Float64Array(SIZE / 2);
  let frames = 0;
  const hop = Math.max(SIZE / 2, Math.floor((to - from - SIZE) / 120));
  for (let at = from; at + SIZE <= to; at += hop) {
    const re = new Float64Array(SIZE);
    const im = new Float64Array(SIZE);
    let energy = 0;
    for (let i = 0; i < SIZE; i++) {
      energy += samples[at + i] ** 2;
      re[i] = samples[at + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
    }
    if (energy / SIZE < 1e-7) continue; // silence
    fft(re, im);
    for (let k = 0; k < sum.length; k++) sum[k] += 10 * Math.log10(re[k] ** 2 + im[k] ** 2 + 1e-14);
    frames++;
  }
  return frames >= 8 ? sum.map((v) => v / frames) : null;
}

// How far each frequency stands above its neighbours.
function spikes(db) {
  const reach = 20;
  return db.map((v, k) => v - median(db.subarray(Math.max(0, k - reach), k + reach + 1)));
}

/**
 * @param {Float32Array} samples mono audio at 48 kHz
 * @returns {'pattern' | 'none' | 'short' | 'dull'} dull: not enough high sound to judge
 */
export function findPattern(samples) {
  if (samples.length < RATE * 10) return 'short';
  const step = Math.floor(samples.length / BLOCKS);
  const blocks = [];
  for (let b = 0; b < BLOCKS; b++) {
    const db = averageDb(samples, b * step, (b + 1) * step);
    if (db) blocks.push(db);
  }
  if (blocks.length < 4) return 'short';

  const bin = (hz) => Math.round((hz * SIZE) / RATE);
  const mean = blocks[0].map((_, k) => blocks.reduce((t, b) => t + b[k], 0) / blocks.length);
  // Files with the top cut off (low-quality MP3s) have nothing useful up there.
  const reference = median(mean.subarray(bin(300), bin(3000)));
  let top = bin(LOW);
  while (top < bin(HIGH) && median(mean.subarray(top, top + 20)) > reference - 70) top += 10;
  if (top < bin(10000)) return 'dull';

  // Keep only what stays put for the whole song. Notes and drums move around; this pattern doesn't.
  const each = blocks.map(spikes);
  const steady = mean.map((_, k) => Math.min(...each.map((s) => s[k])));
  const used = steady.subarray(bin(LOW), top);
  const floor = median(used);
  const spread = median(used.map((v) => Math.abs(v - floor))) + 0.05;
  const isSpike = (at) => {
    const k = Math.round(at);
    return Math.max(steady[k - 1], steady[k], steady[k + 1]) > Math.max(1, floor + 6 * spread);
  };

  // Does one regular spacing explain them?
  for (let gap = bin(300); gap <= bin(1500); gap += 0.05) {
    let teeth = 0;
    let hits = 0;
    let between = 0;
    for (let n = Math.ceil(bin(LOW) / gap); n * gap < top; n++) {
      teeth++;
      if (isSpike(n * gap)) hits++;
      if (isSpike((n + 0.5) * gap)) between++;
    }
    if (hits >= 6 && hits / teeth >= (teeth >= 10 ? 0.6 : 0.75) && between < hits) return 'pattern';
  }
  return 'none';
}

const RESULTS = {
  pattern: { status: 'hint', title: 'AI-like sound pattern', facts: [
    'The high sounds have steady, evenly spaced spikes. Many AI music tools leave these.',
    'This test is experimental. A steady synth note can fool it.'] },
  none: { status: 'clear', title: 'No AI-like sound pattern', facts: [
    'This test is experimental, and it misses some AI tools.'] },
  short: { status: 'unknown', title: 'Not enough sound to judge', facts: ['This test needs at least 10 seconds of sound.'] },
  dull: { status: 'unknown', title: 'Not enough high sound to judge', facts: ['The high part of the sound is missing or too quiet.'] },
};

const MAX_BYTES = 300 * 1024 * 1024;

export async function checkSpectrum(blob) {
  if (blob.size > MAX_BYTES) {
    return { status: 'unknown', title: 'Sound not checked', facts: ['This file is over 300 MB, which is too big for the sound test.'] };
  }
  let audio;
  try {
    audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer());
  } catch {
    return { status: 'unknown', title: 'Sound not checked', facts: ['There is no sound in this file, or your browser can’t play it.'] };
  }
  const length = Math.min(audio.length, RATE * 240);
  const mono = new Float32Array(length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < length; i++) mono[i] += data[i] / audio.numberOfChannels;
  }
  return RESULTS[findPattern(mono)];
}
