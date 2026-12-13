import { test, expect, beforeEach } from 'vitest';
import { MemoryDir } from '../../src/storage/dir';
import { initFolder } from '../../src/storage/library-store';
import { saveChoreo, loadChoreo, listChoreos, deleteChoreo } from '../../src/storage/choreo-store';
import { newChoreo } from '../../src/core/choreo-ops';

let dir: MemoryDir;
beforeEach(async () => { dir = new MemoryDir(); await initFolder(dir); });

test('save and load', async () => {
  const ch = newChoreo({ name: 'Gardetanz', category: 'Garde', startSession: 2026, targetBpm: 124 });
  const path = await saveChoreo(dir, ch);
  expect(path).toBe('Choreos/Garde/2026-27 Gardetanz/choreo.json');
  expect((await loadChoreo(dir, path)).id).toBe(ch.id);
});

test('renaming moves the folder and keeps exports', async () => {
  const ch = newChoreo({ name: 'Gardetanz', category: 'Garde', startSession: 2026, targetBpm: 124 });
  await saveChoreo(dir, ch);
  await dir.writeBytes('Choreos/Garde/2026-27 Gardetanz/Export/x.mp3', new Uint8Array([1]));
  const path = await saveChoreo(dir, { ...ch, name: 'Garde neu', startSession: 2027 });
  expect(path).toBe('Choreos/Garde/2027-28 Garde neu/choreo.json');
  expect(await dir.exists('Choreos/Garde/2027-28 Garde neu/Export/x.mp3')).toBe(true);
  expect(await dir.exists('Choreos/Garde/2026-27 Gardetanz')).toBe(false);
  expect((await listChoreos(dir)).length).toBe(1);
});

test('two routines with the same name get separate folders', async () => {
  const a = newChoreo({ name: 'Tanz', category: 'Schautanz', startSession: 2026, targetBpm: 128 });
  const b = newChoreo({ name: 'Tanz', category: 'Schautanz', startSession: 2026, targetBpm: 128 });
  expect(await saveChoreo(dir, a)).toBe('Choreos/Schautanz/2026-27 Tanz/choreo.json');
  expect(await saveChoreo(dir, b)).toBe('Choreos/Schautanz/2026-27 Tanz (2)/choreo.json');
  expect(await saveChoreo(dir, a)).toBe('Choreos/Schautanz/2026-27 Tanz/choreo.json');
});

test('broken files are listed with an error', async () => {
  await dir.writeText('Choreos/Garde/kaputt/choreo.json', '{nope');
  const list = await listChoreos(dir);
  expect(list).toEqual([{ path: 'Choreos/Garde/kaputt/choreo.json', error: 'Datei beschädigt' }]);
});

test('delete moves to trash', async () => {
  const ch = newChoreo({ name: 'Weg', category: 'Tanzmariechen', startSession: 2026, targetBpm: 132 });
  const path = await saveChoreo(dir, ch);
  await deleteChoreo(dir, path);
  expect(await dir.exists('Choreos/Tanzmariechen/2026-27 Weg')).toBe(false);
  expect((await dir.list('Papierkorb')).map(e => e.name)).toEqual(['2026-27 Weg']);
});

test('a routine from a newer app version is never overwritten', async () => {
  const ch = newChoreo({ name: 'Zukunft', category: 'Garde', startSession: 2026, targetBpm: 124 });
  const path = await saveChoreo(dir, ch);
  const newer = JSON.stringify({ ...ch, schema: 3, extra: 'neu' });
  await dir.writeText(path, newer);
  const loaded = await loadChoreo(dir, path);
  await expect(saveChoreo(dir, { ...loaded, name: 'Geändert' })).rejects.toThrow(/neueren Version/);
  expect(await dir.readText(path)).toBe(newer);
});

test('a v1 routine on disk loads migrated and saves as v2', async () => {
  const v1 = { schema: 1, id: 'old', createdAt: 'x', updatedAt: 'x', name: 'Alt', category: 'Garde', dancers: '', startSession: 2025, targetBpm: 124, countOffset: 0,
    clips: [{ id: 'k', source: { kind: 'song', id: 's' }, startBeat: 0, endBeat: 16, keepTempo: false, gainDb: 0 }], transitions: [], effects: [], markers: [], versions: [] };
  await dir.writeText('Choreos/Garde/2025-26 Alt/choreo.json', JSON.stringify(v1));
  const c = await loadChoreo(dir, 'Choreos/Garde/2025-26 Alt/choreo.json');
  expect(c.schema).toBe(2);
  expect(c.tracks[0].items).toHaveLength(1);
  const path = await saveChoreo(dir, c);
  expect(JSON.parse((await dir.readText(path))!).schema).toBe(2);
});
