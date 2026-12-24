import { createServer, type Server } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { expect, onboard, test } from './fixtures';

// Вийшло оновлення, поки застосунок відкритий. Екрани вантажаться окремими файлами (ліниво),
// і назви файлів у новій версії інші: старих на GitHub Pages уже немає.

const DIST = path.resolve('dist');
const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

/** Сервер зі збіркою, на якому можна «випустити» нову версію: усі js-файли отримують інші назви, старі — 404. */
async function startServer() {
  const names = (await readdir(path.join(DIST, 'assets'))).filter((f) => f.endsWith('.js'));
  const renamed = (text: string) => names.reduce((t, n) => t.replaceAll(n, n.replace('.js', '.v2.js')), text);
  let released = false;
  const server: Server = createServer(async (req, res) => {
    let file = decodeURIComponent(new URL(req.url!, 'http://x').pathname).replace('/health-app/', '') || 'index.html';
    if (released && file.startsWith('assets/') && file.endsWith('.js')) {
      if (!file.endsWith('.v2.js')) return void res.writeHead(404).end();
      file = file.replace('.v2.js', '.js');
    }
    try {
      let body: Buffer | string = await readFile(path.join(DIST, file));
      if (released && /\.(js|html)$/.test(file)) body = renamed(body.toString('utf8'));
      // Файли без хеша в назві (index.html) service worker розрізняє за revision.
      if (released && file === 'sw.js') body = body.toString().replace(/(revision"?:\s*")/g, '$1v2');
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {
    baseURL: `http://localhost:${(server.address() as AddressInfo).port}/health-app/`,
    release: () => void (released = true),
    close: () => new Promise((r) => (server.closeAllConnections(), server.close(r))),
  };
}

/** Власні контексти не мають налаштувань із fixtures.ts: застосунок «встановлено», вступ уже показано. */
const asInstalled = () => {
  Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true });
  localStorage.setItem('medkartka.introSeen', '1');
};

test('оновлення встановилось, поки застосунок відкритий: ще не відкриті екрани працюють', async ({ browser }) => {
  const server = await startServer();
  const context = await browser.newContext({ baseURL: server.baseURL, viewport: { width: 390, height: 844 } });
  await context.addInitScript(asInstalled);
  const page = await context.newPage();
  await onboard(page);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBe(true);

  server.release();
  await page.evaluate(async () => {
    const reg = (await navigator.serviceWorker.getRegistration())!;
    const before = reg.active;
    await reg.update();
    // Нова версія завантажена: або чекає, або (раніше) одразу забрала керування і стерла старі файли.
    while (!reg.waiting && !(reg.active !== before && reg.active?.state === 'activated')) await new Promise((r) => setTimeout(r, 50));
  });
  await page.getByRole('link', { name: 'Документи', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Документи', { timeout: 5_000 });

  // Закрили і відкрили знову — працює вже нова версія.
  await page.close();
  const next = await context.newPage();
  await expect(async () => {
    await next.goto('./#/documents');
    await next.reload();
    const loaded = await next.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).join(' '));
    expect(loaded).toMatch(/index-[^ ]*\.v2\.js/);
  }).toPass({ timeout: 20_000 });
  await expect(next.getByRole('heading', { level: 1 })).toHaveText('Документи');
  await context.close();
  await server.close();
});

test('екран не завантажився: «Спробувати ще раз» справді допомагає', async ({ browser, baseURL }) => {
  // Без service worker запит іде в мережу, і його можна зламати один раз.
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  await context.addInitScript(asInstalled);
  const page = await context.newPage();
  await onboard(page);
  await page.route(/assets\/Documents-.*\.js/, (r) => r.fulfill({ status: 404, body: '' }));
  await page.getByRole('link', { name: 'Документи', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Щось пішло не так' })).toBeVisible();
  await page.unroute(/assets\/Documents-.*\.js/);
  await page.getByRole('button', { name: 'Спробувати ще раз' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Документи', { timeout: 5_000 });
  await context.close();
});
