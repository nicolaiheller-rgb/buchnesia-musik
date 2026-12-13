import { test, expect } from 'vitest';
import { diffBodies } from '../../src/core/diff';
import { newChoreo, appendItem, splitAt, updateItem, removeItem, bodyOf } from '../../src/core/choreo-ops';

test('diff marks added, removed, changed and same items by id', () => {
  let a = bodyOf(newChoreo({ name: 'G', category: 'Garde', startSession: 2026, targetBpm: 120 }));
  a = appendItem(a, a.tracks[0].id, { kind: 'song', id: 's' }, 0, 16);
  a = appendItem(a, a.tracks[0].id, { kind: 'song', id: 's' }, 32, 48);
  a = appendItem(a, a.tracks[0].id, { kind: 'song', id: 's' }, 64, 80);
  const [i1, i2, i3] = a.tracks[0].items;
  let b = updateItem(a, i2.id, { gainDb: -3 });
  b = removeItem(b, i3.id);
  b = splitAt(b, [b.tracks[0].id], 8);
  const d = diffBodies(a, b);
  expect(d.a[i1.id]).toBe('changed'); // split shortened it
  expect(d.a[i2.id]).toBe('changed');
  expect(d.a[i3.id]).toBe('removed');
  const added = Object.entries(d.b).filter(([, v]) => v === 'added');
  expect(added).toHaveLength(1);
  expect(diffBodies(a, a).a[i1.id]).toBe('same');
});

test('length difference when a source lookup is given', () => {
  let a = bodyOf(newChoreo({ name: 'G', category: 'Garde', startSession: 2026, targetBpm: 120 }));
  a = appendItem(a, a.tracks[0].id, { kind: 'song', id: 's' }, 0, 16);
  const b = appendItem(a, a.tracks[0].id, { kind: 'song', id: 's' }, 16, 24);
  const info = () => ({ grid: { bpm: 120, firstBeatSec: 0, downbeat: 0 as const, countStyle: '8' as const }, durationSec: 100, missing: false });
  expect(diffBodies(a, b, info).lengthDeltaSec).toBeCloseTo(4, 9);
});
