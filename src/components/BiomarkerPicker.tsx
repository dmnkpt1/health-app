import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { X } from 'lucide-react';
import { listMeasurements } from '@/db/repositories/measurements';
import { getBiomarker } from '@/data/biomarkers';
import { searchBiomarkers } from '@/domain/biomarkerSearch';
import { Chip } from './ui/chip';
import { Input } from './ui/field';
import { uk } from '@/i18n/uk';

interface Props {
  profileId: string;
  selected: string[];
  onChange: (codes: string[]) => void;
  /** Один показник (нагадування) чи кілька (події). */
  single?: boolean;
  label: string;
  hint?: string;
  /** Підпис під вибраними чипами (напр. «Зазвичай контролюють — уточніть у лікаря»). */
  note?: string;
  error?: string;
}

/**
 * Вибір показників зі словника. Без пошуку пропонує ті, що вже є в цьому профілі, —
 * так мамі не треба нічого набирати для типових випадків.
 */
export function BiomarkerPicker({ profileId, selected, onChange, single, label, hint, note, error }: Props) {
  const [query, setQuery] = useState('');
  const measured = useLiveQuery(async () => {
    const codes = new Set((await listMeasurements(profileId)).map((m) => m.biomarkerCode).filter((c): c is string => !!c));
    return [...codes].map((c) => getBiomarker(c)!).filter(Boolean);
  }, [profileId]);
  const options = useMemo(() => (query.trim() ? searchBiomarkers(query, 8) : (measured ?? []).slice(0, 12)), [query, measured]);

  const toggle = (code: string) => {
    if (single) onChange(selected.includes(code) ? [] : [code]);
    else onChange(selected.includes(code) ? selected.filter((c) => c !== code) : [...selected, code]);
  };

  return (
    <fieldset className="space-y-2">
      <legend className="font-semibold">{label}</legend>
      {hint && <p className="text-ink-muted">{hint}</p>}
      {selected.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={label}>
          {selected.map((c) => (
            <li key={c}>
              <button
                type="button"
                onClick={() => toggle(c)}
                className="inline-flex min-h-touch items-center gap-2 rounded-full border-2 border-brand bg-brand px-4 py-1 font-semibold text-white"
                aria-label={`${getBiomarker(c)?.names.uk ?? c} — ${uk.common.remove}`}
              >
                {getBiomarker(c)?.names.uk ?? c} <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {note && selected.length > 0 && (
        <p className="font-semibold text-warn" data-testid="related-note">
          {note}
        </p>
      )}
      <Input
        aria-label={uk.events.relatedSearch}
        placeholder={uk.documents.searchPlaceholder}
        value={query}
        autoComplete="off"
        onChange={(e) => setQuery(e.target.value)}
      />
      {options.length > 0 && (
        <div role="group" aria-label={uk.measurements.suggestions} className="flex flex-wrap gap-2">
          {options.map((b) => (
            <Chip key={b.code} selected={selected.includes(b.code)} onClick={() => toggle(b.code)}>
              {b.names.uk}
            </Chip>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
