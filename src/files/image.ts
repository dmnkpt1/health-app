// Обробка фото перед збереженням (SPEC §3 «Обробка файлів»):
// - довша сторона ≤ 2000 px, JPEG якості 0,85;
// - EXIF-орієнтацію застосовує сам браузер (CSS image-orientation: from-image —
//   поведінка за замовчуванням для <img> і drawImage у Chrome 81+ і Safari 13.1+);
// - перекодування через canvas відкидає всі метадані EXIF, зокрема геолокацію.
import type { PreparedFile } from '@/db/repositories/documents';

export const MAX_IMAGE_SIDE = 2000;
export const JPEG_QUALITY = 0.85;
export const THUMB_SIDE = 320;

export function fitWithin(w: number, h: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

async function loadImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // decode() уже завантажив пікселі, URL можна звільнити
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', quality),
  );
}

export function drawScaled(source: CanvasImageSource, w: number, h: number, max: number): HTMLCanvasElement {
  const size = fitWithin(w, h, max);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff'; // прозорі PNG на білому тлі, а не чорному
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, size.width, size.height);
  return canvas;
}

export async function prepareImage(file: Blob): Promise<PreparedFile> {
  const img = await loadImage(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const full = drawScaled(img, w, h, MAX_IMAGE_SIDE);
  const blob = await canvasToJpeg(full, JPEG_QUALITY);
  const thumb = drawScaled(full, full.width, full.height, THUMB_SIDE);
  const thumbnail = await canvasToJpeg(thumb, 0.8);
  full.width = full.height = thumb.width = thumb.height = 0; // звільнити памʼять на iOS
  return { mime: 'image/jpeg', blob, thumbnail };
}
