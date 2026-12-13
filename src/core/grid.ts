import type { BeatGrid } from './types';

export const BEATS_PER_BAR = 4;

/** Index i of the anchor segment [a[i], a[i+1]] used for x (clamped to the first/last segment). */
function seg(a: [number, number][], x: number, col: 0 | 1): number {
  let i = 0;
  while (i < a.length - 2 && x >= a[i + 1][col]) i++;
  return i;
}

export function beatToSec(g: BeatGrid, beat: number): number {
  const a = g.anchors;
  if (!a || a.length < 2) return g.firstBeatSec + (beat * 60) / g.bpm;
  const i = seg(a, beat, 0);
  const [b0, s0] = a[i], [b1, s1] = a[i + 1];
  return s0 + ((beat - b0) * (s1 - s0)) / (b1 - b0);
}

export function secToBeat(g: BeatGrid, sec: number): number {
  const a = g.anchors;
  if (!a || a.length < 2) return ((sec - g.firstBeatSec) * g.bpm) / 60;
  const i = seg(a, sec, 1);
  const [b0, s0] = a[i], [b1, s1] = a[i + 1];
  return b0 + ((sec - s0) * (b1 - b0)) / (s1 - s0);
}

/** Tempo (BPM) at a source beat. */
export function tempoAt(g: BeatGrid, beat: number): number {
  const a = g.anchors;
  if (!a || a.length < 2) return g.bpm;
  const i = seg(a, beat, 0);
  return (60 * (a[i + 1][0] - a[i][0])) / (a[i + 1][1] - a[i][1]);
}

/** Runs of (nearly) equal tempo, merged within 0.5 %. */
export function tempoSections(g: BeatGrid): { fromBeat: number; bpm: number }[] {
  const a = g.anchors;
  if (!a || a.length < 2) return [{ fromBeat: 0, bpm: g.bpm }];
  const out: { fromBeat: number; bpm: number }[] = [];
  for (let i = 0; i < a.length - 1; i++) {
    const bpm = (60 * (a[i + 1][0] - a[i][0])) / (a[i + 1][1] - a[i][1]);
    const last = out[out.length - 1];
    if (last && Math.abs(bpm / last.bpm - 1) < 0.005) continue;
    out.push({ fromBeat: i === 0 ? 0 : a[i][0], bpm });
  }
  return out;
}

/** Length-weighted median tempo of a grid. */
export function medianTempo(g: BeatGrid): number {
  const a = g.anchors;
  if (!a || a.length < 2) return g.bpm;
  const segs = a.slice(1).map((x, i) => ({ w: x[0] - a[i][0], bpm: (60 * (x[0] - a[i][0])) / (x[1] - a[i][1]) }))
    .sort((p, q) => p.bpm - q.bpm);
  const half = segs.reduce((s, x) => s + x.w, 0) / 2;
  let acc = 0;
  for (const x of segs) { acc += x.w; if (acc >= half) return x.bpm; }
  return g.bpm;
}

function withAnchors(g: BeatGrid, anchors: [number, number][]): BeatGrid {
  const a = [...anchors].sort((p, q) => p[0] - q[0]).filter((x, i, arr) => i === 0 || x[0] !== arr[i - 1][0]);
  const out: BeatGrid = { ...g, anchors: a };
  out.firstBeatSec = beatToSec(out, 0);
  out.bpm = medianTempo(out);
  return out;
}

/** From `atBeat` on the source plays at `bpm`; earlier beats keep their times. */
export function addTempoChange(g: BeatGrid, atBeat: number, bpm: number): BeatGrid {
  const at = beatToSec(g, atBeat);
  const keep: [number, number][] = (g.anchors ?? []).filter(x => x[0] < atBeat);
  if (!keep.length || keep[keep.length - 1][0] > atBeat - 4) keep.push([atBeat - 4, beatToSec(g, atBeat - 4)]);
  return withAnchors(g, [...keep, [atBeat, at], [atBeat + 4, at + (4 * 60) / bpm]]);
}

/** Puts one beat at `sec`; beats a bar or more away keep their times. */
export function moveBeat(g: BeatGrid, beat: number, sec: number): BeatGrid {
  const fixed: [number, number][] = [-8, -4, 4, 8].map(d => [beat + d, beatToSec(g, beat + d)]);
  const rest = (g.anchors ?? []).filter(x => x[0] <= beat - 8 || x[0] >= beat + 8);
  return withAnchors(g, [...rest, ...fixed, [beat, sec]]);
}

/** Straight grid with the median tempo, beat 0 where it was. */
export function resetTempoMap(g: BeatGrid): BeatGrid {
  const { anchors: _drop, ...rest } = g;
  return { ...rest, bpm: medianTempo(g), firstBeatSec: beatToSec(g, 0) };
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
