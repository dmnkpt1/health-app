// Платформні речі, які на iPhone (Safari/WebKit) поводяться інакше, ніж у Chrome:
// камера через <input capture>, Web Share з файлами, <dialog>, жести. Ідуть в обох проєктах.
import type { Locator, Page } from '@playwright/test';
import { test, expect, onboard, addDocument, saveFile, file } from './fixtures';

/** Pointer-події дотику (Playwright не вміє мультитач, тож надсилаємо події самі). */
async function touch(el: Locator, steps: { id: number; type: 'pointerdown' | 'pointermove' | 'pointerup'; x: number; y: number }[]) {
  await el.evaluate((node, list) => {
    const r = node.getBoundingClientRect();
    for (const s of list) {
      node.dispatchEvent(
        new PointerEvent(s.type, {
          pointerId: s.id,
          pointerType: 'touch',
          isPrimary: s.id === 1,
          clientX: r.left + s.x,
          clientY: r.top + s.y,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
  }, steps);
}

const viewerBox = (page: Page) => page.getByTestId('page-viewer').locator('[style*="touch-action"]');

test('камера: <input capture> приймає фото і додає сторінку', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/add');
  const camera = page.getByTestId('camera-input');
  await expect(camera).toHaveAttribute('capture', 'environment');
  await expect(camera).toHaveAttribute('accept', 'image/*');
  await camera.setInputFiles(file('page-1.jpg'));
  await expect(page.getByTestId('page-preview')).toHaveCount(1, { timeout: 20_000 });
});

test('жести: свайп гортає сторінки, щипок збільшує; без жестів є кнопки', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg', 'page-2.jpg'], title: 'Два аркуші' });
  const box = viewerBox(page);
  // touch-action залишає браузеру лише вертикальну прокрутку: горизонтальний свайп і щипок — наші.
  await expect(box).toHaveCSS('touch-action', 'pan-y');

  await touch(box, [
    { id: 1, type: 'pointerdown', x: 300, y: 150 },
    { id: 1, type: 'pointermove', x: 200, y: 152 },
    { id: 1, type: 'pointerup', x: 80, y: 155 },
  ]);
  await expect(page.getByTestId('page-indicator')).toHaveText('Сторінка 2 з 2');

  await touch(box, [
    { id: 1, type: 'pointerdown', x: 150, y: 150 },
    { id: 2, type: 'pointerdown', x: 200, y: 150 },
    { id: 2, type: 'pointermove', x: 300, y: 150 },
    { id: 2, type: 'pointerup', x: 300, y: 150 },
    { id: 1, type: 'pointerup', x: 150, y: 150 },
  ]);
  await expect(page.getByTestId('page-viewer').getByText(/^(1[5-9]\d|[2-4]\d\d)%$/)).toBeVisible();
  // Збільшену сторінку можна рухати в обидва боки.
  await expect(box).toHaveCSS('touch-action', 'pan-x pan-y');
  await page.getByRole('button', { name: 'Попередня сторінка' }).click();
  await expect(page.getByTestId('page-indicator')).toHaveText('Сторінка 1 з 2');
});

test('<dialog>: підтвердження видалення модальне, Escape закриває без видалення', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'Не видаляти' });
  await page.getByRole('button', { name: 'Видалити', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((d) => d.matches(':modal'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Не видаляти' })).toBeVisible();
});

test('Web Share: «Поділитися файлом» передає сам файл (на iPhone — аркуш «Поділитися»)', async ({ page, browserName }) => {
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'Аналіз для лікаря', date: '2026-03-02' });
  // Linux-збірка WebKit (CI) не має navigator.share: там файл іде завантаженням, і браузер
  // замінює пробіли в імені завантаження на «_». На iPhone і macOS share є.
  const hasShare = await page.evaluate(() => typeof navigator.share === 'function');
  const shared = await saveFile(page, () => page.getByRole('button', { name: 'Поділитися файлом' }).click());
  const name = shared.via === 'download' ? shared.name.replaceAll('_', ' ') : shared.name;
  expect(name).toBe('Аналіз для лікаря 02.03.2026.jpg');
  expect(shared.bytes.subarray(0, 2).toString('hex')).toBe('ffd8');
  if (browserName === 'webkit' && hasShare) {
    expect(shared.via).toBe('share');
    expect(shared.type).toBe('image/jpeg');
  }
});
