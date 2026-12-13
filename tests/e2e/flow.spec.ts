import { test, expect } from '@playwright/test';
import { clickWav, opfsFiles } from './helpers';

test.describe.configure({ mode: 'serial' });

test('full flow: import, analyse, grid, snippet, routine, edit, export, limits, missing file', async ({ page }) => {
  page.on('pageerror', e => console.log('PAGE ERROR', e.message));
  test.info().annotations.push({ type: 'note', description: 'toasts are printed on failure' });
  page.on('response', r => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.text()); });
  await page.goto('/'); // without the test flag the app does not touch OPFS
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    for await (const k of (root as any).keys()) await root.removeEntry(k, { recursive: true });
  });
  await page.goto('/?testfs=opfs');

  // 8a – empty library
  await expect(page.getByText('Noch keine Songs')).toBeVisible();

  // 8b – import two files (one mono 48 kHz)
  await page.setInputFiles('#song-file-input', [
    { name: 'Click 120.wav', mimeType: 'audio/wav', buffer: clickWav(120, 40) },
    { name: 'Mono 128.wav', mimeType: 'audio/wav', buffer: clickWav(128, 30, 48000, 1) },
  ]);
  await expect(page.getByRole('dialog', { name: /2 Songs hinzufügen/ })).toBeVisible();
  await page.getByRole('dialog').locator('select[aria-label="Kategorie"]').first().selectOption('Garde');
  await page.getByRole('button', { name: /Hinzufügen \(2\)/ }).click();
  const row120 = page.getByRole('row').filter({ hasText: 'Click 120' });
  const row128 = page.getByRole('row').filter({ hasText: 'Mono 128' });
  await expect(row120.locator('[data-col=bpm]')).toHaveText(/^\s*120\s*$/, { timeout: 30_000 });
  await expect(row128.locator('[data-col=bpm]')).toHaveText(/^\s*128\s*$/, { timeout: 30_000 });
  await expect(row128).toContainText('0:30');
  expect((await opfsFiles(page, 'Songs')).map(f => f.name).sort()).toEqual(['Unbekannt - Click 120.wav', 'Unbekannt - Mono 128.wav']);

  // 8c – grid correction
  await row120.getByRole('button', { name: 'Mehr' }).click();
  await page.getByRole('menuitem', { name: /Beat-Raster/ }).click();
  await page.getByLabel('BPM', { exact: true }).fill('121');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(row120.locator('[data-col=bpm]')).toHaveText(/^\s*121\s*$/);
  await row120.getByRole('button', { name: 'Mehr' }).click();
  await page.getByRole('menuitem', { name: /Beat-Raster/ }).click();
  await page.getByLabel('BPM', { exact: true }).fill('120');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(row120.locator('[data-col=bpm]')).toHaveText(/^\s*120\s*$/);

  // 13 – cut a 4-bar Marsch snippet
  await row120.getByRole('button', { name: 'Mehr' }).click();
  await page.getByRole('menuitem', { name: /Als Schnipsel speichern/ }).click();
  await page.getByLabel('Von Takt').fill('1');
  await page.getByLabel('Bis Takt').fill('4');
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('button', { name: /^✂ Schnipsel/ }).click();
  await expect(page.locator('.tile').filter({ hasText: '4 Takte' })).toBeVisible();
  expect((await opfsFiles(page, 'Schnipsel/Marsch')).length).toBe(1);

  // 12 – new routine
  await page.getByRole('button', { name: /Garde/ }).first().click();
  await page.getByRole('button', { name: '＋ Neue Choreo' }).click();
  await page.getByPlaceholder('z. B. Gardetanz').fill('Gardetanz');
  await page.getByRole('button', { name: 'Anlegen' }).click();

  // 14 – editor
  await expect(page.getByRole('heading', { name: 'Gardetanz' })).toBeVisible();
  await page.getByRole('button', { name: '＋ Song-Teil' }).click();
  await page.getByRole('dialog').getByLabel('passt zum Tempo', { exact: false }).uncheck();
  await page.getByRole('dialog').getByRole('button', { name: /Click 120/ }).click();
  await page.getByLabel('Von Takt').fill('1');
  await page.getByLabel('Bis Takt').fill('8');
  await page.getByRole('dialog').getByRole('button', { name: 'Einfügen' }).click();
  const clips = page.locator('.clip');
  await expect(clips).toHaveCount(1);
  const len1 = await page.locator('.len .big').textContent();

  // put the playhead at bar 5 (beat 16 at 16 px per beat) and insert the snippet there
  const ruler = page.getByRole('slider', { name: 'Takte' });
  const box = (await ruler.boundingBox())!;
  await page.mouse.click(box.x + 16 * 16 + 2, box.y + 10);
  await expect(page.getByText(/Takt 5$/)).toBeVisible();
  await page.getByRole('button', { name: '＋ Schnipsel' }).click();
  await page.getByRole('dialog').getByLabel('passt zum Tempo', { exact: false }).uncheck();
  await page.getByRole('dialog').getByRole('button', { name: 'Einfügen' }).first().click();
  await expect(clips).toHaveCount(3);
  await expect(page.locator('.len .big')).not.toHaveText(len1!);
  expect(len1).not.toBe('0:00');

  // delete bar 2 (inside the first clip → splits it) by dragging on the ruler, then undo
  await page.mouse.move(box.x + 4 * 16 + 1, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 8 * 16 + 1, box.y + 10, { steps: 5 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Takte entfernen' }).click();
  await expect(clips).toHaveCount(4);
  await page.keyboard.press('Control+z');
  await expect(clips).toHaveCount(3);

  // hard cut on the first junction
  await page.locator('.junction').first().click();
  await page.getByRole('button', { name: 'Harter Schnitt auf die Eins' }).click();
  await expect(page.locator('.junction.cut')).toHaveCount(1);

  // export
  await expect(page.getByRole('button', { name: '⤓ Exportieren' })).toBeEnabled();
  await page.getByRole('button', { name: '⤓ Exportieren' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Exportieren' }).click();
  await expect(page.getByText('Gespeichert im Musikordner')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Fertig' }).click();
  const exports = await opfsFiles(page, 'Choreos/Garde/2026-27 Gardetanz/Export');
  expect(exports.map(f => f.name)).toEqual(['Buchnesia Nürnberg - Garde - Gardetanz 2026-27.mp3']);
  expect(exports[0].size).toBeGreaterThan(10_000);

  // overview shows renewal badge
  await page.getByRole('button', { name: '‹ Zurück' }).click();
  await expect(page.getByText(/Neu · gültig bis 2027\/28/)).toBeVisible();

  // 15 – time limits turn the badge red; template preview
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await page.getByLabel('Garde Maximum').fill('0:05');
  await page.getByLabel('Garde Maximum').press('Tab');
  const tpl = page.getByLabel('Dateiname');
  await tpl.fill('{Choreo} {Version}');
  await tpl.press('Tab');
  await expect(page.locator('.preview')).toHaveText(/^Gardetanz( v\d+)?\.mp3$/);
  await page.getByRole('button', { name: 'Standard' }).click();
  await expect(page.locator('.preview')).toHaveText('Buchnesia Nürnberg - Garde - Gardetanz 2026-27.mp3');
  await page.getByRole('button', { name: /Garde/ }).first().click();
  await page.getByRole('button', { name: /Gardetanz/ }).click();
  await page.getByRole('button', { name: '✎ Bearbeiten' }).click();
  await expect(page.locator('.len.over')).toBeVisible();

  // missing file
  await page.evaluate(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Buchnesia Musik');
    await (await root.getDirectoryHandle('Songs')).removeEntry('Unbekannt - Click 120.wav');
  });
  await page.reload();
  await page.getByRole('button', { name: /Garde/ }).first().click();
  await page.getByRole('button', { name: /Gardetanz/ }).click();
  await page.getByRole('button', { name: '✎ Bearbeiten' }).click();
  await expect(page.locator('.clip.missing').first()).toBeVisible();
  await expect(page.getByRole('button', { name: '⤓ Exportieren' })).toBeDisabled();
});
