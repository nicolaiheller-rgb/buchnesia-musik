import { test, expect } from 'vitest';
import { ashWednesday, sessionOf, sessionLabel, sessionSlug, renewalStatus } from '../../src/core/session';

test('ash wednesday', () => {
  expect(ashWednesday(2026).toISOString().slice(0, 10)).toBe('2026-02-18');
  expect(ashWednesday(2027).toISOString().slice(0, 10)).toBe('2027-02-10');
});
test('sessionOf', () => {
  expect(sessionOf(new Date(2026, 10, 11))).toBe(2026);
  expect(sessionOf(new Date(2026, 5, 1))).toBe(2026);
  expect(sessionOf(new Date(2027, 1, 10))).toBe(2026); // Ash Wednesday still belongs to old session
  expect(sessionOf(new Date(2027, 1, 11))).toBe(2027);
  expect(sessionOf(new Date(2026, 0, 15))).toBe(2025);
});
test('labels', () => {
  expect(sessionLabel(2026)).toBe('2026/27');
  expect(sessionSlug(2099)).toBe('2099-00');
});
test('renewal', () => {
  expect(renewalStatus(2026, 2026)).toBe('neu');
  expect(renewalStatus(2026, 2027)).toBe('letzte');
  expect(renewalStatus(2026, 2028)).toBe('erneuern');
  expect(renewalStatus(2026, 2025)).toBe('neu');
  expect(renewalStatus(2026, 2027, 3)).toBe('neu');
  expect(renewalStatus(2026, 2028, 3)).toBe('letzte');
});
