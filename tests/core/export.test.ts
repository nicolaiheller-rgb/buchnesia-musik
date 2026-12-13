import { test, expect, beforeEach } from 'vitest';
import { parseBuffer } from 'music-metadata';
import { encodeWav16 } from '../../src/core/dsp/wav';
import { encodeMp3 } from '../../src/export/mp3';
import { exportChoreo, exportBlockers, choreoLimit } from '../../src/export/export';
import { choreoFolder } from '../../src/core/paths';
import { appendItem, newChoreo, saveVersion } from '../../src/core/choreo-ops';
import { integratedLufs } from '../../src/core/dsp/loudness';
import { MemoryDir } from '../../src/storage/dir';
import { initFolder, defaultLibrary } from '../../src/storage/library-store';
import type { Choreo, Library } from '../../src/core/types';
import { sine } from '../fixtures/synth';

test('wav header and length', () => {
  const a = sine(1, 440, 0, 44100, 1);
  const w = encodeWav16(a);
  const dv = new DataView(w.buffer);
  expect(new TextDecoder().decode(w.slice(0, 4))).toBe('RIFF');
  expect(new TextDecoder().decode(w.slice(8, 12))).toBe('WAVE');
  expect(dv.getUint16(22, true)).toBe(2);
  expect(dv.getUint32(24, true)).toBe(44100);
  expect(dv.getUint16(34, true)).toBe(16);
  expect(w.length).toBe(44 + 44100 * 4);
  for (let i = 44; i < w.length; i += 2) {
    const v = dv.getInt16(i, true);
    expect(v).toBeGreaterThanOrEqual(-32768);
    expect(v).toBeLessThanOrEqual(32767);
  }
});

test('mp3 encodes with tags', async () => {
  const mp3 = await encodeMp3(sine(2, 440), { title: 'Gardetanz', artist: 'Buchnesia Nürnberg', album: 'Garde 2026/27', year: 2026, comment: 'v3' });
  const meta = await parseBuffer(mp3, { mimeType: 'audio/mpeg' }, { duration: true });
  expect(meta.common.title).toBe('Gardetanz');
  expect(meta.common.artist).toBe('Buchnesia Nürnberg');
  expect(meta.common.album).toBe('Garde 2026/27');
  expect(meta.format.bitrate).toBe(320000);
  expect(meta.format.sampleRate).toBe(44100);
  expect(meta.format.numberOfChannels).toBe(2);
  expect(meta.format.duration!).toBeGreaterThan(1.9);
});

let dir: MemoryDir;
let lib: Library;
let ch: Choreo;
beforeEach(async () => {
  dir = new MemoryDir();
  await initFolder(dir);
  lib = defaultLibrary();
  lib.songs.push({ id: 'A', file: 'Songs/Alte Kameraden.mp3', title: 'Alte Kameraden', artist: '', durationSec: 100, categories: [], analysis: 'done', needsCheck: false, notes: '', rating: 0, addedAt: '' });
  ch = { ...newChoreo({ name: 'Gardetanz', category: 'Garde', startSession: 2026, targetBpm: 124 }) };
  ch = { ...ch, ...appendItem(ch, ch.tracks[0].id, { kind: 'song', id: 'A' }, 0, 16) };
});

test('folder name', () => {
  expect(choreoFolder(ch)).toBe('Choreos/Garde/2026-27 Gardetanz');
});

test('export writes named files, numbered on repeat, with tags', async () => {
  const calls: unknown[] = [];
  const stub = async (_a: unknown, tags: unknown) => { calls.push(tags); return new Uint8Array([1, 2, 3]); };
  const audio = sine(10, 440);
  const r1 = await exportChoreo(dir, ch, lib, audio, { mp3: true, wav: false }, stub);
  expect(r1.files).toEqual(['Choreos/Garde/2026-27 Gardetanz/Export/Buchnesia Nürnberg - Garde - Gardetanz 2026-27.mp3']);
  const r2 = await exportChoreo(dir, ch, lib, audio, { mp3: true, wav: true }, stub);
  expect(r2.files).toEqual([
    'Choreos/Garde/2026-27 Gardetanz/Export/Buchnesia Nürnberg - Garde - Gardetanz 2026-27 (2).mp3',
    'Choreos/Garde/2026-27 Gardetanz/Export/Buchnesia Nürnberg - Garde - Gardetanz 2026-27.wav',
  ]);
  expect(calls[0]).toMatchObject({ title: 'Gardetanz', artist: 'Buchnesia Nürnberg', album: 'Garde 2026/27', year: 2026, comment: 'v0' });
  const v = saveVersion(ch, 'x', new Date());
  const r3 = await exportChoreo(dir, v, lib, audio, { mp3: true, wav: false, template: '{Choreo} {Version}' }, stub);
  expect(r3.files[0]).toBe('Choreos/Garde/2026-27 Gardetanz/Export/Gardetanz v1.mp3');
});

test('limit status from the rule set and override', async () => {
  const stub = async () => new Uint8Array([1]);
  lib.settings.ruleSets[0].limits.Garde = { maxSec: 6, toleranceSec: 0, measureFrom: 'fileStart' };
  const r = await exportChoreo(dir, ch, lib, sine(10, 440), { mp3: true, wav: false }, stub);
  expect(r.limitStatus).toBe('over');
  const ov = { ...ch, limitOverride: { maxSec: 20 } };
  expect(choreoLimit(ov, lib).maxSec).toBe(20);
  const r2 = await exportChoreo(dir, ov, lib, sine(10, 440), { mp3: true, wav: false }, stub);
  expect(r2.limitStatus).toBe('ok');
});

test('blockers name missing files', () => {
  expect(exportBlockers(ch, lib, () => false)).toEqual([]);
  expect(exportBlockers(ch, lib, () => true)).toEqual(['Datei fehlt: Songs/Alte Kameraden.mp3']);
  const ghost = { ...ch, tracks: [{ ...ch.tracks[0], items: [{ ...ch.tracks[0].items[0], source: { kind: 'song' as const, id: 'nope' } }] }] };
  expect(exportBlockers(ghost, lib, () => false)).toEqual(['Quelle nicht mehr in der Bibliothek']);
  expect(exportBlockers({ ...ch, tracks: [{ ...ch.tracks[0], items: [] }] }, lib, () => false)).toEqual(['Die Choreo ist noch leer.']);
});

test('export is normalized to the target loudness with a peak ceiling', async () => {
  let got: Float32Array | null = null;
  let lufs = 0;
  const grab = async (a: import('../../src/core/types').Audio) => { got = a.channels[0]; lufs = integratedLufs(a); return new Uint8Array(10); };
  const quiet = sine(10, 997, 0, 44100, 0.05);
  await exportChoreo(dir, ch, lib, quiet, { mp3: true, wav: false }, grab);
  expect(Math.abs(lufs - -14)).toBeLessThan(0.5);
  const loud = sine(10, 997, 0, 44100, 0.99);
  await exportChoreo(dir, ch, { ...lib, settings: { ...lib.settings, loudness: { match: true, exportLufs: -8 } } }, loud, { mp3: true, wav: false }, grab);
  let peak = 0;
  for (const v of got!) peak = Math.max(peak, Math.abs(v));
  expect(20 * Math.log10(peak)).toBeLessThanOrEqual(-0.95);
  // switched off: audio goes out untouched
  await exportChoreo(dir, ch, { ...lib, settings: { ...lib.settings, loudness: { match: false, exportLufs: -14 } } }, quiet, { mp3: true, wav: false }, grab);
  expect(got![1000]).toBe(quiet.channels[0][1000]);
});
