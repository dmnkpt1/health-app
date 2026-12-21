import { describe, expect, it } from 'vitest';
import raw from '@/data/biomarkers.json';
import { BIOMARKER_CATEGORIES } from '@/data/biomarkers';
import { normalizeText } from '@/domain/text';

const ALLOWED_KEYS = new Set(['code', 'category', 'names', 'aliases', 'canonicalUnit', 'units', 'valueType', 'defaultRetestMonths']);

describe('biomarkers.json (SPEC §4)', () => {
  const list = raw as Record<string, unknown>[];

  it('is a non-empty array', () => {
    expect(Array.isArray(list)).toBe(true);
    expect(list.length).toBeGreaterThanOrEqual(25);
  });

  it.each(list.map((b) => [b.code as string, b]))('%s matches the schema', (_code, b) => {
    for (const k of Object.keys(b)) expect(ALLOWED_KEYS, `зайвий ключ ${k}`).toContain(k);
    expect(b.code).toMatch(/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/);
    expect(BIOMARKER_CATEGORIES).toContain(b.category);
    const names = b.names as Record<string, unknown>;
    expect(typeof names.uk).toBe('string');
    expect(typeof names.en).toBe('string');
    if ('ru' in names) expect(typeof names.ru).toBe('string');
    expect(Array.isArray(b.aliases)).toBe(true);
    expect((b.aliases as unknown[]).length).toBeGreaterThan(0);
    for (const a of b.aliases as unknown[]) expect(typeof a).toBe('string');
    expect(['number', 'text']).toContain(b.valueType);
    if ('canonicalUnit' in b) expect(typeof b.canonicalUnit).toBe('string');
    if ('units' in b) {
      for (const u of b.units as Record<string, unknown>[]) {
        expect(typeof u.unit).toBe('string');
        expect(typeof u.toCanonical).toBe('number');
        expect(u.toCanonical as number).toBeGreaterThan(0);
        if ('source' in u) expect(typeof u.source).toBe('string');
      }
    }
    if ('defaultRetestMonths' in b) {
      expect(Number.isInteger(b.defaultRetestMonths)).toBe(true);
      expect(b.defaultRetestMonths as number).toBeGreaterThan(0);
    }
  });

  it('has no reference ranges (CLAUDE.md rule 3)', () => {
    const text = JSON.stringify(raw).toLowerCase();
    for (const forbidden of ['reflow', 'refhigh', 'reference', 'norm']) expect(text).not.toContain(`"${forbidden}`);
  });

  it('codes are unique and aliases do not collide between biomarkers', () => {
    const codes = list.map((b) => b.code);
    expect(new Set(codes).size).toBe(codes.length);
    const owner = new Map<string, string>();
    for (const b of list) {
      for (const a of b.aliases as string[]) {
        const n = normalizeText(a);
        const prev = owner.get(n);
        expect(prev === undefined || prev === b.code, `alias «${a}» у ${prev} і ${b.code}`).toBe(true);
        owner.set(n, b.code as string);
      }
    }
  });

  it('imaging parameters use the imaging category', () => {
    for (const code of ['THYROID_VOL_R', 'THYROID_VOL_L']) {
      expect(list.find((b) => b.code === code)?.category).toBe('imaging');
    }
  });

  it('covers the starter set from the overnight brief', () => {
    const codes = new Set(list.map((b) => b.code));
    for (const c of ['HGB', 'WBC', 'PLT', 'FERRITIN', 'IRON', 'TSH', 'FT4', 'GLUCOSE', 'HBA1C', 'CHOL_TOTAL', 'VIT_D', 'VIT_B12']) {
      expect(codes).toContain(c);
    }
  });
});
