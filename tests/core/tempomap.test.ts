import { test, expect } from 'vitest';
import type { BeatGrid } from '../../src/core/types';
import { beatToSec, secToBeat, tempoAt, tempoSections, addTempoChange, moveBeat, resetTempoMap } from '../../src/core/grid';
import { cutSnippet } from '../../src/core/snippets';
import { clickTrack } from '../fixtures/synth';

const straight: BeatGrid = { bpm: 120, firstBeatSec: 0.5, downbeat: 0, countStyle: '8' };
const mapped: BeatGrid = { bpm: 120, firstBeatSec: 0, downbeat: 0, countStyle: '8', anchors: [[0, 0], [8, 4], [16, 7.5]] };

test('steady grid is unchanged', () => {
  expect(beatToSec(straight, 4)).toBeCloseTo(2.5, 9);
  expect(secToBeat(straight, 2.5)).toBeCloseTo(4, 9);
  expect(tempoAt(straight, 100)).toBe(120);
  expect(tempoSections(straight)).toEqual([{ fromBeat: 0, bpm: 120 }]);
});

test('anchors map beats piecewise and extrapolate with the edge tempo', () => {
  expect(beatToSec(mapped, 12)).toBeCloseTo(5.75, 9);
  expect(secToBeat(mapped, 5.75)).toBeCloseTo(12, 9);
  expect(beatToSec(mapped, 20)).toBeCloseTo(7.5 + 4 * (3.5 / 8), 9);
  expect(beatToSec(mapped, -2)).toBeCloseTo(-1, 9);
  expect(tempoAt(mapped, 18)).toBeCloseTo(60 * 8 / 3.5, 6);
  expect(tempoSections(mapped).map(s => s.fromBeat)).toEqual([0, 8]);
});

test('addTempoChange keeps earlier beats and switches tempo from the bar', () => {
  const g = addTempoChange({ bpm: 120, firstBeatSec: 0, downbeat: 0, countStyle: '8' }, 16, 130);
  expect(beatToSec(g, 8)).toBeCloseTo(4, 9);
  expect(beatToSec(g, 16)).toBeCloseTo(8, 9);
  expect(beatToSec(g, 17)).toBeCloseTo(8 + 60 / 130, 9);
  expect(tempoSections(g).map(s => [s.fromBeat, Math.round(s.bpm)])).toEqual([[0, 120], [16, 130]]);
});

test('moveBeat moves only that beat', () => {
  const g = moveBeat({ bpm: 120, firstBeatSec: 0, downbeat: 0, countStyle: '8' }, 8, 4.2);
  expect(beatToSec(g, 8)).toBeCloseTo(4.2, 9);
  expect(beatToSec(g, 0)).toBeCloseTo(0, 9);
  expect(beatToSec(g, 16)).toBeCloseTo(8, 9);
});

test('resetTempoMap gives a straight grid with the median tempo', () => {
  const g = resetTempoMap(addTempoChange(addTempoChange(straight, 16, 130), 64, 130));
  expect(g.anchors).toBeUndefined();
  expect(Math.round(g.bpm)).toBe(130);
  expect(beatToSec(g, 0)).toBeCloseTo(0.5, 9);
});

test('a snippet cut from a mapped song keeps its beat positions', () => {
  const audio = clickTrack({ bpm: 120, seconds: 20 });
  const g = addTempoChange({ bpm: 120, firstBeatSec: 0, downbeat: 0, countStyle: '8' }, 8, 100);
  const s = cutSnippet(audio, g, 1, 4); // source beats 4..16, pickup from beat 3
  for (const k of [0, 1, 5, 9, 13]) {
    const srcBeat = 3 + k;
    expect(beatToSec(s.grid, k)).toBeCloseTo(beatToSec(g, srcBeat) - beatToSec(g, 3), 6);
  }
});
