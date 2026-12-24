import type { Page } from '@playwright/test';
import { expect, onboard, saveFile, test } from './fixtures';

// Аудит PDF для лікаря. Сторінки звіту — зображення, тексту в PDF немає, тож перевіряємо малювання:
// записуємо кожен fillText (сторінка, місце, ширина) і дивимось, що нічого не накладається,
// не вилазить за край і не зникає мовчки. Усі дані вигадані.

interface Drawn {
  page: number;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SeedMeasurement {
  name: string;
  value: number | string;
  unit?: string;
  date: string;
  flag?: 'L' | 'H';
  label?: string;
}

const PAGE = { w: 1240, h: 1754, margin: 80 };

async function seed(page: Page, ms: SeedMeasurement[], docs: { title: string; institution?: string }[] = [{ title: 'Вигаданий бланк' }]) {
  await page.evaluate(
    async ({ ms, docs }) => {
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
      const tx = db.transaction(['documents', 'measurements'], 'readwrite');
      const at = '2026-03-10T10:00:00.000Z';
      docs.forEach((d, i) =>
        tx.objectStore('documents').put({
          id: `doc-${i}`,
          profileId,
          kind: 'lab',
          date: '2026-03-10',
          bodyAreas: ['blood'],
          fileIds: [],
          createdAt: at,
          updatedAt: at,
          ...d,
        }),
      );
      ms.forEach((m, i) =>
        tx.objectStore('measurements').put({
          id: `m-${i}`,
          profileId,
          documentId: 'doc-0',
          rawName: m.name,
          value: m.value,
          unit: m.unit,
          date: m.date,
          flag: m.flag,
          lesionLabel: m.label,
          source: 'manual',
          verified: true,
        }),
      );
      await new Promise((res) => (tx.oncomplete = res));
      db.close();
    },
    { ms, docs },
  );
}

/** Відкриває тему, зберігає PDF і повертає все, що на ньому намальовано. */
async function report(page: Page, topic = 'area:blood'): Promise<{ drawn: Drawn[]; pages: number }> {
  await page.goto(`./#/doctor/${topic}`);
  await page.reload();
  const { bytes } = await saveFile(page, () => page.getByRole('button', { name: 'Зберегти PDF' }).click());
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  const pages = (bytes.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
  const drawn = await page.evaluate(() => (window as unknown as { __drawn: Drawn[] }).__drawn);
  return { drawn, pages };
}

/** Текст поза полями аркуша або поверх іншого тексту. */
function layoutProblems(drawn: Drawn[]): string[] {
  const out: string[] = [];
  drawn.forEach((a, i) => {
    if (a.x + a.w > PAGE.w - PAGE.margin + 1 || a.y + a.h > PAGE.h - 20) out.push(`за краєм (стор. ${a.page + 1}): «${a.text.slice(0, 60)}»`);
    for (const b of drawn.slice(i + 1)) {
      if (a.page !== b.page) continue;
      const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (x > 1 && y > 1) out.push(`накладається: «${a.text.slice(0, 40)}» і «${b.text.slice(0, 40)}»`);
    }
  });
  return out;
}

const allText = (drawn: Drawn[]) => drawn.map((d) => d.text).join(' ');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const drawn: Drawn[] = [];
    (window as unknown as { __drawn: Drawn[] }).__drawn = drawn;
    const canvases: unknown[] = [];
    const proto = CanvasRenderingContext2D.prototype;
    const original = proto.fillText;
    proto.fillText = function (text: string, x: number, y: number) {
      if (!canvases.includes(this.canvas)) canvases.push(this.canvas);
      const h = Number(/(\d+)px/.exec(this.font)?.[1] ?? 0);
      const top = this.textBaseline === 'top' ? y : y - h;
      drawn.push({ page: canvases.indexOf(this.canvas), text, x, y: top, w: this.measureText(text).width, h });
      original.call(this, text, x, y);
    };
  });
  await onboard(page);
});

test('0 показників і 0 документів: у звіті сказано, що даних немає', async ({ page }) => {
  const { drawn, pages } = await report(page, 'blood-all');
  expect(pages).toBe(1);
  expect(allText(drawn)).toContain('Показників за цією темою немає.');
  expect(allText(drawn)).toContain('Документів за цією темою немає.');
  expect(layoutProblems(drawn)).toEqual([]);
});

test('1 показник: одна сторінка, назва, значення, дата', async ({ page }) => {
  await seed(page, [{ name: 'Вигаданий показник', value: 12.5, unit: 'нг/мл', date: '2026-03-10', flag: 'L' }]);
  const { drawn, pages } = await report(page);
  expect(pages).toBe(1);
  for (const t of ['Вигаданий показник', '12,5 ↓', 'нг/мл', '10.03.2026', 'Вигаданий бланк']) expect(allText(drawn)).toContain(t);
  expect(layoutProblems(drawn)).toEqual([]);
});

test('40 показників за 5 дат: усі на місці, нічого не накладається', async ({ page }) => {
  const dates = ['2025-01-10', '2025-05-10', '2025-09-10', '2026-01-10', '2026-03-10'];
  await seed(
    page,
    Array.from({ length: 40 }).flatMap((_, i) =>
      dates.map((date, j) => ({ name: `Вигаданий показник номер ${i + 1} у сироватці`, value: 100 + i + j / 10, unit: 'ммоль/л', date, flag: i % 7 === 0 ? ('H' as const) : undefined })),
    ),
  );
  const { drawn, pages } = await report(page);
  expect(pages).toBeGreaterThan(1);
  expect(pages).toBeLessThanOrEqual(3);
  // Значення останньої дати є для кожного з 40 показників, і документ теж не зник.
  for (let i = 0; i < 40; i++) expect(drawn.some((d) => d.text.startsWith(`${100 + i},4`)), `показник ${i + 1}`).toBe(true);
  expect(allText(drawn)).toContain('Вигаданий бланк');
  // Шапка з датами — на кожній сторінці, де є таблиця.
  expect(drawn.filter((d) => d.text === '10.03.2026' && d.x > 500).map((d) => d.page)).toEqual([0, 1]);
  expect(layoutProblems(drawn)).toEqual([]);
});

test('дуже довгі назви, одиниці, значення та імʼя: переносяться, а не лізуть одне на одне', async ({ page }) => {
  const long = 'Імунохемілюмінесцентноелектрофоретичнийпоказниквигаданий';
  await page.goto('./#/settings');
  await page.evaluate(async (name) => {
    const db: IDBDatabase = await new Promise((res) => {
      const r = indexedDB.open('medkartka');
      r.onsuccess = () => res(r.result);
    });
    const tx = db.transaction('profiles', 'readwrite');
    const store = tx.objectStore('profiles');
    store.getAll().onsuccess = (e) => {
      const p = (e.target as IDBRequest).result[0];
      store.put({ ...p, name });
    };
    await new Promise((res) => (tx.oncomplete = res));
    db.close();
  }, 'Вигадана Олександра-Констанція '.repeat(5).trim());
  await seed(
    page,
    [
      { name: long, value: 1234567.89, unit: 'мкмоль/хвилину/1,73 м² поверхні', date: '2026-03-10', flag: 'H' },
      { name: 'Опис осаду', value: 'поодинокі-в-полі-зору-без-особливостей', date: '2026-03-10' },
      { name: 'Звичайний', value: 5, unit: 'г/л', date: '2026-01-10' },
    ],
    [{ title: `${long}${long}${long}`, institution: `Лабораторія ${long}` }],
  );
  const { drawn } = await report(page);
  expect(allText(drawn).replace(/\s/g, '')).toContain('1234567,89↑');
  expect(layoutProblems(drawn)).toEqual([]);
});

test('давні результати не зникають: показник поза останніми 5 датами є у звіті з датою', async ({ page }) => {
  const recent = ['2025-10-01', '2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01', '2026-03-01'];
  await seed(page, [
    ...recent.map((date, i) => ({ name: 'Частий', value: 10 + i, unit: 'г/л', date })),
    { name: 'Давній відхилений', value: 777, unit: 'Од/л', date: '2024-05-20', flag: 'H' as const },
  ]);
  const { drawn } = await report(page);
  for (const t of ['Давній відхилений', '777 ↑', '20.05.2024']) expect(allText(drawn)).toContain(t);
  expect(layoutProblems(drawn)).toEqual([]);
});

test('кілька утворень: кожне окремим рядком із міткою, а не «12; 8» без підпису', async ({ page }) => {
  await seed(page, [
    { name: 'Розмір вузла', value: 12, unit: 'мм', date: '2026-03-10', label: 'Вузол 1' },
    { name: 'Розмір вузла', value: 8, unit: 'мм', date: '2026-03-10', label: 'Вузол 2' },
  ]);
  const { drawn } = await report(page);
  const at = (t: string) => drawn.find((d) => d.text === t);
  expect(allText(drawn)).toMatch(/Вузол 1.*Вузол 2/);
  expect(at('12')).toBeDefined();
  expect(at('8')).toBeDefined();
  expect(at('8')!.y).toBeGreaterThan(at('12')!.y);
});

test('не вмістилося в 3 сторінки: у звіті видно, скільки пропущено', async ({ page }) => {
  await seed(
    page,
    Array.from({ length: 160 }, (_, i) => ({ name: `Показник ${i + 1}`, value: i, unit: 'г/л', date: '2026-03-10' })),
    Array.from({ length: 30 }, (_, i) => ({ title: `Бланк ${i + 1}` })),
  );
  const { drawn, pages } = await report(page);
  expect(pages).toBe(3);
  const shown = drawn.filter((d) => /^Показник \d+$/.test(d.text)).length;
  expect(shown).toBeLessThan(160);
  const note = drawn.find((d) => d.text.startsWith('Не вмістилося'));
  expect(note?.text).toContain(`показників: ${160 - shown}`);
  expect(note?.text).toContain('документів: 30');
  expect(note!.h).toBeGreaterThanOrEqual(22); // не дрібний підпис у колонтитулі
  expect(layoutProblems(drawn)).toEqual([]);
});

test('скасували «Поділитися»: застосунок не каже, що PDF готовий', async ({ page }) => {
  await seed(page, [{ name: 'Показник', value: 1, date: '2026-03-10' }]);
  await page.goto('./#/doctor/area:blood');
  await page.reload();
  await page.evaluate(() => {
    navigator.canShare = () => true;
    navigator.share = async () => {
      (window as unknown as { __asked: boolean }).__asked = true;
      throw new DOMException('скасовано', 'AbortError');
    };
  });
  const button = page.getByRole('button', { name: 'Зберегти PDF' });
  await button.click();
  await page.waitForFunction(() => (window as unknown as { __asked?: boolean }).__asked);
  await expect(button).toBeEnabled();
  await page.waitForTimeout(300);
  // Без автоочікування: toHaveCount(0) дочекався б, поки хибне повідомлення сховається саме.
  expect(await page.getByText('PDF готовий').count()).toBe(0);
});
