import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { addDocument, addMeasurements, expect, file, onboard, test } from './fixtures';

// Аудит доступності: те, чого axe не бачить на статичному екрані, — куди потрапляє фокус,
// що оголошує читач екрана (VoiceOver, TalkBack) і чи різняться назви однакових кнопок.

const active = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    return !e || e === document.body ? 'BODY' : `${e.tagName} ${(e.textContent ?? '').trim()}`;
  });

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

test('перехід на інший екран: фокус на його заголовку, а назва вкладки — назва розділу', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'Аналіз із приватною назвою' });
  // Назва документа не потрапляє в title: історію браузера Chrome може синхронізувати з обліковим записом.
  await expect(page).toHaveTitle('Документи — Медкартка');
  for (const [link, h1, title] of [
    ['Показники', 'Показники', 'Показники — Медкартка'],
    ['Лікарю', 'Показати лікарю', 'Лікарю — Медкартка'],
    ['Налаштування', 'Налаштування', 'Налаштування — Медкартка'],
  ] as const) {
    await page.getByRole('link', { name: link, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeFocused();
    await expect(page).toHaveTitle(title);
  }
});

test('видалення: спершу фокус на «Скасувати», а попередження прочитає читач екрана', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'Не видаляти випадково' });
  await button(page, 'Видалити').click();
  const dialog = page.getByRole('dialog');
  // Enter або подвійний дотик одразу після відкриття не має нічого видалити.
  await expect(dialog.getByRole('button', { name: 'Скасувати' })).toBeFocused();
  await expect(dialog).toHaveAccessibleDescription(/не можна\s+скасувати/);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Не видаляти випадково' })).toBeVisible();
});

test('діалог профілю: фокус не губиться, коли змінюється вміст, і вертається на кнопку', async ({ page }) => {
  await onboard(page);
  const switcher = button(page, /Чия картка/);
  await switcher.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Додати профіль' }).press('Enter');
  await expect(dialog.getByRole('heading', { name: 'Новий профіль' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Скасувати' }).press('Enter');
  await expect(dialog.getByRole('heading', { name: 'Чия картка' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(switcher).toBeFocused();
});

test('фокус не губиться, коли кнопка змінюється на форму чи результат', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/reminders');
  const add = button(page, 'Додати нагадування');
  await add.press('Enter');
  await expect(page.getByRole('heading', { name: 'Нове нагадування' })).toBeFocused();
  await button(page, 'Скасувати').press('Enter');
  await expect(add).toBeFocused();

  await page.goto('./#/settings/backup');
  await page.getByLabel('Пароль', { exact: true }).fill('vygadanyi-1');
  await page.getByLabel('Повторіть пароль', { exact: true }).fill('vygadanyi-1');
  await button(page, 'Створити копію').press('Enter');
  // Помилка прапорця привʼязана до нього самого.
  await expect(page.getByRole('checkbox')).toHaveAccessibleDescription(/\S/);
  await page.getByRole('checkbox').check();
  await button(page, 'Створити копію').press('Enter');
  await expect(page.getByTestId('backup-hint')).toBeVisible();
  await expect.poll(() => active(page)).toMatch(/^H1 Резервна копія/);
});

test('однакові кнопки мають різні назви для читача екрана', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/reminders');
  for (const b of ['Феритин', 'Гемоглобін']) {
    await button(page, 'Додати нагадування').click();
    await page.getByRole('textbox', { name: 'Знайти показник' }).fill(b);
    await button(page, b).click();
    await button(page, 'Зберегти').click();
    await expect(page.getByTestId('reminder-card').filter({ hasText: b })).toBeVisible();
  }
  const cards = page.getByTestId('reminder-card');
  const names = await cards.getByRole('button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent!.trim()));
  expect(names).toHaveLength(4);
  expect(new Set(names).size, names.join(' | ')).toBe(4);
  // Назва починається з видимого тексту (WCAG 2.5.3): голосове керування «Видалити» працює.
  await expect(cards.first().getByRole('button', { name: /^Видалити: .*(Феритин|Гемоглобін)/ })).toBeVisible();

  await page.goto('./#/settings/backup');
  await expect(button(page, 'Показати пароль (повтор)')).toBeVisible();
});

test('неіснуючий запис: зрозумілий екран із заголовком, а не вічне «Завантаження…»', async ({ page }) => {
  await onboard(page);
  const none = '00000000-0000-4000-8000-000000000000';
  for (const [url, text] of [
    [`./#/documents/${none}`, /Документ не знайдено/],
    [`./#/documents/${none}/edit`, /Документ не знайдено/],
    [`./#/documents/${none}/measurements`, /Документ не знайдено/],
    [`./#/documents/${none}/review`, /Документ не знайдено/],
    [`./#/events/${none}`, /Подію не знайдено/],
    ['./#/biomarkers/NOPE', /Показник не знайдено/],
  ] as const) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1, name: text })).toBeVisible();
    await expect(page.getByText('Завантаження…')).toBeHidden();
    await expect(page.getByRole('main').getByRole('link')).toBeVisible();
  }
});

test('axe: стани, яких немає в загальному обході (форми, помилки, вступ, готова копія)', async ({ page }) => {
  test.setTimeout(120_000);
  const all: string[] = [];
  const audit = async (name: string) => {
    await page.waitForTimeout(250);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
    for (const v of r.violations) all.push(`${name}: ${v.id} (${v.impact}) — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
  };
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'Вигаданий аналіз', areas: ['Кров'], date: '2026-03-10' });
  await addMeasurements(page, [{ search: 'ферит', pick: 'Феритин', value: '12', unit: 'нг/мл', low: '13', high: '150' }]);
  const doc = page.url();
  for (const [name, url] of [
    ['редагування', `${doc}/edit`],
    ['показники документа', `${doc}/measurements`],
    ['не знайдено', './#/documents/nope'],
    ['вступ 1', './#/intro'],
  ] as const) {
    await page.goto(url);
    await expect(page.locator('h1')).toBeVisible();
    await audit(name);
  }
  await button(page, 'Далі').click();
  await audit('вступ 2');
  await button(page, 'Далі').click();
  await audit('вступ 3');

  await page.goto('./#/add');
  await page.getByTestId('file-input').setInputFiles([file('page-1.jpg'), file('page-2.jpg')]);
  await expect(page.getByTestId('page-preview')).toHaveCount(2, { timeout: 20_000 });
  await button(page, 'Зберегти').click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await audit('новий документ із помилками');

  await page.goto('./#/events/new');
  await button(page, 'Зберегти').click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await audit('подія з помилкою');

  await page.goto('./#/reminders');
  await button(page, 'Додати нагадування').click();
  await button(page, 'Зберегти').click();
  await audit('нагадування з помилкою');

  await page.goto('./#/settings');
  await button(page, 'Додати профіль').click();
  await audit('новий профіль');
  expect(all).toEqual([]);
});
