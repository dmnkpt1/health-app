import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page, TestInfo } from '@playwright/test';
import { expect, file, saveFile, test } from './fixtures';

// Повний шлях основної користувачки (CLAUDE.md: мама 55+) на маленькому телефоні з великим шрифтом:
// 360×780, «Розмір тексту» 130 %. Усі дії — так, як їх робить людина: дотиками по кнопках з підписами.
// На кожному екрані перевіряємо, що нічого не обрізано, не виїхало за край і всі цілі ≥ 48 px (правило 5).
const VIEWPORT = { width: 360, height: 780 };
const PASSWORD = 'мамин-пароль-2026';

test.use({ viewport: VIEWPORT, showIntro: true, standalone: true });

let shot = 0;

/** Що на екрані обрізано, виходить за край або замале для пальця. */
async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw + 1) out.push(`горизонтальна прокрутка сторінки: ${document.documentElement.scrollWidth} > ${vw}`);
    const inScroller = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if (o === 'auto' || o === 'scroll') return true;
      }
      return false;
    };
    const name = (el: Element) =>
      (el.getAttribute('aria-label') || (el as HTMLInputElement).labels?.[0]?.textContent || el.textContent || el.tagName)
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 50);
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      if (el.closest('[aria-hidden="true"], dialog:not([open])')) continue;
      // Вміст закритого <details> не видно (у новіших браузерах він має розміри через content-visibility).
      const details = el.closest('details:not([open])');
      if (details && !el.closest('summary')) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue; // sr-only і приховані
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
      if ((r.right > vw + 1 || r.left < -1) && !inScroller(el)) out.push(`за краєм екрана: <${el.tagName.toLowerCase()}> «${name(el)}»`);
      const clipsX = cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis';
      if (clipsX && el.scrollWidth > el.clientWidth + 1 && el.textContent?.trim()) out.push(`обрізаний текст: «${name(el)}»`);
      const clipsY = cs.overflowY === 'hidden' || cs.overflowY === 'clip' || cs.webkitLineClamp !== 'none';
      if (clipsY && el.scrollHeight > el.clientHeight + 1 && el.textContent?.trim() && el.tagName !== 'TEXTAREA') out.push(`обрізаний по висоті: «${name(el)}»`);
      // Текст вилазить зі своєї кнопки чи поля (overflow: visible — його видно поверх рамки).
      if (el.matches('button, a[href], label, [role=button], [role=radio]') && el.scrollWidth > el.clientWidth + 1 && !inScroller(el)) {
        out.push(`текст не вміщається: <${el.tagName.toLowerCase()}> «${name(el)}»`);
      }
      // Підказка в порожньому полі обрізана: «Наприклад: лаборатс…».
      if (el.matches('input[placeholder], textarea[placeholder]') && !(el as HTMLInputElement).value) {
        const ctx = document.createElement('canvas').getContext('2d')!;
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const free = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        const text = (el as HTMLInputElement).placeholder;
        if (el.tagName === 'INPUT' && ctx.measureText(text).width > free + 1) out.push(`підказка в полі обрізана: «${text}»`);
      }
      // Введене значення не вміщається у вузьке поле: «нг/» замість «нг/мл».
      if (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=date]):not([type=file])') && (el as HTMLInputElement).value && el.scrollWidth > el.clientWidth + 1) {
        out.push(`значення не вміщається в поле: «${(el as HTMLInputElement).value}»`);
      }
      if (el.matches('button, a[href], input:not([type=hidden]), select, textarea, [role=button], summary')) {
        // Чекбокс у підписі: ціль — увесь <label>.
        const target = el.matches('input[type=checkbox], input[type=radio]') && el.closest('label') ? el.closest('label')! : el;
        const t = target.getBoundingClientRect();
        if (t.height < 47.5 || t.width < 47.5) out.push(`мала ціль ${Math.round(t.width)}×${Math.round(t.height)}: <${el.tagName.toLowerCase()}> «${name(el)}»`);
      }
    }
    return [...new Set(out)];
  });
}

/** Проблеми всіх екранів: тест проходить шлях до кінця і падає один раз з повним переліком. */
const found: string[] = [];

async function check(page: Page, info: TestInfo, screen: string) {
  // дочекатися шрифтів і анімацій
  await page.waitForTimeout(150);
  const path = info.outputPath(`${String(++shot).padStart(2, '0')}-${screen}.png`);
  await page.screenshot({ path, fullPage: true });
  const problems = await layoutProblems(page);
  if (problems.length) {
    found.push(`«${screen}»:\n  - ${problems.join('\n  - ')}`);
    // скриншот екрана з проблемою — у звіт Playwright (у CI він вивантажується як артефакт)
    await info.attach(`${screen}.png`, { path, contentType: 'image/png' });
  }
}

test('мама: перший запуск → фото → пошук → феритин → «Показати лікарю» → копія → відновлення (360×780, 130 %)', async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  shot = 0;
  found.length = 0;

  // 1. Перший запуск: вступ → профіль.
  await page.goto('./');
  await check(page, info, 'вступ-1');
  await page.getByRole('button', { name: 'Далі' }).click();
  await page.getByRole('button', { name: 'Далі' }).click();
  await check(page, info, 'вступ-3');
  await page.getByRole('button', { name: 'Почати' }).click();
  await check(page, info, 'профіль');
  await page.getByLabel('Імʼя або хто це').fill('Мама');
  await page.getByRole('button', { name: 'Почати' }).click();
  await expect(page.getByRole('link', { name: 'Додати документ' })).toBeVisible();

  // 2. Великий шрифт — так, як його вмикає людина.
  await page.getByRole('link', { name: 'Налаштування' }).click();
  await page.getByRole('radio', { name: '130%' }).click();
  await expect(page.getByRole('radio', { name: '130%' })).toHaveAttribute('aria-checked', 'true');
  await check(page, info, 'налаштування-130');
  // Прихований блок вибору моделі теж має вміщатися, коли його розкрити.
  await page.getByText('Додатково (для досвідчених)').click();
  await expect(page.getByRole('group', { name: 'Модель' })).toBeVisible();
  await check(page, info, 'налаштування-модель');
  await page.getByText('Додатково (для досвідчених)').click();
  await page.getByRole('link', { name: 'Головна' }).click();
  await check(page, info, 'головна');

  // 3. Додати документ: «Сфотографувати» (камера) → тип → назва з підказки → «Зберегти».
  await page.getByRole('link', { name: 'Додати документ' }).click();
  await check(page, info, 'додати-порожньо');
  // Спершу «Зберегти» без нічого: форма має пояснити, чого бракує, а не мовчати.
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await check(page, info, 'додати-помилки');
  await expect(page.getByText(/Додайте хоча б одне фото або файл/)).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Сфотографувати' }).click();
  await (await chooser).setFiles(file('page-1.jpg'));
  await expect(page.getByTestId('page-preview')).toHaveCount(1, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Аналіз', exact: true }).click();
  await check(page, info, 'додати-тип');
  await page.getByLabel('Назва').fill('Феритин');
  await check(page, info, 'додати-назва');
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page).toHaveURL(/#\/documents\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Феритин' })).toBeVisible();
  await check(page, info, 'документ');

  // 4. Знайти документ через «Документи».
  await page.getByRole('link', { name: 'Документи' }).click();
  await page.getByRole('searchbox').fill('ферит');
  await expect(page.getByTestId('document-card')).toHaveCount(1);
  await check(page, info, 'пошук');
  await page.getByTestId('document-card').click();

  // 5. Внести феритин.
  await page.getByRole('link', { name: /Додати показники/ }).click();
  await check(page, info, 'показники-порожньо');
  const row = page.getByTestId('measurement-row').first();
  await row.getByLabel('Показник', { exact: true }).fill('ферит');
  await row.getByRole('group', { name: 'Варіанти з довідника' }).getByRole('button', { name: 'Феритин', exact: true }).click();
  await row.getByLabel('Значення').fill('9,5');
  await row.getByLabel('Одиниця').fill('нг/мл');
  await row.getByLabel('Норма від').fill('13');
  await row.getByLabel('Норма до').fill('150');
  await check(page, info, 'показники-заповнено');
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click();
  await expect(page.getByText('Показники збережено')).toBeVisible();
  await check(page, info, 'документ-з-показником');

  // 6. «Показати лікарю».
  await page.getByRole('link', { name: 'Лікарю' }).click();
  await check(page, info, 'лікарю');
  await page.getByRole('link', { name: /Усі аналізи крові/ }).click();
  await expect(page.getByText('Феритин').first()).toBeVisible();
  await expect(page.getByText(/9[.,]5/).first()).toBeVisible();
  await check(page, info, 'лікарю-кров');

  // 7. Резервна копія.
  await page.getByRole('link', { name: 'Налаштування' }).click();
  await page.getByRole('link', { name: 'Зробити резервну копію' }).click();
  await check(page, info, 'копія');
  await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Повторіть пароль').fill(PASSWORD);
  await page.getByLabel(/пароль; без нього копію не відновити/i).check();
  await page.getByRole('button', { name: 'Створити копію' }).click();
  const save = page.getByRole('button', { name: 'Зберегти файл копії' });
  await expect(save).toBeVisible({ timeout: 30_000 });
  await check(page, info, 'копія-готова');
  const saved = await saveFile(page, () => save.click());
  mkdirSync(info.outputDir, { recursive: true });
  const path = info.outputPath(saved.name);
  writeFileSync(path, saved.bytes);
  await expect(page.getByText('Резервну копію збережено')).toBeVisible();

  // 8. Новий телефон: відновлення з копії, той самий розмір екрана.
  const ctx = await browser.newContext({ ...info.project.use, viewport: VIEWPORT, locale: 'uk-UA' });
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }));
  const p2 = await ctx.newPage();
  await p2.goto(page.url().replace(/#.*$/, ''));
  await p2.getByRole('button', { name: 'Пропустити' }).click();
  await p2.getByRole('button', { name: 'У мене є резервна копія' }).click();
  await check(p2, info, 'відновлення');
  await p2.getByTestId('restore-input').setInputFiles(path);
  await p2.getByLabel('Пароль від копії').fill(PASSWORD);
  await p2.getByRole('button', { name: 'Відкрити копію' }).click();
  await expect(p2.getByTestId('restore-preview')).toContainText('1 профіль, 1 документ, 1 показник', { timeout: 30_000 });
  await check(p2, info, 'відновлення-прев’ю');
  await p2.getByRole('button', { name: 'Замінити всі дані' }).click();
  await p2.getByRole('dialog').getByRole('button', { name: 'Замінити всі дані' }).click();
  await expect(p2.getByRole('button', { name: 'Чия картка: Мама' })).toBeVisible();
  // Шрифт 130 % теж повернувся з копії.
  await expect.poll(() => p2.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('26px');
  await p2.getByRole('link', { name: 'Показники' }).click();
  await expect(p2.getByText('Феритин').first()).toBeVisible();
  await check(p2, info, 'відновлено-показники');
  await ctx.close();

  expect(found, 'обрізане, за краєм екрана або ціль < 48 px').toEqual([]);
});
