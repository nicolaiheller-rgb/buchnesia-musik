import type { ChoreoBody } from './types';

type TempoBody = Pick<ChoreoBody, 'targetBpm' | 'tempoChanges'>;

/** Tempo sections of the routine: [fromBeat, bpm], first from beat 0. */
function sections(c: TempoBody): [number, number][] {
  const out: [number, number][] = [[0, c.targetBpm]];
  for (const t of [...(c.tempoChanges ?? [])].sort((a, b) => a.atBeat - b.atBeat)) {
    if (t.atBeat <= 0) out[0][1] = t.bpm;
    else if (out[out.length - 1][0] === t.atBeat) out[out.length - 1][1] = t.bpm;
    else out.push([t.atBeat, t.bpm]);
  }
  return out;
}

export function tlBeatToSec(c: TempoBody, beat: number): number {
  const s = sections(c);
  if (beat <= 0) return (beat * 60) / s[0][1];
  let sec = 0;
  for (let i = 0; i < s.length; i++) {
    const end = i + 1 < s.length ? s[i + 1][0] : Infinity;
    if (beat <= end) return sec + ((beat - s[i][0]) * 60) / s[i][1];
    sec += ((end - s[i][0]) * 60) / s[i][1];
  }
  return sec;
}

export function tlSecToBeat(c: TempoBody, sec: number): number {
  const s = sections(c);
  if (sec <= 0) return (sec * s[0][1]) / 60;
  let t = 0;
  for (let i = 0; i < s.length; i++) {
    const end = i + 1 < s.length ? s[i + 1][0] : Infinity;
    const len = ((end - s[i][0]) * 60) / s[i][1];
    if (sec <= t + len) return s[i][0] + ((sec - t) * s[i][1]) / 60;
    t += len;
  }
  return 0;
}

export function tlTempoAt(c: TempoBody, beat: number): number {
  let bpm = c.targetBpm;
  for (const [from, b] of sections(c)) if (beat >= from) bpm = b;
  return bpm;
}

/** Timeline beats where the routine tempo changes (excluding 0). */
export function tlChangeBeats(c: TempoBody): number[] {
  return sections(c).slice(1).map(x => x[0]);
}

/** The routine's tempo map as a beat grid over rendered audio (beat 0 at 0 s). */
export function tlGrid(c: TempoBody): import('./types').BeatGrid {
  const changes = tlChangeBeats(c);
  const g: import('./types').BeatGrid = { bpm: c.targetBpm, firstBeatSec: 0, downbeat: 0, countStyle: '8' };
  if (!changes.length) return g;
  const last = changes[changes.length - 1];
  g.anchors = [0, ...changes, last + 4].map(b => [b, tlBeatToSec(c, b)] as [number, number]);
  return g;
}
