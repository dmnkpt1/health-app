// Ліниве завантаження pdf.js: бібліотека важка, тому не входить в основний бандл.
// Жодних зовнішніх запитів: worker і всі ресурси — з нашої збірки.
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PreparedFile } from '@/db/repositories/documents';
import { canvasToJpeg, drawScaled, THUMB_SIDE } from '@/files/image';

// Legacy-збірка містить поліфіли (Promise.withResolvers тощо) для iOS Safari 16.4.
type PdfJs = typeof import('pdfjs-dist');
let pdfjsPromise: Promise<PdfJs> | null = null;

export function loadPdfJs(): Promise<PdfJs> {
  pdfjsPromise ??= (async () => {
    const [pdfjs, worker] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.min.mjs') as Promise<PdfJs>,
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  })();
  return pdfjsPromise;
}

// Відкритий PDF тримає окремий worker і копію файлу в памʼяті, доки його не закрити. Тому відкритим
// лишаємо лише останній: сторінки гортають у межах одного файлу.
let current: { blob: Blob; pdf: Promise<PDFDocumentProxy> } | undefined;

export function openPdf(blob: Blob): Promise<PDFDocumentProxy> {
  if (current?.blob !== blob) {
    closePdf(current?.blob);
    const pdf = (async () => {
      const pdfjs = await loadPdfJs();
      const data = new Uint8Array(await blob.arrayBuffer());
      // isEvalSupported: false — сумісність із CSP без 'unsafe-eval'
      const task = pdfjs.getDocument({ data, isEvalSupported: false });
      try {
        return await task.promise;
      } catch (e) {
        void task.destroy(); // пошкоджений файл теж устиг запустити worker
        throw e;
      }
    })();
    current = { blob, pdf };
  }
  return current!.pdf;
}

/** Закриває PDF і його worker. Якщо вже відкрито інший файл — нічого не робить. */
export function closePdf(blob: Blob | undefined): void {
  if (!blob || current?.blob !== blob) return;
  const { pdf } = current;
  current = undefined;
  pdf.then((d) => d.destroy()).catch(() => {});
}

/**
 * Safari на iPhone не малює полотно, більше за 4096 × 4096 px, — сторінка лишається порожня.
 * A4 при 400 % на екрані з щільністю 3 — це 24 Мп, тож зменшуємо чіткість, а не розмір на екрані.
 */
export const MAX_CANVAS_AREA = 4096 * 4096;

/** Масштаб полотна, за якого сторінка w × h лишається в межах MAX_CANVAS_AREA. */
export function safeScale(w: number, h: number, scale: number): number {
  return Math.min(scale, Math.sqrt(MAX_CANVAS_AREA / (w * h)));
}

/** Рендерить сторінку (з 1) у canvas заданої ширини в CSS-пікселях. */
export async function renderPdfPage(blob: Blob, pageNumber: number, cssWidth: number): Promise<HTMLCanvasElement> {
  const pdf = await openPdf(blob);
  const page = await pdf.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 3);
  const viewport = page.getViewport({ scale: safeScale(base.width, base.height, (cssWidth / base.width) * dpr) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
  return canvas;
}

export async function preparePdf(file: Blob): Promise<PreparedFile> {
  try {
    return await readPdf(file);
  } finally {
    closePdf(file);
  }
}

async function readPdf(file: Blob): Promise<PreparedFile> {
  const pdf = await openPdf(file);
  if (pdf.numPages < 1) throw new Error('PDF has no pages');
  let thumbnail: Blob | undefined;
  try {
    const first = await renderPdfPage(file, 1, THUMB_SIDE);
    thumbnail = await canvasToJpeg(drawScaled(first, first.width, first.height, THUMB_SIDE), 0.8);
  } catch {
    thumbnail = undefined; // мініатюра необовʼязкова
  }
  return { mime: 'application/pdf', blob: file, pageCount: pdf.numPages, thumbnail };
}
