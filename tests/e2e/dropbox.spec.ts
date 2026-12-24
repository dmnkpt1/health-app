import type { Page, Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { test, expect, onboard } from './fixtures';
import { DROPBOX_APP_KEY } from '../../src/config/dropbox';

const HOSTS = ['www.dropbox.com', 'api.dropboxapi.com', 'content.dropboxapi.com'];
const BASE = 'http://localhost:4174/health-app/';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization' };

test('поки App key порожній, розділу Dropbox немає і пряма адреса веде на Головну', async ({ page }) => {
  test.skip(DROPBOX_APP_KEY !== '', 'App key уже вписано в src/config/dropbox.ts');
  await onboard(page);
  await page.goto('./#/settings');
  await expect(page.getByRole('heading', { name: 'Розпізнавання документів' })).toBeVisible();
  await expect(page.getByText(/Dropbox/)).toHaveCount(0);
  await page.goto('./#/settings/dropbox');
  await expect(page.getByRole('link', { name: 'Додати документ' })).toBeVisible();
});

/** Вигаданий Dropbox. Сторінка входу одразу повертає в застосунок; адресу замість GitHub Pages беремо локальну. */
async function mockDropbox(page: Page, o: { deny?: boolean; state?: string } = {}) {
  const m = { authorize: [] as URLSearchParams[], tokens: [] as URLSearchParams[], file: '', offline: false, revoked: 0 };
  const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) });
  const authorize = async (r: Route) => {
    const q = new URL(r.request().url()).searchParams;
    m.authorize.push(q);
    if (!q.has('redirect_uri')) return r.fulfill({ contentType: 'text/html', body: '<p>fake-paste-code</p>' });
    const back = new URLSearchParams({ state: o.state ?? q.get('state')!, ...(o.deny ? { error: 'access_denied' } : { code: 'fake-code' }) });
    // Перехід скриптом, а не 302: перехоплену відповідь-редирект Playwright підтримує не в усіх браузерах.
    return r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${BASE}?${back}`)})</script>` });
  };
  // page.route — щоб мати пріоритет над запасним маршрутом із fixtures; context.route — для нового вікна з кодом.
  await page.route('https://www.dropbox.com/**', authorize);
  await page.context().route('https://www.dropbox.com/**', authorize);
  await page.route(/https:\/\/(api|content)\.dropboxapi\.com\//, async (r) => {
    if (m.offline) return r.abort('internetdisconnected');
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const path = new URL(r.request().url()).pathname;
    if (path === '/oauth2/token') {
      m.tokens.push(new URLSearchParams(r.request().postData() ?? ''));
      return json(r, { access_token: 'fake-access', refresh_token: 'fake-refresh', expires_in: 14400 });
    }
    if (path === '/2/auth/token/revoke') {
      m.revoked++;
      return json(r, null);
    }
    if (path === '/2/files/upload') {
      m.file = r.request().postDataBuffer()?.toString('utf8') ?? '';
      return json(r, { name: 'medkartka-test.txt' });
    }
    if (path === '/2/files/download') return r.fulfill({ headers: CORS, contentType: 'application/octet-stream', body: m.file });
    return r.abort();
  });
  return m;
}

const openDropbox = async (page: Page) => {
  await page.goto('./#/settings');
  await page.getByRole('link', { name: 'Відкрити перевірку Dropbox' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dropbox (проба)' })).toBeVisible();
};
const connect = (page: Page) => page.getByRole('button', { name: 'Підʼєднати Dropbox' }).click();
const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);

test.describe('з вигаданим App key', () => {
  test.use({ baseURL: BASE, allowedHosts: HOSTS });

  test('підʼєднати → надіслати → прочитати назад → відʼєднати; коду в адресі немає', async ({ page }) => {
    const m = await mockDropbox(page);
    const logs: string[] = [];
    page.on('console', (c) => logs.push(c.text()));
    await onboard(page);
    await openDropbox(page);
    await axe(page);
    await connect(page);

    await expect(page.getByTestId('dropbox-connected')).toBeVisible();
    expect(page.url()).toBe(`${BASE}#/settings/dropbox`);
    expect(m.authorize[0]!.get('redirect_uri')).toBe('https://dmnkpt1.github.io/health-app/');
    expect(m.tokens).toHaveLength(1);
    expect(m.tokens[0]!.has('client_secret')).toBe(false);

    await page.getByRole('button', { name: 'Надіслати тестовий файл' }).click();
    await expect(page.getByText('Тестовий файл надіслано')).toBeVisible();
    expect(m.file).toContain('Текст вигаданий');
    expect(m.file).not.toContain('Мама');
    await page.getByRole('button', { name: 'Прочитати назад' }).click();
    await expect(page.getByTestId('dropbox-content')).toContainText('Текст вигаданий');
    await expect(page.getByText('Збігається з надісланим.')).toBeVisible();
    await axe(page);

    // Після перезавантаження зʼєднання лишається, а вхід не повторюється.
    await page.reload();
    await expect(page.getByTestId('dropbox-connected')).toBeVisible();
    expect(m.tokens).toHaveLength(1);

    await page.getByRole('button', { name: 'Відʼєднати' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Відʼєднати' }).click();
    await expect(page.getByText('Dropbox відʼєднано')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Підʼєднати Dropbox' })).toBeVisible();
    expect(m.revoked).toBe(1);
    expect(logs.join('\n')).not.toMatch(/fake-|state=|code=/);
  });

  test('запасний вхід: код із Dropbox вставляється в застосунок, навіть після перезапуску', async ({ page }) => {
    const m = await mockDropbox(page);
    await onboard(page);
    await openDropbox(page);
    await page.getByRole('button', { name: 'Увійти з кодом' }).click();
    const link = page.getByRole('link', { name: 'Отримати код' });
    const href = await link.getAttribute('href');
    const [popup] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
    await expect(popup.getByText('fake-paste-code')).toBeVisible();
    await popup.close();

    await page.reload(); // iPhone міг вивантажити застосунок, поки відкрито Dropbox
    await expect(link).toHaveAttribute('href', href!);
    await axe(page);
    await page.getByRole('button', { name: 'Готово' }).click();
    await expect(page.getByText('Вставте код із Dropbox')).toBeVisible();
    await page.getByLabel('Код із Dropbox').fill(' fake-paste-code ');
    await page.getByRole('button', { name: 'Готово' }).click();
    await expect(page.getByTestId('dropbox-connected')).toBeVisible();
    expect(m.tokens[0]!.get('code')).toBe('fake-paste-code');
    expect(m.tokens[0]!.has('redirect_uri')).toBe(false);
  });

  test('відмова в Dropbox', async ({ page }) => {
    const m = await mockDropbox(page, { deny: true });
    await onboard(page);
    await openDropbox(page);
    await connect(page);
    await expect(page.getByRole('alert')).toHaveText('Доступ не надано. Dropbox не підʼєднано.');
    expect(page.url()).toBe(`${BASE}#/settings/dropbox`);
    expect(m.tokens).toHaveLength(0);
  });

  test('чужий state: відхилено без обміну коду', async ({ page }) => {
    const m = await mockDropbox(page, { state: 'someone-else' });
    await onboard(page);
    await openDropbox(page);
    await connect(page);
    await expect(page.getByRole('alert')).toContainText('його відхилено');
    expect(m.tokens).toHaveLength(0);
  });

  test('немає мережі: вхід завершується після повтору; відʼєднання без мережі пояснює, що робити', async ({ page }) => {
    const m = await mockDropbox(page);
    m.offline = true;
    await onboard(page);
    await openDropbox(page);
    await connect(page);
    await expect(page.getByRole('alert')).toContainText('Немає звʼязку з Dropbox');
    m.offline = false;
    await page.getByRole('button', { name: 'Спробувати ще раз' }).click();
    await expect(page.getByTestId('dropbox-connected')).toBeVisible();

    m.offline = true;
    await page.getByRole('button', { name: 'Надіслати тестовий файл' }).click();
    await expect(page.getByRole('alert')).toContainText('Немає звʼязку з Dropbox');
    await page.getByRole('button', { name: 'Відʼєднати' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Відʼєднати' }).click();
    await expect(page.getByRole('alert')).toContainText('Приберіть Медкартку в Dropbox');
    await expect(page.getByRole('button', { name: 'Підʼєднати Dropbox' })).toBeVisible();
  });

  test('повернення відкрилося в порожньому сховищі (Safari замість іконки): підказка, а не «створіть профіль»', async ({ page }) => {
    const m = await mockDropbox(page);
    await page.goto('./?code=fake-code&state=from-the-icon');
    await expect(page.getByTestId('dropbox-elsewhere')).toContainText('Ваші документи на місці');
    await expect(page.getByLabel('Імʼя або хто це')).toHaveCount(0);
    expect(page.url()).toBe(`${BASE}#/settings/dropbox`);
    expect(m.tokens).toHaveLength(0);
    await axe(page);
  });

  test('повернення у Safari, де вже є профіль: та сама підказка в розділі Dropbox', async ({ page }) => {
    const m = await mockDropbox(page);
    await onboard(page);
    await page.goto('./?code=fake-code&state=from-the-icon');
    await expect(page.getByTestId('dropbox-elsewhere')).toBeVisible();
    expect(m.tokens).toHaveLength(0);
  });

  test('360 px і текст 130 %: нічого не виходить за край', async ({ page }) => {
    await mockDropbox(page);
    await page.setViewportSize({ width: 360, height: 780 });
    await onboard(page);
    await page.goto('./#/settings');
    await page.getByRole('radio', { name: '130%' }).click();
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await fits();
    await openDropbox(page);
    await fits();
    await page.getByRole('button', { name: 'Увійти з кодом' }).click();
    await expect(page.getByLabel('Код із Dropbox')).toBeVisible();
    await fits();
  });
});
