import type { Page } from '@playwright/test';
import { test, expect, onboard, addDocument, addMeasurements } from './fixtures';

const pad = (n: number) => String(n).padStart(2, '0');
/** Дата відносно сьогодні (застосунок рахує «зараз» за годинником браузера). */
function daysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function addMedication(page: Page, o: { title: string; start: string; end?: string; biomarker?: string; dose?: string }) {
  await page.goto('./#/events/new');
  await page.getByRole('button', { name: 'Ліки', exact: true }).click();
  await page.getByLabel('Назва').fill(o.title);
  await page.getByLabel('З якої дати').fill(o.start);
  if (o.end) await page.getByLabel(/До якої дати/).fill(o.end);
  if (o.dose) await page.getByLabel(/Доза/).fill(o.dose);
  if (o.biomarker) {
    await page.getByLabel('Знайти показник').fill(o.biomarker);
    await page.getByRole('group', { name: 'Варіанти з довідника' }).getByRole('button', { name: o.biomarker, exact: true }).click();
  }
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page).toHaveURL(/#\/events$/);
}

test('ліки: «Зараз приймаю» / «Раніше», автопропозиція нагадування, поточні ліки для лікаря', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['page-1.jpg'], title: 'Гормони щитовидної залози', areas: ['Щитовидка'], date: daysFromNow(-30) });
  await addMedication(page, { title: 'Залізо', start: daysFromNow(-10), biomarker: 'Феритин', dose: '1 таблетка зранку' });
  await addMedication(page, { title: 'Вітамін D', start: daysFromNow(-400), end: daysFromNow(-200) });

  const current = page.getByRole('region', { name: 'Зараз приймаю' });
  await expect(current.getByTestId('event-card')).toHaveCount(1);
  await expect(current).toContainText('Залізо');
  await expect(page.getByRole('region', { name: 'Раніше' })).toContainText('Вітамін D');

  // Автоматична пропозиція: через 3 місяці після початку ліків.
  const suggestion = page.getByTestId('reminder-suggestion');
  await expect(suggestion).toContainText('Ви почали приймати «Залізо». Нагадати перевірити Феритин');
  await suggestion.getByRole('button', { name: 'Так, нагадати' }).click();
  await expect(page.getByTestId('reminder-suggestion')).toHaveCount(0);
  await page.goto('./#/reminders');
  await expect(page.getByTestId('reminder-card')).toContainText('Здати аналіз: Феритин');
  await expect(page.getByTestId('reminder-card')).toContainText('запропоновано автоматично');

  // «Не треба» — пропозиція більше не зʼявляється.
  await addMedication(page, { title: 'Левотироксин', start: daysFromNow(-5), biomarker: 'ТТГ (тиреотропний гормон)' });
  await page.getByTestId('reminder-suggestion').getByRole('button', { name: 'Не треба' }).click();
  await expect(page.getByTestId('reminder-suggestion')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ліки та події' })).toBeVisible();
  await expect(page.getByTestId('reminder-suggestion')).toHaveCount(0);

  // Показати лікарю → тема → «Поточні ліки».
  await page.getByRole('link', { name: 'Лікарю' }).click();
  await page.getByRole('link', { name: 'Щитовидка' }).click();
  const meds = page.getByTestId('current-meds');
  await expect(meds).toContainText('Залізо');
  await expect(meds).toContainText('1 таблетка зранку');
  await expect(meds).not.toContainText('Вітамін D');
});

test('редагування і видалення події з підтвердженням; діагноз «Підтверджено лікарем»', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/events/new');
  await page.getByRole('button', { name: 'Діагноз', exact: true }).click();
  await page.getByLabel('Назва').fill('Гіпотиреоз');
  await page.getByText('Підтверджено лікарем').click();
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Діагнози та інші події' })).toContainText('підтверджено лікарем');

  await page.getByTestId('event-card').click();
  await page.getByRole('button', { name: 'Видалити', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Видалити «Гіпотиреоз»?');
  await dialog.getByRole('button', { name: 'Видалити' }).click();
  await expect(page.getByText('Поки порожньо.', { exact: false })).toBeVisible();
});

test('графік: подія смугою, «Незвично для вас» і пунктирний коридор', async ({ page }) => {
  await onboard(page);
  const values = [
    ['2.0', -400],
    ['2.1', -300],
    ['1.9', -200],
    ['3.6', -20],
  ] as const;
  for (const [v, d] of values) {
    await addDocument(page, { files: ['page-1.jpg'], title: `ТТГ ${v}`, date: daysFromNow(d) });
    await addMeasurements(page, [{ search: 'ттг', pick: 'ТТГ (тиреотропний гормон)', value: v, unit: 'мМО/л', low: '0,4', high: '4,0' }]);
  }
  await addMedication(page, { title: 'Левотироксин', start: daysFromNow(-100), biomarker: 'ТТГ (тиреотропний гормон)' });

  await page.getByRole('link', { name: 'Показники' }).click();
  await page.getByRole('link', { name: /ТТГ/ }).first().click();
  await expect(page.getByTestId('unusual')).toContainText('Незвично для вас');
  await expect(page.getByText('у межах норми бланка').first()).toBeVisible();
  await expect(page.getByText('Пунктир — ваш звичний коридор')).toBeVisible();
  const chart = page.getByTestId('biomarker-chart');
  await expect(chart.getByText('Левотироксин')).toBeVisible();
  await expect(chart.locator('path[stroke-dasharray="6 4"], rect[stroke-dasharray="6 4"]').first()).toBeAttached();
});

test('нагадування: ручне, .ics, «Зроблено» і «Пізніше» на Головній', async ({ page }) => {
  await onboard(page);
  await page.goto('./#/reminders');
  await page.getByRole('button', { name: 'Додати нагадування' }).click();
  await page.getByRole('button', { name: 'Обстеження', exact: true }).click();
  await page.getByRole('button', { name: 'УЗД / МРТ / рентген', exact: true }).click();
  await page.getByRole('button', { name: 'Щитовидка', exact: true }).click();
  await page.getByRole('button', { name: '6 місяців', exact: true }).click();
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  const card = page.getByTestId('reminder-card');
  await expect(card).toContainText('Пройти: УЗД / МРТ / рентген — Щитовидка');
  await expect(card).toContainText('кожні 6 місяців');

  const [download] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: 'Додати в календар' }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.ics$/);
  const ics = await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8').replace(/\r\n /g, ''));
  expect(ics).toContain('BEGIN:VCALENDAR');
  expect(ics).toContain('SUMMARY:Пройти: УЗД / МРТ / рентген — Щитовидка');

  // Два нагадування з терміном, що настав (пишемо прямо в IndexedDB).
  await page.evaluate(
    ({ due }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('medkartka');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['profiles', 'reminders'], 'readwrite');
          const profiles = tx.objectStore('profiles').getAll();
          profiles.onsuccess = () => {
            const profileId = profiles.result[0].id;
            const store = tx.objectStore('reminders');
            store.put({ id: 'due-1', profileId, target: { biomarkerCode: 'FERRITIN' }, intervalMonths: 3, nextDue: due, source: 'manual' });
            store.put({ id: 'due-2', profileId, target: { biomarkerCode: 'VIT_D' }, intervalMonths: 12, nextDue: due, source: 'manual' });
          };
          tx.oncomplete = () => (db.close(), resolve());
        };
      }),
    { due: daysFromNow(-1) },
  );
  await page.goto('./');
  await page.reload();
  const due = page.getByTestId('due-reminder');
  await expect(due).toHaveCount(2);
  await due.filter({ hasText: 'Феритин' }).getByRole('button', { name: 'Зроблено' }).click();
  await expect(due).toHaveCount(1);
  await due.filter({ hasText: 'D' }).getByRole('button', { name: 'Пізніше' }).click();
  await expect(page.getByTestId('reminders-block')).toHaveCount(0);
});

test('параметри УЗД: для документа з зоною «Щитовидка» пропонуються обʼєми часток', async ({ page }) => {
  await onboard(page);
  await addDocument(page, { files: ['thyroid.pdf'], kind: 'УЗД / МРТ / рентген', title: 'УЗД щитовидної залози', areas: ['Щитовидка'] });
  await page.getByRole('link', { name: 'Додати показники' }).click();
  const group = page.getByRole('group', { name: 'Параметри для цієї зони' });
  await expect(group.getByRole('button')).toHaveCount(2);
  await group.getByRole('button', { name: 'Обʼєм правої частки щитовидної залози' }).click();
  await expect(page.getByText('З довідника: Обʼєм правої частки щитовидної залози')).toBeVisible();
  await expect(page.getByLabel('Одиниця')).toHaveValue('см³');
});
