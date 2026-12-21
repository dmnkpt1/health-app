// Інструмент для структурованого виходу: модель «записує» результат через record_lab_result.
// Схема відповідає ExtractionResult (SPEC §7), але без biomarkerCode — його ставить matching.ts.
import { DOCUMENT_KINDS } from '@/data/documentKinds';

export const TOOL_NAME = 'record_lab_result';

export const SYSTEM_PROMPT = [
  'Витягни дані дослівно з бланка. Не вигадуй значень і норм. Не роби медичних висновків.',
  'Якщо поле нечитабельне — пропусти і додай warning.',
  `Запиши результат, викликавши інструмент ${TOOL_NAME} рівно один раз.`,
  'rawName, unit і refText переписуй так, як на бланку (мовою бланка).',
  'Символи % і # у назві (NEUT%, LYM#) зберігай: це різні показники. Одиницю завжди виноси в unit.',
  'Десятковий роздільник на бланку — крапка або кома: «4,5» і «4.5» — те саме число 4.5. У числових полях пиши крапку.',
  'refLow/refHigh заповнюй лише якщо норма на бланку числова; інакше — refText.',
  'Блоки «Інтерпретація результатів» і пояснення порогів — це не норма: не переноси їх у refLow, refHigh чи refText.',
  'flag ставь лише якщо бланк сам позначає відхилення: L — нижче, H — вище, N — норма.',
  'Зірочка * після значення («71.06*») означає відхилення без напрямку: value — число без зірочки, flag — "*".',
  'Бланк може мати кілька сторінок, і шапка (пацієнт, номер і дата замовлення) повторюється на кожній. Шапка — не показники. Кожен показник записуй один раз.',
  'date — дата дослідження (взяття матеріалу) у форматі YYYY-MM-DD, не «Дата друку» і не дата народження. Дату друку, якщо є, запиши окремо в printDate.',
  'Не переписуй ПІБ, дату народження та інші особисті дані пацієнта ні в які поля.',
  'summary — 1–3 нейтральні речення про те, що це за документ, без інтерпретацій і діагнозів.',
  'confidence: high — чітко прочитано; medium — є сумнів; low — погано читається.',
].join('\n');

export const USER_PROMPT = `Розпізнай цей медичний документ і виклич ${TOOL_NAME}.`;

export const RECORD_TOOL = {
  name: TOOL_NAME,
  description:
    'Записує дані, дослівно переписані з медичного бланка: метадані документа і таблицю показників. Викликається рівно один раз.',
  input_schema: {
    type: 'object',
    properties: {
      documentKind: { type: 'string', enum: DOCUMENT_KINDS, description: 'Тип документа' },
      title: { type: 'string', description: 'Назва дослідження з бланка' },
      date: { type: 'string', description: 'Дата дослідження (взяття матеріалу), YYYY-MM-DD. Не дата друку.' },
      printDate: { type: 'string', description: 'Дата друку бланка, YYYY-MM-DD, якщо надрукована окремо' },
      institution: { type: 'string', description: 'Лабораторія чи заклад' },
      summary: { type: 'string', description: '1–3 нейтральні речення без висновків' },
      measurements: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            rawName: { type: 'string', description: 'Назва показника як на бланку' },
            value: { anyOf: [{ type: 'number' }, { type: 'string' }], description: 'Число або текст («негативно»)' },
            unit: { type: 'string' },
            refLow: { type: 'number' },
            refHigh: { type: 'number' },
            refText: { type: 'string', description: 'Норма текстом, якщо вона не числова. Не «Інтерпретація результатів».' },
            flag: { type: 'string', enum: ['L', 'N', 'H', '*'], description: 'Лише позначка з бланка; * — відхилення без напрямку' },
            confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          },
          required: ['rawName', 'value', 'confidence'],
        },
      },
      warnings: { type: 'array', items: { type: 'string' } },
    },
    required: ['measurements', 'warnings'],
  },
} as const;
