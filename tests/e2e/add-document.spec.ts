import { addDocument, expect, file, onboard, test } from './fixtures';

test.describe('S1 — додати документ', () => {
  test('документ із 3 фото зберігається як один документ із 3 сторінками в правильному порядку', async ({ page }) => {
    await onboard(page);
    await addDocument(page, { files: ['page-1.jpg', 'page-2.jpg', 'page-3.jpg'], title: 'Аналізи травень', areas: ['Кров'] });

    const indicator = page.getByTestId('page-indicator');
    const img = page.getByTestId('page-image');
    // Фікстури мають різну ширину (800/900/1000 px), тож порядок видно за naturalWidth.
    const widths: number[] = [];
    for (let i = 1; i <= 3; i++) {
      await expect(indicator).toHaveText(`Сторінка ${i} з 3`);
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
      widths.push(await img.evaluate((el: HTMLImageElement) => el.naturalWidth));
      if (i < 3) await page.getByRole('button', { name: 'Наступна сторінка' }).click();
    }
    expect(widths).toEqual([800, 900, 1000]);

    await page.goto('./#/documents');
    await expect(page.getByTestId('document-card')).toHaveCount(1);
  });

  test('після перезавантаження сторінки документ на місці', async ({ page }) => {
    await onboard(page);
    await addDocument(page, { files: ['page-1.jpg'], title: 'Загальний аналіз крові' });
    const url = page.url();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Загальний аналіз крові' })).toBeVisible();
    await page.goto('./');
    await page.reload();
    await expect(page.getByTestId('document-card')).toContainText('Загальний аналіз крові');
    await page.goto(url);
    await expect(page.getByTestId('page-indicator')).toHaveText('Сторінка 1 з 1');
  });

  test('немає мережевих запитів під час збереження', async ({ page, baseURL }) => {
    await onboard(page);
    await page.goto('./#/add');
    await page.getByTestId('file-input').setInputFiles([file('page-1.jpg'), file('page-2.jpg')]);
    await expect(page.getByTestId('page-preview')).toHaveCount(2);
    await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
    await page.getByLabel('Назва').fill('Перевірка мережі');

    const during: string[] = [];
    const listener = (r: { method(): string; url(): string }) => during.push(`${r.method()} ${r.url()}`);
    page.on('request', listener);
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Перевірка мережі' })).toBeVisible();
    await expect(page.getByTestId('page-image')).toBeVisible();
    page.off('request', listener);

    // Дозволено лише читання статичних файлів самого застосунку (ліниві чанки збірки).
    const assets = new URL('assets/', baseURL!).href;
    const sending = during.filter((r) => !r.startsWith(`GET ${assets}`) && !/^GET blob:/.test(r));
    expect(sending).toEqual([]);
  });

  test('фото зменшується до 2000 px, EXIF-орієнтація застосовується, EXIF видаляється', async ({ page }) => {
    await onboard(page);
    await addDocument(page, { files: ['large.jpg', 'exif-rotated.jpg'], title: 'Обробка фото' });
    const img = page.getByTestId('page-image');
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(2000);
    expect(await img.evaluate((el: HTMLImageElement) => el.naturalHeight)).toBe(1333);

    await page.getByRole('button', { name: 'Наступна сторінка' }).click();
    await expect(page.getByTestId('page-indicator')).toHaveText('Сторінка 2 з 2');
    // Оригінал 800×1100 з Orientation=6 → після повороту 1100×800
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1100);
    expect(await img.evaluate((el: HTMLImageElement) => el.naturalHeight)).toBe(800);
    // Читаємо збережені байти напряму з IndexedDB (fetch(blob:) заборонений нашою CSP — і це правильно).
    const hasExif = await page.evaluate(async () => {
      const db: IDBDatabase = await new Promise((res, rej) => {
        const r = indexedDB.open('medkartka');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      const files: { blob: Blob }[] = await new Promise((res) => {
        const r = db.transaction('files').objectStore('files').getAll();
        r.onsuccess = () => res(r.result);
      });
      db.close();
      const texts = await Promise.all(
        files.map(async (f) => new TextDecoder('latin1').decode(new Uint8Array(await f.blob.arrayBuffer()).subarray(0, 4096))),
      );
      return files.length === 2 && texts.some((t) => t.includes('Exif'));
    });
    expect(hasExif).toBe(false);
  });

  test('PDF зберігається як є, сторінки рендеряться через pdf.js', async ({ page }) => {
    await onboard(page);
    await addDocument(page, { files: ['thyroid.pdf'], kind: 'УЗД / МРТ / рентген', title: 'УЗД щитовидної залози' });
    await expect(page.getByTestId('page-indicator')).toHaveText('Сторінка 1 з 2');
    await expect(page.locator('[data-testid="pdf-page"]')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Наступна сторінка' }).click();
    await expect(page.getByTestId('page-indicator')).toHaveText('Сторінка 2 з 2');
    await expect(page.locator('[data-testid="pdf-page"]')).toBeVisible();
  });

  test('файл понад 25 МБ — зрозуміле повідомлення', async ({ page }) => {
    await onboard(page);
    await page.goto('./#/add');
    await page.getByTestId('file-input').setInputFiles({
      name: 'huge.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.alloc(26 * 1024 * 1024),
    });
    await expect(page.getByText('Файл «huge.jpg» завеликий. Максимум — 25 МБ.')).toBeVisible();
    await expect(page.getByTestId('page-preview')).toHaveCount(0);
  });

  test('без файлів і назви форма показує підказки, а не зберігає', async ({ page }) => {
    await onboard(page);
    await page.goto('./#/add');
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
    await expect(page.getByText('Додайте хоча б одне фото або файл')).toBeVisible();
    await expect(page.getByText('Виберіть тип документа')).toBeVisible();
    await expect(page.getByText('Введіть назву документа')).toBeVisible();
    await expect(page).toHaveURL(/#\/add$/);
  });

  test('редагування і видалення з підтвердженням', async ({ page }) => {
    await onboard(page);
    await addDocument(page, { files: ['page-1.jpg'], title: 'Стара назва' });
    await page.getByRole('link', { name: 'Редагувати' }).click();
    await page.getByLabel('Назва').fill('Нова назва');
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Нова назва' })).toBeVisible();

    await page.getByRole('button', { name: 'Видалити' }).click();
    const dialog = page.getByRole('dialog', { name: 'Видалити документ?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Скасувати' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Нова назва' })).toBeVisible();
    await page.getByRole('button', { name: 'Видалити' }).click();
    await dialog.getByRole('button', { name: 'Видалити' }).click();
    await expect(page).toHaveURL(/#\/documents$/);
    await expect(page.getByTestId('document-card')).toHaveCount(0);
  });

  test('підказка назви підставляє зону тіла; заклад підказується з раніше введених', async ({ page }) => {
    await onboard(page);
    await addDocument(page, { files: ['page-1.jpg'], title: 'Перший', institution: 'Тест-Лаб' });
    await page.goto('./#/add');
    await page.getByRole('button', { name: 'УЗД / МРТ / рентген', exact: true }).click();
    await page.getByRole('group', { name: 'Підказки' }).getByRole('button', { name: 'УЗД щитовидної залози' }).click();
    await expect(page.getByLabel('Назва')).toHaveValue('УЗД щитовидної залози');
    await expect(page.getByRole('button', { name: 'Щитовидка', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('datalist#institutions option[value="Тест-Лаб"]')).toHaveCount(1);
  });
});
