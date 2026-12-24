import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import type { StoredFile } from '@/db/types';
import { useObjectUrl } from '@/lib/useObjectUrl';
import { uk } from '@/i18n/uk';
import { Button } from './ui/button';

interface Page {
  file: StoredFile;
  /** Номер сторінки PDF (з 1); для фото — undefined. */
  pdfPage?: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.5;
const SWIPE_PX = 60;

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Сторінки документа: фото = 1 сторінка, PDF = pageCount сторінок; порядок як у fileIds. */
export function expandPages(files: StoredFile[]): Page[] {
  return files.flatMap((file) =>
    file.mime === 'application/pdf'
      ? Array.from({ length: Math.max(1, file.pageCount ?? 1) }, (_, i) => ({ file, pdfPage: i + 1 }))
      : [{ file }],
  );
}

/**
 * Перегляд сторінок: свайп і кнопки «‹ ›», зум pinch-жестом і кнопками «+ −».
 * Жести дублюються кнопками — жодна дія не доступна лише жестом (CLAUDE.md, правило 5).
 */
export function PageViewer({ files }: { files: StoredFile[] }) {
  const pages = useMemo(() => expandPages(files), [files]);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  // Висота попередньої сторінки, поки нова не намалювалась. Без цього вікно перегляду на мить
  // стискається до нуля, браузер зсуває прокрутку і зображення «тікає» з екрана (app-review №14).
  const [holdHeight, setHoldHeight] = useState<number>();
  const release = useCallback(() => setHoldHeight(undefined), []);
  const boxRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ startX: number; startY: number; pinchDist?: number; pinchZoom?: number }>({
    startX: 0,
    startY: 0,
  });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Документ закрили — закриваємо і його PDF (worker і копія файлу в памʼяті).
  useEffect(() => {
    const pdfs = files.filter((f) => f.mime === 'application/pdf');
    if (!pdfs.length) return;
    return () => {
      void import('@/pdf/pdfjs').then(({ closePdf }) => pdfs.forEach((f) => closePdf(f.blob)));
    };
  }, [files]);

  const total = pages.length;
  const page = pages[Math.min(index, total - 1)];

  function go(delta: number) {
    const next = Math.min(total - 1, Math.max(0, index + delta));
    if (next === index) return;
    if (boxRef.current) setHoldHeight(boxRef.current.offsetHeight);
    setIndex(next);
    setZoom(1);
  }


  const dist = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  function onPointerDown(e: ReactPointerEvent) {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) gesture.current = { startX: e.clientX, startY: e.clientY };
    if (pointers.current.size === 2) {
      gesture.current.pinchDist = dist();
      gesture.current.pinchZoom = zoom;
    }
  }

  function onPointerMove(e: ReactPointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (pointers.current.size === 2 && g.pinchDist && g.pinchZoom) {
      setZoom(clampZoom(g.pinchZoom * (dist() / g.pinchDist)));
    }
  }

  function onPointerUp(e: ReactPointerEvent) {
    const wasPinch = gesture.current.pinchDist !== undefined;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) return;
    if (wasPinch) {
      gesture.current = { startX: 0, startY: 0 };
      return;
    }
    // Свайп гортає сторінки лише без зуму; зі зумом жест прокручує сторінку.
    const dx = e.clientX - gesture.current.startX;
    const dy = e.clientY - gesture.current.startY;
    if (zoom === 1 && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  }

  if (!page) return null;
  const contentWidth = Math.round(width * zoom);

  return (
    <section aria-label={uk.document.pageOf(index + 1, total)} className="space-y-2" data-testid="page-viewer">
      <div
        ref={boxRef}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') go(1);
          if (e.key === 'ArrowLeft') go(-1);
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{ touchAction: zoom === 1 ? 'pan-y' : 'pan-x pan-y', minHeight: holdHeight }}
        className="max-h-[70vh] overflow-auto rounded-xl border-2 border-gray-300 bg-gray-100"
      >
        {width > 0 &&
          (page.pdfPage ? (
            <PdfPage key={`${page.file.id}-${page.pdfPage}`} blob={page.file.blob} pageNumber={page.pdfPage} width={contentWidth} onReady={release} />
          ) : (
            <ImagePage key={page.file.id} blob={page.file.blob} width={contentWidth} index={index} onReady={release} />
          ))}
      </div>

      <div className="flex items-center justify-between gap-2">
        <Button variant="secondary" size="icon" onClick={() => go(-1)} disabled={index === 0} aria-label={uk.document.prevPage}>
          <ChevronLeft aria-hidden="true" className="h-7 w-7" />
        </Button>
        <p aria-live="polite" className="text-center font-semibold" data-testid="page-indicator">
          {uk.document.pageOf(index + 1, total)}
        </p>
        <Button variant="secondary" size="icon" onClick={() => go(1)} disabled={index >= total - 1} aria-label={uk.document.nextPage}>
          <ChevronRight aria-hidden="true" className="h-7 w-7" />
        </Button>
      </div>
      <div className="flex items-center justify-center gap-3">
        <Button variant="secondary" size="icon" onClick={() => setZoom((z) => clampZoom(z - ZOOM_STEP))} disabled={zoom <= MIN_ZOOM} aria-label={uk.document.zoomOut}>
          <Minus aria-hidden="true" className="h-7 w-7" />
        </Button>
        <span className="min-w-[4rem] text-center font-semibold">{Math.round(zoom * 100)}%</span>
        <Button variant="secondary" size="icon" onClick={() => setZoom((z) => clampZoom(z + ZOOM_STEP))} disabled={zoom >= MAX_ZOOM} aria-label={uk.document.zoomIn}>
          <Plus aria-hidden="true" className="h-7 w-7" />
        </Button>
      </div>
    </section>
  );
}

function ImagePage({ blob, width, index, onReady }: { blob: Blob; width: number; index: number; onReady: () => void }) {
  const url = useObjectUrl(blob);
  if (!url) return null;
  return (
    <img
      src={url}
      alt={uk.add.pageN(index + 1)}
      data-testid="page-image"
      draggable={false}
      onLoad={onReady}
      onError={onReady}
      style={{ width, maxWidth: 'none' }}
      className="block h-auto select-none"
    />
  );
}

function PdfPage({ blob, pageNumber, width, onReady }: { blob: Blob; pageNumber: number; width: number; onReady: () => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let cancelled = false;
    // Невелика затримка: під час pinch-зуму не перерендерюємо кожен кадр.
    const t = setTimeout(async () => {
      try {
        const { renderPdfPage } = await import('@/pdf/pdfjs');
        const canvas = await renderPdfPage(blob, pageNumber, width);
        if (cancelled || !holder.current) return;
        canvas.style.width = `${width}px`;
        canvas.style.height = 'auto';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', uk.add.pageN(pageNumber));
        canvas.dataset.testid = 'pdf-page';
        holder.current.replaceChildren(canvas);
        setState('ready');
        onReady();
      } catch {
        if (!cancelled) {
          setState('error');
          onReady();
        }
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [blob, pageNumber, width, onReady]);
  return (
    <div style={{ width, minHeight: state === 'ready' ? undefined : '12rem' }} className="relative">
      <div ref={holder} />
      {state === 'loading' && <p className="absolute inset-0 flex items-center justify-center">{uk.common.loading}</p>}
      {state === 'error' && (
        <p role="alert" className="p-4 font-semibold text-danger">
          {uk.document.pdfRenderFailed}
        </p>
      )}
    </div>
  );
}
