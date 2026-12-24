import { expect, onboard, test } from './fixtures';

// Lighthouse 12+ не має категорії PWA, тож критерії installability перевіряємо напряму.
test('маніфест: назва, іконки 192/512 + maskable, share_target', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(new URL(href!, page.url()).href)).json();
  expect(manifest.name).toBe('Медкартка');
  expect(manifest.lang).toBe('uk');
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBeTruthy();
  const sizes = manifest.icons.map((i: { sizes: string; purpose?: string }) => `${i.sizes}:${i.purpose ?? 'any'}`);
  expect(sizes).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']));
  for (const icon of manifest.icons) {
    const res = await request.get(new URL(icon.src, new URL(href!, page.url())).href);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('image/png');
  }
  expect(manifest.share_target).toMatchObject({
    method: 'POST',
    enctype: 'multipart/form-data',
    params: { files: [{ name: 'files', accept: ['image/*', 'application/pdf'] }] },
  });
});

test('CSP із SPEC §8 у production-збірці', async ({ page }) => {
  await page.goto('./');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toBe("default-src 'self'; connect-src 'self' https://api.anthropic.com https://api.dropboxapi.com https://content.dropboxapi.com; img-src 'self' blob: data:");
});

test('застосунок відкривається офлайн після першого завантаження', async ({ page, context }) => {
  await onboard(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // чекаємо, доки SW візьме сторінку під контроль (clientsClaim)
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Додати документ' })).toBeVisible();
  await page.getByRole('link', { name: 'Документи', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Документи' })).toBeVisible();
  await context.setOffline(false);
});

test('share target: файли з «Поділитися» відкриваються у формі додавання', async ({ page }) => {
  await onboard(page);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBe(true);
  // Імітуємо POST від Android share sheet: відправляємо форму з файлом на share-target.
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 400;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 300, 400);
    const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/jpeg'));
    const form = document.createElement('form');
    form.method = 'POST';
    form.enctype = 'multipart/form-data';
    form.action = './share-target';
    const input = document.createElement('input');
    input.type = 'file';
    input.name = 'files';
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'shared.jpg', { type: 'image/jpeg' }));
    input.files = dt.files;
    form.appendChild(input);
    document.body.appendChild(form);
    form.submit();
  });
  await expect(page).toHaveURL(/#\/add/);
  await expect(page.getByTestId('page-preview')).toHaveCount(1, { timeout: 20_000 });
});

test('Chrome вважає застосунок встановлюваним (замість PWA-категорії Lighthouse, якої немає в v12)', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'CDP є лише в Chromium; на iPhone встановлення — «На початковий екран», перевіряється вручну');
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  expect(installabilityErrors).toEqual([]);
  const { errors } = await cdp.send('Page.getAppManifest');
  expect(errors).toEqual([]);
});
