/**
 * Скриншоти для README. Запуск: `SCREENSHOTS=1 npx playwright test screenshots`.
 * Лише вигадані дані: демо-профіль «Демо» (Налаштування → «Демо-дані»).
 */
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, onboard } from './fixtures';

test.skip(!process.env.SCREENSHOTS, 'лише за SCREENSHOTS=1');
test.use({ allowedHosts: ['api.anthropic.com'] });

const OUT = 'docs/screenshots';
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

  // Дані для скриншотів — демо-профіль із Налаштувань (вигадана історія за 2 роки).
  await page.goto('./#/settings');
  await page.getByRole('button', { name: 'Додати демо-профіль' }).click();
  await expect(page.getByText('Демо-профіль додано')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Чия картка: Демо' })).toBeVisible();

  await page.goto('./');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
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
