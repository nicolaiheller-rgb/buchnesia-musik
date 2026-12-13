import { test, expect } from 'vitest';
import { cutSnippet, saveSnippet } from '../../src/core/snippets';
import { beatToSec } from '../../src/core/grid';
import { MemoryDir } from '../../src/storage/dir';
import { initFolder, defaultLibrary } from '../../src/storage/library-store';
import type { BeatGrid } from '../../src/core/types';
import { clickTrack, onsets } from '../fixtures/synth';

const SR = 44100;
const g: BeatGrid = { bpm: 120, firstBeatSec: 0.3, downbeat: 1, countStyle: '8' };
const audio = clickTrack({ bpm: 120, seconds: 30, offsetSec: 0.3 });

test('cut 4 bars with a one-beat pickup', () => {
  const s = cutSnippet(audio, g, 4, 8);
  expect(s.lengthBars).toBe(4);
  // bar 4 starts at source beat 1 + 16 = 17 → 0.3 + 8.5 = 8.8 s; pickup starts one beat earlier (8.3 s)
  expect(s.grid.bpm).toBe(120);
  expect(beatToSec(s.grid, s.grid.downbeat)).toBeCloseTo(0.5, 3);
  expect(s.audio.durationSec).toBeCloseTo(8.5, 2);
  const on = onsets(s.audio.channels[0], SR);
  expect(on.some(t => Math.abs(t - 0.5) < 0.002)).toBe(true);
});

test('cut at the start has no pickup', () => {
  const g0: BeatGrid = { ...g, firstBeatSec: 0, downbeat: 0 };
  const s = cutSnippet(clickTrack({ bpm: 120, seconds: 30 }), g0, 0, 2);
  expect(beatToSec(s.grid, s.grid.downbeat)).toBeCloseTo(0, 3);
  expect(s.audio.durationSec).toBeCloseTo(4, 2);
});

test('saveSnippet writes a WAV and an index entry', async () => {
  const dir = new MemoryDir();
  await initFolder(dir);
  const s = cutSnippet(audio, g, 4, 8);
  const lib = await saveSnippet(dir, defaultLibrary(), { ...s, name: 'Marsch: 4 Takte', type: 'Marsch', sourceSongId: 'A' });
  expect(lib.snippets[0]).toMatchObject({ file: 'Schnipsel/Marsch/Marsch 4 Takte.wav', name: 'Marsch: 4 Takte', type: 'Marsch', lengthBars: 4, sourceSongId: 'A', analysis: 'done', needsCheck: false });
  expect(lib.snippets[0].grid).toEqual(s.grid);
  const bytes = await dir.readBytes('Schnipsel/Marsch/Marsch 4 Takte.wav');
  expect(bytes!.length).toBe(44 + s.audio.channels[0].length * 4);
});
