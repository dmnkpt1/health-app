import { db, normalizeTags, toRecord } from '../schema';
import { withReconnect } from '../resilience';
import { newId, nowIso } from '../ids';
import type { FileMime, MedDocument, StoredFile } from '../types';

export interface PreparedFile {
  mime: FileMime;
  blob: Blob;
  thumbnail?: Blob;
  pageCount?: number;
}

export type DocumentInput = Omit<MedDocument, 'id' | 'fileIds' | 'createdAt' | 'updatedAt'>;

/** Документ і всі його сторінки зберігаються однією транзакцією; порядок files = порядок сторінок. */
export async function createDocument(input: DocumentInput, files: PreparedFile[]): Promise<MedDocument> {
  const id = newId();
  const now = nowIso();
  const stored: StoredFile[] = files.map((f) => ({
    id: newId(),
    documentId: id,
    mime: f.mime,
    blob: f.blob,
    thumbnail: f.thumbnail,
    pageCount: f.pageCount,
    bytes: f.blob.size,
  }));
  const doc: MedDocument = {
    ...input,
    id,
    title: input.title.trim(),
    institution: input.institution?.trim() || undefined,
    doctor: input.doctor?.trim() || undefined,
    summary: input.summary?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    tags: normalizeTags(input.tags).length ? normalizeTags(input.tags) : undefined,
    fileIds: stored.map((s) => s.id),
    createdAt: now,
    updatedAt: now,
  };
  const records = await Promise.all(stored.map(toRecord));
  await withReconnect(() =>
    db.transaction('rw', db.documents, db.files, async () => {
      await db.files.bulkAdd(records);
      await db.documents.add(doc);
    }),
  );
  return doc;
}

export async function updateDocument(id: string, patch: Partial<DocumentInput>): Promise<void> {
  const clean: Partial<MedDocument> = { ...patch, updatedAt: nowIso() };
  for (const key of ['institution', 'doctor', 'summary', 'notes'] as const) {
    if (key in patch) clean[key] = patch[key]?.trim() || undefined;
  }
  if (patch.title !== undefined) clean.title = patch.title.trim();
  if ('tags' in patch) {
    const tags = normalizeTags(patch.tags);
    clean.tags = tags.length ? tags : undefined;
  }
  // Дата показників = дата документа, тож змінюємо їх разом в одній транзакції.
  await withReconnect(() =>
    db.transaction('rw', db.documents, db.measurements, async () => {
      await db.documents.update(id, clean);
      if (patch.date) await db.measurements.where('documentId').equals(id).modify({ date: patch.date });
    }),
  );
}

export async function deleteDocument(id: string): Promise<void> {
  await withReconnect(() =>
    db.transaction('rw', db.documents, db.files, db.measurements, async () => {
      await db.files.where('documentId').equals(id).delete();
      await db.measurements.where('documentId').equals(id).delete();
      await db.documents.delete(id);
    }),
  );
}

export async function getDocument(id: string): Promise<MedDocument | undefined> {
  return db.documents.get(id);
}

/** Документи профілю, новіші зверху. */
export async function listDocuments(profileId: string): Promise<MedDocument[]> {
  const docs = await db.documents
    .where('[profileId+date]')
    .between([profileId, ''], [profileId, '\uffff'])
    .toArray();
  return docs.sort(compareDocsDesc);
}

export function compareDocsDesc(a: MedDocument, b: MedDocument): number {
  return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
}

export async function recentDocuments(profileId: string, limit = 5): Promise<MedDocument[]> {
  return (await listDocuments(profileId)).slice(0, limit);
}

/** Раніше введені заклади (усі профілі) для автопідказки, частіші — першими. */
export async function listInstitutions(): Promise<string[]> {
  const counts = new Map<string, number>();
  await db.documents.each((d) => {
    if (d.institution) counts.set(d.institution, (counts.get(d.institution) ?? 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'uk')).map(([n]) => n);
}

export async function getFiles(ids: string[]): Promise<StoredFile[]> {
  const files = await db.files.bulkGet(ids);
  return files.filter((f): f is StoredFile => !!f);
}

export async function getFile(id: string): Promise<StoredFile | undefined> {
  return db.files.get(id);
}
