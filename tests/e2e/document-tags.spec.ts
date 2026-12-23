import { expect, file, onboard, test } from './fixtures';

test('кілька аналізів на одному бланку: теги в формі, пошук і «Показати лікарю»', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/add');
  await page.getByTestId('file-input').setInputFiles(file('page-1.jpg'));
  await expect(page.getByTestId('page-preview')).toHaveCount(1, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
  await page.getByRole('group', { name: 'Підказки' }).getByRole('button', { name: 'Біохімічний аналіз крові' }).click();

  const tags = page.getByRole('group', { name: /Що ще є в цьому документі/ });
  // Назву документа серед тегів не пропонуємо.
  await expect(page.getByTestId('tag-suggestions').getByRole('button', { name: 'Біохімічний аналіз крові' })).toHaveCount(0);
  await page.getByTestId('tag-suggestions').getByRole('button', { name: 'Загальний аналіз крові' }).click();
  await page.getByTestId('tag-suggestions').getByRole('button', { name: 'Загальний аналіз сечі' }).click();
  await tags.getByLabel('Інший аналіз').fill('Комплекс Перевірся');
  await tags.getByRole('button', { name: 'Додати' }).click();
  await expect(page.getByTestId('tag-suggestions').getByRole('button', { pressed: true })).toHaveCount(3);

  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByTestId('doc-tags')).toHaveText('Також у документі: Загальний аналіз крові, Загальний аналіз сечі, Комплекс Перевірся');

  // Пошук: за тегом і за синонімом тегу.
  await page.getByRole('link', { name: 'Документи', exact: true }).click();
  const cards = page.getByTestId('document-card');
  for (const q of ['аналіз сечі', 'ЗАС', 'перевірся']) {
    await page.getByRole('searchbox', { name: 'Пошук' }).fill(q);
    await expect(cards, q).toHaveCount(1);
  }
  await expect(cards.first()).toContainText('+ Загальний аналіз крові, Загальний аналіз сечі');

  // «Показати лікарю»: тег «Загальний аналіз сечі» дає тему сечовидільної системи.
  await page.getByRole('link', { name: 'Лікарю' }).click();
  await page.getByRole('link', { name: 'Сечовидільна система' }).click();
  await expect(page.getByText('Біохімічний аналіз крові').first()).toBeVisible();

  // Редагування зберігає теги; один можна зняти.
  await page.getByRole('link', { name: 'Документи', exact: true }).click();
  await cards.first().click();
  await page.getByRole('link', { name: 'Редагувати' }).click();
  await page.getByRole('button', { name: 'Комплекс Перевірся — прибрати' }).click();
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByTestId('doc-tags')).toHaveText('Також у документі: Загальний аналіз крові, Загальний аналіз сечі');
});
