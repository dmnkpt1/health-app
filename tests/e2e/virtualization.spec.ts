import { expect, onboard, test } from './fixtures';

test('список із 300 документів віртуалізований', async ({ page }) => {
  await onboard(page);
  // Наповнюємо IndexedDB напряму (через UI це було б надто довго). Лише вигадані дані.
  await page.evaluate(async () => {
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
    const tx = db.transaction('documents', 'readwrite');
    const store = tx.objectStore('documents');
    for (let i = 0; i < 300; i++) {
      const y = 2026 - Math.floor(i / 60);
      const m = String((i % 12) + 1).padStart(2, '0');
      store.put({
        id: crypto.randomUUID(),
        profileId,
        kind: 'lab',
        title: `Вигаданий аналіз №${i + 1}`,
        date: `${y}-${m}-15`,
        bodyAreas: ['blood'],
        fileIds: [],
        createdAt: new Date(2026, 0, 1, 0, 0, i).toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
    await new Promise((res) => (tx.oncomplete = res));
    db.close();
  });
  await page.reload();
  await page.getByRole('link', { name: 'Документи', exact: true }).click();
  await expect(page.getByText('300 документів')).toBeVisible();
  const list = page.getByTestId('documents-list');
  await expect(list).toHaveAttribute('data-virtualized', 'true');
  const rendered = await page.getByTestId('document-card').count();
  expect(rendered).toBeGreaterThan(3);
  expect(rendered).toBeLessThan(60);

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  // Найстаріший документ (січень 2022) доступний після прокручування до кінця
  await expect(page.getByText('15.01.2022').first()).toBeVisible();
  expect(await page.getByTestId('document-card').count()).toBeLessThan(60);
});
