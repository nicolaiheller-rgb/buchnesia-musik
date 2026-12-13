import type { BeatGrid, ChoreoBody, SourceRef } from './types';

export interface SrcInfo { grid: BeatGrid; durationSec: number; missing: boolean }
export type SrcLookup = (r: SourceRef) => SrcInfo | undefined;

export interface ClipLayout {
  id: string;
  startSec: number;
  lengthSec: number;
  startBeat: number;
  lengthBeats: number;
  /** Time-stretch factor (target / source tempo); 1 when the clip keeps its tempo. */
  ratio: number;
  warnStretch: boolean;
  missing: boolean;
}

export interface Layout { clips: ClipLayout[]; totalSec: number; totalBeats: number; targetBpm: number }

export const STRETCH_MIN = 0.92;
export const STRETCH_MAX = 1.08;

export function layout(c: ChoreoBody, src: SrcLookup): Layout {
  let sec = 0, beat = 0;
  const clips: ClipLayout[] = c.clips.map(k => {
    const info = src(k.source);
    const missing = !info || info.missing;
    const srcBpm = info?.grid.bpm ?? c.targetBpm;
    const keep = k.keepTempo && !missing;
    const ratio = keep ? 1 : c.targetBpm / srcBpm;
    const lengthBeats = k.endBeat - k.startBeat;
    const lengthSec = (lengthBeats * 60) / (keep ? srcBpm : c.targetBpm);
    const out: ClipLayout = {
      id: k.id, startSec: sec, lengthSec, startBeat: beat, lengthBeats, ratio,
      warnStretch: !missing && (ratio < STRETCH_MIN || ratio > STRETCH_MAX), missing,
    };
    sec += lengthSec;
    beat += lengthBeats;
    return out;
  });
  return { clips, totalSec: sec, totalBeats: beat, targetBpm: c.targetBpm };
}

export function timelineBeatToSec(l: Layout, beat: number): number {
  for (const k of l.clips) {
    if (beat >= k.startBeat && beat < k.startBeat + k.lengthBeats) {
      return k.startSec + ((beat - k.startBeat) * k.lengthSec) / k.lengthBeats;
    }
  }
  if (beat < 0) return (beat * 60) / l.targetBpm;
  return l.totalSec + ((beat - l.totalBeats) * 60) / l.targetBpm;
}

export function secToTimelineBeat(l: Layout, sec: number): number {
  for (const k of l.clips) {
    if (sec >= k.startSec && sec < k.startSec + k.lengthSec) {
      return k.startBeat + ((sec - k.startSec) * k.lengthBeats) / k.lengthSec;
    }
  }
  return l.totalBeats + ((sec - l.totalSec) * l.targetBpm) / 60;
}
