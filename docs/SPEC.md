# SPEC — Family Health Vault

Технічна специфікація для реалізації. Продуктові рішення й обґрунтування описані в документі
«Медична картка для мами — план і ТЗ». Тут записано, **що саме** будуємо і **як перевірити**,
що зроблено.

---

## 0. Мета і межі

**Мета.** Мама (і інші члени родини) тримає всі медичні документи в телефоні, бачить динаміку
показників і на прийомі за кілька дотиків показує лікарю потрібну історію.

**Поза обсягом:** бекенд і акаунти, синхронізація між пристроями (крім бекапу/відновлення),
інтеграція з ЕСОЗ/Helsi, push-сповіщення із сервера, медичні рекомендації чи діагнози,
нативні застосунки.

---

## 1. Ключові сценарії

| # | Сценарій | Фаза |
|---|---|---|
| S1 | Сфотографувати бланк або вибрати PDF → вказати тип і дату → зберегти | 1 |
| S2 | Знайти документ за типом, зоною тіла, закладом або словом | 1 |
| S3 | Зробити зашифрований бекап і відновити його на іншому телефоні | 1 |
| S4 | Внести 3–5 показників із документа вручну | 2 |
| S5 | Подивитися графік показника з нормою | 2 |
| S6 | На прийомі відкрити «Показати лікарю» → тема «Щитовидка» → показати екран або PDF | 2 |
| S7 | Розпізнати показники з фото/PDF автоматично і перевірити їх | 3 |
| S8 | Записати прийом ліків і побачити його на графіку показника | 4 |
| S9 | Отримати нагадування на головній «час перездати феритин» | 4 |

---

## 2. Архітектура і структура проєкту

Статичний SPA + PWA. Маршрутизація через `HashRouter` (GitHub Pages не підтримує SPA-fallback).

```
src/
  app/            # App.tsx, роутер, layout, нижня навігація
  pages/          # Home, AddDocument, Documents, DocumentView, Biomarkers,
                  # BiomarkerView, Events, DoctorMode, Settings
  components/     # спільні UI-компоненти (shadcn/ui у components/ui)
  db/             # schema.ts (Dexie), repositories/*.ts, migrations
  domain/         # чиста логіка без React: flags, baseline, reminders, units, search
  backup/         # crypto.ts, archive.ts, backup.ts, restore.ts
  extract/        # Extractor-інтерфейс, ManualExtractor, ClaudeExtractor (фаза 3), matching.ts
  pdf/            # рендер сторінок pdf.js, генерація PDF-звіту для лікаря
  data/           # biomarkers.json (словник), documentKinds.ts, bodyAreas.ts
  i18n/uk.ts      # усі рядки інтерфейсу
  pwa/            # реєстрація SW, share target (Android), storage.persist()
tests/
  unit/           # Vitest
  e2e/            # Playwright
  fixtures/       # ТІЛЬКИ вигадані дані та згенеровані зображення
samples/          # у .gitignore — реальні документи для ручного тестування
```

Шари: `pages` → `domain` + `db/repositories` → Dexie. `domain` не імпортує React і Dexie:
його легко тестувати.

---

## 3. Модель даних

Ідентифікатори — `crypto.randomUUID()`. Дати — ISO-рядки `YYYY-MM-DD` (дата документа)
або ISO datetime (службові поля).

```ts
type ID = string;

interface Profile {
  id: ID;
  name: string;            // «Мама»
  birthYear?: number;
  sex?: 'f' | 'm';
  color: string;           // токен кольору для аватара
  createdAt: string;
}

type DocumentKind =
  | 'lab'          // лабораторний аналіз
  | 'imaging'      // УЗД, МРТ, КТ, рентген
  | 'conclusion'   // висновок / консультація лікаря
  | 'discharge'    // виписка
  | 'prescription' // рецепт / призначення
  | 'other';

interface MedDocument {
  id: ID;
  profileId: ID;
  kind: DocumentKind;
  title: string;           // «УЗД щитовидної залози»
  date: string;            // дата дослідження
  institution?: string;    // «Ескулаб»
  doctor?: string;
  bodyAreas: string[];     // коди з data/bodyAreas.ts: 'thyroid', 'blood', 'heart', …
  summary?: string;        // 1–3 рядки, вручну або з Extractor
  notes?: string;
  fileIds: ID[];           // порядок = порядок сторінок
  extraction?: { by: 'manual' | 'claude'; at: string; model?: string };
  createdAt: string;
  updatedAt: string;
}

interface StoredFile {
  id: ID;
  documentId: ID;
  mime: 'image/jpeg' | 'image/png' | 'application/pdf';
  blob: Blob;
  pageCount?: number;      // для PDF
  thumbnail?: Blob;        // JPEG ~320px для списків
  bytes: number;
}

interface Measurement {
  id: ID;
  profileId: ID;
  documentId?: ID;
  biomarkerCode?: string;  // з довідника; undefined = ще не зіставлено
  rawName: string;         // як на бланку
  value: number | string;  // string для якісних («негативно»)
  unit?: string;           // як на бланку
  refLow?: number;
  refHigh?: number;
  refText?: string;        // «< 5,0», «негативно»
  date: string;
  flag?: 'L' | 'N' | 'H';  // з бланка або розраховано з ref*
  source: 'manual' | 'extracted';
  verified: boolean;       // користувач підтвердив значення
}

type EventType = 'medication' | 'diagnosis' | 'procedure' | 'lifestyle' | 'note';

interface HealthEvent {
  id: ID;
  profileId: ID;
  type: EventType;
  title: string;            // «Залізо 100 мг»
  startDate: string;
  endDate?: string;         // відсутня = триває
  dose?: string;
  relatedBiomarkers: string[];
  confirmedByDoctor?: boolean; // для type = 'diagnosis'
  notes?: string;
}

interface Reminder {
  id: ID;
  profileId: ID;
  target: { biomarkerCode: string } | { documentKind: DocumentKind; bodyArea?: string };
  intervalMonths: number;
  nextDue: string;
  source: 'auto' | 'manual';
  dismissedUntil?: string;
}

interface Setting { key: string; value: unknown }
// ключі: lastBackupAt, fontScale, activeProfileId, apiKey (фаза 3), aliasOverrides
```

### Схема Dexie (версія 1)

```ts
db.version(1).stores({
  profiles:     'id',
  documents:    'id, profileId, kind, date, [profileId+date], *bodyAreas',
  files:        'id, documentId',
  measurements: 'id, profileId, documentId, biomarkerCode, [profileId+biomarkerCode+date]',
  events:       'id, profileId, type, startDate, *relatedBiomarkers',
  reminders:    'id, profileId, nextDue',
  settings:     'key',
});
```

Таблиці `measurements`, `events` і `reminders` створюються одразу у версії 1 (порожні у фазі 1),
щоб у фазі 2 не робити міграцію лише заради них.

### Обробка файлів

- Фото: стиснути до 2000 px по довшій стороні, JPEG якості 0,85, EXIF-орієнтацію застосувати
  та видалити EXIF (там може бути геолокація).
- PDF: зберігати як є; `pageCount` і мініатюру першої сторінки отримати через pdf.js.
- Ліміт одного файлу: 25 МБ, із зрозумілим повідомленням.

---

## 4. Словник біомаркерів (`src/data/biomarkers.json`)

Масив записів. Наповнення приходить із нічного дослідження. Структура повинна проходити
перевірку тестом `tests/unit/biomarkers.schema.test.ts`.

```ts
interface Biomarker {
  code: string;                 // UPPER_SNAKE, напр. 'FERRITIN', 'TSH', 'HGB'
  category: BiomarkerCategory;  // 'cbc' | 'biochemistry' | 'lipids' | 'thyroid' | 'iron'
                                // | 'vitamins' | 'glucose' | 'coagulation' | 'urine'
                                // | 'hormones' | 'imaging' | 'other'
  names: { uk: string; ru?: string; en: string };
  aliases: string[];            // усі написання з бланків: 'ТТГ', 'TSH', 'Тиреотропний гормон'
  canonicalUnit?: string;       // 'нг/мл'
  units?: { unit: string; toCanonical: number; source?: string }[];
  valueType: 'number' | 'text';
  defaultRetestMonths?: number; // підказка для нагадувань, не медична рекомендація
}
```

Референсних меж у словнику **немає** (див. CLAUDE.md, правило 3).
Показники УЗД (наприклад, `THYROID_VOL_R`, `THYROID_VOL_L`) мають `category: 'imaging'`.

`domain/units.ts`: переведення значення в `canonicalUnit` лише для графіка. У БД зберігається
оригінал.

---

## 5. Екрани та критерії приймання

Нижня навігація: **Головна · Документи · Показники · Лікарю**. Перемикач профілю — у шапці.
Налаштування — через іконку в шапці.

### Фаза 1

**Профілі.** Під час першого запуску створюється профіль (ім'я обов'язкове). Профіль можна
додати, перейменувати чи видалити (з підтвердженням і кількістю документів, які зникнуть).
- ✅ Перемикання профілю змінює вміст усіх вкладок.

**Головна (фаза 1).** Велика кнопка «Додати документ», 5 останніх документів, плашка
«Остання резервна копія: N днів тому» (жовта після 30 днів або якщо копії ще не було).

**Додати документ.** Кроки:
1. «Сфотографувати» (`<input type="file" accept="image/*" capture="environment">`) або
   «Вибрати файл» (зображення/PDF, можна кілька — це сторінки одного документа).
2. Форма: тип (великі плитки), назва (підказки за типом), дата (за замовчуванням сьогодні),
   заклад (автопідказка з раніше введених), зони тіла (чипи), нотатки.
3. «Зберегти».
- ✅ Документ із 3 фото зберігається як один документ із 3 сторінками в правильному порядку.
- ✅ Після перезавантаження сторінки документ на місці (дані в IndexedDB).
- ✅ Немає мережевих запитів під час збереження (перевіряє Playwright).

**Документи.** Список, згрупований за роками; картка показує мініатюру, назву, дату, заклад.
Фільтри-чипи: тип, зона тіла. Пошук по назві, закладу, нотатках, резюме.
- ✅ Пошук «щит» знаходить «УЗД щитовидної залози».

**Документ.** Перегляд сторінок зі свайпом і кнопками «‹ ›», зумом (pinch і кнопки «+ −»),
поля документа, «Редагувати», «Видалити» (з підтвердженням), «Поділитися файлом»
(Web Share API, якщо доступний).

**Резервна копія** (Налаштування → Резервна копія) — див. розділ 6.
- ✅ Бекап → очищення БД → відновлення повертає всі профілі, документи, файли байт-у-байт.
- ✅ Неправильний пароль дає зрозумілу помилку, а дані не змінюються.

**PWA.** Маніфест (назва «Медкартка», українською), іконки 192/512 + maskable, офлайн-режим
після першого завантаження, `navigator.storage.persist()` після першого збереження.
На iOS показати одноразову підказку «Поділитися → На початковий екран».
Android: `share_target` у маніфесті (POST, multipart, `files` image/* і application/pdf);
service worker зберігає отримані файли в тимчасове сховище і відкриває `#/add?shared=1`.
- ✅ Lighthouse PWA: installable; застосунок відкривається офлайн.

### Фаза 2

**Внесення показників.** На екрані документа типу `lab` або `imaging` — кнопка «Додати показники».
Рядок форми: показник (пошук по словнику з aliases; можна ввести довільну назву), значення,
одиниця (підставляється canonicalUnit), норма від/до або текстом. Дата = дата документа.
- ✅ Пошук «ферит» і «ferritin» знаходить FERRITIN.
- ✅ Кома й крапка в числах обробляються однаково («4,5» = 4.5).

**Прапорці** (`domain/flags.ts`): якщо є `refLow`/`refHigh`, flag = L / N / H; інакше береться
позначка з бланка, якщо вона є; інакше прапорця немає.

**Показники.** Список зіставлених біомаркерів активного профілю, згрупований за категоріями.
Рядок: назва, останнє значення з одиницею, стрілка порівняно з попереднім (↑ ↓ =), sparkline,
кольорова точка прапорця. Угорі — закріплені (зірочка).

**Показник.** Лінійний графік (Recharts): точки значень, смуга норми з останнього бланка
(якщо межі змінювалися, кожна точка має власну межу — малюємо через `ReferenceArea` між датами),
вісь Y в `canonicalUnit`. Під графіком таблиця: дата, значення, одиниця, норма, документ
(посилання).
- ✅ Значення в різних одиницях (наприклад, мкмоль/л і мг/дл), для яких у словнику є коефіцієнт,
  лягають на одну вісь.

**Головна (фаза 2).** Додається блок «Варто звернути увагу»: показники з flag L/H з
останнього вимірювання кожного біомаркера, текст: «Феритин нижче норми бланка (12 нг/мл, 03.05).
Варто обговорити з лікарем.»

**Показати лікарю.** Список тем = зони тіла + «Усі аналізи крові» + «Усе за останній рік».
Екран теми великим шрифтом: ключові показники з міні-графіками, документи за темою
(новіші зверху), поточні ліки (фаза 4). Кнопка «Зберегти PDF»: A4, 1–3 сторінки, таблиця
показників за датами + список документів. PDF генерується локально.
- ✅ Від відкриття застосунку до екрана «Щитовидка» — не більше 3 дотиків.

### Фаза 3 — див. розділ 7

**Розпізнати.** На екрані додавання документа — перемикач «Розпізнати показники»
(видно, лише якщо в налаштуваннях збережено ключ API). Перед відправкою — діалог:
«Документ буде надіслано в Claude API (Anthropic) для розпізнавання. Anthropic не використовує ці дані для
навчання і за замовчуванням не зберігає їх після відповіді. Продовжити?» (docs/research/claude-api-notes.md, розд. 6).
**Екран перевірки:** зліва (або зверху на телефоні) — оригінал, справа — розпізнані рядки з
редагованими полями. Рядки з `confidence: 'low'` або без `biomarkerCode` підсвічено.
Зберігаються з `source: 'extracted'` і `verified: true` лише після натискання «Підтвердити».
- ✅ Без ключа API жоден запит до api.anthropic.com неможливий (перевіряє тест).

### Фаза 4

**Події та ліки.** Список «Зараз приймаю» / «Раніше». Форма: тип, назва, дати, доза, повʼязані
показники, для діагнозу — «Підтверджено лікарем».
На графіку показника пов'язані події з'являються як вертикальні лінії або смуги періоду
з підписом.

**Нагадування** (`domain/reminders.ts`):
- ручні: «нагадати про [показник/тип документа] через N місяців»;
- автоматичні пропозиції: після початку події `medication` із повʼязаним показником пропонуємо
  нагадування через 3 місяці (користувач погоджується чи відхиляє);
- показуються на Головній; «Зроблено» зсуває `nextDue`, «Пізніше» ставить `dismissedUntil`;
- кнопка «Додати в календар» експортує `.ics` (PWA на iOS не має надійних локальних сповіщень).

**Персональна норма** (`domain/baseline.ts`): якщо є ≥ 3 значень за 3 роки, беремо до 6 останніх;
коридор = медіана ± max(2 × 1,4826 × MAD, 5% медіани). Нове значення поза коридором, але в
нормі бланка → м'яка позначка «Незвично для вас». На графіку коридор показано пунктиром.
- ✅ Юніт-тести на граничні випадки: 0–2 значення, однакові значення, текстові значення.

**Параметри УЗД.** У формі показників для `imaging` пропонуються imaging-біомаркери з
відповідною зоною тіла (наприклад, об'єм часток щитовидки).

---

## 6. Резервна копія

**Формат файлу** `medkartka-YYYY-MM-DD.fhv`:

```
[4 байти magic "FHV1"]
[4 байти uint32 BE: довжина заголовка]
[заголовок JSON UTF-8]
[шифротекст]
```

Заголовок:
```json
{
  "format": 1,
  "createdAt": "2026-12-21T10:00:00Z",
  "appVersion": "0.1.0",
  "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt": "<base64 16B>" },
  "cipher": { "name": "AES-GCM", "iv": "<base64 12B>" }
}
```

Шифротекст = AES-GCM-256 від ZIP-архіву (fflate), у якому:
- `data.json` — `{ schemaVersion, profiles, documents, measurements, events, reminders, settings }`
  (усе, крім `files.blob` і `settings.apiKey`);
- `files/<fileId>` — бінарні файли; метадані файлів лежать у `data.json`.

Заголовок передається як `additionalData` у AES-GCM, тому підробку заголовка видно.

**UX бекапу:** пароль (мінімум 8 символів, двічі) і чекбокс «Я записала пароль; без нього
копію не відновити». Далі `navigator.share({ files })`, щоб зберегти в Файли, iCloud, Google Drive
чи Telegram; якщо Web Share недоступний — звичайне завантаження. Після цього оновлюється
`lastBackupAt`.

**Відновлення:** вибрати файл → пароль → прев'ю («3 профілі, 48 документів, 212 показників,
створено 21.12.2026») → «Замінити всі дані» (з підтвердженням). Злиття — поза обсягом v1.
Усе відновлення виконується в одній транзакції Dexie.

---

## 7. Розпізнавання (фаза 3)

```ts
interface ExtractedMeasurement {
  rawName: string;
  value: number | string;
  unit?: string;
  refLow?: number;
  refHigh?: number;
  refText?: string;
  flag?: 'L' | 'N' | 'H';
  biomarkerCode?: string;              // заповнює matching.ts, не модель
  confidence: 'high' | 'medium' | 'low';
}

interface ExtractionResult {
  documentKind?: DocumentKind;
  title?: string;
  date?: string;
  institution?: string;
  summary?: string;                    // 1–3 речення, без інтерпретацій і діагнозів
  measurements: ExtractedMeasurement[];
  warnings: string[];
}

interface Extractor {
  id: 'manual' | 'claude';
  extract(pages: Blob[], signal?: AbortSignal): Promise<ExtractionResult>;
}
```

**ClaudeExtractor** (деталі й джерела — docs/research/claude-api-notes.md)
- `POST https://api.anthropic.com/v1/messages` сирим `fetch` (без SDK), заголовки `x-api-key`,
  `anthropic-version: 2026-10-21`, `anthropic-dangerous-direct-browser-access: true`.
  Параметри `temperature`/`top_p`/`top_k` не надсилаються (у версії 2026-10-21 вони дають 400).
- Модель — у налаштуваннях: за замовчуванням `claude-haiku-5-5`, на вибір `claude-sonnet-5-5`.
  Для Sonnet 5.5 — серверний fallback на випадок відмови (`fallbacks: "default"`,
  `anthropic-beta: server-side-fallback-2026-07-01`). `output_config.effort: "low"`.
- Сторінки: зображення JPEG до 2000 px по довшій стороні (як зберігаємо; поточні моделі читають
  до 2576 px) або PDF як document-блок; блоки сторінок — перед текстом інструкції.
- Структурований вихід — `output_config.format` з `type: "json_schema"` і схемою `ExtractionResult`
  (усі обʼєкти з `additionalProperties: false`). Примусовий `tool_choice` не використовується:
  Sonnet 5.5 відповідає на нього 400. JSON береться з текстових блоків відповіді.
- Відповідь перевіряється власною схемою (`schemaIssues`): порушення верхнього рівня — помилка,
  окремі рядки показників, що не відповідають схемі, відкидаються з попередженням.
  Далі `sanitizeResult` (зірочка, кома, повтори шапки, дата друку — docs/research/lab-formats.md).
- Системна інструкція: «Витягни дані дослівно з бланка. Не вигадуй значень і норм. Не роби
  медичних висновків. Якщо поле нечитабельне — пропусти і додай warning.»
- Помилки → зрозуміле повідомлення українською; документ зберігається без показників:
  401/403 — ключ; 402 — баланс; 429 — «спробуйте за хвилину», але 429 з
  `error.details.error_code = enforced_spend_limit_reached` — стеля витрат рівня організації;
  400 «You have reached your specified API usage limits» — власний місячний ліміт у Console;
  `stop_reason: "refusal"` — відмова; `stop_reason: "max_tokens"` — документ задовгий;
  нерозбірлива відповідь — «неочікуваний формат»; мережа; скасування.

**Зіставлення** (`extract/matching.ts`): нормалізуємо назву (нижній регістр, без пунктуації та
зайвих пробілів, латинсько-кириличні двійники: «TТГ» → «ттг»), шукаємо точний збіг з aliases,
потім із `aliasOverrides` користувача, потім нечіткий збіг (відстань Левенштейна ≤ 2 для назв
довших за 5 символів) з `confidence: 'medium'`. Ручне зіставлення на екрані перевірки
зберігається в `aliasOverrides`.

---

## 8. Нефункціональні вимоги

| Категорія | Вимога |
|---|---|
| Приватність | Жодних запитів у рантаймі, крім розділу 7; шрифти й іконки вбудовані в збірку; CSP `default-src 'self'; connect-src 'self' https://api.anthropic.com; img-src 'self' blob: data:` |
| Продуктивність | Перше відкриття < 3 с на 4G; список із 300 документів прокручується плавно (віртуалізація від 100 елементів); розмір JS-бандла (gzip) < 400 КБ без pdf.js worker |
| Доступність | Шрифт ≥ 20px (дослідження Monash, docs/research/ui-references.md), масштаб шрифту в налаштуваннях (100/115/130%), тач-цілі ≥ 48px, WCAG AA, `aria-label` на іконках-кнопках |
| Надійність | Записи в БД транзакційні; помилки показуються toast-повідомленням, а не порожнім екраном; error boundary на кожній сторінці |
| Підтримка | iOS Safari 16.4+, Chrome Android 110+; портретна орієнтація в пріоритеті |
| Мова | Лише українська; формат дат `дд.мм.рррр`; десятковий роздільник — кома |

---

## 9. Тестування

- **Юніт (Vitest + fake-indexeddb):** flags, units, baseline, reminders, matching, search,
  backup round-trip (шифрування → дешифрування → однакові дані), помилка неправильного пароля,
  схема словника.
- **E2E (Playwright, viewport 390×844):** S1, S2, S3, S5, S6; перевірка відсутності зовнішніх
  мережевих запитів (`page.on('request')`).
- **Фікстури:** вигадані документи, згенеровані скриптом `tests/fixtures/make-fixtures.ts`
  (зображення бланка з вигаданими даними). Реальні документи з `samples/` — лише для ручної
  перевірки фази 3, ніколи в git.

---

## 10. Збірка і деплой

- `vite.config.ts`: `base: '/<repo-name>/'`.
- `.github/workflows/deploy.yml`: на push у `main` → `npm ci` → `npm run lint` → `npm run test`
  → `npm run build` → `actions/deploy-pages`.
- `.github/workflows/ci.yml`: на PR — lint, юніт- і e2e-тести.
- `.gitignore`: `node_modules`, `dist`, `samples/`, `*.fhv`, `.env*`.

---

## 11. Фази: що вважаємо «готово»

| Фаза | Обсяг | Готово, коли |
|---|---|---|
| 1. Цифрова папка | Розділи 2, 3, 5 (фаза 1), 6, 8, 10 | Усі ✅ фази 1 проходять; застосунок задеплоєно; мама додала 10 документів |
| 2. Показники | Розділ 4, 5 (фаза 2) | Усі ✅ фази 2 проходять; PDF для лікаря відкривається на iPhone і Android |
| 3. Розпізнавання | Розділ 7, 5 (фаза 3) | ≥ 95% значень правильні на 5–10 зразках із `samples/` (ручна перевірка, результат у PR) |
| 4. Контекст | Розділ 5 (фаза 4) | Усі ✅ фази 4 проходять |
