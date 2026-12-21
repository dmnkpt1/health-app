import type { DocumentKind, MedDocument } from '@/db/types';
import { normalizeText } from './text';

export interface DocumentFilter {
  query?: string;
  kind?: DocumentKind;
  bodyArea?: string;
}

/** Текст, у якому шукаємо: назва, заклад, лікар, нотатки, резюме (SPEC §5, «Документи»). */
function haystack(d: MedDocument): string {
  return normalizeText([d.title, d.institution, d.doctor, d.notes, d.summary].filter(Boolean).join(' '));
}

/** Кожне слово запиту має входити в текст документа як підрядок: «щит» знаходить «щитовидної». */
export function matchesQuery(d: MedDocument, query: string): boolean {
  const tokens = normalizeText(query).split(' ').filter(Boolean);
  if (tokens.length === 0) return true;
  const text = haystack(d);
  return tokens.every((t) => text.includes(t));
}

export function filterDocuments(docs: MedDocument[], f: DocumentFilter): MedDocument[] {
  return docs.filter(
    (d) =>
      (!f.kind || d.kind === f.kind) &&
      (!f.bodyArea || d.bodyAreas.includes(f.bodyArea)) &&
      (!f.query || matchesQuery(d, f.query)),
  );
}
