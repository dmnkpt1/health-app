import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { test, expect, onboard } from './fixtures';

// Вступ бачать при першому відкритті у вкладці браузера, ще до встановлення: інакше третій екран
// показує «вже встановлено» замість інструкцій і кнопки «Встановити зараз».
test.use({ showIntro: true, standalone: false });

const step = (page: Page) => page.getByTestId('intro-step');
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

async function axe(page: Page, name: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${name}: ${v.id}`), `axe: ${name}`).toEqual([]);
}

test('перший запуск: 3 екрани вступу → профіль; вдруге вступ не показується', async ({ page }) => {
  await page.goto('./');
  await expect(step(page)).toHaveText('Крок 1 з 3');
  await expect(heading(page)).toHaveText('Медкартка — папка для ваших аналізів');
  await expect(page.getByText('Застосунок не ставить діагнозів.', { exact: false })).toBeVisible();
  await axe(page, 'intro-1');

  await page.getByRole('button', { name: 'Далі' }).click();
  await expect(step(page)).toHaveText('Крок 2 з 3');
  await expect(heading(page)).toHaveText('Дані зберігаються тільки на цьому телефоні');
  await expect(heading(page)).toBeFocused();
  await expect(page.getByText(/резервну копію/)).toBeVisible();
  await axe(page, 'intro-2');

  // «Назад» працює; жестів немає — лише кнопки.
  await page.getByRole('button', { name: 'Назад' }).click();
  await expect(step(page)).toHaveText('Крок 1 з 3');
  await page.getByRole('button', { name: 'Далі' }).click();
  await page.getByRole('button', { name: 'Далі' }).click();

  await expect(step(page)).toHaveText('Крок 3 з 3');
  await expect(heading(page)).toHaveText('Додайте Медкартку на головний екран');
  await expect(page.getByRole('region', { name: 'На iPhone' })).toContainText('На початковий екран');
  await expect(page.getByRole('region', { name: 'На Android' })).toContainText('Додати на головний екран');
  // На останньому екрані «Пропустити» вже не потрібне.
  await expect(page.getByRole('button', { name: 'Пропустити' })).toHaveCount(0);
  await axe(page, 'intro-3');

  // Усі кнопки вступу — не менше 48 px заввишки.
  for (const b of await page.getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(48);

  await page.getByRole('button', { name: 'Почати' }).click();
  await expect(page.getByLabel('Імʼя або хто це')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Імʼя або хто це')).toBeVisible();
  await expect(page.getByTestId('intro')).toHaveCount(0);
});

test('«Пропустити» на першому екрані веде одразу до створення профілю', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Пропустити' }).click();
  await expect(page.getByLabel('Імʼя або хто це')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('intro')).toHaveCount(0);
});

test.describe('у встановленому застосунку', () => {
  // З Налаштувань вступ відкривають уже після встановлення; у вкладці Safari на iPhone
  // додавати документи не можна (ios-storage-safety), і onboard() не знайде «Додати документ».
  test.use({ standalone: true });

  test('вступ можна відкрити ще раз з Налаштувань', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Пропустити' }).click();
    await onboard(page);
    await page.goto('./#/settings');
    await page.getByRole('link', { name: 'Як користуватися застосунком' }).click();
    await expect(step(page)).toHaveText('Крок 1 з 3');
    await page.getByRole('button', { name: 'Далі' }).click();
    await page.getByRole('button', { name: 'Далі' }).click();
    await page.getByRole('button', { name: 'Зрозуміло' }).click();
    await expect(page).toHaveURL(/#\/settings$/);
    await expect(page.getByRole('heading', { name: 'Налаштування' })).toBeVisible();
  });
});

test('Android: якщо браузер пропонує встановлення — кнопка «Встановити зараз»', async ({ page }) => {
  await page.goto('./');
  // Chrome надсилає beforeinstallprompt сам; тут імітуємо подію.
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt') as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
    e.prompt = async () => void ((window as unknown as { __prompted: boolean }).__prompted = true);
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await page.getByRole('button', { name: 'Далі' }).click();
  await page.getByRole('button', { name: 'Далі' }).click();
  await page.getByRole('button', { name: 'Встановити зараз' }).click();
  expect(await page.evaluate(() => (window as unknown as { __prompted?: boolean }).__prompted)).toBe(true);
  await expect(page.getByText('Медкартку вже встановлено на цей телефон.')).toBeVisible();
});
