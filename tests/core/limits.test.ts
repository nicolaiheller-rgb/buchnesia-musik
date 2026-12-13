import { test, expect } from 'vitest';
import { evaluateLength, defaultRuleSet, type Limit } from '../../src/core/limits';
import { firstSoundSec, measuredLength } from '../../src/core/dsp/silence';

const L = (o: Partial<Limit>): Limit => ({ toleranceSec: 0, measureFrom: 'fileStart', ...o });
test('no limits', () => expect(evaluateLength(200, L({}))).toBe('none'));
test('inside', () => expect(evaluateLength(170, L({ minSec: 150, maxSec: 180 }))).toBe('ok'));
test('near max', () => expect(evaluateLength(176, L({ minSec: 150, maxSec: 180 }))).toBe('near'));
test('near min', () => expect(evaluateLength(152, L({ minSec: 150, maxSec: 180 }))).toBe('near'));
test('over', () => expect(evaluateLength(181, L({ maxSec: 180 }))).toBe('over'));
test('tolerance', () => expect(evaluateLength(182, L({ maxSec: 180, toleranceSec: 3 }))).toBe('near'));
test('under only min', () => expect(evaluateLength(100, L({ minSec: 150 }))).toBe('under'));
test('default rule set is empty', () => {
  const r = defaultRuleSet();
  expect(r.id).toBe('standard');
  expect(r.limits.Garde).toEqual({ toleranceSec: 0, measureFrom: 'firstSound' });
});
test('first sound', () => {
  const ch = new Float32Array(44100); ch[22050] = 0.5;
  expect(firstSoundSec([ch], 44100)).toBeCloseTo(0.5, 3);
  expect(firstSoundSec([new Float32Array(10)], 44100)).toBe(0);
});
test('measured length', () => {
  const ch = new Float32Array(44100); ch[22050] = 0.5;
  expect(measuredLength([ch], 44100, 'fileStart')).toBeCloseTo(1, 5);
  expect(measuredLength([ch], 44100, 'firstSound')).toBeCloseTo(0.5, 3);
});
