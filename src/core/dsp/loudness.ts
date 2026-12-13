import type { Audio } from '../types';

type Biquad = [number, number, number, number, number]; // b0 b1 b2 a1 a2 (a0 = 1)

/** K-weighting filters of ITU-R BS.1770 for any sample rate. */
function kFilters(sr: number): [Biquad, Biquad] {
  const shelf = (() => {
    const G = 3.999843853973347, Q = 0.7071752369554196, fc = 1681.974450955533;
    const A = Math.pow(10, G / 40), w0 = (2 * Math.PI * fc) / sr, alpha = Math.sin(w0) / (2 * Q), c = Math.cos(w0), sA = Math.sqrt(A);
    const a0 = (A + 1) - (A - 1) * c + 2 * sA * alpha;
    return [
      (A * ((A + 1) + (A - 1) * c + 2 * sA * alpha)) / a0,
      (-2 * A * ((A - 1) + (A + 1) * c)) / a0,
      (A * ((A + 1) + (A - 1) * c - 2 * sA * alpha)) / a0,
      (2 * ((A - 1) - (A + 1) * c)) / a0,
      ((A + 1) - (A - 1) * c - 2 * sA * alpha) / a0,
    ] as Biquad;
  })();
  const hp = (() => {
    const Q = 0.5003270373238773, fc = 38.13547087602444;
    const w0 = (2 * Math.PI * fc) / sr, alpha = Math.sin(w0) / (2 * Q), c = Math.cos(w0);
    const a0 = 1 + alpha;
    return [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, (-2 * c) / a0, (1 - alpha) / a0] as Biquad;
  })();
  return [shelf, hp];
}

function filter(x: Float32Array, [b0, b1, b2, a1, a2]: Biquad): Float64Array {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

/** Integrated loudness in LUFS (gated, 400 ms blocks, 75 % overlap). -Infinity for silence. */
export function integratedLufs(a: Audio): number {
  const sr = a.sampleRate;
  const [shelf, hp] = kFilters(sr);
  const chans = a.channels.map(ch => {
    const s = filter(ch, shelf);
    return filter(Float32Array.from(s), hp);
  });
  const block = Math.round(0.4 * sr), hop = Math.round(0.1 * sr);
  const blocks: number[] = [];
  for (let s = 0; s + block <= a.channels[0].length; s += hop) {
    let z = 0;
    for (const y of chans) {
      let m = 0;
      for (let i = s; i < s + block; i++) m += y[i] * y[i];
      z += m / block;
    }
    blocks.push(z);
  }
  const lk = (z: number) => -0.691 + 10 * Math.log10(z);
  const abs = blocks.filter(z => z > 0 && lk(z) > -70);
  if (!abs.length) return -Infinity;
  const rel = lk(abs.reduce((s, z) => s + z, 0) / abs.length) - 10;
  const gated = abs.filter(z => lk(z) > rel);
  return lk(gated.reduce((s, z) => s + z, 0) / gated.length);
}

export function gainDb(a: Audio, db: number): Audio {
  const g = Math.pow(10, db / 20);
  const channels = a.channels.map(ch => { const o = new Float32Array(ch.length); for (let i = 0; i < ch.length; i++) o[i] = ch[i] * g; return o; }) as [Float32Array, Float32Array];
  return { ...a, channels };
}

/** Look-ahead peak limiter (5 ms look-ahead, 50 ms release). Never raises the level. */
export function limitPeak(a: Audio, ceilingDb: number): Audio {
  const n = a.channels[0].length, sr = a.sampleRate;
  const ceil = Math.pow(10, ceilingDb / 20);
  const L = Math.max(1, Math.round(0.005 * sr));
  const need = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(a.channels[0][i]), Math.abs(a.channels[1][i]));
    need[i] = p > ceil ? ceil / p : 1;
  }
  // g1[j] = min(need[j..j+L]) via monotone deque
  const g1 = new Float64Array(n);
  const dq: number[] = [];
  let head = 0;
  for (let i = n - 1; i >= 0; i--) {
    while (dq.length > head && need[dq[dq.length - 1]] >= need[i]) dq.pop();
    dq.push(i);
    while (dq[head] > i + L) head++;
    g1[i] = need[dq[head]];
  }
  // moving average over the previous L samples keeps g ≤ need while ramping smoothly
  const g = new Float64Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += g1[i];
    if (i >= L) acc -= g1[i - L];
    g[i] = acc / Math.min(i + 1, L);
  }
  const rel = 1 - Math.exp(-1 / (0.05 * sr));
  const out: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
  let cur = 1;
  for (let i = 0; i < n; i++) {
    cur = g[i] < cur ? g[i] : cur + (g[i] - cur) * rel;
    out[0][i] = a.channels[0][i] * cur;
    out[1][i] = a.channels[1][i] * cur;
  }
  return { ...a, channels: out };
}
