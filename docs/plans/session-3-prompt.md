# Завдання для Claude Code — сесія 3

Виконуй ПІСЛЯ того, як закінчиш docs/plans/session-2-prompt.md.

## 0. Перенеси нові дослідження
Файли лежать поза репозиторієм, у `../inbox/` (тобто `~/Desktop/health-app/inbox/`):
`ios-pwa-notes.md`, `claude-api-notes.md`, `mom-test-plan.md`, `session-3-prompt.md`.
Скопіюй перші три в `docs/research/`, а цей файл — у `docs/plans/`, і закоміть у першу гілку нижче.

Базова гілка — як у session-2: `origin/main`, якщо `polish` уже змерджено, інакше `origin/polish`.
Кожен пункт — окрема гілка й PR через `gh pr create` з описом.

## 1. ios-storage-safety (найважливіше) — за docs/research/ios-pwa-notes.md, розділ 7
- Якщо застосунок відкрито не в режимі standalone (вкладка браузера), показувати помітне
  попередження: «Спершу встановіть застосунок на головний екран. Документи, додані у
  вкладці браузера, не з'являться в застосунку.» Кнопку «Додати документ» у вкладці
  вимкнути (з поясненням), перегляд дозволити. Узгодь з onboarding із сесії 2.
- Результат `navigator.storage.persist()` зберігати в налаштуваннях і показувати на екрані
  резервної копії; якщо `false` — плашка бекапу жовтіє вже через 14 днів, а не 30.
  Показувати `navigator.storage.estimate()` (скільки місця займають документи).
- Відновлення з'єднання з IndexedDB: ловити «Connection to Indexed Database server lost» /
  UnknownError, робити `db.close(); db.open()` і повторювати операцію один раз; якщо не
  вдалося — пропонувати перезавантажити сторінку. Перевіряти з'єднання на `visibilitychange`.
- `QuotaExceededError` → повідомлення «На телефоні закінчується місце», введена форма не губиться.
- Бекап: перед `navigator.share({files})` викликати `canShare`; якщо `false` — завантаження
  через `<a download>`. MIME `.fhv` — `application/octet-stream`.
- Камера: HEIC конвертувати в JPEG через canvas; `capture="environment"` лише для «Сфотографувати».
- Тести на все, що можна перевірити в Playwright (WebKit і Chromium).

## 2. claude-api-update — за docs/research/claude-api-notes.md, «Що змінити в SPEC»
- Онови docs/SPEC.md, розділ 7, і код ClaudeExtractor:
  модель за замовчуванням `claude-haiku-5-5`, вибір `claude-sonnet-5-5` у налаштуваннях;
  структурований вихід через `output_config.format` (`type: "json_schema"`) замість
  примусового `tool_choice`; `anthropic-version: 2026-10-21`;
  розмір зображення до 2000 px (ми вже так зберігаємо), без додаткового зменшення до 1568;
  обробка 400 «You have reached your specified API usage limits» (зрозуміле повідомлення
  українською), відрізняти звичайний 429 від `enforced_spend_limit_reached`,
  обробка `stop_reason: "refusal"` і `"max_tokens"`;
  перевірка відповіді власною схемою.
- Текст діалогу згоди з claude-api-notes.md, розділ 6.
- Тести на замоканих відповідях (msw) для кожного випадку. Реальних запитів не роби.

## 3. test-checklist — зроби з docs/research/mom-test-plan.md GitHub issue-шаблон
`.github/ISSUE_TEMPLATE/device-check.md` з чеклістом ручної перевірки (iPhone / Android),
щоб після кожного релізу відкривати issue і відмічати пункти.

Правила — як у docs/plans/overnight-prompt.md.
