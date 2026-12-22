import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/schema';
import { createProfile, countProfileDocuments, deleteProfile, listProfiles, renameProfile } from '@/db/repositories/profiles';
import { deleteDocument, getFiles, listDocuments, listInstitutions, recentDocuments, updateDocument } from '@/db/repositories/documents';
import { getSetting } from '@/db/repositories/settings';
import { addDoc, resetDb } from './helpers';

beforeEach(resetDb);

describe('schema', () => {
  it('has version 2 with all seven tables', () => {
    expect(db.verno).toBe(2);
    expect(db.tables.map((t) => t.name).sort()).toEqual(
      ['documents', 'events', 'files', 'measurements', 'profiles', 'reminders', 'settings'],
    );
  });
});

describe('profiles', () => {
  it('first profile becomes active; name is required', async () => {
    await expect(createProfile('   ')).rejects.toThrow();
    const p = await createProfile(' Мама ');
    expect(p.name).toBe('Мама');
    expect(await getSetting('activeProfileId')).toBe(p.id);
    await createProfile('Тато');
    expect(await getSetting('activeProfileId')).toBe(p.id);
    await renameProfile(p.id, 'Мамуся');
    expect((await listProfiles()).map((x) => x.name)).toEqual(['Мамуся', 'Тато']);
  });

  it('deleting a profile removes its documents, files and measurements only', async () => {
    const a = await createProfile('Мама');
    const b = await createProfile('Тато');
    const d1 = await addDoc(a.id, {}, 2);
    await addDoc(b.id);
    await db.measurements.add({ id: 'm1', profileId: a.id, documentId: d1.id, rawName: 'ТТГ', value: 1, date: '2026-01-01', source: 'manual', verified: true });
    expect(await countProfileDocuments(a.id)).toBe(1);
    await deleteProfile(a.id);
    expect(await db.documents.count()).toBe(1);
    expect(await db.files.count()).toBe(1);
    expect(await db.measurements.count()).toBe(0);
    expect(await getSetting('activeProfileId')).toBe(b.id);
  });
});

describe('documents', () => {
  it('saves a 3-page document as one document with pages in order', async () => {
    const p = await createProfile('Мама');
    const doc = await addDoc(p.id, {}, 3);
    expect(await db.documents.count()).toBe(1);
    const files = await getFiles(doc.fileIds);
    expect(files.map((f) => f.bytes)).toEqual([1000, 1037, 1074]);
    expect(files.every((f) => f.documentId === doc.id)).toBe(true);
  });

  it('lists per profile, newest first, recent = 5', async () => {
    const a = await createProfile('Мама');
    const b = await createProfile('Тато');
    for (let i = 1; i <= 7; i++) await addDoc(a.id, { date: `2026-0${i}-01`, title: `Док ${i}` });
    await addDoc(b.id, { title: 'Чужий' });
    const list = await listDocuments(a.id);
    expect(list).toHaveLength(7);
    expect(list[0]!.title).toBe('Док 7');
    expect((await recentDocuments(a.id)).map((d) => d.title)).toEqual(['Док 7', 'Док 6', 'Док 5', 'Док 4', 'Док 3']);
  });

  it('updates trimmed fields and deletes with files', async () => {
    const p = await createProfile('Мама');
    const d = await addDoc(p.id, { institution: 'Лаб А' }, 2);
    await addDoc(p.id, { institution: 'Лаб Б' });
    await addDoc(p.id, { institution: 'Лаб Б' });
    expect(await listInstitutions()).toEqual(['Лаб Б', 'Лаб А']);
    await updateDocument(d.id, { title: '  Нова назва ', notes: '   ' });
    const u = await db.documents.get(d.id);
    expect(u?.title).toBe('Нова назва');
    expect(u?.notes).toBeUndefined();
    await deleteDocument(d.id);
    expect(await db.files.where('documentId').equals(d.id).count()).toBe(0);
  });
});
