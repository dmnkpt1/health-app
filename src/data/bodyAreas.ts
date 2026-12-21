// Коди зон тіла. Підписи — у i18n/uk.ts (uk.bodyAreas).
export const BODY_AREAS = [
  'blood',
  'thyroid',
  'heart',
  'lungs',
  'stomach',
  'liver',
  'kidneys',
  'urinary',
  'gynecology',
  'breast',
  'bones',
  'spine',
  'brain',
  'eyes',
  'ent',
  'skin',
  'teeth',
  'general',
] as const;

export type BodyArea = (typeof BODY_AREAS)[number];

export function isBodyArea(code: string): code is BodyArea {
  return (BODY_AREAS as readonly string[]).includes(code);
}
