// Listens for tiny, steady bumps in the high part of the sound that AI music tools leave behind.
// Idea: Afchar et al., "A Fourier Explanation of AI-music Artifacts", ISMIR 2025, arXiv 2506.19108.
// The weights in sound-model.js were learned from real songs. See README for how well it does.
import model from './sound-model.js';

export const RATE = 48000;
const SIZE = 8192;
const REACH = 20;
const SECONDS = 120;
const bin = (hz) => Math.round((hz * SIZE) / RATE);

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

const median = (list) => Float64Array.from(list).sort()[list.length >> 1];

/** The average loudness of each pitch, in decibels. Null if there is too little sound. */
export function averageSpectrum(samples) {
  const sum = new Float64Array(SIZE / 2);
  let frames = 0;
  for (let at = 0; at + SIZE <= Math.min(samples.length, SECONDS * RATE); at += SIZE) {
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
  return frames >= 50 ? sum.map((v) => v / frames) : null; // 50 frames is about 9 seconds
}

/** @returns {'pattern' | 'none' | 'short' | 'dull'} dull: the high sounds are missing */
export function judge(db) {
  if (!db) return 'short';
  // Low-quality files have the high sounds cut off, so there is nothing to listen to.
  if (median(db.subarray(bin(9000), bin(10000))) < median(db.subarray(bin(300), bin(3000))) - 70) return 'dull';
  let score = model.start;
  model.weights.forEach((weight, i) => {
    const k = model.low + i;
    const bump = db[k] - median(db.subarray(k - REACH, k + REACH + 1));
    score += weight * Math.min(5, Math.max(0, bump));
  });
  return score > model.limit ? 'pattern' : 'none';
}

const RESULTS = {
  pattern: { status: 'hint', title: 'Sounds like AI music', facts: [
    'The high sounds have tiny bumps like the ones Suno and Udio songs have.',
    'This test is sometimes wrong, so it’s a hint and not proof.'] },
  none: { status: 'clear', title: 'Doesn’t sound like Suno or Udio', facts: [
    'This test learned from Suno and Udio songs. It may miss other AI tools.'] },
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
  const mono = new Float32Array(Math.min(audio.length, RATE * SECONDS));
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += data[i] / audio.numberOfChannels;
  }
  return RESULTS[judge(averageSpectrum(mono))];
}
