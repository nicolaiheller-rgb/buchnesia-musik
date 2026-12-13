import type { Audio } from '../types';

/** 16-bit PCM stereo WAV with TPDF dither. */
export function encodeWav16(audio: Audio): Uint8Array {
  const [l, r] = audio.channels;
  const frames = l.length;
  const out = new Uint8Array(44 + frames * 4);
  const dv = new DataView(out.buffer);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); dv.setUint32(4, 36 + frames * 4, true); str(8, 'WAVE');
  str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
  dv.setUint32(24, audio.sampleRate, true); dv.setUint32(28, audio.sampleRate * 4, true);
  dv.setUint16(32, 4, true); dv.setUint16(34, 16, true);
  str(36, 'data'); dv.setUint32(40, frames * 4, true);
  let o = 44;
  for (let i = 0; i < frames; i++) {
    dv.setInt16(o, toInt16(l[i]), true);
    dv.setInt16(o + 2, toInt16(r[i]), true);
    o += 4;
  }
  return out;
}

function toInt16(x: number): number {
  const dither = (Math.random() - Math.random()) / 32768;
  const v = Math.round((x + dither) * 32767);
  return v > 32767 ? 32767 : v < -32768 ? -32768 : v;
}

export function floatToInt16(ch: Float32Array): Int16Array {
  const out = new Int16Array(ch.length);
  for (let i = 0; i < ch.length; i++) out[i] = toInt16(ch[i]);
  return out;
}
