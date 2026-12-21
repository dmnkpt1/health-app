// ClaudeExtractor — розпізнавання бланка через Claude API (SPEC §7).
// Запит іде лише після явної згоди користувача і лише за наявності ключа API.
// Застосунок — статичний PWA без бекенду, тому браузер звертається до API напряму
// (заголовок anthropic-dangerous-direct-browser-access): ключ зберігається тільки на пристрої.
import { DOCUMENT_KINDS } from '@/data/documentKinds';
import type { DocumentKind } from '@/db/types';
import { isIsoDate } from '@/domain/dates';
import { parseNumber } from '@/domain/numbers';
import { ExtractError } from './errors';
import { RECORD_TOOL, SYSTEM_PROMPT, TOOL_NAME, USER_PROMPT } from './schema';
import type { Confidence, ExtractedMeasurement, ExtractionResult, Extractor } from './types';

export const API_URL = 'https://api.anthropic.com/v1/messages';
export const API_VERSION = '2023-06-01';
/** Актуальна модель Haiku (звірено з документацією Anthropic, грудень 2026). */
export const DEFAULT_MODEL = 'claude-haiku-5-5';
/** Довша сторона зображення для API (SPEC §7). */
export const MAX_API_IMAGE_SIDE = 1568;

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
    max_tokens: 16000,
    system: SYSTEM_PROMPT,
    tools: [RECORD_TOOL],
    // Примусовий tool_choice ("tool"/"any") нові моделі відхиляють з 400, тож — "auto"
    // з явною інструкцією в промпті; відсутність виклику перевіряємо нижче.
    tool_choice: { type: 'auto', disable_parallel_tool_use: true },
    messages: [{ role: 'user', content }],
  };
}

function httpError(status: number, message?: string): ExtractError {
  if (status === 401 || status === 403) return new ExtractError('auth', message);
  if (status === 429) return new ExtractError('rate-limit', message);
  if (status === 413) return new ExtractError('too-large', message);
  if (status === 529 || status === 503) return new ExtractError('overloaded', message);
  if (status === 400) return new ExtractError('bad-request', message);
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
    const body = JSON.stringify(buildRequestBody(this.model, encoded));
    // "auto" не гарантує виклику інструмента — одна повторна спроба.
    for (let attempt = 0; attempt < 2; attempt++) {
      const json = await this.post(body, signal);
      if (json.stop_reason === 'refusal') throw new ExtractError('refusal');
      const call = (json.content ?? []).find((b) => b.type === 'tool_use' && b.name === TOOL_NAME);
      if (call) return sanitizeResult(call.input);
    }
    throw new ExtractError('no-result');
  }

  private async post(body: string, signal?: AbortSignal): Promise<ApiResponse> {
    let res: Response;
    try {
      res = await this.fetchImpl(API_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': API_VERSION,
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body,
        signal,
      });
    } catch (e) {
      if (signal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) throw new ExtractError('aborted');
      throw new ExtractError('network');
    }
    let json: ApiResponse & { error?: { message?: string } };
    try {
      json = await res.json();
    } catch {
      throw res.ok ? new ExtractError('server') : httpError(res.status);
    }
    if (!res.ok) throw httpError(res.status, json?.error?.message);
    return json;
  }
}

interface ApiResponse {
  stop_reason?: string;
  content?: { type: string; name?: string; input?: unknown }[];
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === 'number' ? (Number.isFinite(v) ? v : undefined) : typeof v === 'string' ? parseNumber(v) : undefined);
const CONF: Confidence[] = ['high', 'medium', 'low'];

/** Перевіряємо вихід моделі самі: усе підозріле відкидаємо або позначаємо низькою впевненістю. */
export function sanitizeResult(input: unknown): ExtractionResult {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const warnings = Array.isArray(o.warnings) ? o.warnings.filter((w): w is string => typeof w === 'string' && !!w.trim()) : [];
  const date = str(o.date);
  if (date && !isIsoDate(date)) warnings.push(`Дату «${date}» не вдалося розпізнати.`);
  const measurements: ExtractedMeasurement[] = [];
  for (const raw of Array.isArray(o.measurements) ? o.measurements : []) {
    if (!raw || typeof raw !== 'object') continue;
    const m = raw as Record<string, unknown>;
    const rawName = str(m.rawName);
    const value = typeof m.value === 'number' && Number.isFinite(m.value) ? m.value : str(m.value);
    if (!rawName || value === undefined) continue;
    const flag = m.flag === 'L' || m.flag === 'N' || m.flag === 'H' ? m.flag : undefined;
    measurements.push({
      rawName,
      value: typeof value === 'string' ? (parseNumber(value) ?? value) : value,
      unit: str(m.unit),
      refLow: num(m.refLow),
      refHigh: num(m.refHigh),
      refText: str(m.refText),
      flag,
      confidence: CONF.includes(m.confidence as Confidence) ? (m.confidence as Confidence) : 'low',
    });
  }
  const kind = str(o.documentKind);
  return {
    documentKind: kind && (DOCUMENT_KINDS as string[]).includes(kind) ? (kind as DocumentKind) : undefined,
    title: str(o.title),
    date: date && isIsoDate(date) ? date : undefined,
    institution: str(o.institution),
    summary: str(o.summary),
    measurements,
    warnings,
  };
}

/** Кодування сторінки в браузері: фото зменшуємо до 1568 px, PDF надсилаємо як є. */
export const defaultEncoder: PageEncoder = async (page) => {
  const { encodePageInBrowser } = await import('./encode');
  return encodePageInBrowser(page);
};
