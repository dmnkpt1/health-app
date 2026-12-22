import type { Page } from '@playwright/test';
import { addDocument, expect, onboard, test } from './fixtures';

/** Два вузли в одному УЗД: однаковий показник, різні мітки утворення. */
async function addNodules(page: Page, date: string, [v1, v2]: [string, string]) {
  await addDocument(page, { files: ['thyroid.pdf'], kind: 'УЗД / МРТ / рентген', title: 'УЗД щитовидної залози', date, areas: ['Щитовидка'] });
  await page.getByRole('link', { name: 'Додати показники' }).click();
  const rows = page.getByTestId('measurement-row');
  for (const [i, value, label] of [[0, v1, 'Вузол 1, права частка'], [1, v2, 'Вузол 2, ліва частка']] as const) {
    if (i > 0) await page.getByRole('button', { name: 'Ще показник' }).click();
    const row = rows.nth(i);
    await row.getByRole('group', { name: 'Параметри для цієї зони' }).getByRole('button', { name: 'Обʼєм правої частки щитовидної залози' }).click();
    await row.getByLabel('Значення').fill(value);
    await row.getByLabel(/Утворення або ділянка/).fill(label);
    if (i === 0) await row.getByLabel(/Умови виміру/).fill('контроль через рік');
  }
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByText('Показники збережено')).toBeVisible();
}

test('імеджинг: окрема лінія на графіку для кожного утворення', async ({ page }) => {
  await onboard(page);
  await addNodules(page, '2025-03-01', ['6,1', '2,0']);
  await expect(page.getByTestId('lesion-info').filter({ hasText: 'Вузол 1' })).toHaveText('Вузол 1, права частка · контроль через рік');
  await addNodules(page, '2026-03-01', ['6,5', '2,4']);

  await page.getByTestId('doc-measurement').first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Обʼєм правої частки щитовидної залози' })).toBeVisible();

  const chart = page.getByTestId('biomarker-chart');
  await expect(chart.locator('.recharts-line')).toHaveCount(2);
  await expect(chart.getByTestId('chart-dot')).toHaveCount(4);
  const legend = page.getByTestId('lesion-legend');
  await expect(legend.getByRole('listitem')).toHaveText(['Вузол 1, права частка', 'Вузол 2, ліва частка']);

  // В історії значень видно, до якого вузла належить вимір.
  await expect(page.getByTestId('history-row')).toHaveCount(4);
  await expect(page.getByTestId('history-row').first().getByTestId('lesion-info')).toContainText('Вузол');
});

test('аналіз крові: полів мітки утворення немає', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'Феритин' });
  await page.getByRole('link', { name: 'Додати показники' }).click();
  await expect(page.getByLabel(/Утворення або ділянка/)).toHaveCount(0);
  await expect(page.getByLabel(/Умови виміру/)).toHaveCount(0);
});
