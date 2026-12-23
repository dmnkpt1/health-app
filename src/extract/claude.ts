// ClaudeExtractor — розпізнавання бланка через Claude API (SPEC §7, docs/research/claude-api-notes.md).
// Запит іде лише після явної згоди користувача і лише за наявності ключа API.
// Застосунок — статичний PWA без бекенду, тому браузер звертається до API напряму
// (заголовок anthropic-dangerous-direct-browser-access): ключ зберігається тільки на пристрої.
// SDK не використовуємо: один запит, а бандл обмежений 420 КБ (SPEC §8).
import { MAX_IMAGE_SIDE } from '@/files/image';
import { uk } from '@/i18n/uk';
import { ExtractError } from './errors';
import { sanitizeResult } from './sanitize';
import { EXTRACTION_SCHEMA, schemaIssues, SYSTEM_PROMPT, USER_PROMPT } from './schema';
import type { ExtractionResult, Extractor } from './types';

export { sanitizeResult };

export const API_URL = 'https://api.anthropic.com/v1/messages';
/** Найновіша версія API. Відмінності від 2023-06-01, що нас стосуються, — лише заборона temperature/top_p/top_k, яких ми не шлемо. */
export const API_VERSION = '2026-10-21';

/** Моделі на вибір у налаштуваннях (ідентифікатори звірено з документацією Anthropic, грудень 2026). */
export const CLAUDE_MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5'] as const;
export type ClaudeModel = (typeof CLAUDE_MODELS)[number];
export const DEFAULT_MODEL: ClaudeModel = 'claude-haiku-5-5';
export const isClaudeModel = (m: unknown): m is ClaudeModel => (CLAUDE_MODELS as readonly unknown[]).includes(m);

/**
 * Sonnet 5.5 може відмовити з міркувань безпеки (stop_reason "refusal"). Серверний fallback
 * сам повторює той самий запит на іншій моделі в межах одного виклику. Для Haiku 5.5 його немає.
 */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/**
 * Довша сторона зображення для API. Поточні моделі читають до 2576 px; ми надсилаємо стільки,
 * скільки зберігаємо (2000 px), без додаткового зменшення — дрібний шрифт бланка читається краще.
 */
export const MAX_API_IMAGE_SIDE = MAX_IMAGE_SIDE;

export interface EncodedPage {
  kind: 'image' | 'pdf';
  mediaType: string;
  /** base64 без префікса data: і без переносів рядків */
  data: string;
}

export type PageEncoder = (page: Blob) => Promise<EncodedPage>;

export interface ClaudeExtractorOptions {
  apiKey: string;
  model?: string;
  encode?: PageEncoder;
  fetchImpl?: typeof fetch;
}

type ContentBlock =
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }
  | { type: 'document'; source: { type: 'base64'; media_type: 'application/pdf'; data: string } }
  | { type: 'text'; text: string };

export function buildRequestBody(model: string, pages: EncodedPage[]) {
  const content: ContentBlock[] = pages.map((p) =>
    p.kind === 'pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.data } }
      : { type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.data } },
  );
  content.push({ type: 'text', text: USER_PROMPT });
  return {
    model,
    // Разом із міркуваннями моделі (thinking у Haiku/Sonnet 5.5 увімкнене) — із запасом.
    max_tokens: 16000,
    system: SYSTEM_PROMPT,
    output_config: {
      // Дослівне переписування бланка не потребує глибоких міркувань.
      effort: 'low',
      format: { type: 'json_schema', schema: EXTRACTION_SCHEMA },
    },
    ...(model === 'claude-sonnet-5-5' ? { fallbacks: 'default' } : {}),
    messages: [{ role: 'user', content }],
  };
}

interface ApiErrorBody {
  error?: { type?: string; message?: string; details?: { error_code?: string } };
}

/** Власний місячний ліміт у Console — 400 без окремого коду; текст — єдина ознака (див. нижче). */
const OWN_SPEND_LIMIT = /^You have reached your specified API usage limits/i;

export function httpError(status: number, body?: ApiErrorBody): ExtractError {
  const message = body?.error?.message;
  const code = body?.error?.details?.error_code;
  if (status === 401 || status === 403) return new ExtractError('auth', message);
  if (status === 402) return new ExtractError('billing', message);
  if (status === 429) {
    // Стеля витрат рівня організації — не «спробуйте за хвилину».
    return new ExtractError(code === 'enforced_spend_limit_reached' ? 'tier-limit' : 'rate-limit', message);
  }
  if (status === 413) return new ExtractError('too-large', message);
  if (status === 529 || status === 503) return new ExtractError('overloaded', message);
  if (status === 400) {
    // Документація радить не розбирати текст помилок, але для власного ліміту витрат окремого
    // error_code немає. Якщо текст зміниться, користувач побачить загальне повідомлення для 400,
    // де ліміт витрат теж названо як можливу причину.
    if (message && OWN_SPEND_LIMIT.test(message)) return new ExtractError('spend-limit', message);
    return new ExtractError('bad-request', message);
  }
  return new ExtractError('server', message);
}

export class ClaudeExtractor implements Extractor {
  readonly id = 'claude' as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly encode: PageEncoder;
  private readonly fetchImpl: typeof fetch;

  constructor(o: ClaudeExtractorOptions) {
    this.apiKey = o.apiKey.trim();
    this.model = o.model?.trim() || DEFAULT_MODEL;
    this.encode = o.encode ?? defaultEncoder;
    this.fetchImpl = o.fetchImpl ?? ((...a) => fetch(...a));
  }

  async extract(pages: Blob[], signal?: AbortSignal): Promise<ExtractionResult> {
    // Без ключа — жодного запиту до api.anthropic.com (SPEC §5, фаза 3).
    if (!this.apiKey) throw new ExtractError('no-key');
    const encoded = await Promise.all(pages.map((p) => this.encode(p)));
    const body = buildRequestBody(this.model, encoded);
    const json = await this.post(JSON.stringify(body), 'fallbacks' in body, signal);

    // Відмова й обрізана відповідь — до читання content: JSON там може не відповідати схемі.
    if (json.stop_reason === 'refusal') throw new ExtractError('refusal');
    if (json.stop_reason === 'max_tokens') throw new ExtractError('truncated');

    // Відповідь structured outputs — JSON у текстових блоках (блоки thinking пропускаємо).
    const text = (json.content ?? [])
      .filter((b) => b.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text)
      .join('');
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new ExtractError('invalid-response');
    }
    return validateAndSanitize(parsed);
  }

  private async post(body: string, withFallback: boolean, signal?: AbortSignal): Promise<ApiResponse> {
    let res: Response;
    try {
      res = await this.fetchImpl(API_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': API_VERSION,
          'anthropic-dangerous-direct-browser-access': 'true',
          ...(withFallback ? { 'anthropic-beta': FALLBACK_BETA } : {}),
        },
        body,
        signal,
      });
    } catch (e) {
      if (signal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) throw new ExtractError('aborted');
      throw new ExtractError('network');
    }
    let json: ApiResponse & ApiErrorBody;
    try {
      json = await res.json();
    } catch {
      throw res.ok ? new ExtractError('server') : httpError(res.status);
    }
    if (!res.ok) throw httpError(res.status, json);
    return json;
  }
}

/**
 * Перевірка власною схемою: порушена структура верхнього рівня — помилка; окремі рядки
 * показників, що не відповідають схемі, відкидаються з попередженням (решту зберігаємо).
 */
export function validateAndSanitize(parsed: unknown): ExtractionResult {
  const issues = schemaIssues(parsed);
  const badRows = new Set<number>();
  for (const i of issues) {
    const m = /^\$\.measurements\[(\d+)\]/.exec(i);
    if (m) badRows.add(Number(m[1]));
    else throw new ExtractError('invalid-response', issues.join('; '));
  }
  const o = parsed as { measurements: unknown[]; warnings: string[] };
  if (!badRows.size) return sanitizeResult(o);
  const result = sanitizeResult({ ...o, measurements: o.measurements.filter((_, i) => !badRows.has(i)) });
  result.warnings.push(uk.recognize.droppedRows(badRows.size));
  return result;
}

interface ApiResponse {
  stop_reason?: string;
  content?: { type: string; text?: string }[];
}

/** Кодування сторінки в браузері: фото понад 2000 px зменшуємо, PDF надсилаємо як є. */
export const defaultEncoder: PageEncoder = async (page) => {
  const { encodePageInBrowser } = await import('./encode');
  return encodePageInBrowser(page);
};
