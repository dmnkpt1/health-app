import { Link } from 'react-router-dom';
import type { MedDocument } from '@/db/types';
import { formatDate } from '@/domain/dates';
import { uk } from '@/i18n/uk';
import { Thumbnail } from './Thumbnail';

export function DocumentCard({ doc }: { doc: MedDocument }) {
  return (
    <Link
      to={`/documents/${doc.id}`}
      data-testid="document-card"
      className="flex min-h-touch items-center gap-3 rounded-xl border-2 border-gray-300 bg-white p-2 hover:border-brand"
    >
      {/* Місце на вузькому екрані віддаємо тексту: що більший шрифт, то вужча мініатюра (360 px: 79 px
          при 100 %, 61 px при 130 %). Інакше «дослідження» рвалося посеред слова. */}
      <Thumbnail fileId={doc.fileIds[0]} className="h-[min(5rem,47.5vw-3.6rem)] w-[min(4rem,38vw-2.9rem)]" />
      <span className="min-w-0 flex-1">
        <span className="block break-words text-[min(1.125rem,7.2vw)] font-bold leading-snug">{doc.title}</span>
        {!!doc.tags?.length && <span className="block break-words leading-snug">+ {doc.tags.join(', ')}</span>}
        <span className="block text-ink-muted">
          {formatDate(doc.date)} · {uk.kinds[doc.kind]}
        </span>
        {doc.institution && <span className="line-clamp-2 break-words text-ink-muted">{doc.institution}</span>}
      </span>
    </Link>
  );
}
