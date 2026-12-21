import raw from './biomarkers.json';

export const BIOMARKER_CATEGORIES = [
  'cbc',
  'biochemistry',
  'lipids',
  'thyroid',
  'iron',
  'vitamins',
  'glucose',
  'coagulation',
  'urine',
  'hormones',
  'imaging',
  'other',
] as const;

export type BiomarkerCategory = (typeof BIOMARKER_CATEGORIES)[number];

/** Запис словника (SPEC §4). Референсних меж тут немає навмисно — вони беруться з бланка. */
export interface Biomarker {
  code: string;
  category: BiomarkerCategory;
  names: { uk: string; ru?: string; en: string };
  aliases: string[];
  canonicalUnit?: string;
  units?: { unit: string; toCanonical: number; source?: string }[];
  valueType: 'number' | 'text';
  defaultRetestMonths?: number;
}

export const BIOMARKERS = raw as Biomarker[];

const byCode = new Map(BIOMARKERS.map((b) => [b.code, b]));

export function getBiomarker(code: string | undefined): Biomarker | undefined {
  return code ? byCode.get(code) : undefined;
}
