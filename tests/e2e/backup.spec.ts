import { readFileSync } from 'node:fs';
import { addDocument, expect, onboard, test } from './fixtures';
import type { Page } from '@playwright/test';

const PASSWORD = 'тестовий-пароль-123';

async function makeBackup(page: Page, outDir: string): Promise<string> {
  await page.goto('./#/settings');
  await page.getByRole('link', { name: 'Зробити резервну копію' }).click();
  await page.getByLabel('Пароль', { exact: true }).fill('короткий');
  await page.getByLabel('Повторіть пароль').fill('інший-пароль');
  await page.getByRole('button', { name: 'Створити копію' }).click();
  await expect(page.getByText('Паролі не збігаються')).toBeVisible();
  await expect(page.getByText('Поставте позначку, що пароль записано')).toBeVisible();

  await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Повторіть пароль').fill(PASSWORD);
  await page.getByLabel('Я записала пароль; без нього копію не відновити').check();
  await page.getByRole('button', { name: 'Створити копію' }).click();
  const save = page.getByRole('button', { name: 'Зберегти файл копії' });
  await expect(save).toBeVisible({ timeout: 30_000 });
  const downloadPromise = page.waitForEvent('download');
  await save.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^medkartka-\d{4}-\d{2}-\d{2}\.fhv$/);
  const path = `${outDir}/${download.suggestedFilename()}`;
  await download.saveAs(path);
  // Застосунок записує lastBackupAt і повертається в налаштування
  await expect(page).toHaveURL(/#\/settings$/);
  await expect(page.getByText('Резервну копію збережено')).toBeVisible();
  return path;
}

test('S3 — бекап → новий телефон (порожня БД) → відновлення', async ({ page, browser }, info) => {
  await onboard(page);
  await expect(page.getByTestId('backup-banner')).toHaveAttribute('data-stale', 'true');
  await addDocument(page, { files: ['page-1.jpg', 'page-2.jpg'], title: 'Аналіз для копії' });
  const path = await makeBackup(page, info.outputDir);
  expect(readFileSync(path).subarray(0, 4).toString()).toBe('FHV1');

  await page.goto('./');
  await expect(page.getByTestId('backup-banner')).toHaveText(/Остання резервна копія: сьогодні/);
  await expect(page.getByTestId('backup-banner')).toHaveAttribute('data-stale', 'false');

  // «Інший телефон»: новий контекст браузера з порожнім IndexedDB
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p2 = await ctx.newPage();
  await p2.goto(page.url());
  // На новому телефоні спершу вступ — його можна пропустити.
  await p2.getByRole('button', { name: 'Пропустити' }).click();
  await p2.getByRole('button', { name: 'У мене є резервна копія' }).click();
  await p2.getByTestId('restore-input').setInputFiles(path);

  await p2.getByLabel('Пароль від копії').fill('неправильний-пароль');
  await p2.getByRole('button', { name: 'Відкрити копію' }).click();
  await expect(p2.getByRole('alert')).toContainText('Неправильний пароль', { timeout: 30_000 });

  await p2.getByLabel('Пароль від копії').fill(PASSWORD);
  await p2.getByRole('button', { name: 'Відкрити копію' }).click();
  await expect(p2.getByTestId('restore-preview')).toContainText('1 профіль, 1 документ, 0 показників', { timeout: 30_000 });
  await p2.getByRole('button', { name: 'Замінити всі дані' }).click();
  await p2.getByRole('dialog').getByRole('button', { name: 'Замінити всі дані' }).click();

  await expect(p2.getByRole('button', { name: 'Чия картка: Мама' })).toBeVisible();
  await p2.getByTestId('document-card').click();
  await expect(p2.getByTestId('page-indicator')).toHaveText('Сторінка 1 з 2');
  await expect.poll(() => p2.getByTestId('page-image').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(800);
  await ctx.close();
});

test('неправильний пароль дає зрозумілу помилку, а дані не змінюються', async ({ page }, info) => {
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'Перший документ' });
  const path = await makeBackup(page, info.outputDir);
  await addDocument(page, { files: ['page-2.jpg'], title: 'Другий документ' });

  await page.goto('./#/settings/restore');
  await page.getByTestId('restore-input').setInputFiles(path);
  await page.getByLabel('Пароль від копії').fill('зовсім-не-той');
  await page.getByRole('button', { name: 'Відкрити копію' }).click();
  await expect(page.getByRole('alert')).toContainText('Ваші дані не змінено', { timeout: 30_000 });

  await page.goto('./#/documents');
  await expect(page.getByTestId('document-card')).toHaveCount(2);
});

test('файл, що не є копією, — зрозуміла помилка', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/settings/restore');
  await page.getByTestId('restore-input').setInputFiles({ name: 'x.fhv', mimeType: 'application/octet-stream', buffer: Buffer.from('not a backup at all') });
  await page.getByLabel('Пароль від копії').fill('будь-який-пароль');
  await page.getByRole('button', { name: 'Відкрити копію' }).click();
  await expect(page.getByRole('alert')).toContainText('Це не файл резервної копії');
});
