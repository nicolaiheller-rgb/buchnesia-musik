import { test, expect } from 'vitest';
import {
  newChoreo, appendClip, insertClipAt, splitAt, deleteRange, removeClip, moveClip, setTransition,
  setClipBounds, addMarker, addEffect, saveVersion, restoreVersion, usedSources, bodyOf, DEFAULT_TRANSITION,
} from '../../src/core/choreo-ops';
import { layout, timelineBeatToSec, type SrcInfo } from '../../src/core/layout';
import type { ChoreoBody, SourceRef } from '../../src/core/types';

const A: SourceRef = { kind: 'song', id: 'A' };
const B: SourceRef = { kind: 'song', id: 'B' };
const M: SourceRef = { kind: 'snippet', id: 'M' };
const info: Record<string, SrcInfo> = {
  A: { grid: { bpm: 120, firstBeatSec: 0, downbeat: 0, countStyle: '8' }, durationSec: 200, missing: false },
  B: { grid: { bpm: 124, firstBeatSec: 0.1, downbeat: 0, countStyle: '8' }, durationSec: 200, missing: false },
  M: { grid: { bpm: 110, firstBeatSec: 0, downbeat: 0, countStyle: '8' }, durationSec: 30, missing: false },
};
const src = (r: SourceRef) => info[r.id];

function base(): ChoreoBody {
  const c = newChoreo({ name: 'Gardetanz', category: 'Garde', startSession: 2026, targetBpm: 124 });
  return appendClip(appendClip(bodyOf(c), A, 0, 64), B, 32, 96);
}
const spans = (c: ChoreoBody) => c.clips.map(k => [k.startBeat, k.endBeat]);

test('append adds default crossfade', () => {
  expect(base().transitions).toEqual([{ type: 'crossfade', beats: 4 }]);
  expect(DEFAULT_TRANSITION).toEqual({ type: 'crossfade', beats: 4 });
});

test('splitAt snaps to the bar and joins seamlessly', () => {
  const s = splitAt(base(), 30);
  expect(spans(s)).toEqual([[0, 32], [32, 64], [32, 96]]);
  expect(s.transitions).toEqual([{ type: 'cut', beats: 0 }, { type: 'crossfade', beats: 4 }]);
  const b0 = base();
  expect(splitAt(b0, 64)).toBe(b0); // on a boundary: nothing to do
});

test('deleteRange inside one clip', () => {
  const d = deleteRange(base(), 16, 48);
  expect(spans(d)).toEqual([[0, 16], [48, 64], [32, 96]]);
  expect(d.transitions).toEqual([DEFAULT_TRANSITION, DEFAULT_TRANSITION]);
  expect(layout(d, src).totalBeats).toBe(96);
});

test('deleteRange across a junction', () => {
  const d = deleteRange(base(), 47, 81); // snaps to 48..80
  expect(spans(d)).toEqual([[0, 48], [48, 96]]);
  expect(layout(d, src).totalBeats).toBe(96);
});

test('deleteRange everything', () => {
  const d = deleteRange(base(), 0, 128);
  expect(d.clips).toEqual([]);
  expect(d.transitions).toEqual([]);
});

test('markers and effects inside a deleted range go, later ones shift', () => {
  let c = addMarker(base(), { name: 'Finale', color: '#f00', atBeat: 100 });
  c = addMarker(c, { name: 'weg', color: '#f00', atBeat: 20 });
  c = addEffect(c, { snippetId: 'T', atBeat: 120, gainDb: 0 });
  const d = deleteRange(c, 16, 48);
  expect(d.markers.map(m => [m.name, m.atBeat])).toEqual([['Finale', 68]]);
  expect(d.effects.map(e => e.atBeat)).toEqual([88]);
});

test('insertClipAt splits and shifts', () => {
  let c = addMarker(base(), { name: 'Teil B', color: '#0f0', atBeat: 64 });
  c = insertClipAt(c, 33, M, 0, 32);
  expect(spans(c)).toEqual([[0, 32], [0, 32], [32, 64], [32, 96]]);
  expect(c.clips[1].source).toEqual(M);
  expect(c.transitions.map(t => t.type)).toEqual(['crossfade', 'crossfade', 'crossfade']);
  expect(c.markers[0].atBeat).toBe(96);
  const atEnd = insertClipAt(base(), 500, M, 0, 32);
  expect(atEnd.clips[2].source).toEqual(M);
  const empty = insertClipAt(bodyOf(newChoreo({ name: 'x', category: 'Garde', startSession: 2026, targetBpm: 120 })), 0, M, 0, 16);
  expect(empty.clips.length).toBe(1);
  expect(empty.transitions).toEqual([]);
});

test('removeClip and moveClip keep the invariant', () => {
  const c = insertClipAt(base(), 64, M, 0, 32);
  const r = removeClip(c, c.clips[1].id);
  expect(spans(r)).toEqual([[0, 64], [32, 96]]);
  expect(r.transitions.length).toBe(1);
  const m = moveClip(c, c.clips[2].id, 0);
  expect(m.clips.map(k => k.source.id)).toEqual(['B', 'A', 'M']);
  expect(m.transitions.length).toBe(2);
});

test('setTransition and setClipBounds', () => {
  const c = setTransition(base(), 0, { type: 'cut', beats: 0 });
  expect(c.transitions[0].type).toBe('cut');
  const b1 = addMarker(base(), { name: 'x', color: '', atBeat: 100 });
  const b = setClipBounds(b1, b1.clips[0].id, 0, 32);
  expect(spans(b)[0]).toEqual([0, 32]);
  expect(b.markers[0].atBeat).toBe(68);
});

test('layout: ratios, seconds, stretch warning, missing', () => {
  const l = layout(base(), src);
  expect(l.clips[0].ratio).toBeCloseTo(124 / 120, 5);
  expect(l.clips[0].warnStretch).toBe(false);
  expect(l.clips[0].lengthSec).toBeCloseTo((64 * 60) / 124, 6);
  expect(l.clips[1].startSec).toBeCloseTo((64 * 60) / 124, 6);
  expect(l.totalSec).toBeCloseTo((128 * 60) / 124, 6);
  const withM = insertClipAt(base(), 64, M, 0, 16);
  expect(layout(withM, src).clips[1].warnStretch).toBe(true); // 124/110 = 1.127
  const keep = { ...withM, clips: withM.clips.map((k, i) => (i === 1 ? { ...k, keepTempo: true } : k)) };
  const lk = layout(keep, src);
  expect(lk.clips[1].ratio).toBe(1);
  expect(lk.clips[1].lengthSec).toBeCloseTo((16 * 60) / 110, 6);
  expect(timelineBeatToSec(lk, 80)).toBeCloseTo((64 * 60) / 124 + (16 * 60) / 110, 6);
  expect(timelineBeatToSec(lk, 84)).toBeCloseTo((64 * 60) / 124 + (16 * 60) / 110 + (4 * 60) / 124, 6);
  const miss = layout(base(), r => (r.id === 'B' ? undefined : info[r.id]));
  expect(miss.clips[1].missing).toBe(true);
  expect(miss.totalBeats).toBe(128);
});

test('versions', () => {
  let ch = { ...newChoreo({ name: 'G', category: 'Garde', startSession: 2026, targetBpm: 124 }), ...base() };
  ch = saveVersion(ch, 'erste', new Date(2026, 11, 13));
  const saved = bodyOf(ch);
  ch = { ...ch, ...deleteRange(ch, 0, 32) };
  ch = saveVersion(ch, 'zweite', new Date(2026, 11, 14));
  expect(ch.versions.map(v => v.n)).toEqual([1, 2]);
  const r = restoreVersion(ch, 1);
  expect(bodyOf(r)).toEqual(saved);
  expect(r.versions.length).toBe(2);
});

test('usedSources is unique', () => {
  const c = splitAt(base(), 32);
  expect(usedSources(c)).toEqual([A, B]);
});

test('invariant holds across random operations', () => {
  let seed = 42;
  const rnd = (n: number) => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % n; };
  let c = base();
  for (let i = 0; i < 200; i++) {
    const total = layout(c, src).totalBeats;
    switch (rnd(6)) {
      case 0: c = splitAt(c, rnd(total + 1)); break;
      case 1: { const a = rnd(total + 1); c = deleteRange(c, a, a + rnd(40)); break; }
      case 2: c = insertClipAt(c, rnd(total + 1), M, 0, 4 * (1 + rnd(8))); break;
      case 3: if (c.clips.length) c = removeClip(c, c.clips[rnd(c.clips.length)].id); break;
      case 4: if (c.clips.length) c = moveClip(c, c.clips[rnd(c.clips.length)].id, rnd(c.clips.length)); break;
      case 5: c = appendClip(c, A, 0, 16); break;
    }
    expect(c.transitions.length).toBe(Math.max(0, c.clips.length - 1));
    for (const k of c.clips) expect(k.endBeat).toBeGreaterThan(k.startBeat);
  }
});
