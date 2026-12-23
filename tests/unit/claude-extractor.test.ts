import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { readFileSync } from 'node:fs';
import { API_URL, ClaudeExtractor, DEFAULT_MODEL, sanitizeResult, type PageEncoder } from '@/extract/claude';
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
const make = (apiKey = 'sk-ant-fake-key') => new ClaudeExtractor({ apiKey, encode });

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

describe('ClaudeExtractor — запит (SPEC §7)', () => {
  it('sends required headers, tool and page blocks', async () => {
    await make().extract([jpeg, pdf]);
    const { headers, body } = seen[0]!;
    expect(headers.get('x-api-key')).toBe('sk-ant-fake-key');
    expect(headers.get('anthropic-version')).toBe('2023-06-01');
    expect(headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body.system).toContain('Не вигадуй значень і норм');
    expect((body.tools as { name: string }[])[0]!.name).toBe('record_lab_result');
    expect(body.tool_choice).toEqual({ type: 'auto', disable_parallel_tool_use: true });
    const content = (body.messages as { content: { type: string; source?: { media_type: string; data: string } }[] }[])[0]!.content;
    expect(content.map((c) => c.type)).toEqual(['image', 'document', 'text']);
    expect(content[1]!.source!.media_type).toBe('application/pdf');
    expect(content[0]!.source!.data).not.toMatch(/\s/);
  });

  it('parses and sanitizes the tool result', async () => {
    const r = await make().extract([jpeg]);
    expect(r).toMatchObject({ documentKind: 'lab', date: '2026-05-03', title: 'Гормони щитовидної залози' });
    expect(r.measurements).toHaveLength(4); // рядок без назви відкинуто
    expect(r.measurements[1]!.value).toBe(14.2); // «14,2» → число
    expect(r.measurements[3]).toMatchObject({ value: 'негативно', confidence: 'low' });
    expect(r.warnings).toEqual(['Нижній рядок таблиці нечитабельний.']);
  });

  it('retries once when the model answers without the tool, then fails', async () => {
    let n = 0;
    reply = () => HttpResponse.json(fixture(n++ === 0 ? 'no-tool' : 'success'));
    expect((await make().extract([jpeg])).measurements).toHaveLength(4);
    expect(seen).toHaveLength(2);
    seen.length = 0;
    reply = () => HttpResponse.json(fixture('no-tool'));
    await expect(make().extract([jpeg])).rejects.toMatchObject({ code: 'no-result' });
    expect(seen).toHaveLength(2);
  });

  it.each([
    [401, 'auth'],
    [403, 'auth'],
    [429, 'rate-limit'],
    [413, 'too-large'],
    [400, 'bad-request'],
    [500, 'server'],
    [529, 'overloaded'],
  ])('HTTP %i → %s', async (status, code) => {
    reply = () => HttpResponse.json({ type: 'error', error: { type: 'x', message: 'fake' } }, { status });
    await expect(make().extract([jpeg])).rejects.toMatchObject({ code });
  });

  it('network failure and refusal', async () => {
    reply = () => HttpResponse.error();
    await expect(make().extract([jpeg])).rejects.toMatchObject({ code: 'network' });
    reply = () => HttpResponse.json(fixture('refusal'));
    await expect(make().extract([jpeg])).rejects.toMatchObject({ code: 'refusal' });
  });

  it('abort → aborted', async () => {
    const ac = new AbortController();
    ac.abort();
    const err = await make().extract([jpeg], ac.signal).catch((e) => e);
    expect(err).toBeInstanceOf(ExtractError);
    expect(err.code).toBe('aborted');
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
