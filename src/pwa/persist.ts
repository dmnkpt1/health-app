import { getSetting, setSetting } from '@/db/repositories/settings';

const DAY_MS = 86_400_000;

/**
 * Просимо браузер не видаляти дані під час нестачі місця (SPEC §5 «PWA»;
 * docs/research/ios-pwa-notes.md, розд. 2). Запиту користувачу Safari і Chrome не показують,
 * рішення — за евристиками (на iOS — чи відкрито як застосунок з головного екрана).
 * Результат зберігаємо в `storagePersisted`: від нього залежить, як часто нагадувати про копію.
 * Якщо не надано — пробуємо знову не частіше разу на добу.
 * Повертає true/false або undefined, якщо браузер цього не підтримує.
 */
export async function requestPersistence(now = new Date()): Promise<boolean | undefined> {
  const storage = navigator.storage;
  if (!storage?.persist) return undefined;
  try {
    let granted = storage.persisted ? await storage.persisted() : false;
    if (!granted) {
      const last = await getSetting<string | boolean>('persistRequested');
      const lastT = typeof last === 'string' ? Date.parse(last) : 0;
      if (now.getTime() - lastT < DAY_MS) return (await getSetting<boolean>('storagePersisted')) ?? false;
      await setSetting('persistRequested', now.toISOString());
      granted = await storage.persist();
    }
    await setSetting('storagePersisted', granted);
    return granted;
  } catch {
    return undefined;
  }
}

/** Під час запуску лише перевіряємо стан (без запиту): його міг змінити браузер або користувач. */
export async function refreshPersistState(): Promise<void> {
  try {
    if (!navigator.storage?.persisted) return;
    const granted = await navigator.storage.persisted();
    if ((await getSetting<boolean>('storagePersisted')) !== granted && (granted || (await getSetting('persistRequested')))) {
      await setSetting('storagePersisted', granted);
    }
  } catch {
    // не критично
  }
}

export interface StorageEstimateInfo {
  usage: number;
  quota?: number;
}

/** Скільки місця займають дані застосунку (Safari 17+, Chrome). */
export async function storageEstimate(): Promise<StorageEstimateInfo | undefined> {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e || typeof e.usage !== 'number') return undefined;
    return { usage: e.usage, quota: typeof e.quota === 'number' ? e.quota : undefined };
  } catch {
    return undefined;
  }
}
