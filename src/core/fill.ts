import type { Library, SourceRef } from './types';
import type { Limit } from './limits';
import { barStartBeat, beatToSec } from './grid';
import { STRETCH_MAX, STRETCH_MIN } from './layout';

export interface FillSuggestion {
  source: SourceRef;
  srcStart: number;
  srcEnd: number;
  bars: number;
  label: string;
  /** Tempo difference to the routine in percent (signed). */
  tempoDiffPct: number;
}

const MAX_SUGGESTIONS = 8;

/** Seconds missing to reach the minimum length, or null when there is no minimum or it is reached. */
export function fillNeed(lengthSec: number, limit: Limit): number | null {
  if (limit.minSec === undefined || lengthSec >= limit.minSec) return null;
  return limit.minSec - lengthSec;
}

/**
 * Snippets (whole) and song parts (from their first bar) that fill `needSec` at `bpm`,
 * within the stretch range. Needs are rounded up to whole 8-counts (even bars).
 * Order: covers the gap first, then closest tempo, then least overshoot.
 */
export function suggestFill(needSec: number, bpm: number, lib: Library): FillSuggestion[] {
  const rawBars = Math.ceil((needSec * bpm) / 60 / 4 - 1e-9);
  const need = Math.max(2, rawBars + (rawBars % 2));
  const inTempo = (srcBpm: number) => { const r = bpm / srcBpm; return r >= STRETCH_MIN && r <= STRETCH_MAX; };
  const out: FillSuggestion[] = [];
  for (const s of lib.snippets) {
    if (!s.grid || s.analysis !== 'done' || !inTempo(s.grid.bpm) || s.lengthBars <= 0) continue;
    out.push({
      source: { kind: 'snippet', id: s.id }, srcStart: barStartBeat(s.grid, 0), srcEnd: barStartBeat(s.grid, s.lengthBars),
      bars: s.lengthBars, label: `${s.name} · ${s.lengthBars} Takte`, tempoDiffPct: (s.grid.bpm / bpm - 1) * 100,
    });
  }
  for (const s of lib.songs) {
    if (!s.grid || s.analysis !== 'done' || !inTempo(s.grid.bpm)) continue;
    const srcStart = barStartBeat(s.grid, 0), srcEnd = barStartBeat(s.grid, need);
    if (beatToSec(s.grid, srcEnd) > s.durationSec) continue;
    out.push({
      source: { kind: 'song', id: s.id }, srcStart, srcEnd, bars: need,
      label: `${s.title} · Takte 1–${need}`, tempoDiffPct: (s.grid.bpm / bpm - 1) * 100,
    });
  }
  out.sort((a, b) => {
    const ca = a.bars >= need ? 0 : 1, cb = b.bars >= need ? 0 : 1;
    if (ca !== cb) return ca - cb;
    const t = Math.abs(a.tempoDiffPct) - Math.abs(b.tempoDiffPct);
    if (Math.abs(t) > 1e-9) return t;
    return Math.abs(a.bars - need) - Math.abs(b.bars - need);
  });
  return out.slice(0, MAX_SUGGESTIONS);
}
