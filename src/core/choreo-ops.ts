import type { Category, Choreo, ChoreoBody, Item, Marker, SourceRef, Track, Transition } from './types';
import { CHOREO_SCHEMA, newTrack } from './migrate';
import { tlTempoAt } from './timeline';
import { uid } from './uid';

export const DEFAULT_TRANSITION: Transition = { type: 'crossfade', beats: 4 };
const SEAMLESS: Transition = { type: 'cut', beats: 0 };
export const BAR = 4;

/** Copied range: items relative to beat 0, one entry per selected track (top to bottom). */
export interface Clipboard { lengthBeats: number; tracks: { items: Item[] }[] }

/**
 * Timeline length of an item as far as editing is concerned. Native items are measured in
 * source beats here (ops have no source lookup); they are short one-shots, so this only
 * affects how much of a track they reserve.
 */
const len = (it: Item) => it.srcEnd - it.srcStart;
const end = (it: Item) => it.at + len(it);
const sortItems = (xs: Item[]) => [...xs].sort((a, b) => a.at - b.at);

export function newChoreo(p: { name: string; category: Category; startSession: number; targetBpm: number; dancers?: string }): Choreo {
  const now = new Date().toISOString();
  return {
    schema: CHOREO_SCHEMA, id: uid(), createdAt: now, updatedAt: now, versions: [],
    name: p.name, category: p.category, dancers: p.dancers ?? '', startSession: p.startSession,
    targetBpm: p.targetBpm, countOffset: 0, tracks: [newTrack('Musik')], tempoChanges: [], markers: [],
  };
}

export function bodyOf(c: ChoreoBody): ChoreoBody {
  const b: ChoreoBody = {
    name: c.name, category: c.category, dancers: c.dancers, startSession: c.startSession, targetBpm: c.targetBpm,
    countOffset: c.countOffset, tracks: c.tracks, tempoChanges: c.tempoChanges, markers: c.markers,
  };
  if (c.ruleSetId !== undefined) b.ruleSetId = c.ruleSetId;
  if (c.limitOverride !== undefined) b.limitOverride = c.limitOverride;
  return structuredClone(b);
}

function mapTrack(c: ChoreoBody, id: string, f: (t: Track) => Track): ChoreoBody {
  return { ...c, tracks: c.tracks.map(t => (t.id === id ? f(t) : t)) };
}
function mapItems(c: ChoreoBody, trackIds: string[] | null, f: (items: Item[]) => Item[]): ChoreoBody {
  return { ...c, tracks: c.tracks.map(t => (!trackIds || trackIds.includes(t.id) ? { ...t, items: sortItems(f(t.items)) } : t)) };
}
function trackOfItem(c: ChoreoBody, itemId: string): Track | undefined {
  return c.tracks.find(t => t.items.some(i => i.id === itemId));
}

// ---------- tracks ----------

export function addTrack(c: ChoreoBody, name?: string): ChoreoBody {
  return { ...c, tracks: [...c.tracks, newTrack(name ?? `Spur ${c.tracks.length + 1}`)] };
}
export function removeTrack(c: ChoreoBody, id: string): ChoreoBody {
  return { ...c, tracks: c.tracks.filter(t => t.id !== id) };
}
export function updateTrack(c: ChoreoBody, id: string, patch: Partial<Pick<Track, 'name' | 'muted' | 'solo' | 'gainDb'>>): ChoreoBody {
  return mapTrack(c, id, t => ({ ...t, ...patch }));
}
export function moveTrack(c: ChoreoBody, id: string, to: number): ChoreoBody {
  const from = c.tracks.findIndex(t => t.id === id);
  if (from < 0) return c;
  const tracks = [...c.tracks];
  const [t] = tracks.splice(from, 1);
  tracks.splice(Math.max(0, Math.min(tracks.length, to)), 0, t);
  return { ...c, tracks };
}

// ---------- item primitives ----------

function splitItem(it: Item, beat: number): Item[] {
  if (it.native || beat <= it.at || beat >= end(it)) return [it];
  const cut = it.srcStart + (beat - it.at);
  return [
    { ...it, srcEnd: cut, fadeOut: 0 },
    { ...it, id: uid(), srcStart: cut, at: beat, join: { ...SEAMLESS }, fadeIn: 0 },
  ];
}

/** Removes content in [from, to) from a list of items; items crossing an edge are trimmed. */
function clearItems(items: Item[], from: number, to: number): Item[] {
  const out: Item[] = [];
  for (const it of items) {
    if (it.native) { if (it.at < from || it.at >= to) out.push(it); continue; }
    if (end(it) <= from || it.at >= to) { out.push(it); continue; }
    if (it.at < from) out.push({ ...it, srcEnd: it.srcStart + (from - it.at), fadeOut: 0 });
    if (end(it) > to) out.push({ ...it, id: it.at < from ? uid() : it.id, srcStart: it.srcStart + (to - it.at), at: to, fadeIn: 0 });
  }
  return out;
}

function shiftItems(items: Item[], fromBeat: number, d: number): Item[] {
  return items.map(it => (it.at >= fromBeat ? { ...it, at: it.at + d } : it));
}

// ---------- editing ----------

export function appendItem(c: ChoreoBody, trackId: string, src: SourceRef, srcStart: number, srcEnd: number): ChoreoBody {
  if (srcEnd <= srcStart) return c;
  return mapTrack(c, trackId, t => {
    const at = t.items.reduce((m, it) => Math.max(m, end(it)), 0);
    const it: Item = { id: uid(), source: { ...src }, srcStart, srcEnd, at, gainDb: 0, join: { ...DEFAULT_TRANSITION }, fadeIn: 0, fadeOut: 0, native: false };
    return { ...t, items: sortItems([...t.items, it]) };
  });
}

/** A one-item clipboard, for inserting a song part or snippet. */
export function itemClip(src: SourceRef, srcStart: number, srcEnd: number, native = false): Clipboard {
  return { lengthBeats: srcEnd - srcStart, tracks: [{ items: [{ id: uid(), source: { ...src }, srcStart, srcEnd, at: 0, gainDb: 0, join: { ...DEFAULT_TRANSITION }, fadeIn: 0, fadeOut: 0, native }] }] };
}

export function updateItem(c: ChoreoBody, id: string, patch: Partial<Pick<Item, 'gainDb' | 'fadeIn' | 'fadeOut' | 'join' | 'native'>>): ChoreoBody {
  return mapItems(c, null, items => items.map(it => (it.id === id ? { ...it, ...patch } : it)));
}
export function setJoin(c: ChoreoBody, itemId: string, t: Transition): ChoreoBody {
  return updateItem(c, itemId, { join: { ...t } });
}
export function removeItem(c: ChoreoBody, id: string): ChoreoBody {
  return mapItems(c, null, items => items.filter(it => it.id !== id));
}

/** Moves the start or end of an item to `toBeat`; newly covered content on the track is replaced. */
export function trimItem(c: ChoreoBody, id: string, edge: 'start' | 'end', toBeat: number): ChoreoBody {
  const t = trackOfItem(c, id);
  const it = t?.items.find(i => i.id === id);
  if (!t || !it || it.native) return c;
  let next: Item;
  if (edge === 'start') {
    const at = Math.max(0, Math.min(toBeat, end(it) - 1));
    next = { ...it, at, srcStart: it.srcStart + (at - it.at) };
  } else {
    const e = Math.max(it.at + 1, toBeat);
    next = { ...it, srcEnd: it.srcStart + (e - it.at) };
  }
  const others = t.items.filter(i => i.id !== id);
  return mapTrack(c, t.id, tr => ({ ...tr, items: sortItems([...clearItems(others, next.at, end(next)), next]) }));
}

export function splitAt(c: ChoreoBody, trackIds: string[], beat: number): ChoreoBody {
  return mapItems(c, trackIds, items => items.flatMap(it => splitItem(it, beat)));
}

export function clearRange(c: ChoreoBody, trackIds: string[], from: number, to: number): ChoreoBody {
  if (to <= from) return c;
  return mapItems(c, trackIds, items => clearItems(items, from, to));
}

/** Inserts `n` empty beats at `at` on every track; markers and tempo changes after it move too. */
export function insertBars(c: ChoreoBody, at: number, n: number): ChoreoBody {
  if (n <= 0) return c;
  const split = mapItems(c, null, items => shiftItems(items.flatMap(it => splitItem(it, at)), at, n));
  return {
    ...split,
    markers: c.markers.map(m => (m.atBeat >= at ? { ...m, atBeat: m.atBeat + n } : m)),
    tempoChanges: c.tempoChanges.map(t => (t.atBeat >= at ? { ...t, atBeat: t.atBeat + n } : t)),
  };
}

/** Removes [from, to) on every track and closes the gap. */
export function removeBars(c: ChoreoBody, from: number, to: number): ChoreoBody {
  if (to <= from) return c;
  const d = to - from;
  const tempoAfter = tlTempoAt(c, to);
  const cleared = mapItems(c, null, items => shiftItems(clearItems(items, from, to), to, -d));
  let tempoChanges = c.tempoChanges
    .filter(t => t.atBeat < from || t.atBeat >= to)
    .map(t => (t.atBeat >= to ? { ...t, atBeat: t.atBeat - d } : t));
  if (tlTempoAt({ targetBpm: c.targetBpm, tempoChanges }, from) !== tempoAfter && !tempoChanges.some(t => t.atBeat === from)) {
    tempoChanges = [...tempoChanges, { atBeat: from, bpm: tempoAfter }].sort((a, b) => a.atBeat - b.atBeat);
  }
  return {
    ...cleared,
    markers: c.markers.filter(m => m.atBeat < from || m.atBeat >= to).map(m => (m.atBeat >= to ? { ...m, atBeat: m.atBeat - d } : m)),
    tempoChanges,
  };
}

export function copyRange(c: ChoreoBody, trackIds: string[], from: number, to: number): Clipboard {
  const tracks = c.tracks.filter(t => trackIds.includes(t.id)).map(t => {
    const inside = clearItems(clearItems(t.items, -Infinity, from), to, Infinity);
    return { items: inside.map(it => ({ ...structuredClone(it), at: it.at - from })) };
  });
  return { lengthBeats: to - from, tracks };
}

/**
 * Pastes a clipboard at `at`, its first track onto `trackId` and the rest onto the tracks below
 * (created if missing). 'insert' first opens a gap of the clipboard's length on all tracks.
 */
export function paste(c: ChoreoBody, clip: Clipboard, at: number, trackId: string, mode: 'insert' | 'overlay'): ChoreoBody {
  let out = c;
  if (mode === 'insert') {
    // The back half of a part split by the gap no longer continues seamlessly: it gets a normal join.
    const before = new Set(c.tracks.flatMap(t => t.items.map(i => i.id)));
    const resume = at + clip.lengthBeats;
    out = mapItems(insertBars(c, at, clip.lengthBeats), null, items =>
      items.map(it => (it.at === resume && !before.has(it.id) ? { ...it, join: { ...DEFAULT_TRANSITION } } : it)));
  }
  const first = Math.max(0, out.tracks.findIndex(t => t.id === trackId));
  while (out.tracks.length < first + clip.tracks.length) out = addTrack(out);
  clip.tracks.forEach((ct, i) => {
    const target = out.tracks[first + i];
    const placed = ct.items.map(it => ({ ...structuredClone(it), id: uid(), at: it.at + at }));
    out = mapTrack(out, target.id, t => {
      let items = clearItems(t.items, at, at + clip.lengthBeats);
      for (const p of placed) items = clearItems(items, p.at, end(p));
      return { ...t, items: sortItems([...items, ...placed]) };
    });
  });
  return out;
}

/** Moves a selected range by dBeats and dTracks, replacing what lies at the destination. */
export function moveSelection(c: ChoreoBody, trackIds: string[], from: number, to: number, dBeats: number, dTracks: number): ChoreoBody {
  const clip = copyRange(c, trackIds, from, to);
  const firstIdx = c.tracks.findIndex(t => trackIds.includes(t.id));
  let out = clearRange(c, trackIds, from, to);
  const targetIdx = Math.max(0, firstIdx + dTracks);
  while (out.tracks.length <= targetIdx) out = addTrack(out);
  return paste(out, clip, Math.max(0, from + dBeats), out.tracks[targetIdx].id, 'overlay');
}

// ---------- tempo ----------

export function setTargetBpm(c: ChoreoBody, bpm: number): ChoreoBody {
  return { ...c, targetBpm: Math.max(40, Math.min(240, bpm)) };
}
export function setTempoChange(c: ChoreoBody, atBeat: number, bpm: number): ChoreoBody {
  const b = Math.max(40, Math.min(240, bpm));
  if (atBeat <= 0) return { ...c, targetBpm: b };
  const rest = c.tempoChanges.filter(t => t.atBeat !== atBeat);
  return { ...c, tempoChanges: [...rest, { atBeat, bpm: b }].sort((x, y) => x.atBeat - y.atBeat) };
}
export function removeTempoChange(c: ChoreoBody, atBeat: number): ChoreoBody {
  return { ...c, tempoChanges: c.tempoChanges.filter(t => t.atBeat !== atBeat) };
}

// ---------- markers ----------

export function addMarker(c: ChoreoBody, m: Omit<Marker, 'id'>): ChoreoBody {
  return { ...c, markers: [...c.markers, { ...m, id: uid() }].sort((a, b) => a.atBeat - b.atBeat) };
}
export function updateMarker(c: ChoreoBody, id: string, patch: Partial<Omit<Marker, 'id'>>): ChoreoBody {
  return { ...c, markers: c.markers.map(m => (m.id === id ? { ...m, ...patch } : m)).sort((a, b) => a.atBeat - b.atBeat) };
}
export function removeMarker(c: ChoreoBody, id: string): ChoreoBody {
  return { ...c, markers: c.markers.filter(m => m.id !== id) };
}

// ---------- versions ----------

export function saveVersion(ch: Choreo, label: string, now: Date): Choreo {
  const n = ch.versions.reduce((m, v) => Math.max(m, v.n), 0) + 1;
  return { ...ch, versions: [...ch.versions, { n, savedAt: now.toISOString(), label, body: bodyOf(ch) }] };
}

export function restoreVersion(ch: Choreo, n: number): Choreo {
  const v = ch.versions.find(x => x.n === n);
  if (!v) return ch;
  return { ...ch, ...structuredClone(v.body) };
}

export function usedSources(c: ChoreoBody): SourceRef[] {
  const seen = new Set<string>();
  const out: SourceRef[] = [];
  for (const t of c.tracks) for (const it of t.items) {
    const key = `${it.source.kind}:${it.source.id}`;
    if (!seen.has(key)) { seen.add(key); out.push({ ...it.source }); }
  }
  return out;
}

/** End of the last item on any track (in timeline beats; native items in source beats). */
export function lastBeat(c: ChoreoBody): number {
  return c.tracks.reduce((m, t) => t.items.reduce((mm, it) => Math.max(mm, end(it)), m), 0);
}
