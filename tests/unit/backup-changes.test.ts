import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/schema';
import { createProfile } from '@/db/repositories/profiles';
import { deleteDocument, updateDocument } from '@/db/repositories/documents';
import { replaceDocumentMeasurements } from '@/db/repositories/measurements';
import { deleteEvent, saveEvent } from '@/db/repositories/events';
import { getSetting, setSetting } from '@/db/repositories/settings';
import { createBackup, markBackupDone } from '@/backup/backup';
import { ensureBackupSnapshot, readPendingChanges } from '@/backup/changes';
import { applyRestore, openBackup } from '@/backup/restore';
import { uk } from '@/i18n/uk';
import type { MedDocument } from '@/db/types';
import { addDoc, resetDb } from './helpers';

// Лише вигадані дані.
const IT = 100_000;
const PASSWORD = 'правильний-пароль';
const NONE = { newDocuments: 0, documents: 0, measurements: 0, medications: 0, events: 0 };

let profileId: string;
beforeEach(async () => {
  await resetDb();
  profileId = (await createProfile('Мама')).id;
});

async function backup() {
  const b = await createBackup(PASSWORD, { iterations: IT });
  await markBackupDone(b.snapshot);
  return b;
}
const ferritin = (doc: MedDocument, value = 12) => replaceDocumentMeasurements(doc, [{ id: `m-${doc.id}`, rawName: 'Феритин', value, unit: 'нг/мл' }]);
const pill = (over = {}) => ({ profileId, type: 'medication' as const, title: 'Вигаданий сироп', startDate: '2026-05-01', relatedBiomarkers: [], ...over });

describe('зміни, яких ще немає в копії', () => {
  it('без копії все вважається новим; після копії — нічого', async () => {
    const d = await addDoc(profileId);
    await ferritin(d);
    await saveEvent(pill());
    await saveEvent(pill({ type: 'procedure', title: 'Огляд' }));
    expect(await readPendingChanges()).toEqual({ newDocuments: 1, documents: 0, measurements: 1, medications: 1, events: 1 });
    await backup();
    expect(await readPendingChanges()).toEqual(NONE);
  });

  it('рахує нові, змінені й видалені документи, показники, ліки та події', async () => {
    const edited = await addDoc(profileId, { title: 'Перший' });
    const removed = await addDoc(profileId, { title: 'Другий' });
    await ferritin(edited);
    await ferritin(removed);
    const med = await saveEvent(pill());
    const visit = await saveEvent(pill({ type: 'procedure', title: 'Огляд' }));
    await backup();

    await addDoc(profileId, { title: 'Третій' });
    await updateDocument(edited.id, { notes: 'Дописано' });
    await ferritin(edited, 30);
    await deleteDocument(removed.id); // разом із показником
    await saveEvent(pill({ dose: '5 мл' }), med.id);
    await deleteEvent(visit.id);
    expect(await readPendingChanges()).toEqual({ newDocuments: 1, documents: 2, measurements: 2, medications: 1, events: 1 });
  });

  it('збереження без змін — не зміна', async () => {
    const d = await addDoc(profileId);
    await ferritin(d);
    await backup();
    await updateDocument(d.id, { title: d.title });
    await ferritin(d);
    expect(await readPendingChanges()).toEqual(NONE);
  });

  it('додане між створенням і збереженням файлу лишається «не в копії»', async () => {
    const b = await createBackup(PASSWORD, { iterations: IT });
    await addDoc(profileId);
    await markBackupDone(b.snapshot);
    expect((await readPendingChanges()).newDocuments).toBe(1);
  });

  it('демо-профіль не рахується — ні доданий, ні видалений', async () => {
    const demo = await createProfile('Демо');
    await setSetting('demoProfileId', demo.id);
    const d = await addDoc(demo.id);
    expect(await readPendingChanges()).toEqual(NONE);
    await backup();
    await deleteDocument(d.id);
    expect(await readPendingChanges()).toEqual(NONE);
  });

  it('після відновлення дата копії — з файлу, змін немає; відбиток у файл не потрапляє', async () => {
    await ferritin(await addDoc(profileId));
    await backup();
    const b = await createBackup(PASSWORD, { iterations: IT, now: '2026-12-01T10:00:00.000Z' });
    await resetDb();
    const opened = await openBackup(b.bytes, PASSWORD);
    expect(opened.data.settings.map((s) => s.key)).not.toContain('backupSnapshot');
    await applyRestore(opened);
    expect(await getSetting('lastBackupAt')).toBe('2026-12-01T10:00:00.000Z');
    expect(await readPendingChanges()).toEqual(NONE);
  });
});

describe('копію зроблено до оновлення застосунку (без відбитка)', () => {
  const at = '2026-06-01T10:00:00.000Z';
  async function old() {
    const saved = await addDoc(profileId, { title: 'Старий' });
    await db.documents.update(saved.id, { createdAt: '2026-05-01T10:00:00.000Z', updatedAt: '2026-05-01T10:00:00.000Z' });
    await ferritin(saved);
    await saveEvent(pill());
    await setSetting('lastBackupAt', at);
    return saved;
  }

  it('нові й змінені документи визначаються за датами', async () => {
    const saved = await old();
    expect(await readPendingChanges()).toEqual(NONE);
    await ferritin(await addDoc(profileId, { title: 'Новий' }));
    await updateDocument(saved.id, { notes: 'Дописано' });
    expect(await readPendingChanges()).toEqual({ ...NONE, newDocuments: 1, documents: 1, measurements: 1 });
  });

  it('після запуску нової версії рахуються і зміни ліків та показників', async () => {
    const saved = await old();
    await ensureBackupSnapshot();
    await saveEvent(pill({ title: 'Інший сироп' }));
    await ferritin(saved, 40);
    await ensureBackupSnapshot(); // повторний запуск відбиток не переписує
    expect(await readPendingChanges()).toEqual({ ...NONE, measurements: 1, medications: 1 });
  });

  it('якщо копії не було, відбиток не створюється', async () => {
    await ensureBackupSnapshot();
    expect(await getSetting('backupSnapshot')).toBeUndefined();
  });
});

describe('тексти плашки', () => {
  const t = uk.backupBanner;
  it('відмінює числа', () => {
    expect(t.newDocuments(1)).toBe('1 новий документ ще не в копії');
    expect(t.newDocuments(3)).toBe('3 нові документи ще не в копії');
    expect(t.newDocuments(12)).toBe('12 нових документів ще не в копії');
  });
  it('перелічує лише те, що змінилося', () => {
    expect(t.otherChanges({ ...NONE, newDocuments: 2 })).toBe('');
    expect(t.otherChanges({ newDocuments: 2, documents: 0, measurements: 5, medications: 1, events: 2 })).toBe('Інші зміни: 5 показників, 1 запис про ліки, 2 події');
    expect(t.otherChanges({ ...NONE, documents: 1 })).toBe('Зміни: 1 документ');
  });
});
