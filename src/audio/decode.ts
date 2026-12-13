import type { Audio } from '../core/types';

export const SAMPLE_RATE = 44100;
export const DRM_MESSAGE = 'Diese Datei ist kopiergeschützt (alter iTunes-Kauf) und kann nicht verwendet werden.';

export class DecodeError extends Error {
  constructor(msg: string) { super(msg); this.name = 'DecodeError'; }
}

/** Decodes any supported file to 44.1 kHz stereo (resampling and up-mixing as needed). */
export async function decodeToAudio(bytes: ArrayBuffer, fileName = ''): Promise<Audio> {
  if (fileName.toLowerCase().endsWith('.m4p')) throw new DecodeError(DRM_MESSAGE);
  const ctx = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  let buf: AudioBuffer;
  try {
    buf = await ctx.decodeAudioData(bytes.slice(0));
  } catch {
    throw new DecodeError('Die Datei konnte nicht gelesen werden. Ist sie beschädigt oder geschützt?');
  }
  const l = buf.getChannelData(0).slice();
  const r = buf.numberOfChannels > 1 ? buf.getChannelData(1).slice() : l.slice();
  return { sampleRate: SAMPLE_RATE, channels: [l, r], durationSec: buf.duration };
}

export function toAudioBuffer(ctx: BaseAudioContext, a: Audio): AudioBuffer {
  const b = ctx.createBuffer(2, a.channels[0].length, a.sampleRate);
  b.copyToChannel(a.channels[0] as Float32Array<ArrayBuffer>, 0);
  b.copyToChannel(a.channels[1] as Float32Array<ArrayBuffer>, 1);
  return b;
}
