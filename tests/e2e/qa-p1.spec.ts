// P1-кейси з docs/qa/qa-test-cases.md, яких не було в інших e2e. ID кейсу — на початку назви тесту.
// Claude API ніколи не викликається насправді: page.route перехоплює запити (як у recognize.spec.ts).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page, Request } from '@playwright/test';
import { addDocument, addMeasurements, expect, file, onboard, saveFile, test } from './fixtures';

const API = 'https://api.anthropic.com/**';
const success = readFileSync(path.resolve('tests/fixtures/claude/success.json'), 'utf8');
const FAKE_KEY = 'sk-ant-test-0000000000000000';
const PASSWORD = 'тестовий-пароль-123';

async function readMeasurements(page: Page): Promise<{ value: unknown; source: string; verified: boolean; rawName: string; biomarkerCode?: string }[]> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('medkartka');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction('measurements').objectStore('measurements').getAll();
          req.onsuccess = () => (open.result.close(), resolve(req.result));
        };
      }),
  );
}

test.describe('Показники (фаза 2)', () => {
  test('BM-03, BM-04 — «4,5» і «4.5» однакові, ТТГ 5,8 при нормі 0,4–4,0 → вище норми', async ({ page }) => {
    await onboard(page);
    await addDocument(page, { files: ['page-1.jpg'], title: 'Аналіз', date: '2026-05-03' });
    await addMeasurements(page, [
      { search: 'ферит', pick: 'Феритин', value: '4,5' },
      { search: 'ттг', pick: 'ТТГ (тиреотропний гормон)', value: '5,8', low: '0,4', high: '4,0' },
    ]);
    // Другий раз — з крапкою (новий документ, щоб не перезаписати перший).
    await addDocument(page, { files: ['page-2.jpg'], title: 'Аналіз 2', date: '2026-05-04' });
    await addMeasurements(page, [{ search: 'ферит', pick: 'Феритин', value: '4.5' }]);
    await expect(page.getByTestId('doc-measurement')).toContainText('4,5 нг/мл');

    const values = (await readMeasurements(page)).filter((m) => m.biomarkerCode === 'FERRITIN').map((m) => m.value);
    expect(values).toEqual([4.5, 4.5]);

    await page.getByRole('link', { name: 'Показники', exact: true }).click();
    await page.getByRole('link', { name: /ТТГ/ }).click();
    await expect(page.getByTestId('history-row').first()).toContainText('5,8');
    await expect(page.getByTestId('history-row').first()).toContainText('вище норми');
  });

  test('BM-05 — «abc» і «4,5,6» для числового показника: помилка на видному місці, нічого не зберігається', async ({ page }) => {
    await onboard(page);
    await addDocument(page, { files: ['page-1.jpg'], title: 'Аналіз', date: '2026-05-03' });
    await page.getByRole('link', { name: 'Додати показники' }).click();
    const row = page.getByTestId('measurement-row').first();
    await row.getByLabel('Показник', { exact: true }).fill('ферит');
    await row.getByRole('group', { name: 'Варіанти з довідника' }).getByRole('button', { name: 'Феритин', exact: true }).click();
    for (const bad of ['abc', '4,5,6']) {
      await row.getByLabel('Значення').fill(bad);
      await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
      const err = row.getByRole('alert');
      await expect(err).toHaveText('Введіть число, наприклад 4,5');
      await expect(err).toBeInViewport();
      await expect(row.getByLabel('Значення')).toBeFocused();
      await expect(row.getByLabel('Значення')).toHaveAttribute('aria-invalid', 'true');
    }
    expect(await readMeasurements(page)).toHaveLength(0);
  });

  test('BM-06, GR-01 — феритин 30 → 18 → 12: група, останнє значення, ↓, sparkline з 3 точок; графік і таблиця', async ({ page }) => {
    await onboard(page);
    for (const [date, v] of [['2025-01-10', '30'], ['2025-06-15', '18'], ['2026-05-03', '12']] as const) {
      await addDocument(page, { files: ['page-1.jpg'], title: `Феритин ${date}`, date });
      await addMeasurements(page, [{ search: 'ферит', pick: 'Феритин', value: v, low: '13', high: '150' }]);
    }
    await page.getByRole('link', { name: 'Показники', exact: true }).click();
    const group = page.getByRole('region', { name: 'Залізо' }).or(page.locator('section', { has: page.getByRole('heading', { name: 'Залізо', exact: true }) }));
    const row = group.getByTestId('biomarker-row').filter({ hasText: 'Феритин' });
    await expect(row).toContainText('12 нг/мл');
    await expect(row.getByRole('img', { name: 'нижче, ніж минулого разу' })).toHaveText('↓');
    const d = await row.locator('svg path').getAttribute('d');
    expect(d?.match(/[ML]/g)).toHaveLength(3);

    // GR-01: лінійний графік з 3 точок, одна смуга норми (межі однакові), таблиця з посиланнями.
    await row.getByRole('link').click();
    const chart = page.getByTestId('biomarker-chart');
    await expect(chart).toHaveAttribute('aria-label', 'Графік: Феритин, нг/мл');
    await expect(chart.getByTestId('chart-dot')).toHaveCount(3);
    await expect(chart.locator('.recharts-reference-area')).toHaveCount(1);
    const rows = page.getByTestId('history-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.first()).toContainText('03.05.2026');
    await expect(rows.first()).toContainText('12 нг/мл');
    await expect(rows.first()).toContainText('13–150');
    await expect(rows.first().getByRole('link', { name: 'Документ: Феритин 2026-05-03' })).toBeVisible();
  });
});

test.describe('Розпізнавання (фаза 3), відповіді API замокані', () => {
  test.use({ allowedHosts: ['api.anthropic.com'] });

  async function mockApi(page: Page, reply: { status: number; body: string } | 'offline') {
    const calls: Request[] = [];
    await page.route(API, async (route) => {
      calls.push(route.request());
      if (reply === 'offline') await route.abort('internetdisconnected');
      else await route.fulfill({ status: reply.status, contentType: 'application/json', body: reply.body });
    });
    return calls;
  }

  async function startRecognition(page: Page, title: string) {
    await page.goto('./#/settings');
    await page.getByLabel('Ключ API').fill(FAKE_KEY);
    await page.getByRole('button', { name: 'Зберегти ключ' }).click();
    await expect(page.getByTestId('api-key-saved')).toBeVisible();
    await page.goto('./#/add');
    await page.getByTestId('file-input').setInputFiles([file('page-1.jpg')]);
    await expect(page.getByTestId('page-preview')).toHaveCount(1, { timeout: 20_000 });
    await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
    await page.getByLabel('Назва').fill(title);
    await page.getByLabel('Дата дослідження').fill('2026-05-03');
    await page.getByText('Розпізнати показники').click();
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  }

  test('REC-04 — «Скасувати» в діалозі згоди: запиту немає, документ можна зберегти без показників', async ({ page }) => {
    const calls = await mockApi(page, { status: 200, body: success });
    await onboard(page);
    await startRecognition(page, 'Без розпізнавання');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Скасувати' }).click();
    await expect(dialog).toBeHidden();
    expect(calls).toHaveLength(0);
    // Зняти перемикач і зберегти.
    await page.getByText('Розпізнати показники').click();
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Без розпізнавання' })).toBeVisible();
    expect(calls).toHaveLength(0);
    expect(await readMeasurements(page)).toHaveLength(0);
  });

  test('REC-07 — вихід «Назад» з екрана перевірки: нічого не збережено як підтверджене', async ({ page }) => {
    await mockApi(page, { status: 200, body: success });
    await onboard(page);
    await startRecognition(page, 'Перевірка без підтвердження');
    await page.getByRole('dialog').getByRole('button', { name: 'Так, розпізнати' }).click();
    await expect(page.getByRole('heading', { name: 'Перевірте показники' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Перевірте показники' })).toBeHidden();
    expect(await readMeasurements(page)).toHaveLength(0);
    await page.goto('./#/biomarkers');
    await expect(page.getByTestId('biomarker-row')).toHaveCount(0);
  });

  test('REC-08 — виправлене значення зберігається з виправленням, як розпізнане й підтверджене', async ({ page }) => {
    await mockApi(page, { status: 200, body: success });
    await onboard(page);
    await startRecognition(page, 'Виправлення');
    await page.getByRole('dialog').getByRole('button', { name: 'Так, розпізнати' }).click();
    const first = page.getByTestId('measurement-row').first();
    await expect(first).toContainText('З довідника: ТТГ (тиреотропний гормон)');
    await first.getByLabel('Значення').fill('2,75');
    await page.getByRole('button', { name: 'Підтвердити' }).click();
    await expect(page.getByText('Показники збережено')).toBeVisible();
    const tsh = (await readMeasurements(page)).find((m) => m.biomarkerCode === 'TSH');
    expect(tsh).toMatchObject({ value: 2.75, source: 'extracted', verified: true });
  });

  test('REC-12 — немає мережі: повідомлення українською, документ збережено без показників', async ({ page }) => {
    await mockApi(page, 'offline');
    await onboard(page);
    await startRecognition(page, 'Без мережі');
    await page.getByRole('dialog').getByRole('button', { name: 'Так, розпізнати' }).click();
    await expect(page.getByText('Немає звʼязку з інтернетом. Документ збережено — показники можна внести вручну.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Без мережі' })).toBeVisible();
    expect(await readMeasurements(page)).toHaveLength(0);
  });
});

test.describe('Резервна копія', () => {
  async function openBackupForm(page: Page) {
    await page.goto('./#/settings');
    await page.getByRole('link', { name: 'Зробити резервну копію' }).click();
  }

  test('BK-02 — пароль із 7 символів: помилка про мінімум 8', async ({ page }) => {
    await onboard(page);
    await openBackupForm(page);
    await page.getByLabel('Пароль', { exact: true }).fill('1234567');
    await page.getByLabel('Повторіть пароль').fill('1234567');
    await page.getByLabel(/пароль; без нього копію не відновити/).check();
    await page.getByRole('button', { name: 'Створити копію' }).click();
    await expect(page.getByText('Пароль має бути не коротший за 8 символів')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Зберегти файл копії' })).toHaveCount(0);
  });

  test('BK-08 — змінений 1 байт у файлі: відновлення відмовляє, дані не змінено', async ({ page }, info) => {
    await onboard(page);
    await addDocument(page, { files: ['page-1.jpg'], title: 'Перший документ' });
    await openBackupForm(page);
    await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Повторіть пароль').fill(PASSWORD);
    await page.getByLabel(/пароль; без нього копію не відновити/).check();
    await page.getByRole('button', { name: 'Створити копію' }).click();
    const save = page.getByRole('button', { name: 'Зберегти файл копії' });
    await expect(save).toBeVisible({ timeout: 30_000 });
    const original = Buffer.from((await saveFile(page, () => save.click())).bytes);
    await expect(page).toHaveURL(/#\/settings$/);
    await addDocument(page, { files: ['page-2.jpg'], title: 'Другий документ' });

    // Один байт у зашифрованому тілі (останній) і один у заголовку (за сигнатурою FHV1).
    for (const [where, pos] of [['тіло', original.length - 1], ['заголовок', 8]] as const) {
      const broken = Buffer.from(original);
      broken[pos] = broken[pos]! ^ 0x01;
      await page.goto('./#/settings/restore');
      await page.getByTestId('restore-input').setInputFiles({ name: 'medkartka-test.fhv', mimeType: 'application/octet-stream', buffer: broken });
      await page.getByLabel('Пароль від копії').fill(PASSWORD);
      await page.getByRole('button', { name: 'Відкрити копію' }).click();
      await expect(page.getByRole('alert'), where).toContainText(/пошкоджен/, { timeout: 30_000 });
      await expect(page.getByTestId('restore-preview')).toHaveCount(0);
    }
    await page.goto('./#/documents');
    await expect(page.getByTestId('document-card')).toHaveCount(2);
    info.annotations.push({ type: 'note', description: 'AES-GCM не розрізняє «змінений файл» і «неправильний пароль», тож для тіла повідомлення спільне.' });
  });
});
