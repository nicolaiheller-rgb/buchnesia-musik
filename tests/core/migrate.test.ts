import { test, expect } from 'vitest';
import { migrateChoreo, CHOREO_SCHEMA } from '../../src/core/migrate';
import type { BeatGrid, SourceRef } from '../../src/core/types';
import type { SrcInfo } from '../../src/core/layout';

const g120: BeatGrid = { bpm: 120, firstBeatSec: 0, downbeat: 0, countStyle: '8' };
const g100: BeatGrid = { bpm: 100, firstBeatSec: 0, downbeat: 0, countStyle: '8' };
const fx: BeatGrid = { bpm: 120, firstBeatSec: 0.5, downbeat: 1, countStyle: '8' };
const infos: Record<string, SrcInfo> = {
  'song:a': { grid: g120, durationSec: 60, missing: false },
  'song:b': { grid: g100, durationSec: 60, missing: false },
  'snippet:w': { grid: fx, durationSec: 2, missing: false },
};
const info = (r: SourceRef) => infos[`${r.kind}:${r.id}`];

const v1 = {
  schema: 1, id: 'c1', createdAt: 'x', updatedAt: 'x', name: 'Garde', category: 'Garde', dancers: '', startSession: 2026,
  targetBpm: 120, countOffset: 0, markers: [{ id: 'm', name: 'Hebung', color: 'red', atBeat: 16 }],
  clips: [
    { id: 'k1', source: { kind: 'song', id: 'a' }, startBeat: 0, endBeat: 32, keepTempo: false, gainDb: 0 },
    { id: 'k2', source: { kind: 'song', id: 'b' }, startBeat: 8, endBeat: 24, keepTempo: true, gainDb: -2 },
    { id: 'k3', source: { kind: 'song', id: 'a' }, startBeat: 64, endBeat: 80, keepTempo: false, gainDb: 0 },
  ],
  transitions: [{ type: 'crossfade', beats: 4 }, { type: 'cut', beats: 0 }],
  effects: [{ id: 'e1', snippetId: 'w', atBeat: 12, gainDb: -3 }],
  versions: [{ n: 1, savedAt: 'x', label: 'v1', body: { name: 'Garde', category: 'Garde', dancers: '', startSession: 2026, targetBpm: 120, countOffset: 0, clips: [], transitions: [], effects: [], markers: [] } }],
};

test('v1 clips become one track of back-to-back items with their joins', () => {
  const c = migrateChoreo(structuredClone(v1), info);
  expect(c.schema).toBe(CHOREO_SCHEMA);
  expect(c.tracks[0].name).toBe('Musik');
  const it = c.tracks[0].items;
  expect(it.map(i => [i.at, i.srcStart, i.srcEnd])).toEqual([[0, 0, 32], [32, 8, 24], [48, 64, 80]]);
  expect(it[1].join).toEqual({ type: 'crossfade', beats: 4 });
  expect(it[2].join).toEqual({ type: 'cut', beats: 0 });
  expect(it[1].gainDb).toBe(-2);
  expect(it.every(i => !i.native)).toBe(true);
  expect(c.markers).toEqual(v1.markers);
});

test('keepTempo clips become routine tempo changes over their bars', () => {
  const c = migrateChoreo(structuredClone(v1), info);
  expect(c.tempoChanges).toEqual([{ atBeat: 32, bpm: 100 }, { atBeat: 48, bpm: 120 }]);
});

test('effects become native items on an "Effekte" track covering the whole file', () => {
  const c = migrateChoreo(structuredClone(v1), info);
  const t = c.tracks[1];
  expect(t.name).toBe('Effekte');
  expect(t.items).toHaveLength(1);
  const e = t.items[0];
  expect(e.native).toBe(true);
  expect(e.at).toBeCloseTo(11, 9);         // file start sits 0.5 s (1 beat) before the effect's beat 0
  expect(e.gainDb).toBe(-3);
  expect(e.srcStart).toBeCloseTo(-1, 9);   // file start = 0.5 s before beat 0 at 120 BPM
  expect(e.srcEnd).toBeCloseTo(3, 9);      // file end = 2 s
});

test('versions are migrated too and v2 files pass through', () => {
  const c = migrateChoreo(structuredClone(v1), info);
  expect(c.versions[0].body.tracks).toHaveLength(1);
  expect(migrateChoreo(structuredClone(c), info)).toEqual(c);
});
