// Теми режиму «Показати лікарю»: зони тіла + «Усі аналізи крові» + «Усе за останній рік».
import type { MedDocument, Measurement } from '@/db/types';
import { BODY_AREAS } from '@/data/bodyAreas';
import { biomarkerAreas } from '@/data/biomarkerAreas';
import { documentAreas } from './documentAreas';

export type TopicId = string; // 'area:<code>' | 'blood-all' | 'last-year'

export const BLOOD_ALL = 'blood-all';
export const LAST_YEAR = 'last-year';

function measurementAreas(m: Measurement, docsById: Map<string, MedDocument>): string[] {
  const doc = m.documentId ? docsById.get(m.documentId) : undefined;
  return [...new Set([...biomarkerAreas(m.biomarkerCode), ...(doc ? documentAreas(doc) : [])])];
}

/** Теми з даними: зони тіла, для яких є документи чи показники, у порядку довідника. */
export function availableTopics(docs: MedDocument[], ms: Measurement[]): TopicId[] {
  const byId = new Map(docs.map((d) => [d.id, d]));
  const used = new Set<string>();
  for (const d of docs) documentAreas(d).forEach((a) => used.add(a));
  for (const m of ms) measurementAreas(m, byId).forEach((a) => used.add(a));
  return [...BODY_AREAS.filter((a) => used.has(a)).map((a) => `area:${a}`), BLOOD_ALL, LAST_YEAR];
}

function yearAgo(today: string): string {
  const [y, m, d] = today.split('-');
  return `${Number(y) - 1}-${m}-${d}`;
}

export interface TopicContent {
  docs: MedDocument[];
  measurements: Measurement[];
}

export function topicContent(topic: TopicId, docs: MedDocument[], ms: Measurement[], today: string): TopicContent {
  const byId = new Map(docs.map((d) => [d.id, d]));
  let docFilter: (d: MedDocument) => boolean;
  let mFilter: (m: Measurement) => boolean;
  if (topic === LAST_YEAR) {
    const from = yearAgo(today);
    docFilter = (d) => d.date >= from;
    mFilter = (m) => m.date >= from;
  } else if (topic === BLOOD_ALL) {
    const bloodMeasurementDocs = new Set(
      ms.filter((m) => biomarkerAreas(m.biomarkerCode).includes('blood')).map((m) => m.documentId),
    );
    docFilter = (d) =>
      d.kind === 'lab' && (d.bodyAreas.length === 0 || documentAreas(d).includes('blood') || bloodMeasurementDocs.has(d.id));
    mFilter = (m) => {
      if (biomarkerAreas(m.biomarkerCode).includes('blood')) return true;
      const doc = m.documentId ? byId.get(m.documentId) : undefined;
      return !m.biomarkerCode && !!doc && docFilter(doc);
    };
  } else {
    const area = topic.replace(/^area:/, '');
    docFilter = (d) => documentAreas(d).includes(area);
    mFilter = (m) => measurementAreas(m, byId).includes(area);
  }
  return {
    docs: docs.filter(docFilter).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    measurements: ms.filter(mFilter),
  };
}
