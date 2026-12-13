import { test, expect, type Page } from '@playwright/test';

/** 16-bit PCM WAV with clicks on every beat (accent on every 4th). */
function clickWav(bpm: number, seconds: number, sampleRate = 44100, channels = 2): Buffer {
  const n = Math.round(seconds * sampleRate);
  const data = new Float32Array(n);
  const period = 60 / bpm;
  for (let k = 0; k * period < seconds; k++) {
    const s0 = Math.round((0.1 + k * period) * sampleRate);
    for (let i = 0; i < 0.04 * sampleRate && s0 + i < n; i++) {
      const env = Math.exp(-i / (0.006 * sampleRate));
      data[s0 + i] += 0.5 * env * Math.sin((2 * Math.PI * 1000 * i) / sampleRate)
        + (k % 4 === 0 ? 0.4 * Math.exp(-i / (0.02 * sampleRate)) * Math.sin((2 * Math.PI * 60 * i) / sampleRate) : 0);
    }
  }
  const buf = Buffer.alloc(44 + n * 2 * channels);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2 * channels, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * 2 * channels, 28); buf.writeUInt16LE(2 * channels, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2 * channels, 40);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) { buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(data[i] * 32767))), o); o += 2; }
  return buf;
}

async function opfsFiles(page: Page, dir: string): Promise<{ name: string; size: number }[]> {
  return page.evaluate(async d => {
    let h = await (await navigator.storage.getDirectory()).getDirectoryHandle('Buchnesia Musik');
    for (const p of d.split('/').filter(Boolean)) h = await h.getDirectoryHandle(p);
    const out: { name: string; size: number }[] = [];
    for await (const e of (h as any).values()) if (e.kind === 'file') out.push({ name: e.name, size: (await e.getFile()).size });
    return out;
  }, dir);
}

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
  await page.getByRole('button', { name: /Takte löschen/ }).click();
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
