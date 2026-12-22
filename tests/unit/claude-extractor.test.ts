import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { readFileSync } from 'node:fs';
import { API_URL, API_VERSION, ClaudeExtractor, DEFAULT_MODEL, MAX_API_IMAGE_SIDE, sanitizeResult, validateAndSanitize, type PageEncoder } from '@/extract/claude';
import { EXTRACTION_SCHEMA, schemaIssues } from '@/extract/schema';
import { getModel } from '@/extract/settings';
import { ExtractError } from '@/extract/errors';
import { createClaudeExtractor } from '@/extract/settings';
import { setSetting } from '@/db/repositories/settings';
import { resetDb } from './helpers';

const fixture = (n: string) => JSON.parse(readFileSync(`tests/fixtures/claude/${n}.json`, 'utf8'));

// Кожен запит до api.anthropic.com записуємо; будь-який інший запит — помилка тесту.
const seen: { headers: Headers; body: Record<string, unknown> }[] = [];
let reply: () => Response = () => HttpResponse.json(fixture('success'));
const server = setupServer(
  http.post(API_URL, async ({ request }) => {
    seen.push({ headers: request.headers, body: (await request.json()) as Record<string, unknown> });
    return reply();
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  seen.length = 0;
  reply = () => HttpResponse.json(fixture('success'));
});
afterAll(() => server.close());
beforeEach(resetDb);

// У Node немає canvas — підставляємо простий кодувальник (base64 як є).
const encode: PageEncoder = async (b) => ({
  kind: b.type === 'application/pdf' ? 'pdf' : 'image',
  mediaType: b.type,
  data: Buffer.from(await b.arrayBuffer()).toString('base64'),
});
const jpeg = new Blob([readFileSync('tests/fixtures/files/page-1.jpg')], { type: 'image/jpeg' });
const pdf = new Blob([readFileSync('tests/fixtures/files/thyroid.pdf')], { type: 'application/pdf' });
const make = (apiKey = 'sk-ant-fake-key', model?: string) => new ClaudeExtractor({ apiKey, encode, model });

describe('ClaudeExtractor — без ключа (SPEC ✅)', () => {
  it('без ключа API жоден запит до api.anthropic.com неможливий', async () => {
    await expect(make('').extract([jpeg])).rejects.toMatchObject({ code: 'no-key' });
    await expect(make('   ').extract([jpeg])).rejects.toMatchObject({ code: 'no-key' });
    await expect(createClaudeExtractor()).rejects.toMatchObject({ code: 'no-key' });
    expect(seen).toHaveLength(0);
  });

  it('з ключем у налаштуваннях — один запит', async () => {
    await setSetting('apiKey', 'sk-ant-fake-key');
    const ex = await createClaudeExtractor();
    expect(ex.model).toBe(DEFAULT_MODEL);
    await new ClaudeExtractor({ apiKey: 'sk-ant-fake-key', model: ex.model, encode }).extract([jpeg]);
    expect(seen).toHaveLength(1);
  });
});

describe('ClaudeExtractor — запит (SPEC §7, claude-api-notes.md)', () => {
  it('structured outputs instead of a forced tool; API 2026-10-21; page blocks before the text', async () => {
    await make().extract([jpeg, pdf]);
    const { headers, body } = seen[0]!;
    expect(headers.get('x-api-key')).toBe('sk-ant-fake-key');
    expect(headers.get('anthropic-version')).toBe('2026-10-21');
    expect(API_VERSION).toBe('2026-10-21');
    expect(headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
    expect(headers.get('anthropic-beta')).toBeNull();
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body.system).toContain('Не вигадуй значень і норм');
    expect(body.output_config).toEqual({ effort: 'low', format: { type: 'json_schema', schema: EXTRACTION_SCHEMA } });
    expect(body).not.toHaveProperty('tools');
    expect(body).not.toHaveProperty('tool_choice');
    expect(body).not.toHaveProperty('fallbacks');
    for (const k of ['temperature', 'top_p', 'top_k']) expect(body).not.toHaveProperty(k);
    const content = (body.messages as { content: { type: string; source?: { media_type: string; data: string } }[] }[])[0]!.content;
    expect(content.map((c) => c.type)).toEqual(['image', 'document', 'text']);
    expect(content[1]!.source!.media_type).toBe('application/pdf');
    expect(content[0]!.source!.data).not.toMatch(/\s/);
  });

  it('Sonnet 5.5: server-side fallback on refusal (beta header + fallbacks: "default")', async () => {
    await make('sk-ant-fake-key', 'claude-sonnet-5-5').extract([jpeg]);
    const { headers, body } = seen[0]!;
    expect(body.model).toBe('claude-sonnet-5-5');
    expect(body.fallbacks).toBe('default');
    expect(headers.get('anthropic-beta')).toBe('server-side-fallback-2026-07-01');
  });

  it('every object in the output schema forbids extra properties (required by structured outputs)', () => {
    const walk = (s: Record<string, unknown>): void => {
      if (s.type === 'object') expect(s.additionalProperties).toBe(false);
      for (const v of Object.values(s)) if (v && typeof v === 'object') walk(v as Record<string, unknown>);
    };
    walk(EXTRACTION_SCHEMA as unknown as Record<string, unknown>);
  });

  it('images are sent at the stored size (2000 px), not reduced to 1568', () => {
    expect(MAX_API_IMAGE_SIDE).toBe(2000);
  });

  it('parses JSON from the text block (thinking blocks skipped) and sanitizes it', async () => {
    const r = await make().extract([jpeg]);
    expect(r).toMatchObject({ documentKind: 'lab', date: '2026-05-03', title: 'Гормони щитовидної залози' });
    expect(r.measurements).toHaveLength(4); // рядок без назви відкинуто
    expect(r.measurements[1]!.value).toBe(14.2); // «14,2» → число
    expect(r.measurements[3]).toMatchObject({ value: 'негативно', confidence: 'low' });
    expect(r.warnings).toEqual(['Нижній рядок таблиці нечитабельний.']);
    expect(seen).toHaveLength(1);
  });

  it('text that is not JSON → invalid-response, without a second request', async () => {
    reply = () => HttpResponse.json(fixture('not-json'));
    await expect(make().extract([jpeg])).rejects.toMatchObject({ code: 'invalid-response' });
    expect(seen).toHaveLength(1);
  });

  it('stop_reason "max_tokens" → truncated; "refusal" → refusal', async () => {
    reply = () => HttpResponse.json(fixture('max-tokens'));
    await expect(make().extract([jpeg])).rejects.toMatchObject({ code: 'truncated' });
    reply = () => HttpResponse.json(fixture('refusal'));
    await expect(make().extract([jpeg])).rejects.toMatchObject({ code: 'refusal' });
  });

  it.each([
    [401, 'authentication_error', undefined, 'invalid x-api-key', 'auth'],
    [403, 'permission_error', undefined, 'fake', 'auth'],
    [402, 'billing_error', undefined, 'Your credit balance is too low', 'billing'],
    [429, 'rate_limit_error', undefined, 'Number of requests has exceeded your rate limit', 'rate-limit'],
    [429, 'rate_limit_error', 'enforced_spend_limit_reached', 'fake', 'tier-limit'],
    [400, 'invalid_request_error', undefined, 'You have reached your specified API usage limits. You will regain access on 2027-01-01.', 'spend-limit'],
    [400, 'invalid_request_error', undefined, 'max_tokens: Field required', 'bad-request'],
    [413, 'request_too_large', undefined, 'fake', 'too-large'],
    [500, 'api_error', undefined, 'fake', 'server'],
    [529, 'overloaded_error', undefined, 'fake', 'overloaded'],
  ])('HTTP %i %s %s → %s', async (status, type, errorCode, message, code) => {
    reply = () =>
      HttpResponse.json({ type: 'error', error: { type, message, ...(errorCode ? { details: { error_code: errorCode } } : {}) } }, { status });
    await expect(make().extract([jpeg])).rejects.toMatchObject({ code });
  });

  it('network failure', async () => {
    reply = () => HttpResponse.error();
    await expect(make().extract([jpeg])).rejects.toMatchObject({ code: 'network' });
  });

  it('abort → aborted', async () => {
    const ac = new AbortController();
    ac.abort();
    const err = await make().extract([jpeg], ac.signal).catch((e) => e);
    expect(err).toBeInstanceOf(ExtractError);
    expect(err.code).toBe('aborted');
  });
});

describe('own schema check of the response', () => {
  it('schemaIssues', () => {
    expect(schemaIssues({ measurements: [], warnings: [] })).toEqual([]);
    expect(schemaIssues({ measurements: [] })).toEqual(['$.warnings: required']);
    expect(schemaIssues({ measurements: [], warnings: [], secret: 1 })).toEqual(['$.secret: not allowed']);
    expect(schemaIssues({ measurements: [{ rawName: 'X', value: true, confidence: 'high' }], warnings: [] })).toEqual(['$.measurements[0].value: none of anyOf']);
    expect(schemaIssues({ documentKind: 'xray', measurements: [], warnings: [] })).toEqual(['$.documentKind: not in enum']);
  });
  it('top-level violation → invalid-response', () => {
    expect(() => validateAndSanitize({ measurements: 'nope', warnings: [] })).toThrow(ExtractError);
    expect(() => validateAndSanitize([])).toThrow(ExtractError);
  });
  it('bad measurement rows are dropped with a warning, the rest is kept', () => {
    const r = validateAndSanitize({
      measurements: [
        { rawName: 'ТТГ', value: 2.1, unit: 'мМО/л', confidence: 'high' },
        { rawName: 'Феритин', value: 12, refLow: '13', confidence: 'high' },
        { rawName: 'Т4', value: 14, confidence: 'certain' },
      ],
      warnings: [],
    });
    expect(r.measurements.map((m) => m.rawName)).toEqual(['ТТГ']);
    expect(r.warnings).toEqual(['2 рядки відкинуто: неочікуваний формат. Перевірте з оригіналом.']);
  });
});

describe('model setting', () => {
  it('Haiku by default; only the two supported models are accepted', async () => {
    expect(await getModel()).toBe('claude-haiku-5-5');
    await setSetting('claudeModel', 'claude-sonnet-5-5');
    expect(await getModel()).toBe('claude-sonnet-5-5');
    await setSetting('claudeModel', 'claude-3-old-typo');
    expect(await getModel()).toBe(DEFAULT_MODEL);
  });
});

describe('sanitizeResult', () => {
  it('drops unknown kinds and bad dates with a warning', () => {
    const r = sanitizeResult({ documentKind: 'xray', date: '31.02.2026', measurements: 'nope' });
    expect(r.documentKind).toBeUndefined();
    expect(r.date).toBeUndefined();
    expect(r.measurements).toEqual([]);
    expect(r.warnings[0]).toContain('31.02.2026');
    expect(sanitizeResult({ date: 'вчора' }).warnings[0]).toContain('вчора');
    expect(sanitizeResult(null)).toEqual({ measurements: [], warnings: [] });
  });
});
