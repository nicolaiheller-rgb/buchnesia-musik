import type { Category, Choreo, ChoreoBody, Clip, EffectHit, Marker, SourceRef, Transition } from './types';
import { uid } from './uid';

export const DEFAULT_TRANSITION: Transition = { type: 'crossfade', beats: 4 };
const SEAMLESS: Transition = { type: 'cut', beats: 0 };
export const BAR = 4;

const snapBar = (beat: number) => Math.round(beat / BAR) * BAR;
const clipLen = (k: Clip) => k.endBeat - k.startBeat;
const totalBeats = (c: ChoreoBody) => c.clips.reduce((s, k) => s + clipLen(k), 0);

function starts(c: ChoreoBody): number[] {
  const out: number[] = [];
  let b = 0;
  for (const k of c.clips) { out.push(b); b += clipLen(k); }
  return out;
}

export function newChoreo(p: { name: string; category: Category; startSession: number; targetBpm: number; dancers?: string }): Choreo {
  const now = new Date().toISOString();
  return {
    schema: 1, id: uid(), createdAt: now, updatedAt: now, versions: [],
    name: p.name, category: p.category, dancers: p.dancers ?? '', startSession: p.startSession,
    targetBpm: p.targetBpm, countOffset: 0, clips: [], transitions: [], effects: [], markers: [],
  };
}

export function bodyOf(c: ChoreoBody): ChoreoBody {
  const b: ChoreoBody = {
    name: c.name, category: c.category, dancers: c.dancers, startSession: c.startSession, targetBpm: c.targetBpm,
    countOffset: c.countOffset, clips: c.clips, transitions: c.transitions, effects: c.effects, markers: c.markers,
  };
  if (c.ruleSetId !== undefined) b.ruleSetId = c.ruleSetId;
  if (c.limitOverride !== undefined) b.limitOverride = c.limitOverride;
  return structuredClone(b);
}

function newClip(src: SourceRef, startBeat: number, endBeat: number): Clip {
  return { id: uid(), source: { ...src }, startBeat, endBeat, keepTempo: false, gainDb: 0 };
}

export function appendClip(c: ChoreoBody, src: SourceRef, startBeat: number, endBeat: number): ChoreoBody {
  if (endBeat <= startBeat) return c;
  return {
    ...c,
    clips: [...c.clips, newClip(src, startBeat, endBeat)],
    transitions: c.clips.length ? [...c.transitions, { ...DEFAULT_TRANSITION }] : c.transitions,
  };
}

/** Splits the clip under `beat` (not snapped). Returns the index of the clip that starts at `beat`, or -1. */
function splitRaw(c: ChoreoBody, beat: number): { c: ChoreoBody; index: number } {
  const st = starts(c);
  for (let i = 0; i < c.clips.length; i++) {
    if (st[i] === beat) return { c, index: i };
    const k = c.clips[i];
    if (beat > st[i] && beat < st[i] + clipLen(k)) {
      const at = k.startBeat + (beat - st[i]);
      const left: Clip = { ...k, endBeat: at };
      const right: Clip = { ...k, id: uid(), startBeat: at };
      const clips = [...c.clips.slice(0, i), left, right, ...c.clips.slice(i + 1)];
      const transitions = [...c.transitions.slice(0, i), { ...SEAMLESS }, ...c.transitions.slice(i)];
      return { c: { ...c, clips, transitions }, index: i + 1 };
    }
  }
  return { c, index: beat >= totalBeats(c) ? c.clips.length : -1 };
}

export function splitAt(c: ChoreoBody, beat: number): ChoreoBody {
  const b = snapBar(beat);
  if (b <= 0 || b >= totalBeats(c)) return c;
  return splitRaw(c, b).c;
}

function shiftTimed<T extends { atBeat: number }>(items: T[], from: number, to: number): T[] {
  const d = to - from;
  return items.filter(x => x.atBeat < from || x.atBeat >= to).map(x => (x.atBeat >= to ? { ...x, atBeat: x.atBeat - d } : x));
}

function deleteRaw(c: ChoreoBody, from: number, to: number): ChoreoBody {
  const total = totalBeats(c);
  from = Math.max(0, from);
  to = Math.min(total, to);
  if (to <= from) return c;
  const st = starts(c);
  type Piece = { clip: Clip; orig: number; fromStart: boolean; toEnd: boolean };
  const pieces: Piece[] = [];
  c.clips.forEach((k, i) => {
    const s = st[i], e = s + clipLen(k);
    if (e <= from || s >= to) { pieces.push({ clip: k, orig: i, fromStart: true, toEnd: true }); return; }
    if (s < from) pieces.push({ clip: { ...k, endBeat: k.startBeat + (from - s) }, orig: i, fromStart: true, toEnd: false });
    if (e > to) pieces.push({ clip: { ...k, id: s < from ? uid() : k.id, startBeat: k.startBeat + (to - s) }, orig: i, fromStart: false, toEnd: true });
  });
  const transitions: Transition[] = [];
  for (let i = 0; i + 1 < pieces.length; i++) {
    const a = pieces[i], b = pieces[i + 1];
    const untouched = b.orig === a.orig + 1 && a.toEnd && b.fromStart;
    transitions.push(untouched ? c.transitions[a.orig] : { ...DEFAULT_TRANSITION });
  }
  return {
    ...c,
    clips: pieces.map(p => p.clip),
    transitions,
    markers: shiftTimed(c.markers, from, to),
    effects: shiftTimed(c.effects, from, to),
  };
}

export function deleteRange(c: ChoreoBody, fromBeat: number, toBeat: number): ChoreoBody {
  return deleteRaw(c, snapBar(Math.min(fromBeat, toBeat)), snapBar(Math.max(fromBeat, toBeat)));
}

export function insertClipAt(c: ChoreoBody, beat: number, src: SourceRef, startBeat: number, endBeat: number): ChoreoBody {
  if (endBeat <= startBeat) return c;
  const total = totalBeats(c);
  const at = Math.min(total, Math.max(0, snapBar(beat)));
  const { c: split, index } = splitRaw(c, at);
  const idx = index < 0 ? split.clips.length : index;
  const clips = [...split.clips.slice(0, idx), newClip(src, startBeat, endBeat), ...split.clips.slice(idx)];
  const t = [...split.transitions];
  // Junctions: (idx-1 → new) and (new → idx). The old junction at idx-1 is replaced by two defaults.
  if (idx > 0 && idx < split.clips.length) t.splice(idx - 1, 1, { ...DEFAULT_TRANSITION }, { ...DEFAULT_TRANSITION });
  else if (split.clips.length) t.splice(idx === 0 ? 0 : idx - 1, 0, { ...DEFAULT_TRANSITION });
  const len = endBeat - startBeat;
  const shift = <T extends { atBeat: number }>(xs: T[]) => xs.map(x => (x.atBeat >= at ? { ...x, atBeat: x.atBeat + len } : x));
  return { ...split, clips, transitions: t, markers: shift(split.markers), effects: shift(split.effects) };
}

export function removeClip(c: ChoreoBody, clipId: string): ChoreoBody {
  const i = c.clips.findIndex(k => k.id === clipId);
  if (i < 0) return c;
  const s = starts(c)[i];
  return deleteRaw(c, s, s + clipLen(c.clips[i]));
}

export function moveClip(c: ChoreoBody, clipId: string, toIndex: number): ChoreoBody {
  const from = c.clips.findIndex(k => k.id === clipId);
  if (from < 0) return c;
  const order = c.clips.map((_, i) => i);
  order.splice(from, 1);
  order.splice(Math.max(0, Math.min(order.length, toIndex)), 0, from);
  const transitions: Transition[] = [];
  for (let i = 0; i + 1 < order.length; i++) {
    transitions.push(order[i + 1] === order[i] + 1 ? c.transitions[order[i]] : { ...DEFAULT_TRANSITION });
  }
  return { ...c, clips: order.map(i => c.clips[i]), transitions };
}

export function setTransition(c: ChoreoBody, index: number, t: Transition): ChoreoBody {
  if (index < 0 || index >= c.transitions.length) return c;
  const transitions = [...c.transitions];
  transitions[index] = { ...t };
  return { ...c, transitions };
}

export function setClip(c: ChoreoBody, clipId: string, patch: Partial<Pick<Clip, 'keepTempo' | 'gainDb'>>): ChoreoBody {
  return { ...c, clips: c.clips.map(k => (k.id === clipId ? { ...k, ...patch } : k)) };
}

export function setClipBounds(c: ChoreoBody, clipId: string, startBeat: number, endBeat: number): ChoreoBody {
  const i = c.clips.findIndex(k => k.id === clipId);
  if (i < 0 || endBeat <= startBeat) return c;
  const old = c.clips[i];
  const oldEnd = starts(c)[i] + clipLen(old);
  const d = endBeat - startBeat - clipLen(old);
  const shift = <T extends { atBeat: number }>(xs: T[]) => xs.map(x => (x.atBeat >= oldEnd ? { ...x, atBeat: x.atBeat + d } : x));
  return {
    ...c,
    clips: c.clips.map(k => (k.id === clipId ? { ...k, startBeat, endBeat } : k)),
    markers: shift(c.markers),
    effects: shift(c.effects),
  };
}

export function addMarker(c: ChoreoBody, m: Omit<Marker, 'id'>): ChoreoBody {
  return { ...c, markers: [...c.markers, { ...m, id: uid() }].sort((a, b) => a.atBeat - b.atBeat) };
}
export function updateMarker(c: ChoreoBody, id: string, patch: Partial<Omit<Marker, 'id'>>): ChoreoBody {
  return { ...c, markers: c.markers.map(m => (m.id === id ? { ...m, ...patch } : m)).sort((a, b) => a.atBeat - b.atBeat) };
}
export function removeMarker(c: ChoreoBody, id: string): ChoreoBody {
  return { ...c, markers: c.markers.filter(m => m.id !== id) };
}
export function addEffect(c: ChoreoBody, e: Omit<EffectHit, 'id'>): ChoreoBody {
  return { ...c, effects: [...c.effects, { ...e, id: uid() }] };
}
export function removeEffect(c: ChoreoBody, id: string): ChoreoBody {
  return { ...c, effects: c.effects.filter(e => e.id !== id) };
}
export function setTargetBpm(c: ChoreoBody, bpm: number): ChoreoBody {
  return { ...c, targetBpm: Math.max(40, Math.min(240, bpm)) };
}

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
  for (const k of c.clips) {
    const key = `${k.source.kind}:${k.source.id}`;
    if (!seen.has(key)) { seen.add(key); out.push({ ...k.source }); }
  }
  return out;
}
