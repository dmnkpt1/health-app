import type { Extractor, ExtractionResult } from './types';

/** Ручне внесення: нічого не розпізнає, користувач заповнює форму сам. */
export class ManualExtractor implements Extractor {
  readonly id = 'manual' as const;
  async extract(): Promise<ExtractionResult> {
    return { measurements: [], warnings: [] };
  }
}
