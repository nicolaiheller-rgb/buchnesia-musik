import { test, expect } from 'vitest';
import { analyze } from '../../src/core/dsp/analyze';
import { computePeaks } from '../../src/core/dsp/peaks';
import { beatToSec } from '../../src/core/grid';
import { clickTrack, noise, drumLoop } from '../fixtures/synth';

test.each([96, 120, 128, 140, 174])('bpm %i', bpm => {
  expect(analyze(clickTrack({ bpm, seconds: 30 })).grid.bpm).toBeCloseTo(bpm, 0);
});

test('phase', () => {
  const g = analyze(clickTrack({ bpm: 128, seconds: 30, offsetSec: 0.37 })).grid;
  const period = 60 / 128;
  const d = ((g.firstBeatSec - 0.37) % period + period) % period;
  expect(Math.min(d, period - d)).toBeLessThan(0.02);
});

test('downbeat', () => {
  const r = analyze(clickTrack({ bpm: 140, seconds: 30, offsetSec: 0.1, accentEvery: 4 }));
  const period = 60 / 140;
  const t = beatToSec(r.grid, r.grid.downbeat);
  const bar = 4 * period;
  const d = ((t - 0.1) % bar + bar) % bar;
  expect(Math.min(d, bar - d)).toBeLessThan(0.03);
});

test('clean click track is confident', () => {
  expect(analyze(clickTrack({ bpm: 120, seconds: 30 })).needsCheck).toBe(false);
});

test('noise flags check, does not throw', () => {
  expect(analyze(noise(20)).needsCheck).toBe(true);
});

test('silence and empty flag check', () => {
  expect(analyze(clickTrack({ bpm: 120, seconds: 0 })).needsCheck).toBe(true);
  expect(analyze({ ...noise(10), channels: [new Float32Array(441000), new Float32Array(441000)] }).needsCheck).toBe(true);
});

test('peaks', () => {
  const ch = new Float32Array([0, 0.5, -0.25, 0, 1, -1]);
  expect(Array.from(computePeaks(ch, 2))).toEqual([-0.25, 0.5, -1, 1]);
});

test.each([[118, 0.2], [126, 0.05], [140, 0.33]])('drum loop %i BPM', (bpm, off) => {
  const r = analyze(drumLoop(bpm, 40, off));
  expect(r.grid.bpm).toBeCloseTo(bpm, 0);
  expect(r.needsCheck).toBe(false);
  const period = 60 / bpm;
  const d = ((r.grid.firstBeatSec - off) % period + period) % period;
  expect(Math.min(d, period - d)).toBeLessThan(0.02);
});
