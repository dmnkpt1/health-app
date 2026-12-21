import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { Search } from 'lucide-react';
import { useActiveProfile } from '@/app/ProfileProvider';
import { listDocuments } from '@/db/repositories/documents';
import type { DocumentKind } from '@/db/types';
import { DOCUMENT_KINDS } from '@/data/documentKinds';
import { BODY_AREAS } from '@/data/bodyAreas';
import { filterDocuments } from '@/domain/search';
import { flattenGroups, groupByYear, type ListRow } from '@/domain/grouping';
import { DocumentCard } from '@/components/DocumentCard';
import { Chip } from '@/components/ui/chip';
import { Input } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { uk } from '@/i18n/uk';

/** Від скількох документів вмикається віртуалізація (SPEC §8). */
export const VIRTUALIZE_FROM = 100;

export default function Documents() {
  const profile = useActiveProfile();
  const docs = useLiveQuery(() => listDocuments(profile.id), [profile.id]);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<DocumentKind>();
  const [area, setArea] = useState<string>();

  const usedKinds = useMemo(() => DOCUMENT_KINDS.filter((k) => docs?.some((d) => d.kind === k)), [docs]);
  const usedAreas = useMemo(() => BODY_AREAS.filter((a) => docs?.some((d) => d.bodyAreas.includes(a))), [docs]);
  const filtered = useMemo(() => filterDocuments(docs ?? [], { query, kind, bodyArea: area }), [docs, query, kind, area]);
  const rows = useMemo(() => flattenGroups(groupByYear(filtered)), [filtered]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{uk.documents.title}</h1>
      <div className="relative">
        <label htmlFor="doc-search" className="sr-only">
          {uk.documents.searchLabel}
        </label>
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-6 w-6 -translate-y-1/2 text-ink-muted" />
        <Input
          id="doc-search"
          type="search"
          className="pl-11"
          placeholder={uk.documents.searchPlaceholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {usedKinds.length > 1 && (
        <FilterRow label={uk.documents.filterKind}>
          <Chip selected={!kind} onClick={() => setKind(undefined)}>
            {uk.documents.all}
          </Chip>
          {usedKinds.map((k) => (
            <Chip key={k} selected={kind === k} onClick={() => setKind(kind === k ? undefined : k)}>
              {uk.kinds[k]}
            </Chip>
          ))}
        </FilterRow>
      )}
      {usedAreas.length > 1 && (
        <FilterRow label={uk.documents.filterArea}>
          <Chip selected={!area} onClick={() => setArea(undefined)}>
            {uk.documents.all}
          </Chip>
          {usedAreas.map((a) => (
            <Chip key={a} selected={area === a} onClick={() => setArea(area === a ? undefined : a)}>
              {uk.bodyAreas[a]}
            </Chip>
          ))}
        </FilterRow>
      )}

      {docs && (
        <p aria-live="polite" className="text-ink-muted">
          {uk.documents.count(filtered.length)}
        </p>
      )}
      {docs && docs.length === 0 && <p>{uk.documents.empty}</p>}
      {docs && docs.length > 0 && filtered.length === 0 && (
        <div className="space-y-3">
          <p>{uk.documents.nothingFound}</p>
          <Button
            variant="secondary"
            onClick={() => {
              setQuery('');
              setKind(undefined);
              setArea(undefined);
            }}
          >
            {uk.documents.resetFilters}
          </Button>
        </div>
      )}
      {rows.length < VIRTUALIZE_FROM ? <PlainList rows={rows} /> : <VirtualList rows={rows} />}
    </div>
  );
}

function FilterRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="space-y-1">
      <p className="font-semibold">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function RowView({ row }: { row: ListRow }) {
  if (row.type === 'year') {
    return <h2 className="pb-1 pt-3 text-xl font-bold">{row.year}</h2>;
  }
  return (
    <div className="pb-2">
      <DocumentCard doc={row.doc} />
    </div>
  );
}

function PlainList({ rows }: { rows: ListRow[] }) {
  return (
    <div data-testid="documents-list">
      {rows.map((r) => (
        <RowView key={r.type === 'year' ? `y${r.year}` : r.doc.id} row={r} />
      ))}
    </div>
  );
}

/** Віртуалізований список: у DOM лише видимі рядки, щоб 300+ документів гортались плавно. */
function VirtualList({ rows }: { rows: ListRow[] }) {
  const listRef = useRef<HTMLDivElement>(null);
  const v = useWindowVirtualizer({
    count: rows.length,
    estimateSize: (i) => (rows[i]?.type === 'year' ? 56 : 110),
    overscan: 6,
    scrollMargin: listRef.current?.offsetTop ?? 0,
  });
  return (
    <div ref={listRef} data-testid="documents-list" data-virtualized="true" style={{ height: v.getTotalSize(), position: 'relative' }}>
      {v.getVirtualItems().map((item) => {
        const row = rows[item.index]!;
        return (
          <div
            key={item.key}
            data-index={item.index}
            ref={v.measureElement}
            style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${item.start - v.options.scrollMargin}px)` }}
          >
            <RowView row={row} />
          </div>
        );
      })}
    </div>
  );
}
