import type { Choreo, ChoreoBody, Item, SourceRef, TempoChange, Track, Transition } from './types';
import type { SrcLookup } from './layout';
import { beatToSec, secToBeat } from './grid';
import { tlBeatToSec, tlSecToBeat } from './timeline';
import { uid } from './uid';

export const CHOREO_SCHEMA = 2;
const DEFAULT_JOIN: Transition = { type: 'crossfade', beats: 4 };

interface ClipV1 { id: string; source: SourceRef; startBeat: number; endBeat: number; keepTempo: boolean; gainDb: number }
interface EffectV1 { id: string; snippetId: string; atBeat: number; gainDb: number }
type BodyV1 = Omit<ChoreoBody, 'tracks' | 'tempoChanges'> & { clips: ClipV1[]; transitions: Transition[]; effects: EffectV1[] };

export function newTrack(name: string): Track {
  return { id: uid(), name, muted: false, solo: false, gainDb: 0, items: [] };
}

function bodyV1toV2(b: BodyV1, info?: SrcLookup): ChoreoBody {
  const music = newTrack('Musik');
  const tempoChanges: TempoChange[] = [];
  let at = 0;
  b.clips.forEach((k, i) => {
    const len = k.endBeat - k.startBeat;
    music.items.push({
      id: k.id, source: { ...k.source }, srcStart: k.startBeat, srcEnd: k.endBeat, at, gainDb: k.gainDb,
      join: i > 0 ? { ...(b.transitions[i - 1] ?? DEFAULT_JOIN) } : { ...DEFAULT_JOIN }, fadeIn: 0, fadeOut: 0, native: false,
    });
    const src = info?.(k.source);
    if (k.keepTempo && src && !src.missing && Math.abs(src.grid.bpm - b.targetBpm) > 1e-9) {
      tempoChanges.push({ atBeat: at, bpm: src.grid.bpm }, { atBeat: at + len, bpm: b.targetBpm });
    }
    at += len;
  });
  // merge "back to base" + "change" at the same beat (consecutive keepTempo clips)
  const merged: TempoChange[] = [];
  for (const t of tempoChanges) {
    const last = merged[merged.length - 1];
    if (last && last.atBeat === t.atBeat) last.bpm = t.bpm; else merged.push(t);
  }
  const tempo = { targetBpm: b.targetBpm, tempoChanges: merged };
  const tracks = [music];
  if (b.effects?.length) {
    const fx = newTrack('Effekte');
    for (const e of [...b.effects].sort((x, y) => x.atBeat - y.atBeat)) {
      const ref: SourceRef = { kind: 'snippet', id: e.snippetId };
      const src = info?.(ref);
      const srcStart = src ? secToBeat(src.grid, 0) : 0;
      const srcEnd = src ? secToBeat(src.grid, src.durationSec) : 4;
      // Phase 1 put the snippet's beat 0 on atBeat and played the whole file: the item starts one "lead" earlier
      const lead = src ? beatToSec(src.grid, 0) - beatToSec(src.grid, srcStart) : 0;
      const at = tlSecToBeat(tempo, tlBeatToSec(tempo, e.atBeat) - lead);
      const it: Item = { id: e.id, source: ref, srcStart, srcEnd, at, gainDb: e.gainDb, join: { type: 'cut', beats: 0 }, fadeIn: 0, fadeOut: 0, native: true };
      fx.items.push(it);
    }
    tracks.push(fx);
  }
  const out: ChoreoBody = {
    name: b.name, category: b.category, dancers: b.dancers, startSession: b.startSession, targetBpm: b.targetBpm,
    countOffset: b.countOffset ?? 0, tracks, tempoChanges: merged.filter(t => t.atBeat > 0 || t.bpm !== b.targetBpm), markers: b.markers ?? [],
  };
  if (b.ruleSetId !== undefined) out.ruleSetId = b.ruleSetId;
  if (b.limitOverride !== undefined) out.limitOverride = b.limitOverride;
  return out;
}

/** Brings a stored routine to the current schema. `info` resolves source grids (for tempo and effects). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function migrateChoreo(raw: any, info?: SrcLookup): Choreo {
  if (raw.schema >= CHOREO_SCHEMA) return raw as Choreo;
  const body = bodyV1toV2(raw as BodyV1, info);
  return {
    ...body, schema: CHOREO_SCHEMA, id: raw.id, createdAt: raw.createdAt, updatedAt: raw.updatedAt,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    versions: (raw.versions ?? []).map((v: any) => ({ ...v, body: v.body.tracks ? v.body : bodyV1toV2(v.body, info) })),
  };
}
