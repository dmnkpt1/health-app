import { addDocument, expect, onboard, test } from './fixtures';

test('S2 — пошук «щит» знаходить «УЗД щитовидної залози»; фільтри за типом і зоною', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['thyroid.pdf'], kind: 'УЗД / МРТ / рентген', title: 'УЗД щитовидної залози', date: '2025-11-02', areas: ['Щитовидка'] });
  await addDocument(page, { files: ['page-1.jpg'], title: 'Загальний аналіз крові', institution: 'Тест-Лаб', date: '2026-03-01', areas: ['Кров'] });
  await addDocument(page, { files: ['page-3.jpg'], title: 'Феритин', notes: 'після курсу заліза', date: '2026-04-01', areas: ['Кров'] });

  await page.getByRole('link', { name: 'Документи', exact: true }).click();
  const cards = page.getByTestId('document-card');
  await expect(cards).toHaveCount(3);
  // групування за роками
  await expect(page.getByRole('heading', { name: '2026' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '2025' })).toBeVisible();

  await page.getByRole('searchbox', { name: 'Пошук' }).fill('щит');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('УЗД щитовидної залози');

  // Відмінки й інший корінь (app-review №2) і синоніми назв (lab-name-variants.md).
  for (const q of ['щитовидка', 'щитоподібна']) {
    await page.getByRole('searchbox', { name: 'Пошук' }).fill(q);
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('УЗД щитовидної залози');
  }
  await page.getByRole('searchbox', { name: 'Пошук' }).fill('ЗАК');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('Загальний аналіз крові');

  await page.getByRole('searchbox', { name: 'Пошук' }).fill('тест-лаб');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('Загальний аналіз крові');

  await page.getByRole('searchbox', { name: 'Пошук' }).fill('курсу');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('Феритин');

  await page.getByRole('searchbox', { name: 'Пошук' }).fill('');
  await page.getByRole('group', { name: 'Тип' }).getByRole('button', { name: 'УЗД / МРТ / рентген' }).click();
  await expect(cards).toHaveCount(1);
  await page.getByRole('group', { name: 'Тип' }).getByRole('button', { name: 'Усі' }).click();
  await page.getByRole('group', { name: 'Зона тіла' }).getByRole('button', { name: 'Кров' }).click();
  await expect(cards).toHaveCount(2);
});
