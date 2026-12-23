import { addDocument, expect, file, onboard, test } from './fixtures';

// Зауваження з docs/research/app-review.md. Найвужчий типовий телефон — 360×780.
test.use({ viewport: { width: 360, height: 780 } });

test('№1 — «Зберегти» з порожньою формою прокручує до першої помилки і ставить на неї фокус', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/add');
  const save = page.getByRole('button', { name: 'Зберегти', exact: true });
  await save.scrollIntoViewIfNeeded();
  await save.click();

  // Перша помилка — «Додайте хоча б одне фото»; фокус на кнопці «Сфотографувати» біля неї.
  await expect(page.getByRole('alert').first()).toBeVisible();
  const camera = page.getByRole('button', { name: 'Сфотографувати' });
  await expect(camera).toBeFocused();
  await expect(camera).toBeInViewport();

  // Фото є, а назви немає: фокус на тип документа, потім на поле «Назва».
  await page.getByTestId('file-input').setInputFiles(file('page-1.jpg'));
  await expect(page.getByTestId('page-preview')).toHaveCount(1, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
  await save.scrollIntoViewIfNeeded();
  await save.click();
  const title = page.getByLabel('Назва');
  await expect(title).toBeFocused();
  await expect(title).toBeInViewport();
});

test('№3 — перемикач профілю закривається кнопкою «Назад» і при переході на іншу адресу', async ({ page }) => {
  await onboard(page);
  await page.getByRole('link', { name: 'Документи', exact: true }).click();
  await expect(page).toHaveURL(/#\/documents$/);

  const switcher = page.getByRole('button', { name: /Чия картка/ });
  const dialog = page.getByRole('dialog');
  await switcher.click();
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(page).not.toHaveURL(/#\/documents$/);
  await expect(dialog).toBeHidden();

  await switcher.click();
  await expect(dialog).toBeVisible();
  await page.evaluate(() => (location.hash = '#/settings'));
  await expect(page.getByRole('heading', { level: 1, name: 'Налаштування' })).toBeVisible();
  await expect(dialog).toBeHidden();
});

test('№6 — кнопка «Показати пароль» біля обох полів резервної копії', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/settings/backup');
  const pw = page.getByLabel('Пароль', { exact: true });
  const pw2 = page.getByLabel('Повторіть пароль');
  await pw.fill('секрет-123');
  await pw2.fill('секрет-124');
  const toggles = page.getByRole('button', { name: 'Показати пароль' });
  await expect(toggles).toHaveCount(2);
  await expect(pw).toHaveAttribute('type', 'password');

  await toggles.nth(0).click();
  await expect(pw).toHaveAttribute('type', 'text');
  await expect(toggles.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(pw2).toHaveAttribute('type', 'password');
  await toggles.nth(1).click();
  await expect(pw2).toHaveAttribute('type', 'text');
  await expect(pw2).toHaveValue('секрет-124');
  await toggles.nth(0).click();
  await expect(pw).toHaveAttribute('type', 'password');

  // №5: під час помилки підказка «Мінімум 8 символів.» не дублює повідомлення.
  await pw.fill('короткий'.slice(0, 5));
  await page.getByRole('button', { name: 'Створити копію' }).click();
  await expect(page.getByText('Пароль має бути не коротший за 8 символів')).toBeVisible();
  await expect(page.getByText('Мінімум 8 символів.')).toBeHidden();
  // №1 і тут: фокус на полі з помилкою.
  await expect(pw).toBeFocused();
});

test('№8 — «‹ Назад» у шапці вкладених екранів', async ({ page }) => {
  await onboard(page);
  const back = page.getByTestId('header-back');
  await expect(back).toBeHidden(); // Головна — верхній рівень

  await page.getByRole('link', { name: 'Налаштування' }).click();
  await expect(back).toBeVisible();
  await page.getByRole('link', { name: 'Зробити резервну копію' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Резервна копія' })).toBeVisible();
  await expect(back).toHaveText(/Назад/);
  await back.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Налаштування' })).toBeVisible();
  await back.click();
  await expect(page.getByRole('link', { name: 'Додати документ' })).toBeVisible();

  // На екрані документа «Назад» теж є.
  await addDocument(page, { files: ['page-1.jpg'], title: 'Загальний аналіз крові' });
  await expect(back).toBeVisible();

  // Пряме посилання без історії в застосунку: «Назад» веде на батьківський екран.
  await page.goto('./#/settings/restore');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: /Відновлення/ })).toBeVisible();
  await back.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Налаштування' })).toBeVisible();

  // Нижні вкладки — без «Назад».
  await page.getByRole('link', { name: 'Документи', exact: true }).click();
  await expect(back).toBeHidden();
});

test('№9 — підписи нижньої навігації збільшуються з розміром тексту і вміщуються в 360 px при 130%', async ({ page }) => {
  await onboard(page);
  const nav = page.getByRole('navigation', { name: 'Головне меню' });
  const labelSize = () => nav.getByRole('link', { name: 'Документи' }).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  // Ріст із розміром тексту — на широкому екрані, де місця вдосталь за будь-якого шрифту
  // (16 px → 20.8 px); на вузькому підписи підганяються під ширину.
  await page.setViewportSize({ width: 700, height: 780 });
  const base = await labelSize();
  await page.getByRole('link', { name: 'Налаштування' }).click();
  await page.getByRole('radio', { name: '130%' }).click();
  await expect.poll(labelSize).toBeGreaterThan(base * 1.25);
  await page.setViewportSize({ width: 360, height: 780 });
  // Найгірший випадок — широкий шрифт (у CI на Linux це DejaVu Sans): підписи мають підлаштуватись.
  // (CSP забороняє вбудовані <style>, тож через CSSOM.)
  await page.evaluate(() => document.body.style.setProperty('font-family', 'Verdana, "DejaVu Sans", sans-serif'));

  const fits = () => nav.evaluate((n) => {
    const links = [...n.querySelectorAll('a')];
    const boxes = links.map((a) => a.getBoundingClientRect());
    const noOverflow = links.every((a) => a.scrollWidth <= a.clientWidth + 1);
    const noOverlap = boxes.every((b, i) => i === 0 || b.left >= boxes[i - 1]!.right - 1);
    const inside = boxes.every((b) => b.left >= 0 && b.right <= window.innerWidth + 1);
    return { noOverflow, noOverlap, inside };
  });
  await expect.poll(fits).toEqual({ noOverflow: true, noOverlap: true, inside: true });
  for (const name of ['Головна', 'Документи', 'Показники', 'Лікарю']) {
    await expect(nav.getByRole('link', { name })).toBeInViewport();
  }
});

test('№14, №15 — гортання сторінок не прокручує екран; «Документ збережено» не накриває кнопки', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/add');
  await page.getByTestId('file-input').setInputFiles([file('page-1.jpg'), file('page-2.jpg')]);
  await expect(page.getByTestId('page-preview')).toHaveCount(2, { timeout: 20_000 });
  // №12: кнопки під мініатюрами підписані.
  await expect(page.getByRole('button', { name: 'Перемістити сторінку 1 нижче' })).toHaveText(/Нижче/);
  await expect(page.getByRole('button', { name: 'Перемістити сторінку 2 вище' })).toHaveText(/Вище/);
  await expect(page.getByRole('button', { name: 'Прибрати сторінку 1' })).toHaveText(/Прибрати/);
  await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
  await page.getByLabel('Назва').fill('Загальний аналіз крові');
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();

  const next = page.getByRole('button', { name: 'Наступна сторінка' });
  const toast = page.getByRole('status').getByRole('button', { name: 'Документ збережено' });
  await expect(toast).toBeVisible();
  const [t, n] = [await toast.boundingBox(), await next.boundingBox()];
  expect(t && n && (t.y + t.height <= n.y || n.y + n.height <= t.y)).toBe(true);

  await next.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await next.click();
  await expect(page.getByTestId('page-indicator')).toHaveText(/2 з 2/);
  const after = await page.evaluate(() => window.scrollY);
  expect(Math.abs(after - before)).toBeLessThan(4);
  await expect(page.getByTestId('page-image')).toBeInViewport();
});
