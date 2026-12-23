import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page, Request } from '@playwright/test';
import { test, expect, onboard, file } from './fixtures';

const API = 'https://api.anthropic.com/**';
const success = readFileSync(path.resolve('tests/fixtures/claude/success.json'), 'utf8');
const dila = readFileSync(path.resolve('tests/fixtures/claude/dila.json'), 'utf8');
const FAKE_KEY = 'sk-ant-test-0000000000000000';

/** Перехоплює всі запити до Claude API; без перехоплення тест упав би на перевірці зовнішніх запитів. */
async function mockApi(page: Page, reply: { status: number; body: string }) {
  const calls: Request[] = [];
  await page.route(API, async (route) => {
    calls.push(route.request());
    await route.fulfill({ status: reply.status, contentType: 'application/json', body: reply.body });
  });
  return calls;
}

async function saveKey(page: Page) {
  await page.goto('./#/settings');
  await page.getByLabel('Ключ API').fill(FAKE_KEY);
  await page.getByRole('button', { name: 'Зберегти ключ' }).click();
  await expect(page.getByTestId('api-key-saved')).toBeVisible();
}

async function fillDocument(page: Page, title: string) {
  await page.goto('./#/add');
  await page.getByTestId('file-input').setInputFiles([file('page-1.jpg')]);
  await expect(page.getByTestId('page-preview')).toHaveCount(1, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
  await page.getByLabel('Назва').fill(title);
  await page.getByLabel('Дата дослідження').fill('2026-05-03');
}

test('без ключа API перемикача немає і жодного запиту до api.anthropic.com', async ({ page }) => {
  const calls = await mockApi(page, { status: 200, body: success });
  await onboard(page);
  await fillDocument(page, 'Аналіз без ключа');
  await expect(page.getByText('Розпізнати показники')).toHaveCount(0);
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page).toHaveURL(/#\/documents\/[0-9a-f-]{36}$/);
  // Навіть прямий перехід на екран перевірки не робить запиту без ключа.
  const id = page.url().split('/').pop()!;
  await page.goto(`./#/documents/${id}/review`);
  await expect(page.getByText('Ключ API не збережено')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`#/documents/${id}$`));
  expect(calls).toHaveLength(0);
});

test.describe('з ключем API', () => {
  test.use({ allowedHosts: ['api.anthropic.com'] });

  test('згода → перевірка → «Підтвердити» зберігає показники; ручне зіставлення запамʼятовується', async ({ page }) => {
    const calls = await mockApi(page, { status: 200, body: success });
    await onboard(page);
    await saveKey(page);
    await fillDocument(page, 'Гормони щитовидної залози');
    await page.getByText('Розпізнати показники').click();
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();

    // Діалог згоди — до нього жодного запиту.
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByText(
        'Документ буде надіслано в Claude API (Anthropic) для розпізнавання. Anthropic не використовує ці дані для навчання і за замовчуванням не зберігає їх після відповіді. Продовжити?',
      ),
    ).toBeVisible();
    expect(calls).toHaveLength(0);
    await dialog.getByRole('button', { name: 'Так, розпізнати' }).click();

    await expect(page.getByRole('heading', { name: 'Перевірте показники' })).toBeVisible();
    await expect(page.getByTestId('measurement-row')).toHaveCount(4);
    expect(calls).toHaveLength(1);
    const req = calls[0]!;
    expect(req.method()).toBe('POST');
    expect(req.headers()['x-api-key']).toBe(FAKE_KEY);
    expect(req.headers()['anthropic-version']).toBe('2026-10-21');
    expect(req.headers()['anthropic-dangerous-direct-browser-access']).toBe('true');
    const body = req.postDataJSON();
    expect(body.messages[0].content.some((b: { type: string }) => b.type === 'image')).toBe(true);
    expect(body.output_config.format.type).toBe('json_schema');
    expect(body.tools).toBeUndefined();

    // Оригінал зверху, попередження з бланка видно.
    await expect(page.getByRole('heading', { name: 'Оригінал' })).toBeVisible();
    await expect(page.getByTestId('extract-warnings')).toContainText('Нижній рядок таблиці нечитабельний.');

    // Підсвічено лише рядок без зіставлення зі словником.
    const rows = page.getByTestId('measurement-row');
    await expect(page.locator('[data-testid="measurement-row"][data-highlight]')).toHaveCount(1);
    await expect(rows.nth(0)).toContainText('З довідника: ТТГ (тиреотропний гормон)');
    await expect(rows.nth(2)).toContainText('На бланку: «Феритинн»');

    // Ручне зіставлення рядка, який matching.ts не впізнав.
    const unknown = rows.nth(3);
    await unknown.getByLabel('Показник', { exact: true }).fill('ТПО');
    await unknown.getByRole('group', { name: 'Варіанти з довідника' }).getByRole('button', { name: 'Антитіла до ТПО', exact: true }).click();
    await expect(page.locator('[data-testid="measurement-row"][data-highlight]')).toHaveCount(0);

    // До «Підтвердити» в базі нічого немає.
    expect(await countMeasurements(page)).toBe(0);
    await page.getByRole('button', { name: 'Підтвердити' }).click();
    await expect(page.getByText('Показники збережено')).toBeVisible();
    await expect(page).toHaveURL(/#\/documents\/[0-9a-f-]{36}$/);
    await expect(page.getByText('Феритин', { exact: true })).toBeVisible();
    await expect(page.getByText(/нижче норми/).first()).toBeVisible();

    const saved = await readDb(page);
    expect(saved.measurements).toHaveLength(4);
    expect(saved.measurements.every((m) => m.source === 'extracted' && m.verified === true)).toBe(true);
    expect(saved.measurements.find((m) => m.biomarkerCode === 'ANTI_TPO')?.rawName).toBe('Антитіла до чогось');
    expect(saved.overrides).toEqual({ 'антитіла до чогось': 'ANTI_TPO' });
    expect(saved.extraction).toMatchObject({ by: 'claude', model: 'claude-haiku-5-5' });
  });

  test('бланк у стилі Діли: зірочка, дата друку ≠ дата дослідження, без повторів', async ({ page }) => {
    await mockApi(page, { status: 200, body: dila });
    await onboard(page);
    await saveKey(page);
    await page.goto('./#/add');
    await page.getByTestId('file-input').setInputFiles([file('lab-dila-style.pdf')]);
    await expect(page.getByTestId('page-preview')).toHaveCount(1, { timeout: 20_000 });
    await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
    await page.getByLabel('Назва').fill('Аналізи (вигаданий бланк)');
    // Користувачка ввела дату друку з бланка — застосунок підкаже дату дослідження.
    await page.getByLabel('Дата дослідження').fill('2026-02-05');
    await page.getByText('Розпізнати показники').click();
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Так, розпізнати' }).click();

    await expect(page.getByRole('heading', { name: 'Перевірте показники' })).toBeVisible();
    // 16 рядків від моделі − 2 поля шапки − 1 повтор.
    await expect(page.getByTestId('measurement-row')).toHaveCount(13);
    const warnings = page.getByTestId('extract-warnings');
    await expect(warnings).toContainText('«Білок»: на бланку позначено як поза нормою (*)');
    await expect(warnings).toContainText('«Еритроцити»: на бланку позначено відхилення (*), але значення в межах норми');

    const blankDate = page.getByTestId('blank-date');
    await expect(blankDate).toContainText('На бланку дата дослідження: 02.02.2026.');
    await blankDate.getByRole('button', { name: 'Взяти дату з бланка' }).click();
    await expect(blankDate.getByRole('status')).toHaveText('Дату документа буде змінено на 02.02.2026.');

    await page.getByRole('button', { name: 'Підтвердити' }).click();
    await expect(page.getByText('Показники збережено')).toBeVisible();
    const saved = await page.evaluate(
      () =>
        new Promise<{ docDate: string; ms: { rawName: string; date: string; flag?: string; value: unknown }[] }>((resolve) => {
          const open = indexedDB.open('medkartka');
          open.onsuccess = () => {
            const tx = open.result.transaction(['documents', 'measurements'], 'readonly');
            const d = tx.objectStore('documents').getAll();
            const m = tx.objectStore('measurements').getAll();
            tx.oncomplete = () => resolve({ docDate: d.result[0].date, ms: m.result });
          };
        }),
    );
    expect(saved.docDate).toBe('2026-02-02');
    expect(saved.ms).toHaveLength(13);
    expect(saved.ms.every((m) => m.date === '2026-02-02')).toBe(true);
    const flag = (n: string) => saved.ms.find((m) => m.rawName === n)?.flag;
    expect([flag('Гемоглобін'), flag('Лейкоцити'), flag('Феритин'), flag('Лімфоцити')]).toEqual(['L', 'H', 'L', 'N']);
    expect(saved.ms.find((m) => m.rawName === 'Білок')?.value).toBe('+');
  });

  test('помилка 401 → зрозуміле повідомлення, документ збережено без показників', async ({ page }) => {
    await mockApi(page, { status: 401, body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) });
    await onboard(page);
    await saveKey(page);
    await fillDocument(page, 'Аналіз з поганим ключем');
    await page.getByText('Розпізнати показники').click();
    await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Так, розпізнати' }).click();
    await expect(page.getByText('Ключ API не підходить. Перевірте його в Налаштуваннях.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Аналіз з поганим ключем' })).toBeVisible();
    expect(await countMeasurements(page)).toBe(0);
  });
});

interface DbSnapshot {
  measurements: { source: string; verified: boolean; biomarkerCode?: string; rawName: string }[];
  overrides: unknown;
  extraction: unknown;
}

function readDb(page: Page): Promise<DbSnapshot> {
  return page.evaluate(
    () =>
      new Promise<DbSnapshot>((resolve, reject) => {
        const open = indexedDB.open('medkartka');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['measurements', 'settings', 'documents'], 'readonly');
          const ms = tx.objectStore('measurements').getAll();
          const ov = tx.objectStore('settings').get('aliasOverrides');
          const docs = tx.objectStore('documents').getAll();
          tx.oncomplete = () =>
            resolve({
              measurements: ms.result,
              overrides: ov.result?.value,
              extraction: docs.result.find((d: { extraction?: unknown }) => d.extraction)?.extraction,
            });
        };
      }),
  );
}

const countMeasurements = async (page: Page) => (await readDb(page)).measurements.length;
