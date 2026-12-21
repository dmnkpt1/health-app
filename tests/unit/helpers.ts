// Лише вигадані дані.
import { db } from '@/db/schema';
import { createDocument, type DocumentInput } from '@/db/repositories/documents';

export async function resetDb() {
  db.close();
  await db.delete();
  await db.open();
}

export function fakeBytes(n: number, seed = 1): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(n);
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    out[i] = x & 0xff;
  }
  return out;
}

export function docInput(profileId: string, over: Partial<DocumentInput> = {}): DocumentInput {
  return {
    profileId,
    kind: 'lab',
    title: 'Загальний аналіз крові',
    date: '2026-03-10',
    bodyAreas: ['blood'],
    ...over,
  };
}

export async function addDoc(profileId: string, over: Partial<DocumentInput> = {}, pages = 1) {
  const files = Array.from({ length: pages }, (_, i) => ({
    mime: 'image/jpeg' as const,
    blob: new Blob([fakeBytes(1000 + i * 37, i + 1)], { type: 'image/jpeg' }),
    thumbnail: new Blob([fakeBytes(100, i + 99)], { type: 'image/jpeg' }),
  }));
  return createDocument(docInput(profileId, over), files);
}
