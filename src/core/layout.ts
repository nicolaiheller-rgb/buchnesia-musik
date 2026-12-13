import type { BeatGrid, ChoreoBody, Item, SourceRef, Track } from './types';
import { beatToSec, secToBeat, tempoAt } from './grid';
import { tlBeatToSec, tlSecToBeat, tlChangeBeats, tlTempoAt } from './timeline';

export interface SrcInfo { grid: BeatGrid; durationSec: number; missing: boolean; lufs?: number }
export type SrcLookup = (r: SourceRef) => SrcInfo | undefined;

export const STRETCH_MIN = 0.92;
export const STRETCH_MAX = 1.08;

/** One stretch piece of an item: constant tempo in both the source and the routine. */
export interface Piece {
  /** timeline beats */ tl0: number; tl1: number;
  /** source seconds */ s0: number; s1: number;
  /** output seconds */ o0: number; o1: number;
  /** stretch factor = source seconds / output seconds (target / source tempo) */ ratio: number;
}

export interface ItemLayout {
  id: string;
  startBeat: number;
  endBeat: number;
  startSec: number;
  endSec: number;
  warnStretch: boolean;
  missing: boolean;
  native: boolean;
}

export interface TrackLayout { id: string; audible: boolean; items: ItemLayout[] }
export interface Layout { tracks: TrackLayout[]; totalBeats: number; totalSec: number }

/** Tracks that are heard: solo tracks if any, otherwise all unmuted ones. */
export function audibleTracks(c: ChoreoBody): Track[] {
  const solo = c.tracks.filter(t => t.solo);
  return solo.length ? solo : c.tracks.filter(t => !t.muted);
}

/** Timeline beat where an item ends. Native items keep their real duration. */
export function itemEndBeat(c: ChoreoBody, it: Item, src: SrcLookup): number {
  if (!it.native) return it.at + (it.srcEnd - it.srcStart);
  const info = src(it.source);
  if (!info || info.missing) return it.at + (it.srcEnd - it.srcStart);
  const dur = beatToSec(info.grid, it.srcEnd) - beatToSec(info.grid, it.srcStart);
  return tlSecToBeat(c, tlBeatToSec(c, it.at) + dur);
}

/** Splits a stretched item at source tempo anchors and routine tempo changes. */
export function pieces(c: ChoreoBody, it: Item, info: SrcInfo): Piece[] {
  const off = it.at - it.srcStart; // timeline beat = source beat + off
  const cuts = new Set<number>([it.at, it.at + (it.srcEnd - it.srcStart)]);
  for (const [b] of info.grid.anchors ?? []) if (b > it.srcStart && b < it.srcEnd) cuts.add(b + off);
  for (const b of tlChangeBeats(c)) if (b > it.at && b < it.at + (it.srcEnd - it.srcStart)) cuts.add(b);
  const xs = [...cuts].sort((a, b) => a - b);
  const out: Piece[] = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const tl0 = xs[i], tl1 = xs[i + 1];
    const s0 = beatToSec(info.grid, tl0 - off), s1 = beatToSec(info.grid, tl1 - off);
    const o0 = tlBeatToSec(c, tl0), o1 = tlBeatToSec(c, tl1);
    // tempo quotient (not seconds quotient): exact for constant-tempo pieces, so the stretcher sees the same factor every time
    const ratio = tlTempoAt(c, (tl0 + tl1) / 2) / tempoAt(info.grid, (tl0 + tl1) / 2 - off);
    out.push({ tl0, tl1, s0, s1, o0, o1, ratio });
  }
  return out;
}

export function layout(c: ChoreoBody, src: SrcLookup): Layout {
  const audible = new Set(audibleTracks(c).map(t => t.id));
  let totalBeats = 0;
  const tracks = c.tracks.map(t => {
    const items = t.items.map(it => {
      const info = src(it.source);
      const missing = !info || info.missing;
      const endBeat = itemEndBeat(c, it, src);
      const warnStretch = !missing && !it.native && pieces(c, it, info!).some(p => p.ratio < STRETCH_MIN || p.ratio > STRETCH_MAX);
      if (audible.has(t.id)) totalBeats = Math.max(totalBeats, endBeat);
      return { id: it.id, startBeat: it.at, endBeat, startSec: tlBeatToSec(c, it.at), endSec: tlBeatToSec(c, endBeat), warnStretch, missing, native: it.native };
    });
    return { id: t.id, audible: audible.has(t.id), items };
  });
  return { tracks, totalBeats, totalSec: tlBeatToSec(c, totalBeats) };
}

export { secToBeat };
