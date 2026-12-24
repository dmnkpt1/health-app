// Зʼєднання з Dropbox: вхід, оновлення токена, тестовий файл, відʼєднання.
// ПРОБА: надсилається лише вигаданий текст, до резервної копії й медичних даних цей код не торкається.
import { DROPBOX_APP_KEY } from '@/config/dropbox';
import { db } from '@/db/schema';
import { withReconnect } from '@/db/resilience';
import { DropboxError } from './errors';
import { buildAuthorizeUrl, exchangeCode, randomToken, refreshTokens, safeFetch, type TokenSet } from './oauth';
import type { DropboxReturn } from './returnUrl';

/** Обидва записи — у DEVICE_SETTINGS: не потрапляють у резервну копію і не беруться з неї. */
const AUTH_KEY = 'dropboxAuth';
const PENDING_KEY = 'dropboxPending';

interface Auth extends TokenSet {
  refreshToken: string;
}

/** Початий вхід. Зберігаємо в базі, бо на час входу сторінка закривається. */
interface PendingLogin {
  method: 'redirect' | 'code';
  verifier: string;
  state?: string;
  startedAt: number;
}

const PENDING_TTL_MS = 60 * 60_000;
/** Оновлюємо токен трохи раніше, ніж він згасне, щоб запит не впав посередині. */
const EXPIRY_BUFFER_MS = 5 * 60_000;

export const TEST_FILE_PATH = '/medkartka-test.txt';
const API = 'https://api.dropboxapi.com/2';
const CONTENT = 'https://content.dropboxapi.com/2';

const read = async <T>(key: string) => (await db.settings.get(key))?.value as T | undefined;

export const isDropboxConnected = async (): Promise<boolean> => !!(await read<Auth>(AUTH_KEY));

async function readPending(method: PendingLogin['method']): Promise<PendingLogin | undefined> {
  const p = await read<PendingLogin>(PENDING_KEY);
  return p?.method === method && Date.now() - p.startedAt < PENDING_TTL_MS ? p : undefined;
}

async function saveAuth(auth: Auth): Promise<void> {
  await withReconnect(() =>
    db.transaction('rw', db.settings, async () => {
      await db.settings.put({ key: AUTH_KEY, value: auth });
      await db.settings.delete(PENDING_KEY);
    }),
  );
}

export async function cancelLogin(): Promise<void> {
  await db.settings.delete(PENDING_KEY);
}

// ---------- Вхід ----------

/** Звичайний вхід: адреса, на яку треба перейти; назад Dropbox поверне на REDIRECT_URI. */
export async function startRedirectLogin(): Promise<string> {
  const pending: PendingLogin = { method: 'redirect', verifier: randomToken(), state: randomToken(), startedAt: Date.now() };
  await withReconnect(() => db.settings.put({ key: PENDING_KEY, value: pending }));
  return buildAuthorizeUrl({ appKey: DROPBOX_APP_KEY, verifier: pending.verifier, state: pending.state });
}

/**
 * Запасний вхід: адреса сторінки, де Dropbox покаже код. Якщо такий вхід уже почато, адреса та сама:
 * код підходить лише до свого verifier, а сторінку Dropbox могли відкрити двічі або перезапустити застосунок.
 */
export async function startCodeLogin(): Promise<string> {
  let pending = await readPending('code');
  if (!pending) {
    pending = { method: 'code', verifier: randomToken(), startedAt: Date.now() };
    const value = pending;
    await withReconnect(() => db.settings.put({ key: PENDING_KEY, value }));
  }
  return buildAuthorizeUrl({ appKey: DROPBOX_APP_KEY, verifier: pending.verifier });
}

/** Після перезапуску застосунку посеред запасного входу: чи показати одразу поле для коду. */
export const hasPendingCodeLogin = async (): Promise<boolean> => !!(await readPending('code'));

export async function finishRedirectLogin(r: DropboxReturn): Promise<void> {
  const pending = await readPending('redirect');
  if (!pending) throw new DropboxError('no-pending');
  // Чужа відповідь (підкинуте посилання) не має ні під'єднати чужий Dropbox, ні зіпсувати свій вхід.
  if (r.state !== pending.state) throw new DropboxError('state');
  if (r.error || !r.code) {
    await cancelLogin();
    throw new DropboxError(r.error === 'access_denied' ? 'denied' : 'config');
  }
  await saveAuth(await exchangeCode({ appKey: DROPBOX_APP_KEY, code: r.code, verifier: pending.verifier, withRedirect: true }));
}

/** Помилка не скасовує вхід: можна виправити код або дочекатися інтернету і натиснути ще раз. */
export async function finishCodeLogin(input: string): Promise<void> {
  const code = input.replace(/\s+/g, '');
  if (!code) throw new DropboxError('bad-code');
  const pending = await readPending('code');
  if (!pending) throw new DropboxError('no-pending');
  await saveAuth(await exchangeCode({ appKey: DROPBOX_APP_KEY, code, verifier: pending.verifier, withRedirect: false }));
}

// ---------- Токен ----------

/** Видаляє токени, лише якщо їх не замінив новий вхід, поки йшов запит. */
async function forget(refreshToken: string): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    if ((await read<Auth>(AUTH_KEY))?.refreshToken === refreshToken) await db.settings.delete(AUTH_KEY);
  });
}

let refreshing: Promise<string> | undefined;

/** Одночасні запити чекають на одне оновлення токена, а не роблять кожен своє. */
function refresh(auth: Auth): Promise<string> {
  refreshing ??= (async () => {
    try {
      const next = await refreshTokens(DROPBOX_APP_KEY, auth.refreshToken);
      await db.transaction('rw', db.settings, async () => {
        // Якщо за цей час натиснули «Від'єднати», токен не повертаємо.
        if ((await read<Auth>(AUTH_KEY))?.refreshToken !== auth.refreshToken) return;
        await db.settings.put({ key: AUTH_KEY, value: { ...next, refreshToken: auth.refreshToken } satisfies Auth });
      });
      return next.accessToken;
    } catch (e) {
      // invalid_grant для refresh token = доступ відкликано в налаштуваннях Dropbox.
      if (e instanceof DropboxError && e.code === 'bad-code') {
        await forget(auth.refreshToken);
        throw new DropboxError('revoked');
      }
      throw e;
    }
  })().finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

async function requireAuth(): Promise<Auth> {
  const auth = await read<Auth>(AUTH_KEY);
  if (!auth) throw new DropboxError('not-connected');
  return auth;
}

// ---------- Запити ----------

async function apiError(res: Response): Promise<DropboxError> {
  if (res.status === 429) return new DropboxError('rate-limit');
  const body = (await res.json().catch(() => undefined)) as { error_summary?: string } | undefined;
  const summary = typeof body?.error_summary === 'string' ? body.error_summary : '';
  if (res.status === 401) return new DropboxError(summary.startsWith('missing_scope') ? 'permission' : 'revoked');
  if (res.status === 409 && summary.includes('not_found')) return new DropboxError('not-found');
  if (res.status === 409 && summary.includes('insufficient_space')) return new DropboxError('no-space');
  if (res.status === 403) return new DropboxError('permission');
  return new DropboxError('server');
}

/** Запит із чинним токеном. Якщо Dropbox відповів 401, один раз оновлює токен і повторює. */
async function call(url: string, init: { headers?: Record<string, string>; body?: BodyInit }): Promise<Response> {
  const auth = await requireAuth();
  const send = (token: string) =>
    safeFetch(url, { method: 'POST', body: init.body, headers: { ...init.headers, Authorization: `Bearer ${token}` } });

  const fresh = auth.expiresAt - EXPIRY_BUFFER_MS > Date.now();
  let res = await send(fresh ? auth.accessToken : await refresh(auth));
  if (res.ok) return res;
  let error = await apiError(res);
  if (error.code === 'revoked') {
    // 401 може означати і згаслий, і відкликаний токен. Відрізняє їх спроба оновлення.
    res = await send(await refresh(auth));
    if (res.ok) return res;
    error = await apiError(res);
    if (error.code === 'revoked') await forget(auth.refreshToken);
  }
  throw error;
}

/** Вигаданий текст: жодних даних з бази. */
export const testText = (now = new Date()): string =>
  `Тестовий файл Медкартки. Текст вигаданий, медичних даних тут немає.\nПозначка: ${now.toISOString()}\n`;

export async function uploadTestFile(text: string): Promise<void> {
  await call(`${CONTENT}/files/upload`, {
    headers: {
      'Content-Type': 'application/octet-stream',
      // У заголовку дозволений лише ASCII; шлях у нас латинкою.
      'Dropbox-API-Arg': JSON.stringify({ path: TEST_FILE_PATH, mode: 'overwrite', mute: true }),
    },
    body: new TextEncoder().encode(text),
  });
}

export async function downloadTestFile(): Promise<string> {
  const res = await call(`${CONTENT}/files/download`, { headers: { 'Dropbox-API-Arg': JSON.stringify({ path: TEST_FILE_PATH }) } });
  try {
    return await res.text();
  } catch {
    throw new DropboxError('network'); // звʼязок обірвався посеред файлу
  }
}

/**
 * Відʼєднання. Токени на пристрої видаляються завжди, навіть без інтернету.
 * Повертає false, якщо Dropbox про це не дізнався: тоді доступ треба прибрати в налаштуваннях Dropbox.
 */
export async function disconnectDropbox(): Promise<boolean> {
  let revoked = false;
  try {
    await call(`${API}/auth/token/revoke`, {});
    revoked = true;
  } catch (e) {
    revoked = e instanceof DropboxError && (e.code === 'revoked' || e.code === 'not-connected');
  } finally {
    await withReconnect(() => db.settings.bulkDelete([AUTH_KEY, PENDING_KEY]));
  }
  return revoked;
}
