# План фази 3 — Розпізнавання

Гілка `phase-3` від `phase-2`. SPEC §5 (фаза 3) і §7.

## Структура

```
src/extract/
  types.ts        контракт ExtractionResult / Extractor (SPEC §7)
  manual.ts       ManualExtractor (порожній результат — ручне введення)
  errors.ts       ExtractError з кодами → українські повідомлення (uk.recognize.errors)
  schema.ts       інструмент record_lab_result (JSON-схема), системна інструкція
  claude.ts       ClaudeExtractor: raw fetch до /v1/messages, sanitizeResult, повтор без tool_use
  encode.ts       сторінки → base64 (JPEG ≤ 1568 px; PDF як document-блок), лише в браузері
  matching.ts     нормалізація назв, аліаси → aliasOverrides → Левенштейн ≤ 2
  settings.ts     ключ/модель з налаштувань, aliasOverrides
src/components/ApiSettings.tsx   ключ API (password) і модель у Налаштуваннях
src/pages/ReviewExtraction.tsx   /documents/:id/review — оригінал + редаговані рядки, «Підтвердити»
src/lib/useWindowVirtual.ts      власна віртуалізація (замість @tanstack/react-virtual — ліміт бандла)
```

## Потік

1. Налаштування → «Розпізнавання документів»: ключ (тільки на пристрої, не в бекапі), модель
   (за замовчуванням `claude-haiku-5-5`).
2. Додати документ: перемикач «Розпізнати показники» — лише якщо ключ збережено.
3. «Зберегти» → діалог згоди «Документ буде надіслано в Claude API…» → документ зберігається →
   екран перевірки робить один запит (з кнопкою «Зупинити»).
4. Помилка → toast українською, документ лишається без показників.
5. Екран перевірки: оригінал зверху (на широкому екрані — зліва), рядки нижче; `confidence: 'low'`
   або без `biomarkerCode` — підсвічено. «Підтвердити» → `source: 'extracted'`, `verified: true`,
   `doc.extraction`, порожні summary/institution доповнюються. Ручне зіставлення → `aliasOverrides`.

## Схема БД

Без змін (поля `extraction`, `source`, `verified`, налаштування `apiKey`, `aliasOverrides` уже були
у версії 1 за SPEC §3). Додано лише ключ налаштувань `claudeModel`.

## Тести

- unit: `claude-extractor.test.ts` (msw, вигадані відповіді в `tests/fixtures/claude/`),
  `matching.test.ts`.
- e2e: `recognize.spec.ts` — без ключа немає перемикача і запитів; з ключем (запити перехоплює
  `page.route`) — згода, перевірка, підтвердження, aliasOverrides; помилка 401.
