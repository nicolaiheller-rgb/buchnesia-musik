import type { Audio } from '../../src/core/types';

export interface ClickOpts { bpm: number; seconds: number; offsetSec?: number; accentEvery?: number; sampleRate?: number; freq?: number }

/** Decaying 1 kHz clicks on every beat; accented beats add a 60 Hz burst at double amplitude. */
export function clickTrack({ bpm, seconds, offsetSec = 0, accentEvery = 0, sampleRate = 44100, freq = 1000 }: ClickOpts): Audio {
  const n = Math.round(seconds * sampleRate);
  const ch = new Float32Array(n);
  const period = 60 / bpm;
  const len = Math.round(0.03 * sampleRate);
  for (let k = 0; ; k++) {
    const t = offsetSec + k * period;
    const start = Math.round(t * sampleRate);
    if (start >= n) break;
    const accent = accentEvery > 0 && k % accentEvery === 0;
    for (let i = 0; i < len && start + i < n; i++) {
      const env = Math.exp(-i / (0.004 * sampleRate));
      let v = 0.4 * env * Math.sin((2 * Math.PI * freq * i) / sampleRate);
      if (accent) v += 0.8 * Math.exp(-i / (0.02 * sampleRate)) * Math.sin((2 * Math.PI * 60 * i) / sampleRate);
      ch[start + i] += v;
    }
  }
  return { sampleRate, channels: [ch, ch.slice()], durationSec: n / sampleRate };
}

export function noise(seconds: number, sampleRate = 44100, seed = 1): Audio {
  const n = Math.round(seconds * sampleRate);
  const ch = new Float32Array(n);
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    ch[i] = (s / 4294967296 - 0.5) * 0.5;
  }
  return { sampleRate, channels: [ch, ch.slice()], durationSec: n / sampleRate };
}

export function sine(seconds: number, freq: number, phase = 0, sampleRate = 44100, amp = 0.5): Audio {
  const n = Math.round(seconds * sampleRate);
  const ch = new Float32Array(n);
  for (let i = 0; i < n; i++) ch[i] = amp * Math.sin(phase + (2 * Math.PI * freq * i) / sampleRate);
  return { sampleRate, channels: [ch, ch.slice()], durationSec: n / sampleRate };
}

/** Times (s) where a click starts: first sample above threshold after at least `gapSec` of quiet. */
export function onsets(ch: Float32Array, sampleRate: number, thr = 0.05, gapSec = 0.1): number[] {
  const out: number[] = [];
  let lastAbove = -Infinity;
  for (let i = 0; i < ch.length; i++) {
    if (Math.abs(ch[i]) > thr) {
      if (i - lastAbove > gapSec * sampleRate) out.push(i / sampleRate);
      lastAbove = i;
    }
  }
  return out;
}

/** A drum pattern: kick on 1 and 3, snare on 2 and 4, hi-hat eighths, plus background noise. */
export function drumLoop(bpm: number, seconds: number, offsetSec = 0, sampleRate = 44100): Audio {
  const n = Math.round(seconds * sampleRate);
  const ch = new Float32Array(n);
  const beat = 60 / bpm;
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
  const hit = (t: number, kind: 'kick' | 'snare' | 'hat') => {
    const s0 = Math.round(t * sampleRate);
    const len = Math.round((kind === 'kick' ? 0.15 : kind === 'snare' ? 0.1 : 0.03) * sampleRate);
    for (let i = 0; i < len && s0 + i < n; i++) {
      if (s0 + i < 0) continue;
      const tt = i / sampleRate;
      let v = 0;
      if (kind === 'kick') v = 0.8 * Math.exp(-tt / 0.04) * Math.sin(2 * Math.PI * (55 + 60 * Math.exp(-tt / 0.01)) * tt);
      if (kind === 'snare') v = 0.4 * Math.exp(-tt / 0.03) * rnd() * 2;
      if (kind === 'hat') v = 0.12 * Math.exp(-tt / 0.008) * rnd() * 2;
      ch[s0 + i] += v;
    }
  };
  for (let k = 0; offsetSec + k * beat < seconds; k++) {
    const t = offsetSec + k * beat;
    hit(t, k % 2 === 0 ? 'kick' : 'snare');
    hit(t, 'hat');
    hit(t + beat / 2, 'hat');
  }
  for (let i = 0; i < n; i++) ch[i] += 0.03 * rnd();
  return { sampleRate, channels: [ch, ch.slice()], durationSec: n / sampleRate };
}

/** Clicks at the given times (seconds), same click sound as clickTrack (accent every 4th). */
export function clicksAt(times: number[], seconds: number, sampleRate = 44100): Audio {
  const n = Math.round(seconds * sampleRate);
  const ch = new Float32Array(n);
  const len = Math.round(0.03 * sampleRate);
  times.forEach((t, k) => {
    const start = Math.round(t * sampleRate);
    for (let i = 0; i < len && start + i < n; i++) {
      let v = 0.4 * Math.exp(-i / (0.004 * sampleRate)) * Math.sin((2 * Math.PI * 1000 * i) / sampleRate);
      if (k % 4 === 0) v += 0.8 * Math.exp(-i / (0.02 * sampleRate)) * Math.sin((2 * Math.PI * 60 * i) / sampleRate);
      ch[start + i] += v;
    }
  });
  return { sampleRate, channels: [ch, ch.slice()], durationSec: n / sampleRate };
}

/** Beat times for a tempo that jumps from bpmA to bpmB at `atSec`. */
export function jumpTimes(bpmA: number, bpmB: number, atSec: number, seconds: number, offsetSec = 0.25): number[] {
  const out: number[] = [];
  for (let t = offsetSec; t < seconds - 0.05; ) { out.push(t); t += 60 / (t < atSec ? bpmA : bpmB); }
  return out;
}
