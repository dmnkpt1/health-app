import { db } from '@/db/schema';
import { ClaudeExtractor, DEFAULT_MODEL, isClaudeModel, type ClaudeModel } from './claude';
import { ExtractError } from './errors';
import type { AliasOverrides } from './matching';

export async function getApiKey(): Promise<string | undefined> {
  const v = (await db.settings.get('apiKey'))?.value;
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

/** Модель з налаштувань. Збережене раніше довільне значення (старе поле вводу) замінюється типовим. */
export async function getModel(): Promise<ClaudeModel> {
  const v = (await db.settings.get('claudeModel'))?.value;
  return isClaudeModel(v) ? v : DEFAULT_MODEL;
}

/** Екстрактор з налаштувань. Без збереженого ключа — помилка ще до будь-якого запиту. */
export async function createClaudeExtractor(): Promise<ClaudeExtractor> {
  const apiKey = await getApiKey();
  if (!apiKey) throw new ExtractError('no-key');
  return new ClaudeExtractor({ apiKey, model: await getModel() });
}

export async function getAliasOverrides(): Promise<AliasOverrides> {
  return ((await db.settings.get('aliasOverrides'))?.value as AliasOverrides | undefined) ?? {};
}

export async function addAliasOverrides(add: AliasOverrides): Promise<void> {
  if (!Object.keys(add).length) return;
  await db.transaction('rw', db.settings, async () => {
    const cur = ((await db.settings.get('aliasOverrides'))?.value as AliasOverrides | undefined) ?? {};
    await db.settings.put({ key: 'aliasOverrides', value: { ...cur, ...add } });
  });
}
