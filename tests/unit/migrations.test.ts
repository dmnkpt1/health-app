import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db, HealthDB, SCHEMA_VERSION } from '@/db/schema';
import type { HealthEvent, MedDocument, Measurement, Profile, Reminder } from '@/db/types';
import { buildArchive, type BackupData, type FileMeta } from '@/backup/archive';
import { bytesToBase64 } from '@/backup/base64';
import { createBackup } from '@/backup/backup';
import { deriveKey, encrypt, randomBytes } from '@/backup/crypto';
import { encodeBackupFile, encodeHeader, FORMAT_VERSION, type BackupHeader } from '@/backup/format';
import { applyRestore, openBackup } from '@/backup/restore';
import { fakeBytes, resetDb } from './helpers';

// Вигадані дані. Схема версії 1 дослівно — так її створювала перша версія застосунку (SPEC §3).
const V1 = {
  profiles: 'id',
  documents: 'id, profileId, kind, date, [profileId+date], *bodyAreas',
  files: 'id, documentId',
  measurements: 'id, profileId, documentId, biomarkerCode, [profileId+biomarkerCode+date]',
  events: 'id, profileId, type, startDate, *relatedBiomarkers',
  reminders: 'id, profileId, nextDue',
  settings: 'key',
};
const NAME = 'medkartka-migration-1-3';
const IT = 100_000;
const PASSWORD = 'правильний-пароль';
const T = '2025-03-01T10:00:00.000Z';

const profile: Profile = { id: 'p1', name: 'Тестова', color: '#0f5f8c', createdAt: T };
const doc = (id: string, over: Partial<MedDocument> = {}): MedDocument => ({
  id,
  profileId: 'p1',
  kind: 'lab',
  title: 'Загальний аналіз крові',
  date: '2025-02-20',
  bodyAreas: ['blood'],
  fileIds: [`f-${id}`],
  createdAt: T,
  updatedAt: T,
  ...over,
});
const meas = (id: string, documentId: string, over: Partial<Measurement> = {}): Measurement => ({
  id,
  profileId: 'p1',
  documentId,
  biomarkerCode: 'FERRITIN',
  rawName: 'Феритин',
  value: 18,
  unit: 'нг/мл',
  refLow: 13,
  refHigh: 150,
  date: '2025-02-20',
  source: 'manual',
  verified: true,
  ...over,
});
const event: HealthEvent = {
  id: 'e1',
  profileId: 'p1',
  type: 'medication',
  title: 'Залізо',
  startDate: '2025-02-21',
  relatedBiomarkers: ['FERRITIN'],
};
const reminder: Reminder = { id: 'r1', profileId: 'p1', target: { biomarkerCode: 'FERRITIN' }, intervalMonths: 3, nextDue: '2025-05-21', source: 'auto' };

const bytesOf = async (b: Blob) => Array.from(new Uint8Array(await b.arrayBuffer()));

describe('Dexie: база версії 1 відкривається у версії 3 без втрат', () => {
  beforeEach(() => Dexie.delete(NAME));
  afterEach(() => Dexie.delete(NAME));

  it('профілі, документи, файли (Blob і ArrayBuffer), показники, події, нагадування й налаштування на місці', async () => {
    const jpeg = fakeBytes(1500, 3);
    const pdf = fakeBytes(2200, 4);
    const thumb = fakeBytes(120, 5);

    const old = new Dexie(NAME);
    old.version(1).stores(V1);
    await old.open();
    await old.table('profiles').add(profile);
    await old.table('documents').bulkAdd([
      doc('d1'),
      doc('d2', { kind: 'imaging', title: 'УЗД щитовидної залози', bodyAreas: ['thyroid'] }),
      // теги могли потрапити в базу v1 з копії новішої версії: міграція 3 їх чистить
      doc('d3', { tags: [' Загальний аналіз сечі ', 'загальний аналіз сечі', '', 7] as unknown as string[] }),
      doc('d4', { tags: ['  '] }),
    ]);
    // Перші версії зберігали Blob, пізніші (ще у v1) — ArrayBuffer: обидва мають читатися.
    await old.table('files').bulkAdd([
      { id: 'f-d1', documentId: 'd1', mime: 'image/jpeg', blob: new Blob([jpeg], { type: 'image/jpeg' }), thumbnail: new Blob([thumb], { type: 'image/jpeg' }), bytes: jpeg.length },
      { id: 'f-d2', documentId: 'd2', mime: 'application/pdf', blob: pdf.slice().buffer, pageCount: 2, bytes: pdf.length },
      { id: 'f-d3', documentId: 'd3', mime: 'image/jpeg', blob: jpeg.slice().buffer, bytes: jpeg.length },
      { id: 'f-d4', documentId: 'd4', mime: 'image/jpeg', blob: jpeg.slice().buffer, bytes: jpeg.length },
    ]);
    await old.table('measurements').bulkAdd([
      meas('m1', 'd1'),
      meas('m2', 'd2', { biomarkerCode: 'THYROID_VOL_R', rawName: 'Обʼєм правої частки', value: 5.1, unit: 'см³', refLow: undefined, refHigh: undefined }),
    ]);
    await old.table('events').add(event);
    await old.table('reminders').add(reminder);
    await old.table('settings').bulkAdd([
      { key: 'activeProfileId', value: 'p1' },
      { key: 'fontScale', value: 1.3 },
    ]);
    old.close();

    const v3 = new HealthDB(NAME);
    await v3.open();
    expect(v3.verno).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(3);

    expect(await v3.profiles.toArray()).toEqual([profile]);
    expect(await v3.documents.count()).toBe(4);
    expect(await v3.documents.get('d1')).toEqual(doc('d1'));
    expect(await v3.documents.get('d3')).toMatchObject({ tags: ['Загальний аналіз сечі'] });
    expect((await v3.documents.get('d4')) && 'tags' in (await v3.documents.get('d4'))!).toBe(false);

    const f1 = (await v3.files.get('f-d1'))!;
    expect(f1.blob).toBeInstanceOf(Blob);
    expect(await bytesOf(f1.blob)).toEqual(Array.from(jpeg));
    expect(await bytesOf(f1.thumbnail!)).toEqual(Array.from(thumb));
    const f2 = (await v3.files.get('f-d2'))!;
    expect(f2.blob.type).toBe('application/pdf');
    expect(await bytesOf(f2.blob)).toEqual(Array.from(pdf));
    expect(f2.pageCount).toBe(2);

    expect(await v3.measurements.get('m1')).toEqual(meas('m1', 'd1'));
    const series = await v3.measurements
      .where('[profileId+biomarkerCode+date]')
      .between(['p1', 'FERRITIN', ''], ['p1', 'FERRITIN', '\uffff'])
      .toArray();
    expect(series.map((m) => m.id)).toEqual(['m1']);
    expect(await v3.events.toArray()).toEqual([event]);
    expect(await v3.reminders.toArray()).toEqual([reminder]);
    expect((await v3.settings.get('fontScale'))?.value).toBe(1.3);
    // індекси v1 працюють як раніше
    expect(await v3.documents.where('bodyAreas').equals('thyroid').primaryKeys()).toEqual(['d2']);
    v3.close();
  });
});

/** Копія так, як її робила версія зі схемою 1: без tags, lesionLabel і context. */
async function backupV1(): Promise<{ bytes: Uint8Array; jpeg: Uint8Array }> {
  const jpeg = fakeBytes(1300, 8);
  const meta: FileMeta = { id: 'f-d1', documentId: 'd1', mime: 'image/jpeg', bytes: jpeg.length, hasThumbnail: false };
  const data: BackupData = {
    schemaVersion: 1,
    profiles: [profile],
    documents: [doc('d1')],
    files: [meta],
    measurements: [meas('m1', 'd1')],
    events: [event],
    reminders: [reminder],
    settings: [
      { key: 'activeProfileId', value: 'p1' },
      { key: 'lastBackupAt', value: T },
    ],
  };
  const zip = buildArchive({ data, files: new Map([['f-d1', jpeg]]), thumbnails: new Map() });
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const header: BackupHeader = {
    format: FORMAT_VERSION,
    createdAt: T,
    appVersion: '0.1.0',
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: IT, salt: bytesToBase64(salt) },
    cipher: { name: 'AES-GCM', iv: bytesToBase64(iv) },
  };
  const headerBytes = encodeHeader(header);
  const ciphertext = await encrypt(await deriveKey(PASSWORD, salt, IT), iv, headerBytes, zip);
  return { bytes: encodeBackupFile(headerBytes, ciphertext), jpeg };
}

describe('резервні копії між версіями схеми', () => {
  beforeEach(resetDb);

  it('стара копія (schemaVersion 1) відновлюється в базу версії 3', async () => {
    const { bytes, jpeg } = await backupV1();
    const opened = await openBackup(bytes, PASSWORD);
    expect(opened.data.schemaVersion).toBe(1);
    expect(opened.preview).toMatchObject({ profiles: 1, documents: 1, measurements: 1 });
    await applyRestore(opened);

    expect(await db.profiles.toArray()).toEqual([profile]);
    expect(await db.documents.get('d1')).toEqual(doc('d1'));
    expect(await db.measurements.get('m1')).toEqual(meas('m1', 'd1'));
    expect(await db.events.toArray()).toEqual([event]);
    expect(await db.reminders.toArray()).toEqual([reminder]);
    const f = (await db.files.get('f-d1'))!;
    expect(await bytesOf(f.blob)).toEqual(Array.from(jpeg));
    expect((await db.settings.get('activeProfileId'))?.value).toBe('p1');
  });

  it('tags, lesionLabel і context переживають бекап і відновлення', async () => {
    await db.profiles.add(profile);
    await db.documents.add(doc('d1', { kind: 'imaging', title: 'УЗД щитовидної залози', tags: ['Доплерографія', 'Еластографія'] }));
    await db.files.add({ id: 'f-d1', documentId: 'd1', mime: 'image/jpeg', blob: new Blob([fakeBytes(900, 2)], { type: 'image/jpeg' }), bytes: 900 });
    await db.measurements.bulkAdd([
      meas('m1', 'd1', { biomarkerCode: 'NODULE_SIZE', rawName: 'Розмір вузла', value: 8, unit: 'мм', refLow: undefined, refHigh: undefined, lesionLabel: 'Вузол 1, права частка', context: 'поздовжній розмір' }),
      meas('m2', 'd1', { biomarkerCode: 'NODULE_SIZE', rawName: 'Розмір вузла', value: 5, unit: 'мм', refLow: undefined, refHigh: undefined, lesionLabel: 'Вузол 2, ліва частка' }),
    ]);
    const before = { docs: await db.documents.toArray(), ms: await db.measurements.toArray() };

    const { bytes } = await createBackup(PASSWORD, { iterations: IT });
    await resetDb();
    expect(await db.documents.count()).toBe(0);
    const opened = await openBackup(bytes, PASSWORD);
    expect(opened.data.schemaVersion).toBe(3);
    await applyRestore(opened);

    expect(await db.documents.toArray()).toEqual(before.docs);
    expect(await db.measurements.toArray()).toEqual(before.ms);
    expect(await db.documents.get('d1')).toMatchObject({ tags: ['Доплерографія', 'Еластографія'] });
    expect(await db.measurements.get('m1')).toMatchObject({ lesionLabel: 'Вузол 1, права частка', context: 'поздовжній розмір' });
  });
});
