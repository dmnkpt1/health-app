// ios-storage-safety (docs/research/ios-pwa-notes.md, розд. 7). Ідуть в обох проєктах:
// mobile-webkit — iPhone (iOS UA), mobile-chromium — не iOS.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, onboard, file } from './fixtures';

const PASSWORD = 'тестовий-пароль-123';

async function fillNewDocument(page: Page, title: string, files = [file('page-1.jpg')]) {
  await page.goto('./#/add');
  await page.getByTestId('file-input').setInputFiles(files);
  await expect(page.getByTestId('page-preview')).toHaveCount(files.length, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
  await page.getByLabel('Назва').fill(title);
}

async function createBackupFile(page: Page, button: 'Завантажити файл' | 'Поділитися') {
  await page.goto('./#/settings/backup');
  await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Повторіть пароль').fill(PASSWORD);
  await page.getByLabel('Пароль записано; без нього копію не відновити').check();
  await page.getByRole('button', { name: 'Створити копію' }).click();
  const save = page.getByRole('button', { name: button });
  await expect(save).toBeVisible({ timeout: 30_000 });
  return save;
}

test.describe('вкладка браузера, не встановлений застосунок', () => {
  test.use({ standalone: false });

  test('iPhone: попередження «спершу встановіть», додавання вимкнено, перегляд дозволено', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'обмеження лише для iOS');
    await page.goto('./');
    await page.getByLabel('Імʼя або хто це').fill('Мама');
    await page.getByRole('button', { name: 'Почати' }).click();

    const warning = page.getByTestId('install-first');
    await expect(warning).toContainText('Спершу встановіть застосунок на головний екран');
    await expect(warning).toContainText('Документи, додані у вкладці браузера, не зʼявляться в застосунку.');
    const add = page.getByTestId('add-disabled');
    await expect(add).toBeDisabled();
    await expect(add).toHaveAccessibleDescription(/Додавати документи можна лише у встановленому застосунку/);
    await expect(page.getByRole('link', { name: 'Додати документ' })).toHaveCount(0);

    // Прямий перехід на «Додати» — теж лише пояснення, без вибору файлів.
    await page.goto('./#/add');
    await expect(page.getByTestId('install-first')).toBeVisible();
    await expect(page.getByTestId('file-input')).toHaveCount(0);

    // Перегляд працює.
    await page.goto('./#/documents');
    await expect(page.getByRole('heading', { name: 'Документи' })).toBeVisible();
  });

  test('Android/комп’ютер: сховище спільне — у вкладці додавати можна', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'перевірка для не-iOS');
    await onboard(page);
    await expect(page.getByTestId('install-first')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Додати документ' })).toBeVisible();
  });
});

test('встановлений застосунок на iPhone: попередження немає', async ({ page }) => {
  await onboard(page);
  await expect(page.getByTestId('install-first')).toHaveCount(0);
});

test.describe('немає місця на телефоні', () => {
  test.beforeEach(async ({ page }) => {
    // Імітуємо QuotaExceededError з IndexedDB, поки window.__quota === true.
    await page.addInitScript(() => {
      for (const m of ['add', 'put'] as const) {
        const orig = IDBObjectStore.prototype[m];
        IDBObjectStore.prototype[m] = function (this: IDBObjectStore, ...args: Parameters<typeof orig>) {
          if ((window as unknown as { __quota?: boolean }).__quota && this.name === 'files') {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          }
          return orig.apply(this, args);
        } as typeof orig;
      }
    });
  });

  test('QuotaExceededError → «На телефоні закінчується місце», введене не губиться', async ({ page }) => {
    await onboard(page);
    await fillNewDocument(page, 'Аналіз без місця');
    await page.getByLabel(/Нотатки/).fill('важлива нотатка');
    await page.evaluate(() => ((window as unknown as { __quota: boolean }).__quota = true));
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();

    const err = page.getByTestId('save-error');
    await expect(err).toContainText('На телефоні закінчується місце');
    await expect(err).toContainText('все введене лишилося на екрані');
    await expect(err).toBeFocused();
    await expect(page).toHaveURL(/#\/add$/);
    await expect(page.getByLabel('Назва')).toHaveValue('Аналіз без місця');
    await expect(page.getByLabel(/Нотатки/)).toHaveValue('важлива нотатка');
    await expect(page.getByTestId('page-preview')).toHaveCount(1);

    // Місце звільнили — той самий документ зберігається.
    await page.evaluate(() => ((window as unknown as { __quota: boolean }).__quota = false));
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
    await expect(page).toHaveURL(/#\/documents\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Аналіз без місця' })).toBeVisible();
  });
});

test.describe('persist() не надано', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(StorageManager.prototype, 'persist', { configurable: true, value: async () => false });
      Object.defineProperty(StorageManager.prototype, 'persisted', { configurable: true, value: async () => false });
    });
  });

  test('стан і обсяг сховища на екрані копії; плашка жовтіє вже через 14 днів', async ({ page }) => {
    await onboard(page);
    await fillNewDocument(page, 'Перший документ');
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
    await expect(page).toHaveURL(/#\/documents\/[0-9a-f-]{36}$/);

    await page.goto('./#/settings/backup');
    const info = page.getByTestId('storage-info');
    await expect(info).toHaveAttribute('data-persisted', 'false');
    await expect(info).toContainText('Робіть резервну копію кожні 2 тижні');
    await expect(page.getByTestId('storage-usage')).toHaveText(/^Медкартка займає [\d,]+ (КБ|МБ|ГБ)\./);

    // Остання копія — 15 днів тому: без захисту сховища це вже «давно».
    await page.evaluate(
      (at) =>
        new Promise<void>((resolve) => {
          const open = indexedDB.open('medkartka');
          open.onsuccess = () => {
            const tx = open.result.transaction('settings', 'readwrite');
            tx.objectStore('settings').put({ key: 'lastBackupAt', value: at });
            tx.oncomplete = () => resolve();
          };
        }),
      new Date(Date.now() - 15 * 86_400_000).toISOString(),
    );
    await page.goto('./');
    await expect(page.getByTestId('backup-banner')).toHaveAttribute('data-stale', 'true');
  });
});

test.describe('резервна копія: Web Share або завантаження', () => {
  test('canShare() → false: файл .fhv завантажується через <a download>', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, value: () => false });
      Object.defineProperty(Navigator.prototype, 'share', {
        configurable: true,
        value: async () => {
          throw new Error('share must not be called when canShare() is false');
        },
      });
    });
    await onboard(page);
    const save = await createBackupFile(page, 'Завантажити файл');
    await expect(page.getByRole('button', { name: 'Поділитися' })).toHaveCount(0);
    const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
    expect(download.suggestedFilename()).toMatch(/^medkartka-\d{4}-\d{2}-\d{2}\.fhv$/);
    expect(readFileSync((await download.path())!).subarray(0, 4).toString()).toBe('FHV1');
  });

  test('canShare() → true: share() отримує файл копії (у Chromium — .fhv.txt)', async ({ page, browserName }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __share?: { name: string; type: string; checked: boolean } };
      let checked = false;
      Object.defineProperty(Navigator.prototype, 'canShare', {
        configurable: true,
        value: (d: { files?: File[] }) => {
          checked = !!d.files?.length;
          return true;
        },
      });
      Object.defineProperty(Navigator.prototype, 'share', {
        configurable: true,
        value: async (d: { files: File[] }) => {
          w.__share = { name: d.files[0]!.name, type: d.files[0]!.type, checked };
        },
      });
    });
    await onboard(page);
    const save = await createBackupFile(page, 'Поділитися');
    await save.click();
    await expect(page.getByText('Резервну копію збережено')).toBeVisible();
    const shared = await page.evaluate(() => (window as unknown as { __share?: { name: string; type: string; checked: boolean } }).__share);
    const chromium = browserName === 'chromium';
    expect(shared).toMatchObject({ type: chromium ? 'text/plain' : 'application/octet-stream', checked: true });
    expect(shared!.name).toMatch(chromium ? /\.fhv\.txt$/ : /\.fhv$/);
  });
});

test.describe('камера і HEIC', () => {
  test('capture="environment" лише на «Сфотографувати», не на «Вибрати файл»', async ({ page }) => {
    await onboard(page);
    await page.goto('./#/add');
    await expect(page.getByTestId('camera-input')).toHaveAttribute('capture', 'environment');
    expect(await page.getByTestId('file-input').getAttribute('capture')).toBeNull();
  });

  test('HEIC, який браузер відкрив, зберігається як JPEG; невідкритий — зрозуміле пояснення', async ({ page }) => {
    await onboard(page);
    await page.goto('./#/add');
    // Вміст — JPEG (справжній HEIC-кодер у тестах недоступний); перевіряємо шлях «HEIC → canvas → JPEG».
    await page.getByTestId('file-input').setInputFiles([{ name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer: readFileSync(file('page-1.jpg')) }]);
    await expect(page.getByTestId('page-preview')).toHaveCount(1, { timeout: 20_000 });

    await page.getByTestId('file-input').setInputFiles([{ name: 'IMG_0002.HEIC', mimeType: 'image/heic', buffer: Buffer.from('not really an image') }]);
    await expect(page.getByText('Телефон не зміг відкрити фото «IMG_0002.HEIC» у форматі HEIC.', { exact: false })).toBeVisible();
    await expect(page.getByTestId('page-preview')).toHaveCount(1);

    await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
    await page.getByLabel('Назва').fill('Фото з iPhone');
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
    await expect(page).toHaveURL(/#\/documents\/[0-9a-f-]{36}$/);
    const mimes = await page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const open = indexedDB.open('medkartka');
          open.onsuccess = () => {
            const r = open.result.transaction('files').objectStore('files').getAll();
            r.onsuccess = () => resolve(r.result.map((f: { mime: string }) => f.mime));
          };
        }),
    );
    expect(mimes).toEqual(['image/jpeg']);
  });
});
