import { test as base, expect, type Page } from '@playwright/test';
import path from 'node:path';

export const FILES = path.resolve('tests/fixtures/files');
export const file = (name: string) => path.join(FILES, name);

/**
 * Автоматична перевірка в кожному тесті: жодних запитів за межі origin застосунку
 * (CLAUDE.md, правило 1; SPEC §9 — `page.on('request')`).
 */
export const test = base.extend<{ externalRequests: string[]; allowedHosts: string[]; showIntro: boolean; skipIntro: void }>({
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
  externalRequests: [
    async ({ page, baseURL, allowedHosts }, use) => {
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
