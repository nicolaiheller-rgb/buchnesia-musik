import { test, expect } from 'vitest';
import { beatToSec, secToBeat, barStartBeat, nearestBarBeat, countAt, tapTempo } from '../../src/core/grid';
import type { BeatGrid } from '../../src/core/types';

const g: BeatGrid = { bpm: 120, firstBeatSec: 0.25, downbeat: 1, countStyle: '8' };

test('beat <-> sec', () => {
  expect(beatToSec(g, 0)).toBeCloseTo(0.25);
  expect(beatToSec(g, 4)).toBeCloseTo(2.25);
  expect(secToBeat(g, 2.25)).toBeCloseTo(4);
});
test('bars', () => {
  expect(barStartBeat(g, 0)).toBe(1);
  expect(barStartBeat(g, 2)).toBe(9);
  expect(nearestBarBeat(g, 6)).toBe(5);
  expect(nearestBarBeat(g, 7.5)).toBe(9);
});
test('tap tempo', () => {
  expect(tapTempo([0, 0.5, 1.0, 1.5, 2.0])).toBeCloseTo(120, 1);
  expect(tapTempo([0, 0.5])).toBeNull();
});
test('counts', () => {
  expect(countAt(0, 4)).toBe(5);
  expect(countAt(4, 4)).toBe(1);
  expect(countAt(11, 4)).toBe(8);
  expect(countAt(0, 0)).toBe(1);
});
