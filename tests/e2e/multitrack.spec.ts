import { test, expect, type Page } from '@playwright/test';
import { clickWav, opfsFiles } from './helpers';

const PPB = 16; // default zoom: pixels per beat

async function laneDrag(page: Page, lane: number, fromBeat: number, toBeat: number) {
  const box = (await page.locator('.lane').nth(lane).boundingBox())!;
  const y = box.y + box.height - 3; // below the parts, on the empty lane
  await page.mouse.move(box.x + fromBeat * PPB + 1, y);
  await page.mouse.down();
  await page.mouse.move(box.x + toBeat * PPB + 1, y, { steps: 6 });
  await page.mouse.up();
}
async function laneClick(page: Page, lane: number, beat: number) {
  const box = (await page.locator('.lane').nth(lane).boundingBox())!;
  await page.mouse.click(box.x + beat * PPB + 2, box.y + box.height - 3);
}
async function rulerDrag(page: Page, fromBeat: number, toBeat: number) {
  const box = (await page.getByRole('slider', { name: 'Takte' }).boundingBox())!;
  await page.mouse.move(box.x + fromBeat * PPB + 1, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + toBeat * PPB + 1, box.y + 10, { steps: 6 });
  await page.mouse.up();
}
const leftOf = (page: Page, lane: number, i: number) =>
  page.locator('.lane').nth(lane).locator('.item').nth(i).evaluate(el => parseFloat((el as HTMLElement).style.left));

test('multi-track: tracks, cut & paste across tracks, remove bars, tempo change, fill, compare, export', async ({ page }) => {
  page.on('pageerror', e => console.log('PAGE ERROR', e.message));
  await page.goto('/');
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    for await (const k of (root as any).keys()) await root.removeEntry(k, { recursive: true });
  });
  await page.goto('/?testfs=opfs');

  await page.setInputFiles('#song-file-input', [{ name: 'Click 120.wav', mimeType: 'audio/wav', buffer: clickWav(120, 60) }]);
  await page.getByRole('dialog').locator('select[aria-label="Kategorie"]').first().selectOption('Garde');
  await page.getByRole('button', { name: /Hinzufügen \(1\)/ }).click();
  const row = page.getByRole('row').filter({ hasText: 'Click 120' });
  await expect(row.locator('[data-col=bpm]')).toHaveText(/^\s*120\s*$/, { timeout: 30_000 });

  // a 4-bar snippet for the second track
  await row.getByRole('button', { name: 'Mehr' }).click();
  await page.getByRole('menuitem', { name: /Als Schnipsel speichern/ }).click();
  await page.getByLabel('Von Takt').fill('1');
  await page.getByLabel('Bis Takt').fill('4');
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // a minimum length so the routine is too short
  await page.getByRole('button', { name: /Einstellungen/ }).click();
  await page.getByLabel('Garde Minimum').fill('0:40');
  await page.getByLabel('Garde Minimum').press('Tab');

  await page.getByRole('button', { name: /Garde/ }).first().click();
  await page.getByRole('button', { name: '＋ Neue Choreo' }).click();
  await page.getByPlaceholder('z. B. Gardetanz').fill('Mehrspur');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('heading', { name: 'Mehrspur' })).toBeVisible();

  // track 1: bars 1–8 of the song
  await page.getByRole('button', { name: '＋ Song-Teil' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Click 120/ }).click();
  await page.getByLabel('Von Takt').fill('1');
  await page.getByLabel('Bis Takt').fill('8');
  await page.getByRole('dialog').getByRole('button', { name: 'Einfügen' }).click();
  await expect(page.locator('.lane').nth(0).locator('.item')).toHaveCount(1);

  // track 2: the snippet at bar 9
  await page.getByRole('button', { name: '＋ Spur hinzufügen' }).click();
  await expect(page.locator('.lane')).toHaveCount(2);
  await laneClick(page, 1, 32);
  await expect(page.getByText(/Takt 9$/)).toBeVisible();
  await page.getByRole('button', { name: '＋ Schnipsel' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Einfügen' }).first().click();
  await expect(page.locator('.lane').nth(1).locator('.item')).toHaveCount(1);
  expect(await leftOf(page, 1, 0)).toBe(32 * PPB);

  // cut bars 3–4 of track 1 (leaves a gap), paste at bar 7 → everything after moves back on all tracks
  await laneDrag(page, 0, 8, 16);
  await expect(page.locator('.lane').nth(0).locator('.range')).toBeVisible();
  await page.keyboard.press('Control+x');
  await expect(page.locator('.lane').nth(0).locator('.item')).toHaveCount(2);
  await laneClick(page, 0, 24);
  await expect(page.getByText(/Takt 7$/)).toBeVisible();
  await page.keyboard.press('Control+v');
  await expect(page.locator('.lane').nth(0).locator('.item')).toHaveCount(4);
  await expect.poll(() => leftOf(page, 1, 0)).toBe(40 * PPB);

  // undo / redo keep working
  await page.keyboard.press('Control+z');
  await expect.poll(() => leftOf(page, 1, 0)).toBe(32 * PPB);
  await page.keyboard.press('Control+y');
  await expect.poll(() => leftOf(page, 1, 0)).toBe(40 * PPB);

  // „Takte entfernen“ on bars 3–4 (the gap left by Ctrl+X) closes it on all tracks
  await rulerDrag(page, 8, 16);
  await page.getByRole('button', { name: 'Takte entfernen' }).click();
  await expect.poll(() => leftOf(page, 1, 0)).toBe(32 * PPB);

  // drag the track-2 part 4 bars later
  const part = page.locator('.lane').nth(1).locator('.item').first();
  const pb = (await part.boundingBox())!;
  await page.mouse.move(pb.x + pb.width / 2, pb.y + 20);
  await page.mouse.down();
  await page.mouse.move(pb.x + pb.width / 2 + 16 * PPB, pb.y + 20, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => leftOf(page, 1, 0)).toBe(48 * PPB);

  // tempo change from bar 5
  const rb = (await page.getByRole('slider', { name: 'Takte' }).boundingBox())!;
  await page.mouse.click(rb.x + 16 * PPB + 2, rb.y + 10);
  page.once('dialog', d => void d.accept('126'));
  await page.getByRole('button', { name: '♩ Tempo ab hier' }).click();
  await expect(page.locator('.tempo')).toHaveText(/126/);

  // save a version, then fill up to the minimum length
  page.once('dialog', d => void d.accept('vor Auffüllen'));
  await page.getByRole('button', { name: 'Als Version speichern' }).click();
  await expect(page.getByText(/Version v1 gespeichert/)).toBeVisible();
  await expect(page.locator('.len.under')).toBeVisible();
  const before = await page.locator('.len .big').textContent();
  await page.getByRole('button', { name: 'Auffüllen…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Einfügen' }).first().click();
  await expect(page.locator('.len .big')).not.toHaveText(before!);

  // compare the version with the current state
  await page.waitForTimeout(1300); // autosave
  await page.getByRole('button', { name: '‹ Zurück' }).click();
  await page.getByRole('button', { name: 'Versionen vergleichen' }).click();
  const cmp = page.getByRole('dialog', { name: 'Versionen vergleichen' });
  await expect(cmp.locator('.it.added').first()).toBeVisible();
  await expect(cmp.getByText(/B ist .* länger/)).toBeVisible();
  await cmp.getByRole('button', { name: 'Schließen' }).click();

  // export still works
  await page.getByRole('button', { name: '⤓ Exportieren' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Exportieren' }).click();
  await expect(page.getByText('Gespeichert im Musikordner')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Fertig' }).click();
  const exports = await opfsFiles(page, 'Choreos/Garde/2026-27 Mehrspur/Export');
  expect(exports).toHaveLength(1);
  expect(exports[0].size).toBeGreaterThan(10_000);
});
