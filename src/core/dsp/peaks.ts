/** Waveform overview: interleaved [min, max] per bucket. */
export function computePeaks(ch: Float32Array, buckets: number): Float32Array {
  const out = new Float32Array(buckets * 2);
  const size = ch.length / buckets;
  for (let b = 0; b < buckets; b++) {
    const s = Math.floor(b * size);
    const e = Math.max(s + 1, Math.floor((b + 1) * size));
    let mn = 0, mx = 0;
    for (let i = s; i < e && i < ch.length; i++) {
      const v = ch[i];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    out[b * 2] = mn;
    out[b * 2 + 1] = mx;
  }
  return out;
}
