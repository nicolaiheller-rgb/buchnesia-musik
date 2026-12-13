import { test, expect } from 'vitest';
import { createHistory } from '../../src/core/history';

test('undo / redo', () => {
  const h = createHistory(0);
  h.push(1); h.push(2); h.push(3);
  expect(h.undo()).toBe(2);
  expect(h.undo()).toBe(1);
  expect(h.canRedo).toBe(true);
  expect(h.redo()).toBe(2);
  h.push(9);
  expect(h.canRedo).toBe(false);
  expect(h.get()).toBe(9);
  expect(h.undo()).toBe(2);
});

test('limit and bounds', () => {
  const h = createHistory(0, 3);
  for (let i = 1; i <= 10; i++) h.push(i);
  expect(h.undo()).toBe(9);
  expect(h.undo()).toBe(8);
  expect(h.canUndo).toBe(true);
  expect(h.undo()).toBe(7);
  expect(h.canUndo).toBe(false);
  expect(h.undo()).toBe(7);
});
