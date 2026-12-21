import { useLiveQuery } from 'dexie-react-hooks';
import { FileText } from 'lucide-react';
import { db } from '@/db/schema';
import { useObjectUrl } from '@/lib/useObjectUrl';

/** Мініатюра першої сторінки документа (зберігається окремо, ~320px). */
export function Thumbnail({ fileId, className = 'h-20 w-16' }: { fileId?: string; className?: string }) {
  const file = useLiveQuery(async () => (fileId ? db.files.get(fileId) : undefined), [fileId]);
  const blob = file?.thumbnail ?? (file?.mime.startsWith('image/') ? file.blob : undefined);
  const url = useObjectUrl(blob);
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-300 bg-gray-100 ${className}`}>
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        <FileText aria-hidden="true" className="h-8 w-8 text-ink-muted" />
      )}
    </span>
  );
}
