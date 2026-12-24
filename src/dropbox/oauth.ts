// OAuth 2 code flow з PKCE без сервера і без app secret. Параметри звірено з офіційним dropbox-sdk-js 10.66
// (src/auth.js). SDK не підключаємо: потрібні 5 запитів, а бандл обмежений 420 КБ (SPEC §8).
import { DropboxError } from './errors';

export const AUTHORIZE_URL = 'https://www.dropbox.com/oauth2/authorize';
export const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';
/** Має посимвольно збігатися з Redirect URI в App Console. */
export const REDIRECT_URI = 'https://dmnkpt1.github.io/health-app/';
/** Найменші потрібні дозволи. Обмеження «лише App folder» задається типом застосунку в App Console. */
export const SCOPES = 'files.content.write files.content.read';

const TIMEOUT_MS = 30_000;

export interface TokenSet {
  accessToken: string;
  /** мс від 1970: коли access token перестане діяти */
  expiresAt: number;
}

export function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** 32 випадкові байти → 43 символи (мінімум для code_verifier за RFC 7636). */
export const randomToken = (): string => base64Url(crypto.getRandomValues(new Uint8Array(32)));

export async function codeChallenge(verifier: string): Promise<string> {
  return base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

/**
 * Адреса входу. З `state` — звичайний вхід із поверненням у застосунок; без нього — запасний:
 * redirect_uri не передаємо, і Dropbox показує код на своїй сторінці.
 */
export async function buildAuthorizeUrl(o: { appKey: string; verifier: string; state?: string }): Promise<string> {
  const q = new URLSearchParams({
    client_id: o.appKey,
    response_type: 'code',
    token_access_type: 'offline',
    code_challenge_method: 'S256',
    code_challenge: await codeChallenge(o.verifier),
    scope: SCOPES,
  });
  if (o.state) {
    q.set('redirect_uri', REDIRECT_URI);
    q.set('state', o.state);
  }
  return `${AUTHORIZE_URL}?${q}`;
}

/** fetch, у якому будь-який мережевий збій стає DropboxError('network') без подробиць запиту. */
export async function safeFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch {
    throw new DropboxError('network');
  }
}

async function tokenRequest(params: Record<string, string>): Promise<Record<string, unknown>> {
  // Параметри — у тілі, а не в адресі: адреси запитів потрапляють у журнали.
  const res = await safeFetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams(params) });
  const json = (await res.json().catch(() => undefined)) as Record<string, unknown> | undefined;
  if (res.ok && json) return json;
  if (res.status === 429) throw new DropboxError('rate-limit');
  if (json?.error === 'invalid_grant') throw new DropboxError('bad-code');
  if (res.status === 400 || res.status === 401) throw new DropboxError('config');
  throw new DropboxError('server');
}

function parseTokens(json: Record<string, unknown>, now: number): TokenSet {
  const { access_token: token, expires_in: ttl } = json;
  if (typeof token !== 'string' || !token || typeof ttl !== 'number') throw new DropboxError('server');
  return { accessToken: token, expiresAt: now + ttl * 1000 };
}

export async function exchangeCode(o: {
  appKey: string;
  code: string;
  verifier: string;
  withRedirect: boolean;
}): Promise<TokenSet & { refreshToken: string }> {
  const json = await tokenRequest({
    grant_type: 'authorization_code',
    code: o.code,
    client_id: o.appKey,
    code_verifier: o.verifier,
    // redirect_uri має бути тут тоді й лише тоді, коли він був в адресі входу.
    ...(o.withRedirect ? { redirect_uri: REDIRECT_URI } : {}),
  });
  const refreshToken = json.refresh_token;
  if (typeof refreshToken !== 'string' || !refreshToken) throw new DropboxError('server');
  return { ...parseTokens(json, Date.now()), refreshToken };
}

export async function refreshTokens(appKey: string, refreshToken: string): Promise<TokenSet> {
  return parseTokens(await tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: appKey }), Date.now());
}
