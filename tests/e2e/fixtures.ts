import { test as base, expect, type Page } from '@playwright/test';
import path from 'node:path';

export const FILES = path.resolve('tests/fixtures/files');
export const file = (name: string) => path.join(FILES, name);

/**
 * Автоматична перевірка в кожному тесті: жодних запитів за межі origin застосунку
 * (CLAUDE.md, правило 1; SPEC §9 — `page.on('request')`).
 */
export const test = base.extend<{
  externalRequests: string[];
  allowedHosts: string[];
  standalone: boolean;
  standaloneMode: void;
  showIntro: boolean;
  skipIntro: void;
}>({
  // Чи відкрито застосунок «з головного екрана». На iPhone у вкладці Safari додавати документи
  // не можна (ios-storage-safety), тож за замовчуванням тести імітують встановлений застосунок.
  standalone: [true, { option: true }],
  standaloneMode: [
    async ({ page, standalone }, provide) => {
      if (standalone) {
        await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }));
      }
      await provide();
    },
    { auto: true },
  ],
  // Вступ (3 екрани) показується лише в onboarding.spec.ts; решта тестів починає одразу зі створення профілю.
  showIntro: [false, { option: true }],
  skipIntro: [
    async ({ page, showIntro }, provide) => {
      if (!showIntro) await page.addInitScript(() => localStorage.setItem('medkartka.introSeen', '1'));
      await provide();
    },
    { auto: true },
  ],
  // Хости, запити до яких тест перехоплює сам через page.route (лише api.anthropic.com у фазі 3).
  allowedHosts: [[], { option: true }],
  // У WebKit запити сторінки з активним service worker не проходять через page.route, і мок
  // Claude API не спрацьовує (запит пішов би в мережу). Тож для тестів із моком SW вимикаємо.
  serviceWorkers: async ({ allowedHosts }, provide) => {
    await provide(allowedHosts.length ? 'block' : 'allow');
  },
  externalRequests: [
    async ({ page, baseURL, allowedHosts }, use) => {
      // Запасний маршрут: дозволений хост ніколи не дістається мережі, навіть якщо тест забув мок.
      // Маршрути тесту, зареєстровані пізніше, мають пріоритет.
      for (const host of allowedHosts) await page.route(`https://${host}/**`, (r) => r.abort());
      const origin = new URL(baseURL!).origin;
      const external: string[] = [];
      page.on('request', (r) => {
        const url = r.url();
        if (url.startsWith('blob:') || url.startsWith('data:')) return;
        const u = new URL(url);
        if (u.origin !== origin && !allowedHosts.includes(u.hostname)) external.push(`${r.method()} ${url}`);
      });
      await use(external);
      expect(external, 'зовнішні мережеві запити').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export async function onboard(page: Page, name = 'Мама') {
  await page.goto('./');
  await page.getByLabel('Імʼя або хто це').fill(name);
  await page.getByRole('button', { name: 'Почати' }).click();
  await expect(page.getByRole('link', { name: 'Додати документ' })).toBeVisible();
}

export interface DocSpec {
  files: string[];
  kind?: string;
  title: string;
  date?: string;
  institution?: string;
  areas?: string[];
  notes?: string;
}

export async function addDocument(page: Page, d: DocSpec) {
  await page.goto('./#/add');
  await page.getByTestId('file-input').setInputFiles(d.files.map(file));
  await expect(page.getByTestId('page-preview')).toHaveCount(d.files.length, { timeout: 20_000 });
  await page.getByRole('button', { name: d.kind ?? 'Аналіз', exact: true }).click();
  await page.getByLabel('Назва').fill(d.title);
  if (d.date) await page.getByLabel('Дата дослідження').fill(d.date);
  if (d.institution) await page.getByLabel(/Заклад/).fill(d.institution);
  for (const a of d.areas ?? []) await page.getByRole('button', { name: a, exact: true }).click();
  if (d.notes) await page.getByLabel(/Нотатки/).fill(d.notes);
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page).toHaveURL(/#\/documents\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: d.title })).toBeVisible();
}

export interface MeasurementSpec {
  search?: string;
  pick?: string;
  name?: string;
  value: string;
  unit?: string;
  low?: string;
  high?: string;
  text?: string;
}

/** Заповнює форму «Додати показники» на відкритому документі й зберігає. */
export async function addMeasurements(page: Page, rows: MeasurementSpec[]) {
  await page.getByRole('link', { name: /Додати показники|Змінити показники/ }).click();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (i > 0) await page.getByRole('button', { name: 'Ще показник' }).click();
    const row = page.getByTestId('measurement-row').nth(i);
    const name = row.getByLabel('Показник', { exact: true });
    if (r.pick) {
      await name.fill(r.search ?? r.pick);
      await row.getByRole('group', { name: 'Варіанти з довідника' }).getByRole('button', { name: r.pick, exact: true }).click();
      await expect(row.getByText(`З довідника: ${r.pick}`)).toBeVisible();
    } else {
      await name.fill(r.name!);
    }
    await row.getByLabel('Значення').fill(r.value);
    if (r.unit !== undefined) await row.getByLabel('Одиниця').fill(r.unit);
    if (r.low) await row.getByLabel('Норма від').fill(r.low);
    if (r.high) await row.getByLabel('Норма до').fill(r.high);
    if (r.text) await row.getByLabel('Або норма текстом').fill(r.text);
  }
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByText('Показники збережено')).toBeVisible();
}

export interface SavedFile {
  name: string;
  type: string;
  bytes: Buffer;
  /** 'download' — звичайне завантаження (Chromium); 'share' — аркуш «Поділитися» (iPhone, WebKit). */
  via: 'download' | 'share';
}

/**
 * Отримує файл, який застосунок «зберігає»: у Chromium це завантаження, у Safari/WebKit —
 * Web Share з файлами. Справжній аркуш «Поділитися» в тесті відкрити не можна, тож
 * navigator.share підміняємо: перевіряємо, що застосунок передав правильний File.
 */
export async function saveFile(page: Page, trigger: () => Promise<void>): Promise<SavedFile> {
  await page.evaluate(() => {
    const w = window as unknown as { __shared?: unknown };
    w.__shared = undefined;
    if (typeof navigator.share !== 'function') return;
    navigator.share = async (data?: ShareData) => {
      const f = data?.files?.[0];
      if (!f) return;
      const u = new Uint8Array(await f.arrayBuffer());
      let s = '';
      for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
      w.__shared = { name: f.name, type: f.type, b64: btoa(s) };
    };
  });
  const never = new Promise<never>(() => {});
  const viaDownload = page
    .waitForEvent('download', { timeout: 60_000 })
    .then(async (d) => {
      const path = await d.path();
      const { readFile } = await import('node:fs/promises');
      return { name: d.suggestedFilename(), type: '', bytes: await readFile(path!), via: 'download' as const };
    })
    .catch(() => never);
  const viaShare = page
    .waitForFunction(() => (window as unknown as { __shared?: unknown }).__shared, null, { timeout: 60_000 })
    .then(async (h) => {
      const v = (await h.jsonValue()) as { name: string; type: string; b64: string };
      return { name: v.name, type: v.type, bytes: Buffer.from(v.b64, 'base64'), via: 'share' as const };
    })
    .catch(() => never);
  await trigger();
  return Promise.race([viaDownload, viaShare]);
}
