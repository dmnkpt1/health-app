import type { Page } from '@playwright/test';
import { addDocument, expect, file, onboard, test } from './fixtures';

/** Найпростіший вигаданий PDF із заданою кількістю сторінок. */
function makePdf(pages: number): Buffer {
  const objs: string[] = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids: string[] = [];
  for (let i = 1; i <= pages; i++) {
    const c = `BT /F1 40 Tf 60 700 Td (Fictional page ${i}) Tj ET`;
    objs.push(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
    objs.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objs.length} 0 R >>`,
    );
    kids.push(`${objs.length} 0 R`);
  }
  objs[1] = `<< /Type /Pages /Count ${pages} /Kids [${kids.join(' ')}] >>`;
  let out = '%PDF-1.4\n';
  const offsets = objs.map((o, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const pdfFile = (name: string, pages: number) => ({ name, mimeType: 'application/pdf', buffer: makePdf(pages) });
const badPhoto = (name: string) => ({ name, mimeType: 'image/jpeg', buffer: Buffer.from('not an image') });
const save = (page: Page) => page.getByRole('button', { name: 'Зберегти', exact: true });

const countRows = (page: Page, store: string) =>
  page.evaluate(async (store) => {
    const db: IDBDatabase = await new Promise((res) => {
      const r = indexedDB.open('medkartka');
      r.onsuccess = () => res(r.result);
    });
    const n: number = await new Promise((res) => {
      const r = db.transaction(store).objectStore(store).count();
      r.onsuccess = () => res(r.result);
    });
    db.close();
    return n;
  }, store);

test('кілька зіпсованих файлів: усі названо, і повідомлення не зникає, доки не виберуть нові', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/add');
  await page.getByTestId('file-input').setInputFiles([pdfFile('добрий.pdf', 1), badPhoto('перше.jpg'), badPhoto('друге.jpg')]);
  await expect(page.getByTestId('page-preview')).toHaveCount(1);
  const problems = page.getByTestId('file-problems');
  await expect(problems).toContainText('перше.jpg');
  await expect(problems).toContainText('друге.jpg');
  // Toast зникає за 8 с, і мама зберегла б документ без сторінки. Повідомлення має лишитись.
  await page.waitForTimeout(8500);
  await expect(problems).toBeVisible();
  await page.getByTestId('file-input').setInputFiles([file('page-1.jpg')]);
  await expect(page.getByTestId('page-preview')).toHaveCount(2);
  await expect(problems).toHaveCount(0);
});

test('PDF без жодної сторінки не додається', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/add');
  await page.getByTestId('file-input').setInputFiles([pdfFile('порожній.pdf', 0)]);
  await expect(page.getByText(/порожній\.pdf/).first()).toBeVisible();
  await expect(page.getByTestId('page-preview')).toHaveCount(0);
});

test('PDF із паролем: повідомлення пояснює, що робити', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/add');
  // Вигаданий PDF, зашифрований паролем (pypdf, AES-128).
  await page.getByTestId('file-input').setInputFiles([file('protected.pdf')]);
  await expect(page.getByText(/protected\.pdf.*захищено паролем/).first()).toBeVisible();
});

test('PDF на 30 сторінок: 400 % не перевищує ліміту полотна iPhone, фонові процеси pdf.js закриваються', async ({ page }) => {
  await onboard(page);
  for (const n of [1, 2]) {
    await page.goto('./#/add');
    await page.getByTestId('file-input').setInputFiles([pdfFile(`виписка-${n}.pdf`, 30)]);
    await expect(page.getByTestId('page-preview')).toContainText('30 сторінок');
    await page.getByRole('button', { name: 'Виписка', exact: true }).click();
    await page.getByLabel('Назва').fill(`Виписка ${n}`);
    await save(page).click();
    await expect(page.getByTestId('pdf-page')).toBeVisible();
  }
  for (let i = 1; i < 30; i++) await page.getByRole('button', { name: 'Наступна сторінка' }).click();
  await expect(page.getByTestId('page-indicator')).toHaveText('Сторінка 30 з 30');
  await expect(page.getByTestId('pdf-page')).toHaveAttribute('aria-label', 'Сторінка 30');

  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Збільшити' }).click();
  await expect(page.getByText('400%')).toBeVisible();
  await expect.poll(() => page.getByTestId('pdf-page').evaluate((c) => Math.round(c.getBoundingClientRect().width))).toBeGreaterThan(1300);
  // Safari на iPhone не малює полотно понад 4096 × 4096 px: сторінка була б порожня.
  const area = await page.getByTestId('pdf-page').evaluate((c: HTMLCanvasElement) => c.width * c.height);
  expect(area).toBeLessThanOrEqual(4096 * 4096);

  expect(page.workers().length).toBeLessThanOrEqual(1);
  await page.getByRole('link', { name: 'Документи', exact: true }).click();
  await expect(page.getByTestId('document-card')).toHaveCount(2);
  await expect.poll(() => page.workers().length).toBe(0);
});

test('під час збереження «Скасувати» вимкнено: документ не зберігається всупереч скасуванню', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/add');
  await page.getByTestId('file-input').setInputFiles([file('page-1.jpg')]);
  await expect(page.getByTestId('page-preview')).toHaveCount(1);
  await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
  await page.getByLabel('Назва').fill('Повільне збереження');
  await page.evaluate(() => {
    const orig = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = async function () {
      await new Promise((r) => setTimeout(r, 800));
      return orig.call(this);
    };
  });
  await save(page).click();
  await expect(page.getByRole('button', { name: 'Зберігаю…' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Скасувати' })).toBeDisabled();
  await expect(page).toHaveURL(/#\/documents\/[0-9a-f-]{36}$/);
});

test('подвійне натискання «Зберегти» і «Так, нагадати» не створює дублікатів', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/events/new');
  await page.getByLabel('Назва').fill('Залізо 100 мг');
  await page.getByLabel('Знайти показник').fill('ферит');
  await page.getByRole('button', { name: 'Феритин', exact: true }).click();
  await save(page).dblclick();
  await expect(page.getByTestId('event-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Так, нагадати' }).dblclick();
  await expect(page.getByText('Нагадування додано')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await countRows(page, 'reminders')).toBe(1);

  await page.goto('./#/reminders');
  await page.getByRole('button', { name: 'Додати нагадування' }).click();
  await page.getByRole('button', { name: 'Обстеження' }).click();
  await page.getByRole('button', { name: 'Виписка' }).click();
  await save(page).dblclick();
  await expect(page.getByText('Нове нагадування')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await countRows(page, 'reminders')).toBe(2);
});

test('дата документа з майбутнього або з рока 0026 не зберігається', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/add');
  await page.getByTestId('file-input').setInputFiles([file('page-1.jpg')]);
  await expect(page.getByTestId('page-preview')).toHaveCount(1);
  await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
  await page.getByLabel('Назва').fill('Аналіз');
  await page.getByLabel('Дата дослідження').fill('2062-03-10');
  await save(page).click();
  await expect(page.getByText('Ця дата ще не настала. Перевірте рік.')).toBeVisible();
  await page.getByLabel('Дата дослідження').fill('0026-03-10');
  await save(page).click();
  await expect(page.getByText('Вкажіть дату')).toBeVisible();
  await expect(page).toHaveURL(/#\/add$/);
});

test('зміна профілю під час редагування ліків не переносить їх до іншої людини', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/events/new');
  await page.getByLabel('Назва').fill('Ліки мами');
  await save(page).click();
  await page.getByTestId('event-card').click();
  await expect(page.getByLabel('Назва')).toHaveValue('Ліки мами');
  await page.getByRole('button', { name: /Чия картка/ }).click();
  await page.getByRole('button', { name: 'Додати профіль' }).click();
  await page.getByLabel('Імʼя або хто це').fill('Тато');
  await page.getByRole('dialog').getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.getByRole('button', { name: 'Чия картка: Тато' })).toBeVisible();
  await save(page).click();
  await expect(page.getByText('Поки порожньо', { exact: false })).toBeVisible();
  await expect(page.getByTestId('event-card')).toHaveCount(0);
});

test.describe('мало місця', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const orig = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (this: IDBObjectStore, ...args: Parameters<typeof orig>) {
        if ((window as unknown as { __quota?: boolean }).__quota) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        return orig.apply(this, args);
      };
    });
  });

  test('показники: сказано про місце, а не «Спробуйте ще раз»', async ({ page }) => {
    await onboard(page);
    await addDocument(page, { files: ['page-1.jpg'], title: 'Аналіз' });
    await page.getByRole('link', { name: 'Додати показники' }).click();
    await page.getByLabel('Показник', { exact: true }).fill('Тестовий');
    await page.getByLabel('Значення').fill('5');
    await page.evaluate(() => ((window as unknown as { __quota: boolean }).__quota = true));
    await save(page).click();
    await expect(page.getByText(/На телефоні закінчується місце/)).toBeVisible();
    await expect(page.getByLabel('Значення')).toHaveValue('5');
  });

  test('відновлення з копії: сказано про місце, дані лишаються', async ({ page }) => {
    await onboard(page);
    await addDocument(page, { files: ['page-1.jpg'], title: 'Аналіз до копії' });
    await page.goto('./#/settings/backup');
    await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }));
    await page.getByLabel('Пароль', { exact: true }).fill('вигаданий-1');
    await page.getByLabel('Повторіть пароль').fill('вигаданий-1');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Створити копію' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Завантажити файл' }).click();
    const copy = await (await download).path();
    await page.goto('./#/settings/restore');
    await page.getByTestId('restore-input').setInputFiles(copy);
    await page.getByLabel('Пароль від копії').fill('вигаданий-1');
    await page.getByRole('button', { name: 'Відкрити копію' }).click();
    await page.getByRole('button', { name: 'Замінити всі дані' }).click();
    await page.evaluate(() => ((window as unknown as { __quota: boolean }).__quota = true));
    await page.getByRole('dialog').getByRole('button', { name: 'Замінити всі дані' }).click();
    await expect(page.getByText(/замало місця.*Ваші дані не змінено/)).toBeVisible();
    await page.goto('./#/documents');
    await expect(page.getByText('Аналіз до копії')).toBeVisible();
  });
});
