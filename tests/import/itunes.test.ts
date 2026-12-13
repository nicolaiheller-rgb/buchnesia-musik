import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseITunesXml, relPathFromLocation, readTrackBytes, isProtected } from '../../src/import/itunes';
import { MemoryDir } from '../../src/storage/dir';

const xml = readFileSync(new URL('../fixtures/itunes-sample.xml', import.meta.url), 'utf8');
const lib = parseITunesXml(xml);

test('playlists without master, distinguished and folders', () => {
  expect(lib.playlists).toEqual([
    { name: 'Garde', trackIds: [101] },
    { name: 'Schautanz', trackIds: [102, 103] },
  ]);
});

test('tracks', () => {
  const t = lib.tracks.find(t => t.id === 101)!;
  expect(t).toMatchObject({ title: 'Alte Kameraden', artist: 'Blaskapelle Müller', album: 'Märsche', totalTimeMs: 192000, bpm: 116, genre: 'Marsch' });
  expect(t.relPath).toBe('Music/Müller/Album/01 Lied.mp3');
  expect(lib.tracks.find(t => t.id === 103)!.comments).toBe('privat');
});

test('case-insensitive music folder prefix', () => {
  expect(lib.tracks.find(t => t.id === 102)!.relPath).toBe('Music/Tream/Fliegerlied.m4p');
});

test('outside the music folder or not a file', () => {
  expect(lib.tracks.find(t => t.id === 103)!.relPath).toBeNull();
  expect(lib.tracks.find(t => t.id === 104)!.relPath).toBeNull();
});

test('protected tracks are recognised', () => {
  expect(isProtected(lib.tracks.find(t => t.id === 102)!)).toBe(true);
  expect(isProtected(lib.tracks.find(t => t.id === 101)!)).toBe(false);
});

test('relPathFromLocation', () => {
  expect(relPathFromLocation('file://localhost/C:/M/a%20b.mp3', 'file://localhost/C:/M/')).toBe('a b.mp3');
  expect(relPathFromLocation('file://localhost/C:/X/a.mp3', 'file://localhost/C:/M/')).toBeNull();
});

test('readTrackBytes from a Dir', async () => {
  const d = new MemoryDir();
  await d.writeBytes('Music/Müller/Album/01 Lied.mp3', new Uint8Array([7]));
  expect(await readTrackBytes(d, 'Music/Müller/Album/01 Lied.mp3')).toEqual(new Uint8Array([7]));
  expect(await readTrackBytes(d, 'Music/none.mp3')).toBeNull();
});

test('garbage input throws a readable error', () => {
  expect(() => parseITunesXml('<html></html>')).toThrow(/iTunes/);
});
