/** Seconds until the first sample louder than `thresholdDb` in any channel (0 if none). */
export function firstSoundSec(channels: Float32Array[], sampleRate: number, thresholdDb = -50): number {
  const thr = Math.pow(10, thresholdDb / 20);
  let first = Infinity;
  for (const ch of channels) {
    for (let i = 0; i < ch.length && i < first; i++) {
      if (Math.abs(ch[i]) > thr) { first = i; break; }
    }
  }
  return first === Infinity ? 0 : first / sampleRate;
}

export function measuredLength(
  channels: Float32Array[],
  sampleRate: number,
  measureFrom: 'firstSound' | 'fileStart',
): number {
  const total = (channels[0]?.length ?? 0) / sampleRate;
  return measureFrom === 'fileStart' ? total : total - firstSoundSec(channels, sampleRate);
}
