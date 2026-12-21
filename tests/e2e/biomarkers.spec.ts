import { addDocument, addMeasurements, expect, onboard, test } from './fixtures';

test('S4 — внести показники вручну: пошук «ферит» і «ferritin», кома = крапка, прапорець з норми бланка', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['page-3.jpg'], title: 'Феритин і залізо', date: '2026-05-03' });

  await page.getByRole('link', { name: 'Додати показники' }).click();
  const row = page.getByTestId('measurement-row').first();
  const group = row.getByRole('group', { name: 'Варіанти з довідника' });
  await row.getByLabel('Показник', { exact: true }).fill('ferritin');
  await expect(group.getByRole('button', { name: 'Феритин', exact: true })).toBeVisible();
  await row.getByLabel('Показник', { exact: true }).fill('ферит');
  await group.getByRole('button', { name: 'Феритин', exact: true }).click();
  await expect(row.getByLabel('Одиниця')).toHaveValue('нг/мл');
  await row.getByLabel('Значення').fill('12');
  await row.getByLabel('Норма від').fill('13');
  await row.getByLabel('Норма до').fill('150');

  await page.getByRole('button', { name: 'Ще показник' }).click();
  const r2 = page.getByTestId('measurement-row').nth(1);
  await r2.getByLabel('Показник', { exact: true }).fill('Залізо');
  await r2.getByRole('group', { name: 'Варіанти з довідника' }).getByRole('button', { name: 'Залізо сироватки' }).click();
  await r2.getByLabel('Значення').fill('14,5');
  await r2.getByLabel('Або норма текстом').fill('9,0 - 30,4');

  await page.getByRole('button', { name: 'Ще показник' }).click();
  const r3 = page.getByTestId('measurement-row').nth(2);
  await r3.getByLabel('Показник', { exact: true }).fill('Мій особливий показник');
  await expect(r3.getByText('Своя назва (немає в довіднику)')).toBeVisible();
  await r3.getByLabel('Значення').fill('негативно');

  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  const items = page.getByTestId('doc-measurement');
  await expect(items).toHaveCount(3);
  await expect(items.filter({ hasText: 'Феритин' })).toContainText('12 нг/мл');
  await expect(items.filter({ hasText: 'Феритин' })).toContainText('нижче норми');
  await expect(items.filter({ hasText: 'Залізо' })).toContainText('14,5');
  await expect(items.filter({ hasText: 'Залізо' })).toContainText('у межах норми бланка');

  // Головна: «Варто звернути увагу» (SPEC, «Головна (фаза 2)»)
  await page.getByRole('link', { name: 'Головна' }).click();
  await expect(page.getByTestId('attention-item')).toHaveText(
    'Феритин нижче норми бланка (12 нг/\u2060мл, 03.05). Варто обговорити з лікарем.',
  );

  // Показники: згруповані, свій показник — у «Інші»; закріплення
  await page.getByRole('link', { name: 'Показники' }).click();
  await expect(page.getByRole('heading', { name: 'Залізо', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Інші' })).toBeVisible();
  await page.getByRole('button', { name: 'Закріпити: Феритин' }).click();
  await expect(page.getByRole('heading', { name: /Закріплені/ })).toBeVisible();
  await expect(page.getByTestId('biomarker-row').first()).toContainText('Феритин');
});

test('S5 — графік показника: значення в ммоль/л і мг/дл на одній осі, смуга норми, таблиця', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'Глюкоза 2025', date: '2025-03-01' });
  await addMeasurements(page, [{ search: 'глюкоза', pick: 'Глюкоза', value: '5,1', low: '3,9', high: '5,8' }]);
  await addDocument(page, { files: ['page-2.jpg'], title: 'Глюкоза 2026', date: '2026-03-01' });
  await addMeasurements(page, [{ search: 'glucose', pick: 'Глюкоза', value: '110', unit: 'мг/дл', low: '70', high: '99' }]);

  await page.getByTestId('doc-measurement').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Глюкоза' })).toBeVisible();
  const chart = page.getByTestId('biomarker-chart');
  await expect(chart).toHaveAttribute('aria-label', 'Графік: Глюкоза, ммоль/л');
  await expect(chart.getByTestId('chart-dot')).toHaveCount(2);
  // Обидві точки на одній осі ммоль/л: 110 мг/дл ≈ 6,1 ммоль/л — трохи вище за 5,1
  const ys = await chart.getByTestId('chart-dot').evaluateAll((els) => els.map((e) => Number(e.getAttribute('cy'))));
  expect(ys[1]!).toBeLessThan(ys[0]!);
  expect(ys[0]! - ys[1]!).toBeLessThan(150);
  await expect(chart.locator('.recharts-reference-area')).toHaveCount(2);

  const rows = page.getByTestId('history-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('01.03.2026');
  await expect(rows.first()).toContainText('110 мг/дл');
  await expect(rows.first()).toContainText('70–99');
  await rows.first().getByRole('link', { name: 'Документ: Глюкоза 2026' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Глюкоза 2026' })).toBeVisible();
});

test('S6 — від відкриття застосунку до екрана «Щитовидка» не більше 3 дотиків; PDF для лікаря', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['thyroid.pdf'], kind: 'УЗД / МРТ / рентген', title: 'УЗД щитовидної залози', areas: ['Щитовидка'] });
  await addDocument(page, { files: ['page-2.jpg'], title: 'Гормони щитовидної залози', areas: ['Щитовидка', 'Кров'] });
  await addMeasurements(page, [
    { search: 'ттг', pick: 'ТТГ (тиреотропний гормон)', value: '2,1', low: '0,4', high: '4,0' },
    { search: 'т4', pick: 'Т4 вільний', value: '14,2', low: '10', high: '22' },
  ]);

  // «Відкриття застосунку»: свіже завантаження стартової сторінки
  await page.goto('./');
  let taps = 0;
  await page.getByRole('link', { name: 'Лікарю' }).click();
  taps++;
  await page.getByRole('link', { name: 'Щитовидка' }).click();
  taps++;
  await expect(page.getByRole('heading', { level: 1, name: 'Щитовидка' })).toBeVisible();
  expect(taps).toBeLessThanOrEqual(3);

  await expect(page.getByTestId('doctor-biomarker')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'Документи' })).toBeVisible();
  await expect(page.getByTestId('document-card')).toHaveCount(2);

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Зберегти PDF' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^medkartka-Щитовидка-\d{4}-\d{2}-\d{2}\.pdf$/);
  const buf = await (await import('node:fs/promises')).readFile((await download.path())!);
  expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
  const pages = (buf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
  expect(pages).toBeGreaterThanOrEqual(1);
  expect(pages).toBeLessThanOrEqual(3);
});

test('теми «Показати лікарю»: зони тіла з даними + «Усі аналізи крові» + «Усе за останній рік»', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'ЗАК', areas: ['Кров'] });
  await page.getByRole('link', { name: 'Лікарю' }).click();
  const links = page.getByRole('main').getByRole('link');
  await expect(links).toHaveText(['Кров', 'Усі аналізи крові', 'Усе за останній рік']);
  await page.getByRole('link', { name: 'Усе за останній рік' }).click();
  await expect(page.getByTestId('document-card')).toHaveCount(1);
});
