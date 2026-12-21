import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/schema';

export const FONT_SCALES = [1, 1.15, 1.3] as const;

/** Застосовує масштаб шрифту з налаштувань (100/115/130%) до кореневого елемента. */
export function useFontScale() {
  const scale = useLiveQuery(async () => (await db.settings.get('fontScale'))?.value as number | undefined);
  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(scale ?? 1));
  }, [scale]);
}
