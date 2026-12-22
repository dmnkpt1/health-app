// Інструмент для структурованого виходу: модель «записує» результат через record_lab_result.
// Схема відповідає ExtractionResult (SPEC §7), але без biomarkerCode — його ставить matching.ts.
import { DOCUMENT_KINDS } from '@/data/documentKinds';

export const TOOL_NAME = 'record_lab_result';

export const SYSTEM_PROMPT = [
  'Витягни дані дослівно з бланка. Не вигадуй значень і норм. Не роби медичних висновків.',
  'Якщо поле нечитабельне — пропусти і додай warning.',
  `Запиши результат, викликавши інструмент ${TOOL_NAME} рівно один раз.`,
  'rawName, unit і refText переписуй так, як на бланку (мовою бланка). Числа — з крапкою як десятковим роздільником.',
  'Символи % і # у назві (NEUT%, LYM#) зберігай: це різні показники. Одиницю завжди виноси в unit.',
  'refLow/refHigh заповнюй лише якщо норма на бланку числова; інакше — refText.',
  'flag ставь лише якщо бланк сам позначає відхилення (L — нижче, H — вище, N — норма).',
  'date — дата дослідження у форматі YYYY-MM-DD. summary — 1–3 нейтральні речення про те, що це за документ, без інтерпретацій і діагнозів.',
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
      date: { type: 'string', description: 'Дата дослідження, YYYY-MM-DD' },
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
            refText: { type: 'string', description: 'Норма текстом, якщо вона не числова' },
            flag: { type: 'string', enum: ['L', 'N', 'H'] },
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
