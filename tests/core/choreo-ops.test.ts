import { test, expect } from 'vitest';
import {
  newChoreo, appendItem, addTrack, removeTrack, updateTrack, moveTrack, splitAt, clearRange, removeBars, insertBars,
  copyRange, paste, moveSelection, trimItem, setJoin, setTempoChange, removeTempoChange, addMarker, saveVersion,
  restoreVersion, usedSources, removeItem, updateItem, DEFAULT_TRANSITION,
} from '../../src/core/choreo-ops';
import type { Choreo, SourceRef } from '../../src/core/types';

const A: SourceRef = { kind: 'song', id: 'a' };
const B: SourceRef = { kind: 'snippet', id: 'b' };
const spans = (c: Choreo, t = 0) => c.tracks[t].items.map(i => [i.at, i.at + i.srcEnd - i.srcStart]);
const srcs = (c: Choreo, t = 0) => c.tracks[t].items.map(i => [i.srcStart, i.srcEnd]);

function twoTracks(): Choreo {
  let c = newChoreo({ name: 'G', category: 'Garde', startSession: 2026, targetBpm: 120 });
  c = { ...c, ...appendItem(c, c.tracks[0].id, A, 0, 32) };
  c = { ...c, ...addTrack(c, 'Pfiffe') };
  c = { ...c, ...paste(c, { lengthBeats: 16, tracks: [{ items: [{ ...c.tracks[0].items[0], id: 'x', source: B, srcStart: 0, srcEnd: 16, at: 0 }] }] }, 8, c.tracks[1].id, 'overlay') };
  return c;
}

test('new routine has one empty track "Musik" and schema 2', () => {
  const c = newChoreo({ name: 'G', category: 'Garde', startSession: 2026, targetBpm: 120 });
  expect(c.schema).toBe(2);
  expect(c.tracks.map(t => [t.name, t.items.length])).toEqual([['Musik', 0]]);
});

test('appendItem goes to the end of its track with the default join', () => {
  let c = newChoreo({ name: 'G', category: 'Garde', startSession: 2026, targetBpm: 120 });
  c = { ...c, ...appendItem(c, c.tracks[0].id, A, 0, 16) };
  c = { ...c, ...appendItem(c, c.tracks[0].id, A, 32, 48) };
  expect(spans(c)).toEqual([[0, 16], [16, 32]]);
  expect(c.tracks[0].items[1].join).toEqual(DEFAULT_TRANSITION);
});

test('insert splits items on all tracks and shifts everything after', () => {
  let c = twoTracks();
  c = { ...c, ...addMarker(c, { name: 'M', color: 'red', atBeat: 20 }) };
  c = { ...c, ...setTempoChange(c, 24, 130) };
  c = { ...c, ...insertBars(c, 16, 8) };
  expect(spans(c, 0)).toEqual([[0, 16], [24, 40]]);
  expect(srcs(c, 0)).toEqual([[0, 16], [16, 32]]);
  expect(spans(c, 1)).toEqual([[8, 16], [24, 32]]);
  expect(srcs(c, 1)).toEqual([[0, 8], [8, 16]]);
  expect(c.markers[0].atBeat).toBe(28);
  expect(c.tempoChanges).toEqual([{ atBeat: 32, bpm: 130 }]);
});

test('removeBars closes the gap on all tracks', () => {
  const c = { ...twoTracks(), ...removeBars(twoTracks(), 4, 12) };
  expect(spans(c, 0)).toEqual([[0, 4], [4, 24]]);
  expect(srcs(c, 0)).toEqual([[0, 4], [12, 32]]);
  expect(spans(c, 1)).toEqual([[4, 16]]);
  expect(srcs(c, 1)).toEqual([[4, 16]]);
});

test('clearRange leaves a gap on the chosen tracks only', () => {
  const base = twoTracks();
  const c = { ...base, ...clearRange(base, [base.tracks[0].id], 8, 16) };
  expect(spans(c, 0)).toEqual([[0, 8], [16, 32]]);
  expect(spans(c, 1)).toEqual([[8, 24]]);
});

test('paste overlay replaces what lies underneath and never overlaps', () => {
  const base = twoTracks();
  const clip = copyRange(base, [base.tracks[1].id], 8, 16);
  expect(clip.lengthBeats).toBe(8);
  const c = { ...base, ...paste(base, clip, 4, base.tracks[0].id, 'overlay') };
  expect(spans(c, 0)).toEqual([[0, 4], [4, 12], [12, 32]]);
  expect(c.tracks[0].items[1].source).toEqual(B);
  expect(spans(c, 1)).toEqual([[8, 24]]); // other track untouched
});

test('paste with more tracks than exist below creates tracks', () => {
  const base = twoTracks();
  const clip = copyRange(base, base.tracks.map(t => t.id), 8, 16);
  const c = { ...base, ...paste(base, clip, 0, base.tracks[1].id, 'overlay') };
  expect(c.tracks).toHaveLength(3);
  expect(spans(c, 2)).toEqual([[0, 8]]);
});

test('paste insert pushes all tracks back by the clipboard length', () => {
  const base = twoTracks();
  const clip = copyRange(base, [base.tracks[0].id], 0, 8);
  const c = { ...base, ...paste(base, clip, 16, base.tracks[0].id, 'insert') };
  expect(spans(c, 0)).toEqual([[0, 16], [16, 24], [24, 40]]);
  expect(spans(c, 1)).toEqual([[8, 16], [24, 32]]);
});

test('moveSelection moves a range to another track and time', () => {
  const base = twoTracks();
  const c = { ...base, ...moveSelection(base, [base.tracks[0].id], 0, 8, 32, 1) };
  expect(spans(c, 0)).toEqual([[8, 32]]);
  expect(spans(c, 1)).toEqual([[8, 24], [32, 40]]);
  expect(srcs(c, 1)[1]).toEqual([0, 8]);
});

test('splitAt keeps the source contiguous with a seamless join', () => {
  const base = twoTracks();
  const c = { ...base, ...splitAt(base, [base.tracks[0].id], 12) };
  expect(srcs(c, 0)).toEqual([[0, 12], [12, 32]]);
  expect(c.tracks[0].items[1].join.type).toBe('cut');
});

test('trimItem moves an edge and clears what it covers', () => {
  let c = twoTracks();
  c = { ...c, ...splitAt(c, [c.tracks[0].id], 16) };
  const [, right] = c.tracks[0].items;
  c = { ...c, ...trimItem(c, right.id, 'start', 20) };
  expect(spans(c, 0)).toEqual([[0, 16], [20, 32]]);
  expect(srcs(c, 0)[1]).toEqual([20, 32]);
  c = { ...c, ...trimItem(c, c.tracks[0].items[0].id, 'end', 24) };
  expect(spans(c, 0)).toEqual([[0, 24], [24, 32]]);
  expect(srcs(c, 0)).toEqual([[0, 24], [24, 32]]);
});

test('track operations', () => {
  let c = twoTracks();
  const [t0, t1] = c.tracks;
  c = { ...c, ...updateTrack(c, t1.id, { muted: true, name: 'Trommel', gainDb: -3 }) };
  expect(c.tracks[1]).toMatchObject({ muted: true, name: 'Trommel', gainDb: -3 });
  c = { ...c, ...moveTrack(c, t1.id, 0) };
  expect(c.tracks.map(t => t.id)).toEqual([t1.id, t0.id]);
  c = { ...c, ...removeTrack(c, t1.id) };
  expect(c.tracks.map(t => t.id)).toEqual([t0.id]);
});

test('joins, items, tempo changes, versions and sources', () => {
  let c = twoTracks();
  const it = c.tracks[1].items[0];
  c = { ...c, ...setJoin(c, it.id, { type: 'cut', beats: 0 }) };
  c = { ...c, ...updateItem(c, it.id, { gainDb: -6, fadeIn: 2 }) };
  expect(c.tracks[1].items[0]).toMatchObject({ join: { type: 'cut', beats: 0 }, gainDb: -6, fadeIn: 2 });
  c = { ...c, ...setTempoChange(c, 0, 126) };
  expect(c.targetBpm).toBe(126);
  c = { ...c, ...setTempoChange(c, 16, 130) };
  c = { ...c, ...removeTempoChange(c, 16) };
  expect(c.tempoChanges).toEqual([]);
  expect(usedSources(c)).toEqual([A, B]);
  const v = saveVersion(c, 'erste', new Date(2026, 11, 13));
  const changed = { ...v, ...removeItem(v, it.id) };
  expect(changed.tracks[1].items).toHaveLength(0);
  expect(restoreVersion(changed, 1).tracks[1].items).toHaveLength(1);
});

test('a part pasted into the middle of another crossfades into the continuation', () => {
  let c = newChoreo({ name: 'G', category: 'Garde', startSession: 2026, targetBpm: 120 });
  c = { ...c, ...appendItem(c, c.tracks[0].id, A, 0, 32) };
  const clip = copyRange({ ...c, ...appendItem(c, c.tracks[0].id, B, 0, 8) }, [c.tracks[0].id], 32, 40);
  c = { ...c, ...paste(c, clip, 16, c.tracks[0].id, 'insert') };
  expect(spans(c)).toEqual([[0, 16], [16, 24], [24, 40]]);
  expect(c.tracks[0].items[2].join).toEqual(DEFAULT_TRANSITION);
});

test('a plain split stays seamless', () => {
  let c = newChoreo({ name: 'G', category: 'Garde', startSession: 2026, targetBpm: 120 });
  c = { ...c, ...appendItem(c, c.tracks[0].id, A, 0, 32) };
  c = { ...c, ...splitAt(c, [c.tracks[0].id], 16) };
  expect(c.tracks[0].items[1].join.type).toBe('cut');
});
