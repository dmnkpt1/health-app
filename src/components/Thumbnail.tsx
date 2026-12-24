import { useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { getFile } from '@/db/repositories/documents';
import { useObjectUrl } from '@/lib/useObjectUrl';

/**
 * Мініатюра першої сторінки документа (зберігається окремо, ~320px).
 *
 * В IndexedDB мініатюра лежить в одному записі з оригіналом, і прочитати її окремо не можна. Тому:
 * - читаємо запис, лише коли картка поруч з екраном: «Усі аналізи крові» зі 129 документами
 *   інакше піднімали в памʼять 93 МБ оригіналів одразу, і iPhone міг закрити застосунок;
 * - тримаємо лише мініатюру, а не весь запис, щоб оригінал одразу звільнився.
 * Файли після збереження не змінюються, тож стежити за таблицею (useLiveQuery) не потрібно.
 */
export function Thumbnail({ fileId, className = 'h-20 w-16' }: { fileId?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [blob, setBlob] = useState<Blob>();
  useEffect(() => {
    const el = ref.current;
    if (!el || !fileId) return;
    let alive = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        getFile(fileId).then(
          (f) => {
            if (alive) setBlob(f?.thumbnail ?? (f?.mime.startsWith('image/') ? f.blob : undefined));
          },
          () => {}, // без мініатюри картка працює: лишається іконка
        );
      },
      { rootMargin: '600px' },
    );
    observer.observe(el);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [fileId]);
  const url = useObjectUrl(blob);
  return (
    <span ref={ref} className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-300 bg-gray-100 ${className}`}>
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        <FileText aria-hidden="true" className="h-8 w-8 text-ink-muted" />
      )}
    </span>
  );
}
