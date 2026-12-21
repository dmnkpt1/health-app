// Контракт розпізнавання — SPEC §7.
import type { DocumentKind } from '@/db/types';

export type Confidence = 'high' | 'medium' | 'low';

export interface ExtractedMeasurement {
  rawName: string;
  value: number | string;
  unit?: string;
  refLow?: number;
  refHigh?: number;
  refText?: string;
  flag?: 'L' | 'N' | 'H';
  /** Заповнює matching.ts, не модель. */
  biomarkerCode?: string;
  confidence: Confidence;
}

export interface ExtractionResult {
  documentKind?: DocumentKind;
  title?: string;
  date?: string;
  institution?: string;
  /** 1–3 речення, без інтерпретацій і діагнозів. */
  summary?: string;
  measurements: ExtractedMeasurement[];
  warnings: string[];
}

export interface Extractor {
  id: 'manual' | 'claude';
  extract(pages: Blob[], signal?: AbortSignal): Promise<ExtractionResult>;
}
