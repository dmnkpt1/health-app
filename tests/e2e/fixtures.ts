import { test as base, expect, type Page } from '@playwright/test';
import path from 'node:path';

export const FILES = path.resolve('tests/fixtures/files');
export const file = (name: string) => path.join(FILES, name);

/**
 * Автоматична перевірка в кожному тесті: жодних запитів за межі origin застосунку
 * (CLAUDE.md, правило 1; SPEC §9 — `page.on('request')`).
 */
export const test = base.extend<{ externalRequests: string[] }>({
  externalRequests: [
    async ({ page, baseURL }, use) => {
      const origin = new URL(baseURL!).origin;
      const external: string[] = [];
      page.on('request', (r) => {
        const url = r.url();
        if (url.startsWith('blob:') || url.startsWith('data:')) return;
        if (new URL(url).origin !== origin) external.push(`${r.method()} ${url}`);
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
