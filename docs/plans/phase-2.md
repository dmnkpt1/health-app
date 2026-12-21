# План фази 2 — Показники

Обсяг: SPEC розділ 4 і 5 (фаза 2). Гілка `phase-2` від `phase-1`, PR у `phase-1`.

## Нові файли

```
src/data/biomarkers.json        # стартовий словник, 28 записів, схема SPEC §4 (без референсних меж)
src/data/biomarkers.ts          # типи Biomarker, індекс за code, підписи категорій
src/data/biomarkerAreas.ts      # категорія/код → зони тіла (для «Показати лікарю»)
src/domain/numbers.ts           # «4,5» = 4.5; формат з комою
src/domain/units.ts             # нормалізація одиниць, переведення в canonicalUnit (лише для графіка)
src/domain/flags.ts             # L/N/H з меж бланка, інакше позначка бланка; розбір «< 5,0»
src/domain/biomarkerSearch.ts   # пошук по names + aliases («ферит», «ferritin» → FERRITIN)
src/domain/series.ts            # ряди для графіка й списку: ключ показника, канонічні значення,
                                # тренд ↑↓=, сегменти смуги норми, «Варто звернути увагу»
src/domain/doctorTopics.ts      # теми «Показати лікарю» і що до них входить
src/db/repositories/measurements.ts
src/pdf/pdfWriter.ts            # мінімальний PDF-writer: JPEG-сторінки A4 (без залежностей і шрифтів)
src/pdf/doctorReport.ts         # розкладка звіту (чиста функція) + малювання на canvas
src/pages/MeasurementsForm.tsx  # «Додати показники» для документа lab/imaging
src/pages/Biomarkers.tsx        # список за категоріями, закріплені зверху
src/pages/BiomarkerView.tsx     # графік Recharts + таблиця
src/pages/DoctorMode.tsx, DoctorTopic.tsx
src/components/Sparkline.tsx, FlagBadge.tsx, AttentionBlock.tsx
```

## Схема БД

Без змін (таблиця `measurements` уже є у версії 1). Нове налаштування `pinnedBiomarkers`
(`{ [profileId]: string[] }`) — це рядок у `settings`, міграція не потрібна.
Зміна дати документа оновлює дату його показників (одна транзакція).

## Рішення

- PDF для лікаря: сторінки малюються на canvas (системний шрифт із кирилицею) → JPEG →
  власний мінімальний PDF-writer. Без jsPDF/pdf-lib і без вбудовування TTF-шрифтів; текст у PDF не
  виділяється, зате працює повністю офлайн і однаково на iOS та Android.
- Показники без словника (вільна назва) теж видно у списку — у групі «Інші», ключ `raw:<назва>`.
- Sparkline — власний SVG (легкий), Recharts — лише на екрані показника (лінива сторінка).
