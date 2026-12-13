import { SoundTouch, SimpleFilter } from 'soundtouchjs';

type Stereo = [Float32Array, Float32Array];

/**
 * Changes tempo by `ratio` (>1 = faster) without changing pitch.
 * Output length is exactly round(input / ratio).
 */
export function stretch(ch: Stereo, ratio: number): Stereo {
  const n = ch[0].length;
  const outLen = Math.round(n / ratio);
  if (Math.abs(ratio - 1) < 1e-4) return [ch[0].slice(0, outLen), ch[1].slice(0, outLen)];
  const st = new SoundTouch();
  st.tempo = ratio;
  st.pitch = 1;
  // Pad so the processor flushes everything we need.
  const pad = 16384;
  const total = n + pad;
  const source = {
    extract(target: Float32Array, numFrames: number, position: number) {
      let i = 0;
      for (; i < numFrames && position + i < total; i++) {
        const p = position + i;
        target[2 * i] = p < n ? ch[0][p] : 0;
        target[2 * i + 1] = p < n ? ch[1][p] : 0;
      }
      return i;
    },
  };
  const filter = new SimpleFilter(source, st);
  const l = new Float32Array(outLen), r = new Float32Array(outLen);
  const chunk = 4096;
  const buf = new Float32Array(chunk * 2);
  let written = 0;
  while (written < outLen) {
    const got = filter.extract(buf, chunk);
    if (got === 0) break;
    for (let i = 0; i < got && written < outLen; i++, written++) {
      l[written] = buf[2 * i];
      r[written] = buf[2 * i + 1];
    }
  }
  return [l, r];
}
