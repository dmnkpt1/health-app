import type { Locator, Page } from '@playwright/test';
import { expect, onboard, test } from './fixtures';

// Аудит екранів: найвужчий типовий телефон 360×780 і найбільший «Розмір тексту» 130 %.
// Саме так застосунком користуватиметься людина 55+. Усі дані вигадані.
test.use({ viewport: { width: 360, height: 780 } });

const LONG_RAW = 'Антитіла до вигаданого білка';
const INSTITUTION = 'Лабораторія «Вигадана»';

/** Записи кладемо просто в IndexedDB: 20 дотиків через форму тут нічого не додають. */
async function seed(page: Page, scale: number) {
  await onboard(page);
  await page.evaluate(
    async ({ scale, LONG_RAW, INSTITUTION }) => {
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const q = indexedDB.open('medkartka');
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error);
      });
      const tx = db.transaction(['settings', 'profiles', 'documents', 'measurements', 'events', 'reminders'], 'readwrite');
      const put = (s: string, v: object) => tx.objectStore(s).put(v);
      // Не settings.activeProfileId: він зʼявляється трохи пізніше за сам профіль, і тест інколи зависав.
      const q = tx.objectStore('profiles').getAll();
      q.onsuccess = () => {
        const profileId = q.result[0].id as string;
        const at = '2026-01-10T10:00:00.000Z';
        put('settings', { key: 'fontScale', value: scale });
        const dates = ['2025-01-10', '2025-07-10', '2026-01-10'];
        dates.forEach((date, i) => {
          put('documents', {
            id: `d${i}`,
            profileId,
            kind: 'imaging',
            title: 'Дослідження щитовидної залози',
            date,
            institution: INSTITUTION,
            bodyAreas: ['thyroid', 'urinary'],
            fileIds: [],
            createdAt: at,
            updatedAt: at,
          });
          const m = (id: string, o: object) =>
            put('measurements', {
              id: `${id}${i}`,
              profileId,
              documentId: `d${i}`,
              date,
              source: 'manual',
              verified: true,
              ...o,
            });
          m('hgb', {
            biomarkerCode: 'HGB',
            rawName: 'Гемоглобін',
            value: 120 + i * 5,
            unit: 'г/л',
            canonicalValue: 120 + i * 5,
            canonicalUnit: 'г/л',
            refLow: 120,
            refHigh: 140,
            flag: 'N',
          });
          m('tsh', {
            biomarkerCode: 'TSH',
            rawName: 'ТТГ',
            value: 2 + i,
            unit: 'мкМО/мл',
            canonicalValue: 2 + i,
            canonicalUnit: 'мкМО/мл',
            refLow: 0.4,
            refHigh: 4,
            flag: 'N',
          });
          m('raw', {
            rawName: LONG_RAW,
            value: 1234567.8 + i,
            unit: 'мкг/мл/1,73м²',
            refHigh: 34,
            flag: 'H',
          });
        });
        ['Заліза гідроксид полімальтозний комплекс 100 мг', 'Вигаданий препарат тривалої дії 200 мг'].forEach((title, i) =>
          put('events', {
            id: `e${i}`,
            profileId,
            type: 'medication',
            title,
            startDate: ['2025-08-01', '2025-10-01'][i],
            relatedBiomarkers: ['HGB'],
          }),
        );
        put('reminders', {
          id: 'r1',
          profileId,
          target: { biomarkerCode: 'TSH' },
          intervalMonths: 6,
          nextDue: '2026-01-11',
          source: 'manual',
        });
      };
      await new Promise((res, rej) => {
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
      db.close();
    },
    { scale, LONG_RAW, INSTITUTION },
  );
  await page.reload();
  await expect(page.getByTestId('document-card').first()).toBeVisible();
  await expect(page.getByTestId('attention-item').first()).toBeVisible();
}

const pageOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Слова, розірвані посередині («Гемоглобі|н»): одне слово займає більше ніж один рядок. */
const brokenWords = (scope: Locator) =>
  scope.evaluateAll((els) => {
    const out: string[] = [];
    for (const el of els) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        for (const m of node.data.matchAll(/[\p{L}\p{N}]+/gu)) {
          const r = document.createRange();
          r.setStart(node, m.index);
          r.setEnd(node, m.index + m[0].length);
          if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) out.push(m[0]);
        }
      }
    }
    return out;
  });

for (const scale of [1, 1.3]) {
  test(`назви показників, документів і профілів не рвуться посеред слова (${scale * 100} %)`, async ({ page }) => {
    await seed(page, scale);
    await page.goto('./#/biomarkers');
    const rows = page.getByTestId('biomarker-row');
    await expect(rows).toHaveCount(3);
    expect(await brokenWords(rows)).toEqual([]);

    await page.goto('./#/documents');
    const cards = page.getByTestId('document-card');
    await expect(cards).toHaveCount(3);
    expect(await brokenWords(cards)).toEqual([]);
    // Заклад видно повністю, а не «Лабораторія…».
    const cut = await cards.getByText(INSTITUTION).evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
    expect(cut, 'обрізана назва закладу').toBe(0);

    await page.goto('./#/doctor');
    const topics = page.getByRole('main').getByRole('link');
    await expect(topics.filter({ hasText: 'Сечовидільна система' })).toBeVisible();
    expect(await brokenWords(topics)).toEqual([]);

    await page.goto('./#/settings');
    await expect(page.getByRole('heading', { level: 1, name: 'Налаштування' })).toBeVisible();
    expect(await brokenWords(page.getByRole('main').getByText('Мама', { exact: true }))).toEqual([]);
  });
}

test('130 %: жоден екран не ширший за телефон, іконки не стискаються, текст не виходить за кнопку', async ({ page }) => {
  await seed(page, 1.3);
  const problems: string[] = [];
  const check = async (name: string) => {
    await page.waitForTimeout(150);
    problems.push(...(await brokenWords(page.locator('h1'))).map((w) => `${name}: у заголовку розірвано «${w}»`));
    const over = await pageOverflow(page);
    if (over > 0) problems.push(`${name}: сторінка ширша на ${over}px`);
    problems.push(
      ...(await page.evaluate((name) => {
        const out: string[] = [];
        for (const svg of document.querySelectorAll('svg.lucide')) {
          const r = svg.getBoundingClientRect();
          // Іконка квадратна; у flex-рядку поруч із довгим текстом вона стискалась до кількох пікселів.
          if (r.height && r.width < r.height * 0.95) out.push(`${name}: іконка ${Math.round(r.width)}×${Math.round(r.height)}`);
        }
        for (const b of document.querySelectorAll('main button')) {
          const range = document.createRange();
          range.selectNodeContents(b);
          const [t, box] = [range.getBoundingClientRect(), b.getBoundingClientRect()];
          if (box.width && (t.left < box.left + 4 || t.right > box.right - 4))
            out.push(`${name}: текст виходить за кнопку «${(b as HTMLElement).innerText.slice(0, 30)}»`);
        }
        return out;
      }, name)),
    );
  };
  const topic = encodeURIComponent('area:thyroid');
  for (const [name, url] of [
    ['Головна', './#/'],
    ['Документ', './#/documents/d2'],
    ['Показники', './#/biomarkers'],
    ['Показник', './#/biomarkers/HGB'],
    ['Теми', './#/doctor'],
    ['Тема', `./#/doctor/${topic}`],
    ['Ліки', './#/events'],
    ['Нагадування', './#/reminders'],
    ['Налаштування', './#/settings'],
    ['Копія', './#/settings/backup'],
  ] as const) {
    await page.goto(url);
    await expect(page.getByRole('main').locator('h1, h2').first()).toBeVisible();
    await check(name);
  }
  await page.goto('./#/intro');
  await check('Вступ 1');
  await page.getByRole('button', { name: 'Далі' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Дані зберігаються/ })).toBeVisible();
  await check('Вступ 2');
  expect(problems).toEqual([]);
});

test('130 %: приклади в порожніх полях не обрізані', async ({ page }) => {
  await seed(page, 1.3);
  const cut: string[] = [];
  const check = async () => {
    cut.push(
      ...(await page.locator('input').evaluateAll((els) =>
        (els as HTMLInputElement[]).flatMap((e) => {
          if (!e.placeholder || !e.clientWidth) return [];
          const cs = getComputedStyle(e);
          const c = document.createElement('canvas').getContext('2d')!;
          c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
          const room = e.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
          return c.measureText(e.placeholder).width > room ? [e.placeholder] : [];
        }),
      )),
    );
  };
  for (const url of ['./#/documents', './#/events/new', './#/documents/d2/measurements']) {
    await page.goto(url);
    await expect(page.locator('input').first()).toBeVisible();
    await check();
  }
  await page.goto('./#/reminders');
  await page.getByRole('button', { name: 'Додати нагадування' }).click();
  await check();
  await page.goto('./#/');
  await page.getByRole('button', { name: /Чия картка/ }).click();
  await page.getByRole('button', { name: 'Додати профіль' }).click();
  await expect(page.getByLabel('Імʼя або хто це')).toBeVisible();
  await check();
  expect(cut).toEqual([]);
});

test('графік: великі числа на осі, назви ліків і підказка не обрізані', async ({ page }) => {
  await seed(page, 1);
  const chart = page.getByTestId('biomarker-chart');
  /** Підписи графіка, що виходять за його край: SVG обрізає їх мовчки, і 1234568 читається як 34568. */
  const clipped = () =>
    chart.evaluate((el) => {
      const box = el.querySelector('svg')!.getBoundingClientRect();
      return [...el.querySelectorAll('text')]
        .filter((t) => {
          const r = t.getBoundingClientRect();
          return r.left < box.left - 1 || r.right > box.right + 1;
        })
        .map((t) => t.textContent);
    });

  await page.goto(`./#/biomarkers/${encodeURIComponent(`raw:${LONG_RAW.toLowerCase()}`)}`);
  await expect(chart.getByTestId('chart-dot')).toHaveCount(3);
  expect(await clipped()).toEqual([]);
  // Однобічна норма («до 34»): смуга лежить у полі графіка, а не нижче осі поверх дат.
  const band = await chart.evaluate((el) => {
    const plot = el.querySelector('.recharts-cartesian-grid')!.getBoundingClientRect();
    const areas = [...el.querySelectorAll('.recharts-reference-area-rect')].map((a) => a.getBoundingClientRect());
    return { count: areas.length, outside: areas.filter((r) => r.bottom > plot.bottom + 2 || r.top < plot.top - 2).length };
  });
  expect(band.count).toBeGreaterThan(0);
  expect(band.outside, 'смуга норми поза полем графіка').toBe(0);
  // Числа осі не налазять на підпис одиниці.
  const overlap = await chart.evaluate((el) => {
    const unit = [...el.querySelectorAll('text')].find((t) => t.textContent!.startsWith('мкг'))!.getBoundingClientRect();
    return [...el.querySelectorAll('.recharts-yAxis .recharts-cartesian-axis-tick text')].filter(
      (t) => t.getBoundingClientRect().left < unit.right - 1,
    ).length;
  });
  expect(overlap, 'числа під підписом одиниці').toBe(0);

  await chart.getByTestId('chart-dot').nth(1).hover();
  const tip = chart.locator('.recharts-tooltip-wrapper');
  await expect(tip).toContainText('10.07.2025');
  await expect(tip.locator('li')).toHaveText(/^1234568,8 мкг/);
  await expect.poll(async () => pageOverflow(page)).toBeLessThanOrEqual(0);

  await page.goto('./#/biomarkers/HGB');
  await expect(chart.getByTestId('chart-dot')).toHaveCount(3);
  expect(await clipped()).toEqual([]);
  const labels = chart.locator('text').filter({ hasText: /Заліза|Вигаданий/ });
  await expect(labels).toHaveCount(2);
  const [a, b] = await Promise.all([labels.nth(0).boundingBox(), labels.nth(1).boundingBox()]);
  const apart = a!.x + a!.width <= b!.x || b!.x + b!.width <= a!.x || a!.y + a!.height <= b!.y + 2 || b!.y + b!.height <= a!.y + 2;
  expect(apart, 'назви двох ліків накладаються').toBe(true);
});
