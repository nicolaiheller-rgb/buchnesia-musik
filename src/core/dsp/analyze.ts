import type { Audio, BeatGrid } from '../types';
import { fft } from './fft';
import { trackBeats, localFit } from './beats';
import { integratedLufs } from './loudness';
import { medianTempo } from '../grid';

export interface AnalysisResult { grid: BeatGrid; confidence: number; needsCheck: boolean; tempoVaries: boolean; lufs: number }

/** A tempo map is kept only if the tracked beats leave a straight grid by more than this. */
const VARY_SEC = 0.035;

const FPS = 100;
const FRAME = 1024;
const MIN_BPM = 60;
const MAX_BPM = 200;
const FOLD_MAX = 185;
const CONFIDENCE_MIN = 0.25;
const MIN_SOUND_SEC = 8;

const FALLBACK: BeatGrid = { bpm: 120, firstBeatSec: 0, downbeat: 0, countStyle: '8' };

/** Tempo, beat phase and downbeat of a piece of music. Never throws. */
export function analyze(audio: Audio): AnalysisResult {
  const sr = audio.sampleRate;
  const mono = mixMono(audio);
  const lufs = integratedLufs(audio);
  const fail = (): AnalysisResult => ({ grid: { ...FALLBACK }, confidence: 0, needsCheck: true, tempoVaries: false, lufs });
  if (mono.length < FRAME * 4) return fail();

  const { env, soundSec } = onsetEnvelope(mono, sr);
  if (soundSec < MIN_SOUND_SEC) return fail();

  const { bpm: coarse, confidence } = autocorrTempo(env);
  let best = fineSearch(env, coarse);

  // Octave correction: strong events halfway between beats mean the real tempo is double.
  for (let i = 0; i < 2; i++) {
    const P = (60 * FPS) / best.bpm;
    const mid = combScore(env, P, best.phase + P / 2);
    if ((mid >= 0.6 * best.score && best.bpm * 2 <= FOLD_MAX) || best.bpm < 70) best = fineSearch(env, best.bpm * 2);
    else break;
  }
  if (best.bpm > FOLD_MAX) best = fineSearch(env, best.bpm / 2);

  const period = 60 / best.bpm;
  // Frame i is centred at (i * hop + FRAME / 2) samples.
  let t0 = (best.phase * sr) / FPS / sr + FRAME / 2 / sr;
  const delta = refineOnset(mono, sr, t0, period);
  t0 += delta;
  const firstBeatSec = ((t0 % period) + period) % period;
  const downbeat = findDownbeat(mono, sr, firstBeatSec, period);
  const grid: BeatGrid = { bpm: round2(best.bpm), firstBeatSec, downbeat, countStyle: '8' };

  const anchors = tempoMap(env, mono, sr, (60 * FPS) / best.bpm, FRAME / 2 / sr + delta, firstBeatSec, period);
  if (anchors) {
    grid.anchors = anchors;
    grid.bpm = round2(medianTempo(grid));
  }
  return { grid, confidence, needsCheck: confidence < CONFIDENCE_MIN, tempoVaries: !!anchors, lufs };
}

/**
 * Beat-tracks the envelope; returns [gridBeat, sec] anchors (one per bar, locally smoothed)
 * when the beats leave a straight line by more than VARY_SEC, else null.
 */
function tempoMap(env: Float64Array, mono: Float32Array, sr: number, periodFrames: number, offsetSec: number, firstBeatSec: number, period: number): [number, number][] | null {
  const frames = trackBeats(env, periodFrames);
  if (frames.length < 16) return null;
  const t = frames.map(f => snapToRise(mono, sr, f / FPS + offsetSec));
  const idx = t.map((_, j) => j);
  // residuals against one straight line, smoothed over 8 beats so frame jitter does not count
  const all = localFit(idx, t, 0), slope = localFit(idx, t, 1) - all;
  const res = t.map((x, j) => x - (all + slope * j));
  let worst = 0;
  for (let j = 4; j < t.length - 4; j++) {
    const w = res.slice(j - 4, j + 4).sort((a, b) => a - b);
    worst = Math.max(worst, Math.abs((w[3] + w[4]) / 2));
  }
  if (worst <= VARY_SEC) return null;
  const k0 = Math.round((t[0] - firstBeatSec) / period);
  // one anchor per bar; bars whose beats the line between anchors misses by > 10 ms keep every beat
  const keep = new Set<number>();
  for (let j = 0; j < t.length; j += 4) keep.add(j);
  keep.add(t.length - 1);
  const ks = [...keep].sort((x, y) => x - y);
  for (let i = 0; i < ks.length - 1; i++) {
    const p = ks[i], q = ks[i + 1];
    for (let j = p + 1; j < q; j++) {
      const lin = t[p] + ((t[q] - t[p]) * (j - p)) / (q - p);
      if (Math.abs(lin - t[j]) > 0.01) { for (let m = p + 1; m < q; m++) keep.add(m); break; }
    }
  }
  const anchors = [...keep].sort((x, y) => x - y).map(j => [k0 + j, t[j]] as [number, number]);
  return anchors;
}

/** Moves a beat time onto the steepest energy rise (1 ms blocks) within ±50 ms. */
function snapToRise(mono: Float32Array, sr: number, t: number): number {
  const block = Math.round(sr / 1000);
  const e: number[] = [];
  for (let j = -50; j <= 50; j++) {
    const s = Math.round((t + j / 1000) * sr);
    let v = 0;
    if (s >= 0 && s + block <= mono.length) for (let i = 0; i < block; i++) v += mono[s + i] * mono[s + i];
    e.push(v);
  }
  let bestJ = 50, bestRise = 0;
  for (let j = 1; j < e.length; j++) {
    const rise = e[j] - e[j - 1];
    if (rise > bestRise) { bestRise = rise; bestJ = j; }
  }
  return t + (bestJ - 50) / 1000;
}

function round2(x: number) { return Math.round(x * 100) / 100; }

function mixMono(a: Audio): Float32Array {
  const [l, r] = a.channels;
  const out = new Float32Array(l.length);
  for (let i = 0; i < l.length; i++) out[i] = 0.5 * (l[i] + r[i]);
  return out;
}

/** Spectral-flux onset envelope at 100 frames/s, plus seconds of non-silent audio. */
function onsetEnvelope(mono: Float32Array, sr: number) {
  const hop = sr / FPS;
  const nFrames = Math.floor((mono.length - FRAME) / hop) + 1;
  const win = new Float64Array(FRAME);
  for (let i = 0; i < FRAME; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME);
  const re = new Float64Array(FRAME), im = new Float64Array(FRAME);
  let prev = new Float64Array(FRAME / 2);
  const flux = new Float64Array(nFrames);
  const silenceThr = Math.pow(10, -50 / 20);
  const soundSeconds = new Set<number>();
  for (let f = 0; f < nFrames; f++) {
    const s = Math.round(f * hop);
    let energy = 0;
    for (let i = 0; i < FRAME; i++) {
      const v = mono[s + i];
      energy += v * v;
      re[i] = v * win[i];
      im[i] = 0;
    }
    if (Math.sqrt(energy / FRAME) > silenceThr) soundSeconds.add(Math.floor(f / FPS));
    fft(re, im);
    const mag = new Float64Array(FRAME / 2);
    let sum = 0;
    for (let k = 0; k < FRAME / 2; k++) {
      mag[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
      const d = mag[k] - prev[k];
      if (d > 0) sum += d;
    }
    flux[f] = sum;
    prev = mag;
  }
  // Remove the local mean (0.5 s) and half-wave rectify.
  const env = new Float64Array(nFrames);
  const half = 25;
  for (let i = 0; i < nFrames; i++) {
    let m = 0, c = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(nFrames - 1, i + half); j++) { m += flux[j]; c++; }
    env[i] = Math.max(0, flux[i] - m / c);
  }
  // Seconds that contain any sound (sparse music like single clicks still counts).
  return { env, soundSec: soundSeconds.size };
}

function autocorrTempo(env: Float64Array): { bpm: number; confidence: number } {
  const n = env.length;
  let r0 = 0;
  for (let i = 0; i < n; i++) r0 += env[i] * env[i];
  if (r0 === 0) return { bpm: 120, confidence: 0 };
  const lmin = Math.floor((60 * FPS) / MAX_BPM);
  const lmax = Math.ceil((60 * FPS) / MIN_BPM);
  const r = new Float64Array(lmax + 2);
  for (let L = lmin - 1; L <= lmax + 1 && L < n; L++) {
    let s = 0;
    for (let i = 0; i + L < n; i++) s += env[i] * env[i + L];
    r[L] = (s / r0) * (n / (n - L));
  }
  let bestL = lmin, bestW = -Infinity;
  for (let L = lmin; L <= lmax && L < n; L++) {
    const bpm = (60 * FPS) / L;
    const w = Math.exp(-0.5 * Math.log2(bpm / 120) ** 2) * r[L];
    if (w > bestW && r[L] >= r[L - 1] && r[L] >= r[L + 1]) { bestW = w; bestL = L; }
  }
  const a = r[bestL - 1], b = r[bestL], c = r[bestL + 1];
  const denom = a - 2 * b + c;
  const delta = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
  return { bpm: (60 * FPS) / (bestL + delta), confidence: Math.max(0, Math.min(1, b)) };
}

function interp(env: Float64Array, x: number): number {
  const i = Math.floor(x);
  if (i < 0 || i + 1 >= env.length) return 0;
  const f = x - i;
  return env[i] * (1 - f) + env[i + 1] * f;
}

function combScore(env: Float64Array, P: number, phase: number): number {
  let s = 0, c = 0;
  for (let x = ((phase % P) + P) % P; x < env.length - 1; x += P) { s += interp(env, x); c++; }
  return c ? s / c : 0;
}

/** Best tempo within ±2 % of `bpm` and its phase (in frames), by comb filtering the envelope. */
function fineSearch(env: Float64Array, bpm: number): { bpm: number; phase: number; score: number } {
  let best = { bpm, phase: 0, score: -Infinity };
  for (let b = bpm * 0.98; b <= bpm * 1.02; b += 0.02) {
    const P = (60 * FPS) / b;
    for (let ph = 0; ph < P; ph += 1) {
      const s = combScore(env, P, ph);
      if (s > best.score) best = { bpm: b, phase: ph, score: s };
    }
  }
  const P = (60 * FPS) / best.bpm;
  for (let ph = best.phase - 1; ph <= best.phase + 1; ph += 0.1) {
    const s = combScore(env, P, ph);
    if (s > best.score) best = { ...best, phase: ph, score: s };
  }
  return best;
}

/** Correction (s) that moves predicted beats onto the steepest energy rise within ±50 ms. */
function refineOnset(mono: Float32Array, sr: number, t0: number, period: number): number {
  const block = Math.round(sr / 1000);
  const profile = new Float64Array(101);
  const first = ((t0 % period) + period) % period;
  let beats = 0;
  for (let t = first; t < mono.length / sr && beats < 400; t += period, beats++) {
    for (let j = 0; j <= 100; j++) {
      const s = Math.round((t + (j - 50) / 1000) * sr);
      if (s < 0 || s + block > mono.length) continue;
      let e = 0;
      for (let i = 0; i < block; i++) e += mono[s + i] * mono[s + i];
      profile[j] += e;
    }
  }
  let bestJ = 50, bestRise = -Infinity;
  for (let j = 1; j <= 100; j++) {
    const rise = profile[j] - profile[j - 1];
    if (rise > bestRise) { bestRise = rise; bestJ = j; }
  }
  return (bestJ - 50) / 1000;
}

/** Which of four beat phases carries the most low-frequency energy (kick / bass on the "1"). */
function findDownbeat(mono: Float32Array, sr: number, first: number, period: number): 0 | 1 | 2 | 3 {
  const a = Math.exp((-2 * Math.PI * 150) / sr);
  const low = new Float32Array(mono.length);
  let y = 0;
  for (let i = 0; i < mono.length; i++) { y = (1 - a) * mono[i] + a * y; low[i] = y; }
  const sums = [0, 0, 0, 0];
  const len = Math.round(0.06 * sr);
  for (let k = 0; first + k * period < mono.length / sr; k++) {
    const s = Math.round((first + k * period) * sr);
    let e = 0;
    for (let i = 0; i < len && s + i < low.length; i++) e += low[s + i] * low[s + i];
    sums[k % 4] += e;
  }
  let best = 0;
  for (let i = 1; i < 4; i++) if (sums[i] > sums[best] * 1.05) best = i;
  return best as 0 | 1 | 2 | 3;
}
