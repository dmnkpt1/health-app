// Повернення з Dropbox: ?code=…&state=… (або ?error=…&state=…) перед #. Модуль маленький і без
// залежностей, бо виконується в main.tsx ще до першого рендеру.
import { DROPBOX_APP_KEY } from '@/config/dropbox';

export interface DropboxReturn {
  code?: string;
  error?: string;
  state: string;
}

export const DROPBOX_PATH = '/settings/dropbox';

export function parseDropboxReturn(search: string): DropboxReturn | undefined {
  const q = new URLSearchParams(search);
  const state = q.get('state');
  const code = q.get('code') ?? undefined;
  const error = q.get('error') ?? undefined;
  if (!state || (!code && !error)) return undefined;
  return { state, code, error };
}

let pendingReturn: DropboxReturn | undefined;
let arrived = false;

/**
 * Забирає код у памʼять і одразу прибирає його з адреси та історії браузера.
 * Адреса стає …/health-app/#/settings/dropbox, тож HashRouter сам відкриє потрібний екран.
 */
export function captureDropboxReturn(appKey: string = DROPBOX_APP_KEY): void {
  if (!appKey) return;
  const r = parseDropboxReturn(window.location.search);
  if (!r) return;
  pendingReturn = r;
  arrived = true;
  window.history.replaceState(null, '', `${window.location.pathname}#${DROPBOX_PATH}`);
}

export const peekDropboxReturn = (): DropboxReturn | undefined => pendingReturn;
export function clearDropboxReturn(): void {
  pendingReturn = undefined;
}
/** Чи відкрито цю сторінку саме поверненням з Dropbox (до перезавантаження). */
export const arrivedFromDropbox = (): boolean => arrived;
