import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/schema';
import { createDocument } from '@/db/repositories/documents';
import type { StoredFileRecord } from '@/db/types';

beforeEach(async () => {
  await Promise.all(db.allTables.map((t) => t.clear()));
});

const bytes = (s: string) => new TextEncoder().encode(s);

describe('файли в IndexedDB (Safari не зберігає Blob у приватному режимі)', () => {
  it('нові файли лежать як ArrayBuffer, а читаються як Blob з тими самими байтами', async () => {
    const doc = await createDocument(
      { profileId: 'p1', kind: 'lab', title: 'Тест', date: '2026-01-01', bodyAreas: [] },
      [{ blob: new Blob([bytes('JPEGDATA')], { type: 'image/jpeg' }), mime: 'image/jpeg', thumbnail: new Blob([bytes('THUMB')], { type: 'image/jpeg' }) }],
    );
    const raw = (await db.files.toCollection().raw().toArray()) as unknown as StoredFileRecord[];
    expect(raw[0]!.blob).toBeInstanceOf(ArrayBuffer);
    expect(raw[0]!.thumbnail).toBeInstanceOf(ArrayBuffer);

    const f = (await db.files.get(doc.fileIds[0]!))!;
    expect(f.blob).toBeInstanceOf(Blob);
    expect(f.blob.type).toBe('image/jpeg');
    expect(new TextDecoder().decode(await f.blob.arrayBuffer())).toBe('JPEGDATA');
    expect(new TextDecoder().decode(await f.thumbnail!.arrayBuffer())).toBe('THUMB');
  });

  it('записи, збережені раніше як Blob, читаються без міграції', async () => {
    await db.files.add({ id: 'old', documentId: 'd', mime: 'application/pdf', blob: new Blob([bytes('%PDF')], { type: 'application/pdf' }), bytes: 4 });
    const f = (await db.files.get('old'))!;
    expect(f.blob).toBeInstanceOf(Blob);
    expect(new TextDecoder().decode(await f.blob.arrayBuffer())).toBe('%PDF');
  });
});
