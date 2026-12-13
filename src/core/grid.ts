import type { BeatGrid } from './types';

export const BEATS_PER_BAR = 4;

export function beatToSec(g: BeatGrid, beat: number): number {
  return g.firstBeatSec + (beat * 60) / g.bpm;
}

export function secToBeat(g: BeatGrid, sec: number): number {
  return ((sec - g.firstBeatSec) * g.bpm) / 60;
}

/** Source beat index where bar `bar` (0-based) starts. */
export function barStartBeat(g: BeatGrid, bar: number): number {
  return g.downbeat + BEATS_PER_BAR * bar;
}

export function nearestBarBeat(g: BeatGrid, beat: number): number {
  const bar = Math.round((beat - g.downbeat) / BEATS_PER_BAR);
  return barStartBeat(g, bar);
}

/** Dance count (1–8) for a timeline beat; `offset` shifts where count 1 falls (offset 4 starts with "5"). */
export function countAt(beat: number, offset: number): number {
  return ((((Math.round(beat) + offset) % 8) + 8) % 8) + 1;
}

/** BPM from tap times (seconds): median interval of the last 8 taps; null with fewer than 4 taps. */
export function tapTempo(tapsSec: number[]): number | null {
  if (tapsSec.length < 4) return null;
  const t = tapsSec.slice(-8);
  const iv = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b);
  const mid = iv.length / 2;
  const med = iv.length % 2 ? iv[Math.floor(mid)] : (iv[mid - 1] + iv[mid]) / 2;
  return med > 0 ? 60 / med : null;
}
