import { test, expect, chromium } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A persistent profile: Chromium never offers installation in a private (incognito) context.
test('app is installable and works offline after first load', async ({ baseURL }) => {
  const profile = mkdtempSync(join(tmpdir(), 'bm-pwa-'));
  const context = await chromium.launchPersistentContext(profile, { executablePath: '/opt/pw-browsers/chromium', baseURL });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    const cdp = await context.newCDPSession(page);
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    expect(installabilityErrors).toEqual([]);
    const manifest = await (await page.request.get('/manifest.webmanifest')).json();
    expect(manifest).toMatchObject({ name: 'Buchnesia Musik', short_name: 'Buchnesia', display: 'standalone' });

    // the service worker must control the page before we cut the network
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Musikordner wählen' })).toBeVisible();
  } finally {
    await context.close();
    rmSync(profile, { recursive: true, force: true });
  }
});
