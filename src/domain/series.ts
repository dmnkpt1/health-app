// Ряди значень показника для списку, графіка і блоку «Варто звернути увагу». Чиста логіка.
import type { Measurement } from '@/db/types';
import { getBiomarker, type Biomarker, type BiomarkerCategory, BIOMARKER_CATEGORIES } from '@/data/biomarkers';
import { normalizeText } from './text';
import { toCanonical } from './units';
import { parseNumber } from './numbers';

/** Ключ показника: код словника або `raw:<нормалізована назва>` для вільних назв. */
export function measurementKey(m: Pick<Measurement, 'biomarkerCode' | 'rawName'>): string {
  return m.biomarkerCode ?? `raw:${normalizeText(m.rawName)}`;
}

export function isRawKey(key: string): boolean {
  return key.startsWith('raw:');
}

export interface Point {
  id: string;
  date: string;
  t: number;
  value: number | string;
  unit?: string;
  /** Значення в canonicalUnit (для осі Y); undefined — текстове або невідома одиниця. */
  y?: number;
  refLow?: number;
  refHigh?: number;
  refText?: string;
  yLow?: number;
  yHigh?: number;
  flag?: Measurement['flag'];
  documentId?: string;
  lesionLabel?: string;
  context?: string;
}

export const dateToT = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

export function buildSeries(ms: Measurement[], b: Biomarker | undefined): Point[] {
  return ms
    .map((m) => {
      const num = typeof m.value === 'number' ? m.value : parseNumber(m.value);
      const conv = (v: number | undefined) => (v === undefined ? undefined : toCanonical(v, m.unit, b));
      return {
        id: m.id,
        date: m.date,
        t: dateToT(m.date),
        value: m.value,
        unit: m.unit,
        y: num === undefined ? undefined : conv(num),
        refLow: m.refLow,
        refHigh: m.refHigh,
        refText: m.refText,
        yLow: conv(m.refLow),
        yHigh: conv(m.refHigh),
        flag: m.flag,
        documentId: m.documentId,
        lesionLabel: m.lesionLabel,
        context: m.context,
      };
    })
    .sort((a, b2) => a.t - b2.t || a.id.localeCompare(b2.id));
}

export type Trend = 'up' | 'down' | 'same';

/** Ключ утворення для групування: мітка без регістру й зайвих пробілів; '' — без мітки. */
export function lesionKey(p: Pick<Point, 'lesionLabel'> | undefined): string {
  return normalizeText(p?.lesionLabel ?? '');
}

export interface LesionLine {
  key: string;
  /** Мітка, як її написали останнього разу; undefined — без мітки. */
  label?: string;
  points: Point[];
}

/**
 * Окрема лінія для кожного утворення (docs/research/ultrasound-params.md, знахідка 1).
 * Порядок — за міткою («Вузол 1», «Вузол 2», «Вузол 10»); без мітки — окрема лінія, остання.
 */
export function splitByLesion(points: Point[]): LesionLine[] {
  const lines = new Map<string, LesionLine>();
  for (const p of points) {
    const k = lesionKey(p);
    const line = lines.get(k) ?? { key: k, points: [] };
    line.points.push(p);
    if (p.lesionLabel?.trim()) line.label = p.lesionLabel.trim();
    lines.set(k, line);
  }
  return [...lines.values()].sort((x, y) =>
    !x.key ? 1 : !y.key ? -1 : x.key.localeCompare(y.key, 'uk', { numeric: true }),
  );
}

/** Стрілка порівняно з попереднім значенням (↑ ↓ =). */
export function trend(points: Point[]): Trend | undefined {
  // Різні вузли одного показника не порівнюємо між собою: лише з попереднім виміром того ж утворення.
  const lastLabel = lesionKey(points.filter((p) => p.y !== undefined).at(-1));
  const nums = points.filter((p) => p.y !== undefined && lesionKey(p) === lastLabel);
  const last = nums[nums.length - 1];
  const prev = nums[nums.length - 2];
  if (!last || !prev) return undefined;
  const eps = Math.max(Math.abs(prev.y!) * 1e-9, 1e-12);
  if (Math.abs(last.y! - prev.y!) <= eps) return 'same';
  return last.y! > prev.y! ? 'up' : 'down';
}

export interface RefSegment {
  x1?: number;
  x2?: number;
  y1?: number;
  y2?: number;
}

/**
 * Смуга норми на графіку. Якщо межі однакові на всіх бланках — одна смуга на всю ширину.
 * Якщо межі змінювались — кожна точка має власну смугу від середини до попередньої
 * до середини до наступної дати (SPEC §5, «Показник»).
 */
export function referenceSegments(points: Point[]): RefSegment[] {
  const withRef = points.filter((p) => p.yLow !== undefined || p.yHigh !== undefined);
  if (withRef.length === 0) return [];
  const same = withRef.every((p) => p.yLow === withRef[0]!.yLow && p.yHigh === withRef[0]!.yHigh);
  if (same) return [{ y1: withRef[0]!.yLow, y2: withRef[0]!.yHigh }];
  return points.flatMap((p, i) => {
    if (p.yLow === undefined && p.yHigh === undefined) return [];
    const prev = points[i - 1];
    const next = points[i + 1];
    return [
      {
        x1: prev ? (prev.t + p.t) / 2 : undefined,
        x2: next ? (p.t + next.t) / 2 : undefined,
        y1: p.yLow,
        y2: p.yHigh,
      },
    ];
  });
}

export interface SeriesSummary {
  key: string;
  name: string;
  category: BiomarkerCategory;
  biomarker?: Biomarker;
  points: Point[];
  latest: Point;
  trend?: Trend;
}

export function seriesName(key: string, ms: Measurement[]): string {
  const b = getBiomarker(key);
  if (b) return b.names.uk;
  const latest = [...ms].sort((a, c) => c.date.localeCompare(a.date))[0];
  return latest?.rawName ?? key.replace(/^raw:/, '');
}

/** Усі показники профілю: один запис на біомаркер (або вільну назву). */
export function summarize(ms: Measurement[]): SeriesSummary[] {
  const groups = new Map<string, Measurement[]>();
  for (const m of ms) {
    const k = measurementKey(m);
    const g = groups.get(k);
    if (g) g.push(m);
    else groups.set(k, [m]);
  }
  return [...groups.entries()].map(([key, list]) => {
    const b = getBiomarker(key);
    const points = buildSeries(list, b);
    return {
      key,
      name: seriesName(key, list),
      category: b?.category ?? 'other',
      biomarker: b,
      points,
      latest: points[points.length - 1]!,
      trend: trend(points),
    };
  });
}

export interface CategoryGroup {
  category: BiomarkerCategory;
  items: SeriesSummary[];
}

/** Групування за категоріями в порядку словника; всередині — за назвою. */
export function groupByCategory(items: SeriesSummary[]): CategoryGroup[] {
  return BIOMARKER_CATEGORIES.map((category) => ({
    category,
    items: items.filter((i) => i.category === category).sort((a, b) => a.name.localeCompare(b.name, 'uk')),
  })).filter((g) => g.items.length > 0);
}

export interface AttentionItem {
  key: string;
  name: string;
  flag: 'L' | 'H';
  value: number | string;
  unit?: string;
  date: string;
}

/** «Варто звернути увагу»: останнє вимірювання кожного показника з прапорцем L або H. */
export function attentionItems(ms: Measurement[]): AttentionItem[] {
  return summarize(ms)
    .filter((s) => s.latest.flag === 'L' || s.latest.flag === 'H')
    .map((s) => ({
      key: s.key,
      name: s.name,
      flag: s.latest.flag as 'L' | 'H',
      value: s.latest.value,
      unit: s.latest.unit,
      date: s.latest.date,
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'uk'));
}
