// Структурований вихід (SPEC §7): output_config.format з JSON-схемою — відповідь моделі гарантовано
// відповідає схемі (docs/research/claude-api-notes.md, розд. 3). Схема відповідає ExtractionResult,
// але без biomarkerCode — його ставить matching.ts. У схемі лише назви полів, жодних даних:
// Anthropic кешує схему до 24 годин окремо від повідомлень.
import { DOCUMENT_KINDS } from '@/data/documentKinds';

export const SYSTEM_PROMPT = [
  'Витягни дані дослівно з бланка. Не вигадуй значень і норм. Не роби медичних висновків.',
  'Якщо поле нечитабельне — пропусти і додай warning.',
  'Відповідай лише JSON за заданою схемою.',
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

export const USER_PROMPT = 'Розпізнай цей медичний документ.';

/** Схема одного показника. Підмножина JSON Schema, яку приймає structured outputs. */
const MEASUREMENT_SCHEMA = {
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
  additionalProperties: false,
} as const;

export const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    documentKind: { type: 'string', enum: DOCUMENT_KINDS, description: 'Тип документа' },
    title: { type: 'string', description: 'Назва дослідження з бланка' },
    date: { type: 'string', description: 'Дата дослідження (взяття матеріалу), YYYY-MM-DD. Не дата друку.' },
    printDate: { type: 'string', description: 'Дата друку бланка, YYYY-MM-DD, якщо надрукована окремо' },
    institution: { type: 'string', description: 'Лабораторія чи заклад' },
    summary: { type: 'string', description: '1–3 нейтральні речення без висновків' },
    measurements: { type: 'array', items: MEASUREMENT_SCHEMA },
    warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['measurements', 'warnings'],
  additionalProperties: false,
} as const;

// ——— Перевірка відповіді власною схемою ———
// Structured outputs гарантує формат, але відповідь усе одно перевіряємо самі: помилка
// в API, проксі чи майбутня зміна не повинні тихо потрапити в базу.

type Schema = {
  type?: string;
  enum?: readonly unknown[];
  anyOf?: readonly Schema[];
  properties?: Record<string, Schema>;
  required?: readonly string[];
  additionalProperties?: boolean;
  items?: Schema;
};

/** Повертає шляхи порушень (порожній масив — відповідь відповідає схемі). */
export function schemaIssues(value: unknown, schema: Schema = EXTRACTION_SCHEMA as Schema, path = '$'): string[] {
  if (schema.anyOf) {
    return schema.anyOf.some((s) => schemaIssues(value, s, path).length === 0) ? [] : [`${path}: none of anyOf`];
  }
  const issues: string[] = [];
  switch (schema.type) {
    case 'object': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return [`${path}: expected object`];
      const o = value as Record<string, unknown>;
      for (const r of schema.required ?? []) if (!(r in o)) issues.push(`${path}.${r}: required`);
      for (const [k, v] of Object.entries(o)) {
        const sub = schema.properties?.[k];
        if (!sub) {
          if (schema.additionalProperties === false) issues.push(`${path}.${k}: not allowed`);
          continue;
        }
        issues.push(...schemaIssues(v, sub, `${path}.${k}`));
      }
      return issues;
    }
    case 'array':
      if (!Array.isArray(value)) return [`${path}: expected array`];
      value.forEach((v, i) => issues.push(...schemaIssues(v, schema.items ?? {}, `${path}[${i}]`)));
      return issues;
    case 'string':
      if (typeof value !== 'string') return [`${path}: expected string`];
      break;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) return [`${path}: expected number`];
      break;
  }
  if (schema.enum && !schema.enum.includes(value)) issues.push(`${path}: not in enum`);
  return issues;
}
