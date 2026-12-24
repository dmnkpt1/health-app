import type { Page } from '@playwright/test';
import { addDocument, addMeasurements, expect, onboard, test } from './fixtures';

// Записи різних людей не мають змішуватись, а внесене — зникати чи опинятись не в тому розділі.

async function addProfile(page: Page, name: string) {
  await page.getByRole('button', { name: /Чия картка/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Додати профіль' }).click();
  await dialog.getByRole('textbox').fill(name);
  await dialog.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: `Чия картка: ${name}` })).toBeVisible();
}

async function switchTo(page: Page, name: string) {
  await page.getByRole('button', { name: /Чия картка/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(`Перемкнути на профіль ${name}`) }).click();
  await expect(page.getByRole('button', { name: `Чия картка: ${name}` })).toBeVisible();
}

async function addMedication(page: Page, title: string, start: string) {
  await page.goto('./#/events/new');
  await page.getByRole('button', { name: 'Ліки', exact: true }).click();
  await page.getByLabel('Назва').fill(title);
  await page.getByLabel('З якої дати').fill(start);
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByTestId('event-card').filter({ hasText: title })).toBeVisible();
}

test('відкрито мамин документ, перемикаю на тата: мамин документ не лишається на екрані', async ({ page }) => {
  await onboard(page);
  await addProfile(page, 'Тато');
  await switchTo(page, 'Мама');
  await addDocument(page, { files: ['page-1.jpg'], title: 'Мамин вигаданий аналіз' });
  await expect(page.getByRole('heading', { level: 1, name: 'Мамин вигаданий аналіз' })).toBeVisible();
  await switchTo(page, 'Тато');
  await expect(page.getByRole('heading', { level: 1, name: 'Документи' })).toBeVisible();
  await expect(page.getByText('Мамин вигаданий аналіз')).toHaveCount(0);
});

test('новий документ: перемкнути людину можна посеред форми, введене не зникає', async ({ page }) => {
  await onboard(page);
  await addProfile(page, 'Тато');
  await page.goto('./#/add');
  await page.getByLabel('Назва', { exact: true }).fill('Чернетка');
  await switchTo(page, 'Мама');
  await expect(page.getByLabel('Назва', { exact: true })).toHaveValue('Чернетка');
});

test('показники маминого документа: перемикання людини не стирає внесені рядки', async ({ page }) => {
  await onboard(page);
  await addProfile(page, 'Тато');
  await switchTo(page, 'Мама');
  await addDocument(page, { files: ['page-1.jpg'], title: 'Бланк', areas: ['Кров'] });
  await page.goto(`${page.url()}/measurements`);
  await page.getByLabel('Значення', { exact: true }).fill('12,5');
  await switchTo(page, 'Тато');
  await expect(page.getByLabel('Значення', { exact: true })).toHaveValue('12,5');
});

test('ліки, які почнуть приймати згодом, не потрапляють у «Раніше»', async ({ page }) => {
  await onboard(page);
  await addMedication(page, 'Майбутол', '2099-01-10');
  const section = page.getByRole('region').filter({ has: page.getByTestId('event-card') });
  await expect(section.getByRole('heading')).toHaveText('Ще не почали приймати');
});

test('змінили тип документа: внесені показники не зникають з екрана', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'Бланк', areas: ['Кров'] });
  await addMeasurements(page, [{ search: 'ферит', pick: 'Феритин', value: '40', unit: 'нг/мл' }]);
  await expect(page.getByTestId('doc-measurement')).toHaveCount(1);
  await page.getByRole('link', { name: 'Редагувати', exact: true }).click();
  await page.getByRole('button', { name: 'Виписка', exact: true }).click();
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Бланк' })).toBeVisible();
  await expect(page.getByText('Виписка')).toBeVisible();
  await expect(page.getByTestId('doc-measurement')).toHaveCount(1);
});

test('виправили норму текстом: позначка рахується за новою нормою, а не за старою', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'Бланк', areas: ['Кров'] });
  await addMeasurements(page, [{ name: 'Вигаданий показник', value: '7', text: '< 5,0' }]);
  const row = page.getByTestId('doc-measurement');
  await expect(row).toContainText('вище норми');

  // Помилились, переписуючи: на бланку «< 10».
  await page.getByRole('link', { name: 'Змінити показники' }).click();
  await page.getByLabel('Або норма текстом').fill('< 10');
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(row).toContainText('< 10');
  await expect(row).not.toContainText('вище норми');
});
