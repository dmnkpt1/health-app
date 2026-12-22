// Словник ліків для автопідказки назв (docs/research/medications-uk.notes.md).
// Без доз і рекомендацій; relatedBiomarkers — що зазвичай контролюють, рішення за лікарем.
//
// Файл (~58 КБ) не входить у JS-бандл: він вантажиться окремим запитом до того самого сайту
// лише тоді, коли відкрито форму ліків, і кешується service worker (працює офлайн).
import url from './medications-uk.json?url';

export interface Medication {
  id: string;
  /** МНН англійською. */
  inn: string;
  /** МНН українською. */
  innUk: string;
  group: string;
  tradeNames: string[];
  relatedBiomarkers: string[];
  source?: string;
  registerSnapshot?: string;
}

let cache: Promise<Medication[]> | undefined;

export function loadMedications(): Promise<Medication[]> {
  cache ??= fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`medications: HTTP ${r.status}`);
      return r.json() as Promise<{ medications: Medication[] }>;
    })
    .then((d) => d.medications)
    .catch((e) => {
      cache = undefined; // наступна спроба — знову
      throw e;
    });
  return cache;
}
