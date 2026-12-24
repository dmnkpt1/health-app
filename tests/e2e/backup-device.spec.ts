// Екран «Резервна копія» на компʼютері, iPhone, iPad та Android; лічильник змін на Головній.
// Пристрій імітуємо через user agent і кількість дотиків; аркуш «Поділитися» — підміною navigator.share.
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { addDocument, addMeasurements, expect, onboard, saveFile, test } from './fixtures';

const PASSWORD = 'тестовий-пароль-123';
const UA = {
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

async function setTouchPoints(page: Page, n: number) {
  await page.addInitScript((v) => Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { configurable: true, get: () => v }), n);
}

/** Web Share є; `fail` — чим закінчується share(). */
async function mockShare(page: Page, fail?: 'AbortError' | 'NotAllowedError') {
  await page.addInitScript((name) => {
    Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      writable: true,
      value: async () => {
        if (name) throw new DOMException('mock', name);
      },
    });
  }, fail);
}

async function createCopy(page: Page) {
  await page.goto('./#/settings/backup');
  await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Повторіть пароль').fill(PASSWORD);
  await page.getByLabel('Пароль записано; без нього копію не відновити').check();
  await page.getByRole('button', { name: 'Створити копію' }).click();
  await expect(page.getByTestId('backup-actions')).toBeVisible({ timeout: 30_000 });
}

const actions = (page: Page) => page.getByTestId('backup-actions').getByRole('button');
const hint = (page: Page) => page.getByTestId('backup-hint');

async function boxes(page: Page) {
  const [first, second] = [(await actions(page).nth(0).boundingBox())!, (await actions(page).nth(1).boundingBox())!];
  return { first, second };
}

async function expectPhoneLayout(page: Page) {
  await expect(actions(page)).toHaveText(['Поділитися', 'Завантажити файл']);
  await expect(actions(page).nth(0)).toHaveClass(/bg-brand /);
  await expect(actions(page).nth(1)).not.toHaveClass(/bg-brand /);
  const { first, second } = await boxes(page);
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
}

test.describe('компʼютер', () => {
  test.use({ userAgent: UA.windows, viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test('головна кнопка завантажує .fhv, «Поділитися» — поруч', async ({ page }) => {
    await setTouchPoints(page, 0);
    await mockShare(page);
    await onboard(page);
    await createCopy(page);
    await expect(actions(page)).toHaveText(['Завантажити файл', 'Поділитися']);
    await expect(actions(page).nth(0)).toHaveClass(/bg-brand /);
    const { first, second } = await boxes(page);
    expect(second.y).toBe(first.y);
    expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
    await expect(hint(page)).toHaveText('Файл буде в Завантаженнях.');

    const [download] = await Promise.all([page.waitForEvent('download'), actions(page).nth(0).click()]);
    expect(download.suggestedFilename()).toMatch(/^medkartka-\d{4}-\d{2}-\d{2}\.fhv$/);
    await expect(page.getByText('Резервну копію збережено')).toBeVisible();
  });
});

test.describe('iPhone', () => {
  test.use({ userAgent: UA.iphone });

  test('головна — «Поділитися» з файлом .fhv, під нею «Завантажити файл»', async ({ page }) => {
    await mockShare(page);
    await onboard(page);
    await createCopy(page);
    await expectPhoneLayout(page);
    await expect(hint(page)).toContainText('«Зберегти у Файли»');
    await expect(hint(page)).toContainText('iCloud Drive');

    const saved = await saveFile(page, () => actions(page).nth(0).click());
    expect(saved).toMatchObject({ via: 'share', type: 'application/octet-stream' });
    expect(saved.name).toMatch(/^medkartka-\d{4}-\d{2}-\d{2}\.fhv$/);
    await expect(page.getByText('Резервну копію збережено')).toBeVisible();
  });

  test('скасували «Поділитися»: екран лишається, копія не вважається збереженою', async ({ page }) => {
    await mockShare(page, 'AbortError');
    await onboard(page);
    await createCopy(page);
    await actions(page).nth(0).click();
    await expect(actions(page).nth(0)).toBeEnabled();
    await expectPhoneLayout(page);
    await page.goto('./#/');
    await expect(page.getByTestId('backup-banner')).toContainText('Резервної копії ще не було');
  });
});

test.describe('iPad', () => {
  test.use({ userAgent: UA.mac, viewport: { width: 1024, height: 1366 } });

  test('представляється як Mac, але не вважається компʼютером', async ({ page }) => {
    await setTouchPoints(page, 5);
    await mockShare(page);
    await onboard(page);
    await createCopy(page);
    await expectPhoneLayout(page);
    await expect(hint(page)).toContainText('iCloud Drive');
  });
});

test.describe('Android', () => {
  test.use({ userAgent: UA.android });

  test('головна — «Поділитися»; надісланий .fhv.txt відновлюється', async ({ page }, info) => {
    await mockShare(page);
    await onboard(page);
    await addDocument(page, { files: ['page-1.jpg'], title: 'Аналіз для копії' });
    await createCopy(page);
    await expectPhoneLayout(page);
    await expect(hint(page)).toContainText('Google Диск або Telegram');

    const saved = await saveFile(page, () => actions(page).nth(0).click());
    expect(saved).toMatchObject({ via: 'share', type: 'text/plain' });
    expect(saved.name).toMatch(/^medkartka-\d{4}-\d{2}-\d{2}\.fhv\.txt$/);
    mkdirSync(info.outputDir, { recursive: true });
    const path = info.outputPath(saved.name);
    writeFileSync(path, saved.bytes);

    await page.goto('./#/settings/restore');
    await page.getByTestId('restore-input').setInputFiles(path);
    await page.getByLabel('Пароль від копії').fill(PASSWORD);
    await page.getByRole('button', { name: 'Відкрити копію' }).click();
    await expect(page.getByTestId('restore-preview')).toContainText('1 профіль, 1 документ', { timeout: 30_000 });
  });

  test('браузер відмовив у «Поділитися»: файл завантажується, і про це сказано', async ({ page }) => {
    await mockShare(page, 'NotAllowedError');
    await onboard(page);
    await createCopy(page);
    const [download] = await Promise.all([page.waitForEvent('download'), actions(page).nth(0).click()]);
    expect(download.suggestedFilename()).toMatch(/\.fhv$/);
    await expect(page.getByText('Поділитися не вдалося, тож файл завантажено. Він у Завантаженнях.')).toBeVisible();
  });
});

test('перед створенням: що потрапить у копію, попередження про 0 документів і пояснення', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/settings/backup');
  await expect(page.getByTestId('backup-contents')).toHaveText('У копію потрапить: 1 профіль, 0 документів, 0 показників.');
  await expect(page.getByTestId('backup-empty')).toContainText('У копії не буде жодного документа');
  const about = page.getByRole('region', { name: 'Це копія, а не синхронізація' });
  await expect(about).toContainText('Відновлення з копії замінює всі дані');
  await createCopy(page); // попередження не заважає продовжити

  await addDocument(page, { files: ['page-1.jpg'], title: 'Перший документ' });
  await addMeasurements(page, [{ name: 'Вигаданий показник', value: '5' }]);
  await page.goto('./#/settings/backup');
  await expect(page.getByTestId('backup-contents')).toHaveText('У копію потрапить: 1 профіль, 1 документ, 1 показник.');
  await expect(page.getByTestId('backup-empty')).toHaveCount(0);
});

test('Головна: скільки нових документів та інших змін ще не в копії', async ({ page }) => {
  await onboard(page);
  await createCopy(page);
  await saveFile(page, () => page.getByRole('button', { name: 'Завантажити файл' }).click());
  await expect(page.getByText('Резервну копію збережено')).toBeVisible();
  const banner = page.getByTestId('backup-banner');
  await page.goto('./#/');
  await expect(banner).toHaveText('Остання резервна копія: сьогодні');

  await page.goto('./#/events/new');
  await page.getByLabel('Назва').fill('Вигаданий сироп');
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Зараз приймаю' })).toContainText('Вигаданий сироп');
  await page.goto('./#/');
  await expect(banner).toContainText('Є зміни, яких немає в копії');
  await expect(banner).toContainText('Зміни: 1 запис про ліки');

  for (const title of ['Перший', 'Другий']) await addDocument(page, { files: ['page-1.jpg'], title });
  await addMeasurements(page, [{ name: 'Вигаданий показник', value: '5' }]);
  await page.goto('./#/');
  await expect(banner).toContainText('2 нові документи ще не в копії');
  await expect(banner).toContainText('Інші зміни: 1 показник, 1 запис про ліки');
  await banner.getByRole('link', { name: 'Зробити копію' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Резервна копія' })).toBeVisible();
});
