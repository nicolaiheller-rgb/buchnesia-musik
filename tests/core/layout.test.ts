import { test, expect } from 'vitest';
import { tlBeatToSec, tlSecToBeat, tlTempoAt } from '../../src/core/timeline';
import { layout, itemEndBeat, pieces, audibleTracks } from '../../src/core/layout';
import type { BeatGrid, ChoreoBody, Item, SourceRef, Track } from '../../src/core/types';

const g = (bpm: number, extra: Partial<BeatGrid> = {}): BeatGrid => ({ bpm, firstBeatSec: 0, downbeat: 0, countStyle: '8', ...extra });
const info = (r: SourceRef) => ({ a: { grid: g(120), durationSec: 100, missing: false }, w: { grid: g(120), durationSec: 3, missing: false }, m: { grid: g(100, { anchors: [[0, 0], [8, 4], [16, 7.5]] }), durationSec: 100, missing: false } } as Record<string, { grid: BeatGrid; durationSec: number; missing: boolean }>)[r.id];

const item = (p: Partial<Item>): Item => ({ id: Math.random().toString(36), source: { kind: 'song', id: 'a' }, srcStart: 0, srcEnd: 16, at: 0, gainDb: 0, join: { type: 'crossfade', beats: 4 }, fadeIn: 0, fadeOut: 0, native: false, ...p });
const track = (items: Item[], p: Partial<Track> = {}): Track => ({ id: Math.random().toString(36), name: 'T', muted: false, solo: false, gainDb: 0, items, ...p });
const body = (tracks: Track[], p: Partial<ChoreoBody> = {}): ChoreoBody => ({ name: 'x', category: 'Garde', dancers: '', startSession: 2026, targetBpm: 120, countOffset: 0, tracks, tempoChanges: [], markers: [], ...p });

test('routine tempo map converts beats and seconds both ways', () => {
  const c = body([], { tempoChanges: [{ atBeat: 8, bpm: 60 }] });
  expect(tlBeatToSec(c, 4)).toBeCloseTo(2, 9);
  expect(tlBeatToSec(c, 10)).toBeCloseTo(6, 9);
  expect(tlSecToBeat(c, 6)).toBeCloseTo(10, 9);
  expect(tlTempoAt(c, 9)).toBe(60);
  expect(tlBeatToSec(c, -2)).toBeCloseTo(-1, 9);
});

test('length is the end of the last audible item', () => {
  const c = body([track([item({ at: 0, srcEnd: 32 })]), track([item({ at: 40, srcEnd: 16 })], { muted: true })]);
  const L = layout(c, info);
  expect(L.totalBeats).toBe(32);
  expect(L.totalSec).toBeCloseTo(16, 9);
  expect(L.tracks[1].audible).toBe(false);
});

test('solo wins over the rest', () => {
  const c = body([track([item({ at: 0, srcEnd: 32 })]), track([item({ at: 0, srcEnd: 8 })], { solo: true })]);
  expect(audibleTracks(c).map(t => t.items[0].srcEnd)).toEqual([8]);
  expect(layout(c, info).totalBeats).toBe(8);
});

test('native item extends the length by its real duration', () => {
  const c = body([track([item({ at: 0, srcEnd: 16 })]), track([item({ source: { kind: 'snippet', id: 'w' }, at: 14, srcStart: 0, srcEnd: 6, native: true })])], { targetBpm: 60 });
  // 6 source beats at 120 BPM = 3 s; at 60 BPM routine tempo that is 3 timeline beats → ends at 17
  expect(itemEndBeat(c, c.tracks[1].items[0], info)).toBeCloseTo(17, 9);
  expect(layout(c, info).totalBeats).toBeCloseTo(17, 9);
});

test('empty routine has zero length', () => {
  expect(layout(body([]), info)).toMatchObject({ totalBeats: 0, totalSec: 0 });
  expect(layout(body([track([])]), info).totalSec).toBe(0);
});

test('pieces split at source anchors and routine tempo changes', () => {
  const c = body([], { tempoChanges: [{ atBeat: 8, bpm: 100 }] });
  const it = item({ source: { kind: 'song', id: 'm' }, srcStart: 4, srcEnd: 16, at: 0 });
  const p = pieces(c, it, info(it.source)!);
  expect(p.map(x => [x.tl0, x.tl1])).toEqual([[0, 4], [4, 8], [8, 12]]);
  expect(p.map(x => +(x.s1 - x.s0).toFixed(6))).toEqual([2, 1.75, 1.75]); // src 4..8 @120, 8..16 @137
  expect(p.map(x => +(x.o1 - x.o0).toFixed(6))).toEqual([2, 2, 2.4]);     // timeline 0..8 @120, 8..12 @100
  expect(p[2].ratio).toBeCloseTo(1.75 / 2.4, 9);
});

test('tlGrid follows routine tempo changes', async () => {
  const { tlGrid } = await import('../../src/core/timeline');
  const { beatToSec } = await import('../../src/core/grid');
  const c = body([], { tempoChanges: [{ atBeat: 8, bpm: 60 }] });
  const g = tlGrid(c);
  for (const b of [0, 4, 8, 10, 20]) expect(beatToSec(g, b)).toBeCloseTo(tlBeatToSec(c, b), 9);
  expect(tlGrid(body([])).anchors).toBeUndefined();
});
