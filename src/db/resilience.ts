// Захист від двох відомих проблем IndexedDB на iOS (docs/research/ios-pwa-notes.md, розд. 3, 7):
// 1) після годин у фоні iOS може вбити процес сховища — «Connection to Indexed Database server lost»
//    (UnknownError). Тоді закриваємо й відкриваємо Dexie і повторюємо операцію один раз;
//    не вийшло — просимо перезавантажити сторінку;
// 2) QuotaExceededError — місце на телефоні закінчилось.
import { useSyncExternalStore } from 'react';
import { db } from './schema';

const LOST = /connection to indexed database server lost|database connection is closing|database has been closed/i;

/** Ланцюжок помилок: Dexie загортає оригінальну DOMException в .inner. */
function chain(e: unknown): { name?: string; message?: string; quota?: number; requested?: number }[] {
  const out: { name?: string; message?: string }[] = [];
  let cur: unknown = e;
  for (let i = 0; cur && typeof cur === 'object' && i < 5; i++) {
    out.push(cur as { name?: string; message?: string });
    cur = (cur as { inner?: unknown; cause?: unknown }).inner ?? (cur as { cause?: unknown }).cause;
  }
  return out;
}

export function isConnectionLost(e: unknown): boolean {
  return chain(e).some(
    (x) => (x.name === 'UnknownError' && (!x.message || LOST.test(x.message))) || (!!x.message && LOST.test(x.message)) || x.name === 'DatabaseClosedError',
  );
}

export interface QuotaInfo {
  /** Safari 27.3+ дає quota/requested у байтах; в інших браузерах їх немає. */
  quota?: number;
  requested?: number;
}

export function quotaError(e: unknown): QuotaInfo | undefined {
  const hits = chain(e).filter((x) => !!x.name && /QuotaExceeded/i.test(x.name));
  if (!hits.length) return undefined;
  // Поля quota/requested — на оригінальній помилці, яку Dexie міг загорнути.
  const withFields = hits.find((x) => typeof x.quota === 'number' || typeof x.requested === 'number') ?? hits[0]!;
  return {
    quota: typeof withFields.quota === 'number' ? withFields.quota : undefined,
    requested: typeof withFields.requested === 'number' ? withFields.requested : undefined,
  };
}

/** З'єднання не відновилось — інтерфейс показує «Перезавантажте сторінку». */
export class DbConnectionLostError extends Error {
  constructor(cause?: unknown) {
    super('IndexedDB connection lost');
    this.name = 'DbConnectionLostError';
    this.cause = cause;
  }
}

let broken = false;
const listeners = new Set<() => void>();
function setBroken(v: boolean) {
  if (broken === v) return;
  broken = v;
  listeners.forEach((l) => l());
}

export function useDbBroken(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => broken,
  );
}

export async function reopenDb(): Promise<void> {
  db.close();
  await db.open();
}

/**
 * Виконує операцію; якщо з'єднання зі сховищем втрачено — перевідкриває базу і пробує ще раз.
 * Друга невдача → DbConnectionLostError і банер «Перезавантажте сторінку».
 */
export async function withReconnect<T>(op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch (e) {
    if (!isConnectionLost(e)) throw e;
    try {
      await reopenDb();
      const r = await op();
      setBroken(false);
      return r;
    } catch (e2) {
      if (isConnectionLost(e2)) {
        setBroken(true);
        throw new DbConnectionLostError(e2);
      }
      throw e2;
    }
  }
}

/** Легкий запит до бази: чи живе з'єднання. Викликається, коли застосунок повертається з фону. */
export async function checkDbConnection(): Promise<boolean> {
  try {
    await withReconnect(() => db.settings.get('fontScale'));
    return true;
  } catch {
    return false;
  }
}

export function watchDbConnection(): void {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkDbConnection();
  });
  // Помилки з'єднання в живих запитах (useLiveQuery) не доходять до наших обробників.
  window.addEventListener('unhandledrejection', (ev) => {
    if (isConnectionLost(ev.reason)) void checkDbConnection();
  });
}

export function isDbBroken(): boolean {
  return broken;
}

/** Для тестів. */
export function resetDbBroken(): void {
  setBroken(false);
}
