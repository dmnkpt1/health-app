import { getSetting, setSetting } from '@/db/repositories/settings';

/**
 * Просимо браузер не видаляти дані IndexedDB під час нестачі місця.
 * Викликається після першого збереженого документа (SPEC §5 «PWA»).
 */
export async function requestPersistOnce(): Promise<void> {
  try {
    if (!navigator.storage?.persist) return;
    if (await getSetting<boolean>('persistRequested')) return;
    await setSetting('persistRequested', true);
    await navigator.storage.persist();
  } catch {
    // не критично
  }
}
