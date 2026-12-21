// ВИГАДАНІ демо-дані: профіль «Демо», 10 документів за 2 роки. Жодних реальних людей і лабораторій.
// Дати рахуються від сьогодні, тож демо завжди «свіже». Сюжет:
// - феритин низький → подія «Залізо» → феритин росте;
// - ТТГ підвищується → «L-тироксин» → ТТГ повертається в норму бланка;
// - два УЗД щитовидної залози з різницею в рік.
import type { DocumentKind, EventType } from '@/db/types';
import type { BodyArea } from '@/data/bodyAreas';

export const DEMO_PROFILE_NAME = 'Демо';
export const DEMO_LAB = 'Демо-Лаб (вигадана)';
export const DEMO_CLINIC = 'Демо-клініка (вигадана)';

export interface DemoMeasurement {
  code: string;
  rawName: string;
  value: number | string;
  unit?: string;
  refLow?: number;
  refHigh?: number;
  refText?: string;
}

export interface DemoDocument {
  monthsAgo: number;
  kind: DocumentKind;
  title: string;
  institution: string;
  bodyAreas: BodyArea[];
  summary?: string;
  doctor?: string;
  measurements: DemoMeasurement[];
}

export interface DemoEvent {
  type: EventType;
  title: string;
  startMonthsAgo: number;
  endMonthsAgo?: number;
  dose?: string;
  relatedBiomarkers: string[];
  confirmedByDoctor?: boolean;
  notes?: string;
}

const hgb = (v: number): DemoMeasurement => ({ code: 'HGB', rawName: 'Гемоглобін', value: v, unit: 'г/л', refLow: 120, refHigh: 140 });
const ferritin = (v: number): DemoMeasurement => ({ code: 'FERRITIN', rawName: 'Феритин', value: v, unit: 'нг/мл', refLow: 13, refHigh: 150 });
const tsh = (v: number): DemoMeasurement => ({ code: 'TSH', rawName: 'ТТГ', value: v, unit: 'мкМО/мл', refLow: 0.4, refHigh: 4 });
const ft4 = (v: number): DemoMeasurement => ({ code: 'FT4', rawName: 'Т4 вільний', value: v, unit: 'пмоль/л', refLow: 10, refHigh: 22 });

const blood = (monthsAgo: number, h: number, f: number): DemoDocument => ({
  monthsAgo,
  kind: 'lab',
  title: 'Загальний аналіз крові та феритин',
  institution: DEMO_LAB,
  bodyAreas: ['blood'],
  measurements: [hgb(h), ferritin(f)],
});

const thyroid = (monthsAgo: number, t: number, f4: number, extra: DemoMeasurement[] = []): DemoDocument => ({
  monthsAgo,
  kind: 'lab',
  title: 'Гормони щитовидної залози',
  institution: DEMO_LAB,
  bodyAreas: ['thyroid'],
  measurements: [tsh(t), ft4(f4), ...extra],
});

export const DEMO_DOCUMENTS: DemoDocument[] = [
  blood(24, 121, 15),
  thyroid(21, 3.6, 13.1, [{ code: 'ANTI_TPO', rawName: 'Антитіла до ТПО', value: 48, unit: 'МО/мл', refHigh: 34 }]),
  {
    monthsAgo: 19,
    kind: 'imaging',
    title: 'УЗД щитовидної залози',
    institution: DEMO_CLINIC,
    bodyAreas: ['thyroid'],
    summary: 'Обʼєм залози 11 см³. Дрібне утворення 4 мм у правій частці. (Демо-текст, вигаданий.)',
    measurements: [],
  },
  blood(15, 116, 9),
  blood(12, 124, 24),
  thyroid(10, 4.7, 11.2),
  blood(7, 129, 41),
  {
    monthsAgo: 7,
    kind: 'imaging',
    title: 'УЗД щитовидної залози',
    institution: DEMO_CLINIC,
    bodyAreas: ['thyroid'],
    summary: 'Обʼєм залози 11 см³. Утворення 4 мм у правій частці без змін порівняно з попереднім УЗД. (Демо-текст, вигаданий.)',
    measurements: [],
  },
  thyroid(5, 2.4, 14.8),
  {
    ...blood(1, 132, 52),
    title: 'Загальний аналіз крові, феритин, біохімія',
    measurements: [
      hgb(132),
      ferritin(52),
      { code: 'GLUCOSE', rawName: 'Глюкоза', value: 5.1, unit: 'ммоль/л', refLow: 3.9, refHigh: 5.8 },
      { code: 'CHOL_TOTAL', rawName: 'Холестерин загальний', value: 5.6, unit: 'ммоль/л', refHigh: 5.2 },
    ],
  },
];

export const DEMO_EVENTS: DemoEvent[] = [
  {
    type: 'medication',
    title: 'Залізо',
    startMonthsAgo: 14,
    endMonthsAgo: 8,
    dose: '1 таблетка на день',
    relatedBiomarkers: ['FERRITIN', 'HGB'],
  },
  {
    type: 'medication',
    title: 'L-тироксин',
    startMonthsAgo: 9,
    dose: '25 мкг зранку',
    relatedBiomarkers: ['TSH', 'FT4'],
  },
  {
    type: 'note',
    title: 'Консультація ендокринолога (демо)',
    startMonthsAgo: 9,
    relatedBiomarkers: ['TSH'],
    notes: 'Вигаданий запис для демонстрації.',
  },
];

/** Дата «n місяців тому», 12-те число (щоб не впиратися в кінець місяця). */
export function monthsAgo(n: number, today = new Date()): string {
  const d = new Date(Date.UTC(today.getFullYear(), today.getMonth() - n, 12));
  return d.toISOString().slice(0, 10);
}
