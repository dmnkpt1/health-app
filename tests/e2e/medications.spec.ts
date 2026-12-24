import { expect, onboard, test } from './fixtures';

// docs/qa/qa-test-cases.md: EV-01 (підказка з довідника ліків) і EV-07 (довільна назва).

test('EV-01 — «еутир» → ЕУТИРОКС, повʼязані показники з довідника, їх можна зняти', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/events/new');
  await expect(page.getByRole('button', { name: 'Ліки', exact: true })).toHaveAttribute('aria-pressed', 'true');

  const name = page.getByLabel('Назва');
  await name.fill('еу');
  await expect(page.getByRole('group', { name: 'З довідника ліків' })).toHaveCount(0); // з 3-ї літери
  await name.fill('еутир');
  const hints = page.getByRole('group', { name: 'З довідника ліків' });
  await hints.getByRole('button', { name: 'ЕУТИРОКС — левотироксин натрію' }).click();
  await expect(name).toHaveValue('ЕУТИРОКС');
  await expect(hints).toHaveCount(0);

  const chips = page.getByRole('list', { name: 'Повʼязані показники' }).getByRole('button');
  await expect(chips).toHaveText(['ТТГ (тиреотропний гормон)', 'Т4 вільний', 'Т3 вільний']);
  await expect(page.getByTestId('related-note')).toHaveText('Зазвичай контролюють — уточніть у лікаря');

  // Зняти Т3 вільний.
  await page.getByRole('button', { name: 'Т3 вільний — прибрати' }).click();
  await expect(chips).toHaveCount(2);

  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  const current = page.getByRole('region', { name: 'Зараз приймаю' });
  await expect(current).toContainText('ЕУТИРОКС');

  await current.getByTestId('event-card').filter({ hasText: 'ЕУТИРОКС' }).click();
  await expect(page.getByRole('list', { name: 'Повʼязані показники' }).getByRole('button')).toHaveText([
    'ТТГ (тиреотропний гормон)',
    'Т4 вільний',
  ]);
});

test('EV-07 — назва, якої немає в довіднику: зберігається, показники порожні й додаються вручну', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/events/new');
  await page.getByLabel('Назва').fill('Вигаданий сироп');
  await expect(page.getByRole('group', { name: 'З довідника ліків' })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Повʼязані показники' })).toHaveCount(0);
  await expect(page.getByTestId('related-note')).toHaveCount(0);

  await page.getByLabel('Знайти показник').fill('ферит');
  await page.getByRole('group', { name: 'Варіанти з довідника' }).getByRole('button', { name: 'Феритин' }).click();
  await expect(page.getByRole('list', { name: 'Повʼязані показники' }).getByRole('button')).toHaveText(['Феритин']);
  // Підпис «Зазвичай контролюють» — лише для підставлених із довідника ліків.
  await expect(page.getByTestId('related-note')).toHaveCount(0);

  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Зараз приймаю' })).toContainText('Вигаданий сироп');
});

// Нестабільний «ліки: … автопропозиція» у WebKit: список підказок ліків ховався через 200 мс після
// виходу з «Назви», уже коли фокус був в іншому полі, і форма під ним стрибала вгору на ~240 px.
// Дотик (у тесті — клік по «Феритин»), що припадав на цей момент, влучав у порожнє місце.
test('підказки ліків зникають одразу, щойно фокус пішов з «Назви»: кнопки нижче не зсуваються', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/events/new');
  await page.getByLabel('Назва').fill('Залізо');
  const hints = page.getByRole('group', { name: 'З довідника ліків' });
  await expect(hints).toBeVisible();

  await page.getByLabel('Знайти показник').fill('Феритин');
  // Без очікування: список має зникнути в тій самій дії, що забрала фокус, а не згодом.
  expect(await hints.count()).toBe(0);

  const ferritin = page.getByRole('group', { name: 'Варіанти з довідника' }).getByRole('button', { name: 'Феритин', exact: true });
  const before = await ferritin.boundingBox();
  await page.waitForTimeout(400); // довше за колишні 200 мс: нічого не має поїхати й пізніше
  expect(await ferritin.boundingBox()).toEqual(before);
  await ferritin.click();
  await expect(page.getByRole('list', { name: 'Повʼязані показники' }).getByRole('button')).toHaveText(['Феритин']);
});

test('дотик по підказці ліків вибирає її; Tab з «Назви» на підказку список не закриває', async ({ page, browserName }) => {
  await onboard(page);
  await page.goto('./#/events/new');
  const name = page.getByLabel('Назва');
  const hints = page.getByRole('group', { name: 'З довідника ліків' });
  const chips = page.getByRole('list', { name: 'Повʼязані показники' }).getByRole('button');

  await name.fill('еутир');
  await hints.getByRole('button', { name: 'ЕУТИРОКС — левотироксин натрію' }).tap();
  await expect(name).toHaveValue('ЕУТИРОКС');
  await expect(hints).toHaveCount(0);
  await expect(chips).toHaveText(['ТТГ (тиреотропний гормон)', 'Т4 вільний', 'Т3 вільний']);

  // Safari (WebKit) за замовчуванням переводить Tab лише між полями вводу, не на кнопки.
  if (browserName === 'webkit') return;
  await name.fill('еутир');
  await expect(hints).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(hints.getByRole('button').first()).toBeFocused();
  await expect(hints).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(name).toHaveValue('ЕУТИРОКС');
  await expect(hints).toHaveCount(0);
});
