import { test, expect } from 'vitest';
import { fillNeed, suggestFill } from '../../src/core/fill';
import { defaultLibrary } from '../../src/storage/library-store';
import type { BeatGrid, Library, Snippet, Song } from '../../src/core/types';

const g = (bpm: number): BeatGrid => ({ bpm, firstBeatSec: 0, downbeat: 0, countStyle: '8' });
const song = (id: string, bpm: number, dur = 180): Song => ({ id, file: `Songs/${id}.mp3`, title: id, artist: '', durationSec: dur, categories: ['Garde'], grid: g(bpm), analysis: 'done', needsCheck: false, notes: '', rating: 0, addedAt: '' });
const snip = (id: string, bpm: number, bars: number): Snippet => ({ id, file: `Schnipsel/Marsch/${id}.wav`, name: id, type: 'Marsch', grid: g(bpm), lengthBars: bars, durationSec: (bars * 4 * 60) / bpm, analysis: 'done', needsCheck: false });

test('fillNeed is the time missing to the minimum, or null', () => {
  expect(fillNeed(140, { minSec: 152, toleranceSec: 0, measureFrom: 'fileStart' })).toBeCloseTo(12, 9);
  expect(fillNeed(160, { minSec: 152, toleranceSec: 0, measureFrom: 'fileStart' })).toBeNull();
  expect(fillNeed(10, { toleranceSec: 0, measureFrom: 'fileStart' })).toBeNull();
});

test('suggestions cover the gap in even bars, in tempo, best fit first', () => {
  const lib: Library = { ...defaultLibrary(), songs: [song('Marsch 120', 120), song('Zu schnell', 140), song('Kurz', 121, 5)], snippets: [snip('M4', 120, 4), snip('M8', 122, 8), snip('M6', 118, 6), snip('Schnell', 150, 8)] };
  const s = suggestFill(12, 120, lib); // 12 s at 120 BPM = 6 bars
  const labels = s.map(x => x.label);
  expect(labels).not.toContain('Zu schnell · Takte 1–6');
  expect(labels.some(l => l.startsWith('Schnell'))).toBe(false);
  expect(labels.some(l => l.startsWith('Kurz'))).toBe(false); // song too short for 6 bars
  expect(s[0].bars).toBeGreaterThanOrEqual(6);
  expect(s.findIndex(x => x.label.startsWith('M4'))).toBe(s.length - 1); // too short goes last
  const song120 = s.find(x => x.source.id === 'Marsch 120')!;
  expect([song120.srcStart, song120.srcEnd, song120.bars]).toEqual([0, 24, 6]);
  expect(s.length).toBeLessThanOrEqual(8);
});

test('odd bar needs round up to an even number of bars', () => {
  const lib: Library = { ...defaultLibrary(), songs: [song('A', 120)] };
  expect(suggestFill(9, 120, lib)[0].bars).toBe(6); // 4.5 bars → 5 → 6 (whole 8-counts)
});
