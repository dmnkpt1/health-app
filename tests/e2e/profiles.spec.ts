import { addDocument, expect, onboard, test } from './fixtures';

test('перший запуск вимагає імʼя профілю', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Почати' }).click();
  await expect(page.getByText('Введіть імʼя')).toBeVisible();
});

test('перемикання профілю змінює вміст усіх вкладок', async ({ page }) => {
  await onboard(page, 'Мама');
  await addDocument(page, { files: ['page-1.jpg'], title: 'Мамин аналіз' });

  // Додаємо другий профіль через перемикач у шапці — він стає активним.
  await page.getByRole('button', { name: /Чия картка/ }).click();
  await page.getByRole('button', { name: 'Додати профіль' }).click();
  await page.getByLabel('Імʼя або хто це').fill('Тато');
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Чия картка: Тато' })).toBeVisible();

  await page.getByRole('link', { name: 'Головна' }).click();
  await expect(page.getByText('Документів ще немає')).toBeVisible();
  await page.getByRole('link', { name: 'Документи', exact: true }).click();
  await expect(page.getByTestId('document-card')).toHaveCount(0);
  await addDocument(page, { files: ['page-2.jpg'], title: 'Татів аналіз' });

  await page.getByRole('button', { name: /Чия картка/ }).click();
  await page.getByRole('button', { name: 'Перемкнути на профіль Мама' }).click();
  await page.getByRole('link', { name: 'Документи', exact: true }).click();
  await expect(page.getByTestId('document-card')).toHaveCount(1);
  await expect(page.getByTestId('document-card')).toContainText('Мамин аналіз');
  await page.getByRole('link', { name: 'Головна' }).click();
  await expect(page.getByTestId('document-card')).toContainText('Мамин аналіз');
  await expect(page.getByText('Татів аналіз')).toHaveCount(0);
});

test('перейменування і видалення профілю з підтвердженням і кількістю документів', async ({ page }) => {
  await onboard(page, 'Мама');
  await page.goto('./#/settings');
  await page.getByRole('button', { name: 'Додати профіль' }).click();
  await page.getByLabel('Імʼя або хто це').fill('Тато');
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();

  await page.getByRole('button', { name: /Чия картка/ }).click();
  await page.getByRole('button', { name: 'Перемкнути на профіль Тато' }).click();
  await addDocument(page, { files: ['page-1.jpg'], title: 'Документ Тата' });
  await page.goto('./#/settings');

  await page.getByRole('button', { name: 'Перейменувати: Тато' }).click();
  await page.getByLabel('Імʼя або хто це').fill('Тато Іван');
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByText('Тато Іван').first()).toBeVisible();

  await page.getByRole('button', { name: 'Видалити профіль: Тато Іван' }).click();
  const dialog = page.getByRole('dialog', { name: 'Видалити профіль «Тато Іван»?' });
  await expect(dialog).toContainText('документи: 1');
  await dialog.getByRole('button', { name: 'Видалити профіль' }).click();
  await expect(page.getByRole('button', { name: 'Чия картка: Мама' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Видалити профіль: Тато/ })).toHaveCount(0);
});
