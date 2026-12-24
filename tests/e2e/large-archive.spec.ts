import type { Page } from '@playwright/test';
import { expect, onboard, test } from './fixtures';

/**
 * Великий вигаданий архів: документи з «оригіналами» по 300 КБ і мініатюрами. Пишемо в IndexedDB
 * напряму: через форму це тривало б хвилини.
 */
async function seedArchive(page: Page, count: number) {
  await page.evaluate(async (count) => {
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open('medkartka');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const profileId: string = await new Promise((res) => {
      // Не settings.activeProfileId: він зʼявляється трохи пізніше за сам профіль, і тест інколи зависав.
      const r = db.transaction('profiles').objectStore('profiles').getAll();
      r.onsuccess = () => res(r.result[0].id);
    });
    const canvas = document.createElement('canvas');
    canvas.width = 60;
    canvas.height = 80;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#0f5f8c';
    g.fillRect(0, 0, 60, 80);
    const thumb = await (await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/jpeg'))).arrayBuffer();
    const tx = db.transaction(['documents', 'files'], 'readwrite');
    for (let i = 0; i < count; i++) {
      const id = crypto.randomUUID();
      const fileId = crypto.randomUUID();
      const date = new Date(Date.UTC(2026, 5, 1) - i * 5 * 86_400_000).toISOString().slice(0, 10);
      tx.objectStore('files').put({ id: fileId, documentId: id, mime: 'image/jpeg', blob: new ArrayBuffer(300_000), thumbnail: thumb.slice(0), bytes: 300_000 });
      tx.objectStore('documents').put({
        id,
        profileId,
        kind: 'lab',
        title: `Вигаданий аналіз №${i + 1}`,
        date,
        bodyAreas: ['blood'],
        fileIds: [fileId],
        createdAt: `${date}T10:00:00.000Z`,
        updatedAt: `${date}T10:00:00.000Z`,
      });
    }
    await new Promise((res) => (tx.oncomplete = res));
    db.close();
  }, count);
}

/** Скільки повних оригіналів (не мініатюр) застосунок підняв у памʼять. */
const originalsRead = (page: Page) => page.evaluate(() => (window as unknown as { __originals: number }).__originals);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __originals: number };
    w.__originals = 0;
    window.Blob = new Proxy(Blob, {
      construct(target, args) {
        const b = Reflect.construct(target, args) as Blob;
        if (b.size >= 300_000) w.__originals++;
        return b;
      },
    });
  });
});

for (const [name, url] of [
  ['«Усі аналізи крові»', './#/doctor/blood-all'],
  ['«Документи» (менше 100, без віртуалізації)', './#/documents'],
] as const) {
  test(`${name}: мініатюри вантажаться лише для видимих документів`, async ({ page }) => {
    await onboard(page);
    await seedArchive(page, 90);
    await page.goto(url);
    await page.reload();
    const cards = page.getByTestId('document-card');
    await expect(cards).toHaveCount(90);
    await expect(cards.first().locator('img')).toBeVisible();
    await page.waitForTimeout(1500);
    // Раніше — усі 90 оригіналів одразу: зі справжніми фото це 60+ МБ, з PDF — сотні.
    expect(await originalsRead(page)).toBeLessThan(35);

    // Мініатюра зʼявляється, коли до документа догортали.
    await cards.last().scrollIntoViewIfNeeded();
    await expect(cards.last().locator('img')).toBeVisible();
  });
}
