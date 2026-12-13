import { test, expect } from 'vitest';
import { safeFileName, uniquePath, applyTemplate } from '../../src/core/filenames';
import { MemoryDir } from '../../src/storage/dir';

test('strips windows-invalid characters, replacing them with spaces', () => {
  expect(safeFileName('AC/DC: Highway?')).toBe('AC DC Highway');
  expect(safeFileName('Was?: Ja/Nein')).toBe('Was Ja Nein');
});
test('keeps umlauts and dashes', () => expect(safeFileName('Rückwärts – Ölfass')).toBe('Rückwärts – Ölfass'));
test('reserved names', () => {
  expect(safeFileName('CON')).toBe('CON_');
  expect(safeFileName('lpt1')).toBe('lpt1_');
  expect(safeFileName('Conrad')).toBe('Conrad');
});
test('trailing dots and spaces', () => expect(safeFileName('name. ')).toBe('name'));
test('max length', () => expect(safeFileName('x'.repeat(300)).length).toBe(120));
test('empty falls back', () => expect(safeFileName('???')).toBe('Unbenannt'));
test('template', () => {
  expect(applyTemplate('{Verein} - {Kategorie} - {Choreo} {Session}',
    { Verein: 'Buchnesia Nürnberg', Kategorie: 'Garde', Choreo: 'Gardetanz', Session: '2026-27', Version: 'v3' }))
    .toBe('Buchnesia Nürnberg - Garde - Gardetanz 2026-27');
  expect(applyTemplate('{Choreo} {Version}', { Verein: '', Kategorie: '', Choreo: 'A/B', Session: '', Version: 'v1' }))
    .toBe('A B v1');
});
test('uniquePath', async () => {
  const d = new MemoryDir();
  expect(await uniquePath(d, 'Songs/a.mp3')).toBe('Songs/a.mp3');
  await d.writeBytes('Songs/a.mp3', new Uint8Array([1]));
  expect(await uniquePath(d, 'Songs/a.mp3')).toBe('Songs/a (2).mp3');
  await d.writeBytes('Songs/a (2).mp3', new Uint8Array([1]));
  expect(await uniquePath(d, 'Songs/a.mp3')).toBe('Songs/a (3).mp3');
});
