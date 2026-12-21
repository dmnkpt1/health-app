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

const docCache = new WeakMap<Blob, Promise<PDFDocumentProxy>>();

export function openPdf(blob: Blob): Promise<PDFDocumentProxy> {
  let p = docCache.get(blob);
  if (!p) {
    p = (async () => {
      const pdfjs = await loadPdfJs();
      const data = new Uint8Array(await blob.arrayBuffer());
      // isEvalSupported: false — сумісність із CSP без 'unsafe-eval'
      return pdfjs.getDocument({ data, isEvalSupported: false }).promise;
    })();
    docCache.set(blob, p);
  }
  return p;
}

/** Рендерить сторінку (з 1) у canvas заданої ширини в CSS-пікселях. */
export async function renderPdfPage(blob: Blob, pageNumber: number, cssWidth: number): Promise<HTMLCanvasElement> {
  const pdf = await openPdf(blob);
  const page = await pdf.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 3);
  const viewport = page.getViewport({ scale: (cssWidth / base.width) * dpr });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
  return canvas;
}

export async function preparePdf(file: Blob): Promise<PreparedFile> {
  const pdf = await openPdf(file);
  let thumbnail: Blob | undefined;
  try {
    const first = await renderPdfPage(file, 1, THUMB_SIDE);
    thumbnail = await canvasToJpeg(drawScaled(first, first.width, first.height, THUMB_SIDE), 0.8);
  } catch {
    thumbnail = undefined; // мініатюра необовʼязкова
  }
  return { mime: 'application/pdf', blob: file, pageCount: pdf.numPages, thumbnail };
}
