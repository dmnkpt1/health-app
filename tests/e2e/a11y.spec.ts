import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { test, expect, onboard, addDocument, addMeasurements } from './fixtures';

/** Автоматичний аудит доступності (axe, WCAG 2.1 A/AA) для кожного екрана. */
async function audit(page: Page, name: string) {
  await page.waitForLoadState('networkidle');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const found = r.violations.map((v) => `${name}: ${v.id} (${v.impact}) — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
  expect(found, `axe: ${name}`).toEqual([]);
}

test('axe: онбординг', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByLabel('Імʼя або хто це')).toBeVisible();
  await audit(page, 'onboarding');
});

test('axe: усі основні екрани з даними', async ({ page }) => {
  test.setTimeout(120_000);
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'Загальний аналіз крові', areas: ['Кров'], date: '2026-03-10' });
  await addMeasurements(page, [{ search: 'ферит', pick: 'Феритин', value: '12', unit: 'нг/мл', low: '13', high: '150' }]);
  await addDocument(page, { files: ['page-2.jpg'], title: 'Феритин повторно', date: '2026-06-10' });
  await addMeasurements(page, [{ search: 'ферит', pick: 'Феритин', value: '25', unit: 'нг/мл', low: '13', high: '150' }]);
  const docUrl = page.url();

  const screens: [string, string][] = [
    ['home', './'],
    ['documents', './#/documents'],
    ['document', docUrl],
    ['add', './#/add'],
    ['biomarkers', './#/biomarkers'],
    ['biomarker', './#/biomarkers/FERRITIN'],
    ['doctor', './#/doctor'],
    ['doctor-topic', './#/doctor/blood-all'],
    ['events', './#/events'],
    ['event-new', './#/events/new'],
    ['reminders', './#/reminders'],
    ['settings', './#/settings'],
    ['backup', './#/settings/backup'],
    ['restore', './#/settings/restore'],
  ];
  const all: string[] = [];
  for (const [name, url] of screens) {
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    for (const v of r.violations) all.push(`${name}: ${v.id} (${v.impact}) — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
  }
  expect(all).toEqual([]);
});

test.describe('axe: діалоги та екран перевірки розпізнавання', () => {
  test.use({ allowedHosts: ['api.anthropic.com'] });

  test('перемикач профілю, згода, перевірка, підтвердження видалення', async ({ page }) => {
    const { readFileSync } = await import('node:fs');
    const body = readFileSync('tests/fixtures/claude/success.json', 'utf8');
    await page.route('https://api.anthropic.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body }));
    await onboard(page);

    await page.getByRole('button', { name: /Чия картка/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await audit(page, 'profile-dialog');
    await page.keyboard.press('Escape');

    await page.goto('./#/settings');
    await page.getByLabel('Ключ API').fill('sk-ant-test-0000');
    await page.getByRole('button', { name: 'Зберегти ключ' }).click();
    await page.goto('./#/add');
    await page.getByTestId('file-input').setInputFiles(['tests/fixtures/files/page-1.jpg']);
    await expect(page.getByTestId('page-preview')).toHaveCount(1, { timeout: 20_000 });
    await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
    await page.getByLabel('Назва').fill('Гормони');
    await page.getByText('Розпізнати показники').click();
    await audit(page, 'add-with-recognize');
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await audit(page, 'consent-dialog');
    await page.getByRole('button', { name: 'Так, розпізнати' }).click();
    await expect(page.getByRole('heading', { name: 'Оригінал' })).toBeVisible();
    await audit(page, 'review');
    await page.getByRole('button', { name: 'Підтвердити' }).click();
    await expect(page.getByText('Показники збережено')).toBeVisible();
    await page.getByRole('button', { name: 'Видалити', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await audit(page, 'delete-dialog');
  });
});
