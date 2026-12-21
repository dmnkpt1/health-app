import type { BiomarkerCategory } from './biomarkers';
import { getBiomarker } from './biomarkers';

/** До яких зон тіла належить показник (для тем «Показати лікарю» і параметрів УЗД). */
const CATEGORY_AREAS: Record<BiomarkerCategory, string[]> = {
  cbc: ['blood'],
  biochemistry: ['blood', 'liver', 'kidneys'],
  lipids: ['blood', 'heart'],
  thyroid: ['thyroid', 'blood'],
  iron: ['blood'],
  vitamins: ['blood'],
  glucose: ['blood'],
  coagulation: ['blood'],
  urine: ['urinary', 'kidneys'],
  hormones: ['blood'],
  imaging: [],
  other: [],
};

const CODE_AREAS: Record<string, string[]> = {
  THYROID_VOL_R: ['thyroid'],
  THYROID_VOL_L: ['thyroid'],
  CREATININE: ['blood', 'kidneys'],
  ALT: ['blood', 'liver'],
  AST: ['blood', 'liver'],
};

export function biomarkerAreas(code: string | undefined): string[] {
  const b = getBiomarker(code);
  if (!b) return [];
  return CODE_AREAS[b.code] ?? CATEGORY_AREAS[b.category];
}
