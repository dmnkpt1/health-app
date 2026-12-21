/**
 * Скриншоти для README. Запуск: `SCREENSHOTS=1 npx playwright test screenshots`.
 * Лише вигадані дані (профіль «Мама», «Тест-Лаб (вигадана)»).
 */
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, onboard, addDocument, addMeasurements } from './fixtures';

test.skip(!process.env.SCREENSHOTS, 'лише за SCREENSHOTS=1');
test.use({ allowedHosts: ['api.anthropic.com'] });

const OUT = 'docs/screenshots';
const pad = (n: number) => String(n).padStart(2, '0');
function daysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function shot(page: Page, name: string, fullPage = false) {
  // Чекаємо, поки зникнуть toast-повідомлення, щоб вони не закривали екран.
  await expect(page.locator('[role="status"] > button')).toHaveCount(0, { timeout: 10_000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
}

test('screenshots', async ({ page }) => {
  test.setTimeout(240_000);
  const body = readFileSync('tests/fixtures/claude/success.json', 'utf8');
  await page.route('https://api.anthropic.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body }));

  await page.goto('./');
  await expect(page.getByLabel('Імʼя або хто це')).toBeVisible();
  await shot(page, '01-onboarding');
  await onboard(page);

  const ferritin = [
    ['35', -700],
    ['28', -420],
    ['31', -250],
    ['12', -20],
  ] as const;
  for (const [v, d] of ferritin) {
    await addDocument(page, { files: ['page-1.jpg'], title: 'Загальний аналіз крові', areas: ['Кров'], date: daysFromNow(d), institution: 'Тест-Лаб (вигадана)' });
    await addMeasurements(page, [{ search: 'ферит', pick: 'Феритин', value: v, unit: 'нг/мл', low: '13', high: '150' }]);
  }
  await addDocument(page, { files: ['thyroid.pdf'], kind: 'УЗД / МРТ / рентген', title: 'УЗД щитовидної залози', areas: ['Щитовидка'], date: daysFromNow(-60) });

  await page.goto('./#/events/new');
  await page.getByLabel('Назва').fill('Залізо');
  await page.getByLabel('З якої дати').fill(daysFromNow(-15));
  await page.getByLabel(/Доза/).fill('1 таблетка зранку');
  await page.getByLabel('Знайти показник').fill('ферит');
  await page.getByRole('group', { name: 'Варіанти з довідника' }).getByRole('button', { name: 'Феритин', exact: true }).click();
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page).toHaveURL(/#\/events$/);

  await page.goto('./');
  await page.reload();
  await expect(page.getByTestId('reminder-suggestion')).toBeVisible();
  await shot(page, '02-home');

  await page.goto('./#/documents');
  await shot(page, '03-documents');

  await page.goto('./#/biomarkers/FERRITIN');
  await expect(page.getByTestId('biomarker-chart')).toBeVisible();
  await shot(page, '04-biomarker');

  await page.goto('./#/doctor');
  await shot(page, '05-doctor');
  await page.getByRole('link', { name: 'Кров', exact: true }).click();
  await shot(page, '06-doctor-topic');

  await page.goto('./#/events');
  await shot(page, '07-events');

  await page.goto('./#/settings');
  await page.getByLabel('Ключ API').fill('sk-ant-fake-0000');
  await page.getByRole('button', { name: 'Зберегти ключ' }).click();
  await page.goto('./#/add');
  await page.getByTestId('file-input').setInputFiles(['tests/fixtures/files/page-1.jpg']);
  await expect(page.getByTestId('page-preview')).toHaveCount(1, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
  await page.getByLabel('Назва').fill('Гормони щитовидної залози');
  await shot(page, '08-add', true);
  await page.getByText('Розпізнати показники').click();
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await page.getByRole('button', { name: 'Так, розпізнати' }).click();
  await expect(page.getByRole('heading', { name: 'Оригінал' })).toBeVisible();
  await page.getByRole('heading', { name: 'Розпізнано' }).scrollIntoViewIfNeeded();
  await shot(page, '09-review');

  await page.goto('./#/settings');
  await shot(page, '10-settings', true);
});
