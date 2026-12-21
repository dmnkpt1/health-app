import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildPdf, A4_PT } from '@/pdf/pdfWriter';
import { buildReportModel } from '@/pdf/doctorReport';
import { summarize } from '@/domain/series';
import type { MedDocument, Measurement } from '@/db/types';

// Будь-який справжній JPEG підходить: беремо вигадану фікстуру.
const jpeg = new Uint8Array(readFileSync('tests/fixtures/files/page-1.jpg'));

describe('pdfWriter', () => {
  it('produces a valid A4 PDF that pdf.js can open', async () => {
    const bytes = buildPdf([
      { jpeg, width: 800, height: 1100 },
      { jpeg, width: 800, height: 1100 },
    ]);
    expect(new TextDecoder().decode(bytes.subarray(0, 8))).toBe('%PDF-1.4');
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    expect(doc.numPages).toBe(2);
    const page = await doc.getPage(2);
    expect(page.view.map((v) => Math.round(v))).toEqual([0, 0, Math.round(A4_PT[0]), Math.round(A4_PT[1])]);
    const ops = await page.getOperatorList();
    expect(ops.fnArray.length).toBeGreaterThan(0);
    await doc.destroy();
  });

  it('xref offsets point at objects', () => {
    const bytes = buildPdf([{ jpeg, width: 800, height: 1100 }]);
    const text = new TextDecoder('latin1').decode(bytes);
    const startxref = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    const entries = [...text.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    entries.forEach((off, i) => expect(text.slice(off, off + 8)).toBe(`${i + 1} 0 obj`.padEnd(8, '\n').slice(0, 8)));
  });
});

describe('doctor report model', () => {
  const m = (o: Partial<Measurement>): Measurement => ({
    id: Math.random().toString(36),
    profileId: 'p',
    rawName: 'x',
    value: 1,
    date: '2026-01-01',
    source: 'manual',
    verified: true,
    ...o,
  });
  it('shows up to 5 latest dates, flags and unit differences', () => {
    const ms = [
      ...['2021', '2022', '2023', '2024', '2025', '2026'].map((y, i) =>
        m({ biomarkerCode: 'TSH', rawName: 'ТТГ', value: 1 + i / 10, unit: 'мМО/л', date: `${y}-03-01` }),
      ),
      m({ biomarkerCode: 'FERRITIN', rawName: 'Феритин', value: 12, unit: 'нг/мл', flag: 'L', date: '2026-03-01' }),
      m({ biomarkerCode: 'FERRITIN', rawName: 'Феритин', value: 20, unit: 'мкг/л', date: '2025-03-01' }),
    ];
    const docs = [{ id: 'd', date: '2026-03-01', title: 'УЗД щитовидної залози', institution: 'Тест-Лаб' } as MedDocument];
    const model = buildReportModel({ profileName: 'Мама', topicTitle: 'Щитовидка', series: summarize(ms), docs, generatedAt: '2026-12-21' });
    expect(model.title).toBe('Медична історія: Щитовидка');
    expect(model.dates).toEqual(['01.03.2022', '01.03.2023', '01.03.2024', '01.03.2025', '01.03.2026']);
    const ferritin = model.rows.find((r) => r.name === 'Феритин')!;
    expect(ferritin.unit).toBe('нг/мл');
    expect(ferritin.cells).toEqual(['', '', '', '20 мкг/л', '12 ↓']);
    expect(model.rows.find((r) => r.name.startsWith('ТТГ'))!.cells[4]).toBe('1,5');
    expect(model.docs).toEqual([{ date: '01.03.2026', title: 'УЗД щитовидної залози', institution: 'Тест-Лаб' }]);
  });
});
