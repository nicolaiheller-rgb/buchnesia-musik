import { test, expect } from 'vitest';
import { MemoryDir } from '../../src/storage/dir';
import {
  initFolder, loadLibrary, saveLibrary, backupOnLaunch, latestBackup, rescan, moveToTrash, LibraryCorruptError,
} from '../../src/storage/library-store';

test('initFolder creates the layout', async () => {
  const d = new MemoryDir();
  await initFolder(d);
  const dirs = (await d.list('')).filter(e => e.kind === 'dir' && !e.name.startsWith('.')).map(e => e.name).sort();
  expect(dirs).toEqual(['Choreos', 'Papierkorb', 'Schnipsel', 'Songs']);
  expect((await d.list('Schnipsel')).map(e => e.name).sort()).toEqual(['Effekte', 'Finale', 'Intro', 'Marsch', 'Übergang']);
  expect((await d.list('Choreos')).map(e => e.name).sort()).toEqual(['Garde', 'Schautanz', 'Tanzmariechen']);
  const { library, readOnly } = await loadLibrary(d);
  expect(readOnly).toBe(false);
  expect(library.schema).toBe(1);
  expect(library.settings.clubName).toBe('Buchnesia Nürnberg');
  expect(library.settings.nameTemplate).toBe('{Verein} - {Kategorie} - {Choreo} {Session}');
});

test('initFolder keeps an existing library', async () => {
  const d = new MemoryDir();
  await initFolder(d);
  const { library } = await loadLibrary(d);
  library.settings.clubName = 'X';
  await saveLibrary(d, library, false);
  await initFolder(d);
  expect((await loadLibrary(d)).library.settings.clubName).toBe('X');
});

test('newer schema opens read-only and refuses to save', async () => {
  const d = new MemoryDir();
  await d.writeText('buchnesia.json', '{"schema":2,"songs":[],"snippets":[],"settings":{}}');
  const r = await loadLibrary(d);
  expect(r.readOnly).toBe(true);
  await expect(saveLibrary(d, r.library, r.readOnly)).rejects.toThrow();
});

test('invalid JSON throws LibraryCorruptError', async () => {
  const d = new MemoryDir();
  await d.writeText('buchnesia.json', '{oops');
  await expect(loadLibrary(d)).rejects.toBeInstanceOf(LibraryCorruptError);
});

test('backups keep the newest 10', async () => {
  const d = new MemoryDir();
  await initFolder(d);
  for (let i = 0; i < 12; i++) await backupOnLaunch(d, new Date(2026, 11, 1, 10, 0, i));
  const files = (await d.list('.backup')).map(e => e.name).sort();
  expect(files.length).toBe(10);
  expect(files[0]).toBe('buchnesia-20261201-100002.json');
});

test('rescan finds new and missing files', async () => {
  const d = new MemoryDir();
  await initFolder(d);
  const { library } = await loadLibrary(d);
  library.songs.push({
    id: 'a', file: 'Songs/gone.mp3', title: 'gone', artist: '', durationSec: 1, categories: [],
    analysis: 'done', needsCheck: false, notes: '', rating: 0, addedAt: '',
  });
  await d.writeBytes('Songs/new.mp3', new Uint8Array([1]));
  await d.writeBytes('Songs/readme.txt', new Uint8Array([1]));
  await d.writeBytes('Schnipsel/Marsch/m.wav', new Uint8Array([1]));
  const r = await rescan(d, library);
  expect(r.added.sort()).toEqual(['Schnipsel/Marsch/m.wav', 'Songs/new.mp3']);
  expect(r.missing).toEqual(['Songs/gone.mp3']);
});

test('moveToTrash keeps both files on name clash', async () => {
  const d = new MemoryDir();
  await initFolder(d);
  await d.writeBytes('Songs/a.mp3', new Uint8Array([1]));
  await d.writeBytes('Papierkorb/a.mp3', new Uint8Array([2]));
  const to = await moveToTrash(d, 'Songs/a.mp3');
  expect(to).toBe('Papierkorb/a (2).mp3');
  expect(await d.exists('Songs/a.mp3')).toBe(false);
  expect(await d.readBytes('Papierkorb/a.mp3')).toEqual(new Uint8Array([2]));
});

test('a corrupt library is never backed up and restore finds the last good backup', async () => {
  const d = new MemoryDir();
  await initFolder(d);
  await backupOnLaunch(d, new Date(2026, 11, 1, 10, 0, 0));
  const good = await latestBackup(d);
  await d.writeText('buchnesia.json', '{"schema":1,"songs":[');
  for (let i = 1; i <= 12; i++) await backupOnLaunch(d, new Date(2026, 11, 2, 10, 0, i));
  expect(await latestBackup(d)).toBe(good);
  const goodText = (await d.readText(good!))!;
  expect(() => JSON.parse(goodText)).not.toThrow();
});

test('latestBackup skips unreadable backup files', async () => {
  const d = new MemoryDir();
  await initFolder(d);
  await backupOnLaunch(d, new Date(2026, 11, 1, 10, 0, 0));
  const good = await latestBackup(d);
  await d.writeText('.backup/buchnesia-20261202-100000.json', 'kaputt');
  expect(await latestBackup(d)).toBe(good);
});
