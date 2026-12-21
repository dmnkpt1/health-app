import { test, expect, onboard } from './fixtures';

test('Демо-дані: додати окремий профіль «Демо» з історією за 2 роки і видалити однією кнопкою', async ({ page }) => {
  test.setTimeout(90_000);
  await onboard(page, 'Мама');
  await page.goto('./#/settings');
  const demo = page.getByTestId('demo-section');
  await demo.getByRole('button', { name: 'Додати демо-профіль' }).click();

  await expect(page.getByText('Демо-профіль додано')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Чия картка: Демо' })).toBeVisible();

  await page.goto('./#/documents');
  await expect(page.getByTestId('document-card')).toHaveCount(10);
  await expect(page.getByTestId('document-card').filter({ hasText: 'УЗД щитовидної залози' })).toHaveCount(2);

  // Сторінку документа намальовано на canvas — вона відкривається як справжнє фото.
  await page.getByTestId('document-card').first().click();
  await expect.poll(() => page.getByTestId('page-image').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(800);

  await page.goto('./#/biomarkers/FERRITIN');
  await expect(page.getByTestId('biomarker-chart')).toBeVisible();
  await expect(page.getByText('Залізо').first()).toBeVisible();

  await page.goto('./#/settings');
  await expect(demo).toContainText('Демо-профіль «Демо» додано');
  await demo.getByRole('button', { name: 'Видалити демо-дані' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Ваші профілі не зміняться.');
  await dialog.getByRole('button', { name: 'Видалити демо-дані' }).click();
  await expect(page.getByText('Демо-дані видалено')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Чия картка: Мама' })).toBeVisible();
  await expect(demo.getByRole('button', { name: 'Додати демо-профіль' })).toBeVisible();

  await page.goto('./#/documents');
  await expect(page.getByTestId('document-card')).toHaveCount(0);
});
