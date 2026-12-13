import { test, expect } from 'vitest';
import { analyze } from '../../src/core/dsp/analyze';
import { beatToSec, secToBeat } from '../../src/core/grid';
import { clickTrack, clicksAt, jumpTimes, drumLoop } from '../fixtures/synth';

test('steady track gets no tempo map', () => {
  const r = analyze(clickTrack({ bpm: 120, seconds: 30, offsetSec: 0.2, accentEvery: 4 }));
  expect(r.tempoVaries).toBe(false);
  expect(r.grid.anchors).toBeUndefined();
  expect(analyze(drumLoop(128, 30)).tempoVaries).toBe(false);
});

test('a tempo jump is tracked beat by beat', () => {
  const times = jumpTimes(120, 132, 16, 40);
  const r = analyze(clicksAt(times, 40));
  expect(r.tempoVaries).toBe(true);
  expect(r.grid.anchors).toBeDefined();
  // every click (after the first bar) sits on a grid beat, and consecutive clicks are consecutive beats
  let worst = 0;
  let prev: number | null = null;
  for (let j = 4; j < times.length - 2; j++) {
    const b = Math.round(secToBeat(r.grid, times[j]));
    worst = Math.max(worst, Math.abs(beatToSec(r.grid, b) - times[j]));
    if (prev !== null) expect(b - prev).toBe(1);
    prev = b;
  }
  expect(worst).toBeLessThan(0.025);
});
