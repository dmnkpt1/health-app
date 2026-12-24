import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createBackup, DEVICE_SETTINGS } from '@/backup/backup';
import { applyRestore, openBackup } from '@/backup/restore';
import { db } from '@/db/schema';
import { createProfile } from '@/db/repositories/profiles';
import {
  disconnectDropbox,
  downloadTestFile,
  finishCodeLogin,
  finishRedirectLogin,
  hasPendingCodeLogin,
  isDropboxConnected,
  startCodeLogin,
  startRedirectLogin,
  testText,
  uploadTestFile,
} from '@/dropbox/client';
import { DropboxError } from '@/dropbox/errors';
import { REDIRECT_URI } from '@/dropbox/oauth';
import { arrivedFromDropbox, captureDropboxReturn, clearDropboxReturn, parseDropboxReturn, peekDropboxReturn } from '@/dropbox/returnUrl';
import { resetDb } from './helpers';

vi.mock('@/config/dropbox', () => ({ DROPBOX_APP_KEY: 'fakeappkey00000' }));

// Усі відповіді Dropbox вигадані; будь-який інший запит — помилка тесту.
const TOKEN = 'https://api.dropboxapi.com/oauth2/token';
const REVOKE = 'https://api.dropboxapi.com/2/auth/token/revoke';
const UPLOAD = 'https://content.dropboxapi.com/2/files/upload';
const DOWNLOAD = 'https://content.dropboxapi.com/2/files/download';

interface Seen {
  url: string;
  headers: Headers;
  body: string;
}
const seen: Seen[] = [];
const to = (url: string) => seen.filter((s) => s.url === url);
type Reply = (s: Seen) => Response | Promise<Response>;
let replies: Record<string, Reply>;
let stored: string;

const apiFail = (status: number, summary: string) => HttpResponse.json({ error_summary: `${summary}/..`, error: { '.tag': summary } }, { status });
const form = (s: Seen) => Object.fromEntries(new URLSearchParams(s.body));

const server = setupServer(
  ...[TOKEN, REVOKE, UPLOAD, DOWNLOAD].map((url) =>
    http.post(url, async ({ request }) => {
      const s = { url: request.url, headers: request.headers, body: await request.text() };
      seen.push(s);
      return replies[url]!(s);
    }),
  ),
);
const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(async () => {
  await resetDb();
  seen.length = 0;
  stored = '';
  let n = 0;
  replies = {
    [TOKEN]: (s) =>
      HttpResponse.json(
        form(s).grant_type === 'authorization_code'
          ? { access_token: 'fake-access-0', refresh_token: 'fake-refresh', expires_in: 14400, token_type: 'bearer' }
          : { access_token: `fake-access-${++n}`, expires_in: 14400, token_type: 'bearer' },
      ),
    [REVOKE]: () => HttpResponse.json(null),
    [UPLOAD]: (s) => {
      stored = s.body;
      return HttpResponse.json({ name: 'medkartka-test.txt' });
    },
    [DOWNLOAD]: () => (stored ? new HttpResponse(stored) : apiFail(409, 'path/not_found')),
  };
  logs.forEach((l) => l.mockClear());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  clearDropboxReturn();
  // Жодна гілка, навіть з помилкою, нічого не пише в консоль.
  for (const l of logs) expect(l).not.toHaveBeenCalled();
});
afterAll(() => server.close());

const params = (url: string) => new URL(url).searchParams;
const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e) => (e instanceof DropboxError ? e.code : e),
  );

async function connect() {
  const state = params(await startRedirectLogin()).get('state')!;
  await finishRedirectLogin({ code: 'fake-code', state });
  seen.length = 0;
}
/** Зсуває час уперед; IndexedDB і fetch працюють на справжніх таймерах. */
function after(ms: number) {
  const at = Date.now() + ms;
  vi.useFakeTimers({ toFake: ['Date'], now: at });
}

describe('вхід із поверненням (PKCE)', () => {
  it('адреса входу: PKCE S256, offline, state, точний redirect_uri, лише файлові дозволи', async () => {
    const url = await startRedirectLogin();
    expect(url.startsWith('https://www.dropbox.com/oauth2/authorize?')).toBe(true);
    const q = params(url);
    expect(Object.fromEntries(q)).toEqual({
      client_id: 'fakeappkey00000',
      response_type: 'code',
      token_access_type: 'offline',
      code_challenge_method: 'S256',
      code_challenge: expect.stringMatching(/^[\w-]{43}$/),
      scope: 'files.content.write files.content.read',
      redirect_uri: 'https://dmnkpt1.github.io/health-app/',
      state: expect.stringMatching(/^[\w-]{43}$/),
    });
    expect(params(await startRedirectLogin()).get('state')).not.toBe(q.get('state'));
  });

  it('код обмінюється на токени: verifier відповідає challenge, app secret немає, у адресі нічого немає', async () => {
    const q = params(await startRedirectLogin());
    await finishRedirectLogin({ code: 'fake-code', state: q.get('state')! });
    expect(to(TOKEN)).toHaveLength(1);
    const body = form(to(TOKEN)[0]!);
    expect(body).toEqual({
      grant_type: 'authorization_code',
      code: 'fake-code',
      client_id: 'fakeappkey00000',
      redirect_uri: REDIRECT_URI,
      code_verifier: expect.stringMatching(/^[\w-]{43}$/),
    });
    expect(createHash('sha256').update(body.code_verifier!).digest('base64url')).toBe(q.get('code_challenge'));
    expect(await isDropboxConnected()).toBe(true);
    expect(await db.settings.get('dropboxPending')).toBeUndefined();
  });

  it('чужий state: відхилено без жодного запиту, а свій вхід ще можна завершити', async () => {
    const state = params(await startRedirectLogin()).get('state')!;
    expect(await codeOf(finishRedirectLogin({ code: 'evil', state: 'other' }))).toBe('state');
    expect(seen).toHaveLength(0);
    await finishRedirectLogin({ code: 'fake-code', state });
    expect(await isDropboxConnected()).toBe(true);
  });

  it('вхід не починали тут (інше сховище) або почали понад годину тому → no-pending, без запиту', async () => {
    expect(await codeOf(finishRedirectLogin({ code: 'c', state: 's' }))).toBe('no-pending');
    const state = params(await startRedirectLogin()).get('state')!;
    after(61 * 60_000);
    expect(await codeOf(finishRedirectLogin({ code: 'c', state }))).toBe('no-pending');
    expect(seen).toHaveLength(0);
  });

  it('відмова в Dropbox → denied, без запиту', async () => {
    const state = params(await startRedirectLogin()).get('state')!;
    expect(await codeOf(finishRedirectLogin({ error: 'access_denied', state }))).toBe('denied');
    expect(seen).toHaveLength(0);
    expect(await isDropboxConnected()).toBe(false);
  });

  it('немає мережі під час обміну: той самий код можна надіслати ще раз', async () => {
    const state = params(await startRedirectLogin()).get('state')!;
    const ok = replies[TOKEN]!;
    replies[TOKEN] = () => HttpResponse.error();
    expect(await codeOf(finishRedirectLogin({ code: 'fake-code', state }))).toBe('network');
    expect(await isDropboxConnected()).toBe(false);
    replies[TOKEN] = ok;
    await finishRedirectLogin({ code: 'fake-code', state });
    expect(await isDropboxConnected()).toBe(true);
  });

  it.each([
    [400, { error: 'invalid_grant' }, 'bad-code'],
    [400, { error: 'invalid_client' }, 'config'],
    [429, {}, 'rate-limit'],
    [500, {}, 'server'],
    [200, { access_token: 'a', expires_in: 1 }, 'server'], // без refresh_token
    [200, { refresh_token: 'r' }, 'server'],
  ])('відповідь %i %j → %s, токени не зберігаються', async (status, body, code) => {
    const state = params(await startRedirectLogin()).get('state')!;
    replies[TOKEN] = () => HttpResponse.json(body, { status });
    expect(await codeOf(finishRedirectLogin({ code: 'c', state }))).toBe(code);
    expect(await isDropboxConnected()).toBe(false);
  });
});

describe('запасний вхід із кодом', () => {
  it('без redirect_uri і state; пробіли навколо коду прибираються', async () => {
    const q = params(await startCodeLogin());
    expect(q.has('redirect_uri')).toBe(false);
    expect(q.has('state')).toBe(false);
    expect(q.get('token_access_type')).toBe('offline');
    await finishCodeLogin('  fake-\n code ');
    const body = form(to(TOKEN)[0]!);
    expect(body.code).toBe('fake-code');
    expect(body).not.toHaveProperty('redirect_uri');
    expect(createHash('sha256').update(body.code_verifier!).digest('base64url')).toBe(q.get('code_challenge'));
    expect(await isDropboxConnected()).toBe(true);
  });

  it('повторне відкриття дає ту саму адресу, а помилковий код не скасовує вхід', async () => {
    const url = await startCodeLogin();
    expect(await startCodeLogin()).toBe(url);
    expect(await hasPendingCodeLogin()).toBe(true);
    const ok = replies[TOKEN]!;
    replies[TOKEN] = () => HttpResponse.json({ error: 'invalid_grant' }, { status: 400 });
    expect(await codeOf(finishCodeLogin('typo'))).toBe('bad-code');
    replies[TOKEN] = ok;
    await finishCodeLogin('fake-code');
    expect(await isDropboxConnected()).toBe(true);
  });

  it('порожній код — без запиту', async () => {
    await startCodeLogin();
    expect(await codeOf(finishCodeLogin('   '))).toBe('bad-code');
    expect(seen).toHaveLength(0);
  });
});

describe('оновлення токена', () => {
  it('чинний токен не оновлюється', async () => {
    await connect();
    await uploadTestFile('x');
    expect(to(TOKEN)).toHaveLength(0);
    expect(to(UPLOAD)[0]!.headers.get('authorization')).toBe('Bearer fake-access-0');
  });

  it('згаслий токен оновлюється до запиту, без app secret; новий зберігається', async () => {
    await connect();
    after(4 * 3600_000);
    await uploadTestFile('x');
    expect(to(TOKEN).map(form)).toEqual([{ grant_type: 'refresh_token', refresh_token: 'fake-refresh', client_id: 'fakeappkey00000' }]);
    expect(to(UPLOAD)[0]!.headers.get('authorization')).toBe('Bearer fake-access-1');
    await uploadTestFile('y');
    expect(to(TOKEN)).toHaveLength(1);
  });

  it('401 expired_access_token → одне оновлення і повтор', async () => {
    await connect();
    const ok = replies[UPLOAD]!;
    replies[UPLOAD] = (s) => (s.headers.get('authorization') === 'Bearer fake-access-0' ? apiFail(401, 'expired_access_token') : ok(s));
    await uploadTestFile('x');
    expect(to(TOKEN)).toHaveLength(1);
    expect(to(UPLOAD)).toHaveLength(2);
  });

  it('паралельні запити оновлюють токен один раз', async () => {
    await connect();
    after(4 * 3600_000);
    await Promise.all([uploadTestFile('x'), uploadTestFile('y')]);
    expect(to(TOKEN)).toHaveLength(1);
  });

  it('доступ відкликано в Dropbox → revoked, токени видалено', async () => {
    await connect();
    after(4 * 3600_000);
    replies[TOKEN] = () => HttpResponse.json({ error: 'invalid_grant' }, { status: 400 });
    expect(await codeOf(uploadTestFile('x'))).toBe('revoked');
    expect(await isDropboxConnected()).toBe(false);
  });

  it('немає мережі під час оновлення → network, зʼєднання лишається', async () => {
    await connect();
    after(4 * 3600_000);
    replies[TOKEN] = () => HttpResponse.error();
    expect(await codeOf(uploadTestFile('x'))).toBe('network');
    expect(await isDropboxConnected()).toBe(true);
  });

  it('відʼєднання під час оновлення: токен не повертається в базу', async () => {
    await connect();
    after(4 * 3600_000);
    const ok = replies[TOKEN]!;
    replies[TOKEN] = async (s) => {
      await db.settings.delete('dropboxAuth');
      return ok(s);
    };
    await uploadTestFile('x');
    expect(await isDropboxConnected()).toBe(false);
  });
});

describe('тестовий файл', () => {
  it('надіслати і прочитати назад: українські літери без змін, шлях відносний до папки застосунку', async () => {
    await connect();
    const text = testText(new Date('2026-12-24T10:00:00Z'));
    await uploadTestFile(text);
    expect(await downloadTestFile()).toBe(text);
    expect(JSON.parse(to(UPLOAD)[0]!.headers.get('dropbox-api-arg')!)).toEqual({ path: '/medkartka-test.txt', mode: 'overwrite', mute: true });
    expect(text).toContain('вигаданий');
  });

  it.each([
    [409, 'path/not_found', 'not-found'],
    [409, 'path/insufficient_space', 'no-space'],
    [401, 'missing_scope', 'permission'],
    [403, 'access_denied', 'permission'],
    [429, 'too_many_requests', 'rate-limit'],
    [500, 'fake', 'server'],
  ])('HTTP %i %s → %s, зʼєднання лишається', async (status, summary, code) => {
    await connect();
    replies[DOWNLOAD] = () => apiFail(status, summary);
    expect(await codeOf(downloadTestFile())).toBe(code);
    expect(await isDropboxConnected()).toBe(true);
  });

  it('немає мережі → network; без зʼєднання — not-connected і жодного запиту', async () => {
    expect(await codeOf(downloadTestFile())).toBe('not-connected');
    expect(seen).toHaveLength(0);
    await connect();
    replies[UPLOAD] = () => HttpResponse.error();
    expect(await codeOf(uploadTestFile('x'))).toBe('network');
  });
});

describe('відʼєднання', () => {
  it('відкликає токен у Dropbox і видаляє його з пристрою', async () => {
    await connect();
    expect(await disconnectDropbox()).toBe(true);
    expect(to(REVOKE)[0]!.headers.get('authorization')).toBe('Bearer fake-access-0');
    expect(await db.settings.bulkGet(['dropboxAuth', 'dropboxPending'])).toEqual([undefined, undefined]);
  });

  it('без мережі токен усе одно видаляється, але повертається false', async () => {
    await connect();
    replies[REVOKE] = () => HttpResponse.error();
    expect(await disconnectDropbox()).toBe(false);
    expect(await isDropboxConnected()).toBe(false);
  });
});

describe('токени лише на пристрої', () => {
  const PASSWORD = 'вигаданий-пароль';
  const OPTS = { iterations: 100_000 };

  it('у резервній копії немає ні токенів, ні початого входу', async () => {
    await createProfile('Мама');
    await connect();
    await startCodeLogin();
    expect(DEVICE_SETTINGS.has('dropboxAuth') && DEVICE_SETTINGS.has('dropboxPending')).toBe(true);
    const opened = await openBackup((await createBackup(PASSWORD, OPTS)).bytes, PASSWORD);
    expect(JSON.stringify(opened.data)).not.toMatch(/dropbox|fake-(access|refresh)|verifier/i);
  });

  it('відновлення не чіпає зʼєднання цього пристрою і не бере чужого з копії', async () => {
    await createProfile('Мама');
    const opened = await openBackup((await createBackup(PASSWORD, OPTS)).bytes, PASSWORD);
    opened.data.settings.push({ key: 'dropboxAuth', value: { accessToken: 'other', refreshToken: 'other', expiresAt: 0 } });
    await applyRestore(opened);
    expect(await isDropboxConnected()).toBe(false);
    await connect();
    await applyRestore(opened);
    expect(JSON.stringify(await db.settings.get('dropboxAuth'))).toContain('fake-refresh');
  });

  it('помилка не містить токена чи подробиць запиту', async () => {
    await connect();
    replies[UPLOAD] = () => HttpResponse.error();
    const e = (await uploadTestFile('x').catch((x: unknown) => x)) as Error;
    expect(e.message).toBe('dropbox: network');
    expect(e.cause).toBeUndefined();
  });
});

describe('код в адресі', () => {
  const stub = (search: string) => {
    const replaceState = vi.fn();
    vi.stubGlobal('window', { location: { search, pathname: '/health-app/' }, history: { replaceState } });
    return replaceState;
  };

  it('parseDropboxReturn: потрібні state і code або error', () => {
    expect(parseDropboxReturn('?code=c&state=s')).toEqual({ code: 'c', state: 's' });
    expect(parseDropboxReturn('?error=access_denied&error_description=x&state=s')).toEqual({ error: 'access_denied', state: 's' });
    for (const s of ['', '?code=c', '?state=s', '?utm_source=x']) expect(parseDropboxReturn(s)).toBeUndefined();
  });

  it('без App key або без коду адресу не чіпаємо', () => {
    const noKey = stub('?code=c&state=s');
    captureDropboxReturn('');
    expect(noKey).not.toHaveBeenCalled();
    const noCode = stub('?utm_source=x');
    captureDropboxReturn('key');
    expect(noCode).not.toHaveBeenCalled();
    expect(peekDropboxReturn()).toBeUndefined();
    expect(arrivedFromDropbox()).toBe(false);
  });

  it('код береться в памʼять і зникає з адреси', () => {
    const replaceState = stub('?code=c&state=s');
    captureDropboxReturn('key');
    expect(replaceState).toHaveBeenCalledWith(null, '', '/health-app/#/settings/dropbox');
    expect(peekDropboxReturn()).toEqual({ code: 'c', state: 's' });
    expect(arrivedFromDropbox()).toBe(true);
  });
});
