import { test, expect, beforeEach } from 'vitest';
import { prepareImport, commitImport } from '../../src/import/file-import';
import { MemoryDir } from '../../src/storage/dir';
import { initFolder, defaultLibrary } from '../../src/storage/library-store';
import type { Library } from '../../src/core/types';
import { makeMp3 } from '../fixtures/mp3';

let dir: MemoryDir;
let lib: Library;
beforeEach(async () => { dir = new MemoryDir(); await initFolder(dir); lib = defaultLibrary(); });

test('reads title and artist from tags', async () => {
  const [c] = await prepareImport([{ name: 'x.mp3', bytes: makeMp3({ title: 'Fliegerlied', artist: 'Tream' }) }], lib);
  expect(c.title).toBe('Fliegerlied');
  expect(c.artist).toBe('Tream');
  expect(c.durationSec).toBeGreaterThan(0.9);
  expect(c.id).toMatch(/^[0-9a-f]{16}$/);
});

test('falls back to the file name', async () => {
  const [c] = await prepareImport([{ name: 'Marschmusik - Alte Kameraden.mp3', bytes: makeMp3() }], lib);
  expect(c.artist).toBe('Marschmusik');
  expect(c.title).toBe('Alte Kameraden');
  const [d] = await prepareImport([{ name: 'Tusch.mp3', bytes: makeMp3({ seed: 3 }) }], lib);
  expect(d.artist).toBe('');
  expect(d.title).toBe('Tusch');
});

test('flags duplicates within the batch and against the library', async () => {
  const bytes = makeMp3();
  const cs = await prepareImport([{ name: 'a.mp3', bytes }, { name: 'b.mp3', bytes }], lib);
  expect(cs[0].duplicateOf).toBeUndefined();
  expect(cs[1].duplicateOf).toBe(cs[0].id);
  lib = await commitImport(dir, lib, [{ c: cs[0], as: 'song', categories: ['Garde'], duplicate: 'skip' }]);
  const [again] = await prepareImport([{ name: 'c.mp3', bytes }], lib);
  expect(again.duplicateOf).toBe(cs[0].id);
});

test('rejects protected and unsupported files', async () => {
  const cs = await prepareImport([{ name: 'x.m4p', bytes: new Uint8Array(10) }, { name: 'x.txt', bytes: new Uint8Array(10) }], lib);
  expect(cs[0].rejected).toMatch(/kopiergeschützt/);
  expect(cs[1].rejected).toBe('Dateiformat wird nicht unterstützt.');
});

test('rejects files that cannot be parsed', async () => {
  const [c] = await prepareImport([{ name: 'broken.mp3', bytes: new Uint8Array([1, 2, 3]) }], lib);
  expect(c.rejected).toBeTruthy();
});

test('commit writes safe unique names', async () => {
  const cs = await prepareImport([
    { name: 'a.mp3', bytes: makeMp3({ title: 'Was?: Ja/Nein', seed: 1 }) },
    { name: 'b.mp3', bytes: makeMp3({ title: 'Was?: Ja/Nein', seed: 2 }) },
  ], lib);
  lib = await commitImport(dir, lib, cs.map(c => ({ c, as: 'song' as const, categories: ['Garde' as const], session: 2026, duplicate: 'skip' as const })));
  expect(lib.songs.map(s => s.file)).toEqual(['Songs/Unbekannt - Was Ja Nein.mp3', 'Songs/Unbekannt - Was Ja Nein (2).mp3']);
  expect(await dir.exists('Songs/Unbekannt - Was Ja Nein (2).mp3')).toBe(true);
  expect(lib.songs[0]).toMatchObject({ analysis: 'pending', categories: ['Garde'], session: 2026, needsCheck: false });
});

test('commit as snippet', async () => {
  const [c] = await prepareImport([{ name: 'Tusch.mp3', bytes: makeMp3() }], lib);
  lib = await commitImport(dir, lib, [{ c, as: 'snippet', categories: [], snippetType: 'Effekte', duplicate: 'skip' }]);
  expect(lib.snippets[0]).toMatchObject({ file: 'Schnipsel/Effekte/Tusch.mp3', type: 'Effekte', name: 'Tusch', analysis: 'pending' });
});

test('duplicate handling: skip, replace, keep', async () => {
  const bytes = makeMp3({ title: 'A' });
  const [c] = await prepareImport([{ name: 'a.mp3', bytes }], lib);
  lib = await commitImport(dir, lib, [{ c, as: 'song', categories: [], duplicate: 'skip' }]);
  const [d] = await prepareImport([{ name: 'a.mp3', bytes }], lib);
  const skipped = await commitImport(dir, lib, [{ c: d, as: 'song', categories: [], duplicate: 'skip' }]);
  expect(skipped.songs.length).toBe(1);
  const kept = await commitImport(dir, lib, [{ c: d, as: 'song', categories: [], duplicate: 'keep' }]);
  expect(kept.songs.map(s => s.id)).toEqual([c.id, `${c.id}-2`]);
  const replaced = await commitImport(dir, lib, [{ c: d, as: 'song', categories: ['Schautanz'], duplicate: 'replace' }]);
  expect(replaced.songs.length).toBe(1);
  expect(replaced.songs[0].id).toBe(c.id);
  expect(replaced.songs[0].categories).toEqual(['Schautanz']);
  expect((await dir.list('Papierkorb')).length).toBe(1);
});
