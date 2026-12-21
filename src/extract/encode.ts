import { canvasToJpeg, drawScaled } from '@/files/image';
import { MAX_API_IMAGE_SIDE, type EncodedPage } from './claude';

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export async function encodePageInBrowser(page: Blob): Promise<EncodedPage> {
  if (page.type === 'application/pdf') {
    return { kind: 'pdf', mediaType: 'application/pdf', data: await blobToBase64(page) };
  }
  const bitmap = await createImageBitmap(page);
  let out: Blob = page;
  if (Math.max(bitmap.width, bitmap.height) > MAX_API_IMAGE_SIDE || page.type !== 'image/jpeg') {
    out = await canvasToJpeg(drawScaled(bitmap, bitmap.width, bitmap.height, MAX_API_IMAGE_SIDE), 0.85);
  }
  bitmap.close();
  return { kind: 'image', mediaType: 'image/jpeg', data: await blobToBase64(out) };
}
