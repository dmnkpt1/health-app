import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/schema';
import { createProfile } from '@/db/repositories/profiles';
import { getSetting } from '@/db/repositories/settings';
import { DEMO_DOCUMENTS, monthsAgo } from '@/demo/data';
import { createDemoProfile, deleteDemoProfile, getDemoProfileId, type PageRenderer } from '@/demo/seed';
import { getBiomarker } from '@/data/biomarkers';
import { resetDb } from './helpers';

// У Node немає canvas — сторінка-заглушка.
const stubPage: PageRenderer = async () => ({ mime: 'image/jpeg', blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' }) });
const TODAY = new Date(2026, 11, 21);

beforeEach(resetDb);

async function seed() {
  return createDemoProfile(stubPage, TODAY);
}

describe('demo data', () => {
  it('8–10 documents over 2 years, all biomarker codes exist in the dictionary', () => {
    expect(DEMO_DOCUMENTS.length).toBeGreaterThanOrEqual(8);
    expect(DEMO_DOCUMENTS.length).toBeLessThanOrEqual(10);
    expect(Math.max(...DEMO_DOCUMENTS.map((d) => d.monthsAgo))).toBe(24);
    for (const d of DEMO_DOCUMENTS) for (const m of d.measurements) expect(getBiomarker(m.code), m.code).toBeTruthy();
  });
  it('monthsAgo', () => {
    expect(monthsAgo(0, TODAY)).toBe('2026-12-12');
    expect(monthsAgo(24, TODAY)).toBe('2024-12-12');
    expect(monthsAgo(13, TODAY)).toBe('2025-11-12');
  });
});

describe('createDemoProfile / deleteDemoProfile', () => {
  it('creates profile «Демо» with documents, files, measurements, events; makes it active', async () => {
    const mine = await createProfile('Мама');
    const id = await seed();
    const p = await db.profiles.get(id);
    expect(p?.name).toBe('Демо');
    expect(await getSetting('activeProfileId')).toBe(id);
    expect(await getDemoProfileId()).toBe(id);
    const docs = await db.documents.where('profileId').equals(id).toArray();
    expect(docs).toHaveLength(DEMO_DOCUMENTS.length);
    expect(await db.files.count()).toBe(DEMO_DOCUMENTS.length);
    expect(docs.filter((d) => d.kind === 'imaging' && d.title === 'УЗД щитовидної залози')).toHaveLength(2);
    expect(await db.events.where('profileId').equals(id).count()).toBe(3);
    // Профіль користувачки не зачеплено
    expect(await db.documents.where('profileId').equals(mine.id).count()).toBe(0);
  });

  it('story: ferritin rises after the «Залізо» event, TSH returns into the form range after L-тироксин', async () => {
    const id = await seed();
    const ms = await db.measurements.where('profileId').equals(id).toArray();
    const series = (code: string) => ms.filter((m) => m.biomarkerCode === code).sort((a, b) => a.date.localeCompare(b.date));
    const iron = (await db.events.where('profileId').equals(id).toArray()).find((e) => e.title === 'Залізо')!;
    const ferritin = series('FERRITIN');
    const before = ferritin.filter((m) => m.date < iron.startDate);
    const after = ferritin.filter((m) => m.date > iron.startDate);
    expect(before.at(-1)).toMatchObject({ value: 9, flag: 'L' });
    expect(after.map((m) => m.value)).toEqual([24, 41, 52]);
    expect(after.every((m) => m.flag === 'N')).toBe(true);
    const tsh = series('TSH');
    expect(tsh.map((m) => m.flag)).toEqual(['N', 'H', 'N']);
    expect(tsh.at(-1)!.date > (await db.events.where('profileId').equals(id).toArray()).find((e) => e.title === 'L-тироксин')!.startDate).toBe(true);
  });

  it('is not duplicated when added twice', async () => {
    const a = await seed();
    const b = await seed();
    expect(b).toBe(a);
    expect(await db.profiles.count()).toBe(1);
  });

  it('one call deletes everything of the demo and nothing else', async () => {
    const mine = await createProfile('Мама');
    await db.events.add({ id: 'e1', profileId: mine.id, type: 'note', title: 'Моє', startDate: '2026-01-01', relatedBiomarkers: [] });
    await seed();
    await deleteDemoProfile();
    expect(await getDemoProfileId()).toBeUndefined();
    expect((await db.profiles.toArray()).map((p) => p.name)).toEqual(['Мама']);
    expect(await db.documents.count()).toBe(0);
    expect(await db.files.count()).toBe(0);
    expect(await db.measurements.count()).toBe(0);
    expect(await db.events.count()).toBe(1);
    expect(await getSetting('activeProfileId')).toBe(mine.id);
  });

  it('a demo profile deleted the usual way is forgotten', async () => {
    const id = await seed();
    await db.profiles.delete(id);
    expect(await getDemoProfileId()).toBeUndefined();
    expect(await getSetting('demoProfileId')).toBeUndefined();
  });

  it('a failing page renderer leaves no half-created demo', async () => {
    let n = 0;
    const flaky: PageRenderer = async (d, date) => {
      if (++n === 4) throw new Error('canvas');
      return stubPage(d, date);
    };
    await expect(createDemoProfile(flaky, TODAY)).rejects.toThrow('canvas');
    expect(await db.profiles.count()).toBe(0);
    expect(await db.documents.count()).toBe(0);
    expect(await getSetting('demoProfileId')).toBeUndefined();
  });
});
