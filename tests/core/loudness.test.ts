import { test, expect } from 'vitest';
import { integratedLufs, gainDb, limitPeak } from '../../src/core/dsp/loudness';
import { sine, noise } from '../fixtures/synth';

test('997 Hz stereo sine at -20 dBFS peak measures -20 LUFS', () => {
  expect(integratedLufs(sine(10, 997, 0, 44100, 0.1))).toBeCloseTo(-20, 0);
  expect(Math.abs(integratedLufs(sine(10, 997, 0, 44100, 0.1)) + 20)).toBeLessThan(0.3);
});

test('silence is -Infinity', () => {
  const s = sine(5, 997, 0, 44100, 0);
  expect(integratedLufs(s)).toBe(-Infinity);
});

test('gainDb shifts loudness by the same amount', () => {
  const a = sine(5, 997, 0, 44100, 0.1);
  expect(integratedLufs(gainDb(a, -6))).toBeCloseTo(integratedLufs(a) - 6, 1);
});

test('limiter keeps peaks under the ceiling', () => {
  const loud = gainDb(noise(5), 12);
  const out = limitPeak(loud, -1);
  let peak = 0;
  for (const ch of out.channels) for (const v of ch) peak = Math.max(peak, Math.abs(v));
  expect(20 * Math.log10(peak)).toBeLessThanOrEqual(-1 + 0.05);
  expect(out.channels[0].length).toBe(loud.channels[0].length);
});
