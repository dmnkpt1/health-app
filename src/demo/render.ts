// Сторінка демо-документа малюється в браузері на canvas: жодних файлів у бандлі,
// жодних завантажень. На кожній сторінці великий напис «ДЕМО · вигадані дані».
import type { PreparedFile } from '@/db/repositories/documents';
import { canvasToJpeg, drawScaled, THUMB_SIDE } from '@/files/image';
import { formatNumber } from '@/domain/numbers';
import { DEMO_PROFILE_NAME, type DemoDocument } from './data';

const W = 800;
const H = 1100;
const KIND_COLOR: Record<string, string> = { lab: '#0f5f8c', imaging: '#1d6b35' };

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number): number {
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxW && line) {
      ctx.fillText(line, x, y);
      y += lh;
      line = word;
    } else line = next;
  }
  if (line) ctx.fillText(line, x, y);
  return y + lh;
}

const ref = (lo?: number, hi?: number, text?: string) =>
  lo !== undefined && hi !== undefined ? `${formatNumber(lo)}–${formatNumber(hi)}` : hi !== undefined ? `< ${formatNumber(hi)}` : lo !== undefined ? `> ${formatNumber(lo)}` : (text ?? '');

export async function renderDemoPage(doc: DemoDocument, date: string): Promise<PreparedFile> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Водяний знак
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-Math.PI / 6);
  ctx.fillStyle = 'rgba(166, 27, 27, 0.08)';
  ctx.font = 'bold 150px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ДЕМО', 0, 0);
  ctx.restore();

  const color = KIND_COLOR[doc.kind] ?? '#6a2c91';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, 12);
  ctx.fillStyle = '#1a1a1a';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(doc.institution, 40, 70);
  ctx.fillStyle = '#a61b1b';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('ДЕМО · вигадані дані, не медичний документ', 40, 104);
  ctx.fillStyle = '#4a4a4a';
  ctx.font = '20px sans-serif';
  const [y, m, d] = date.split('-');
  ctx.fillText(`Пацієнт: ${DEMO_PROFILE_NAME} · Дата дослідження: ${d}.${m}.${y}`, 40, 140);
  ctx.fillStyle = color;
  ctx.fillRect(40, 160, W - 80, 3);

  ctx.fillStyle = '#1a1a1a';
  ctx.font = 'bold 32px sans-serif';
  let yPos = wrap(ctx, doc.title, 40, 220, W - 80, 40);

  if (doc.measurements.length) {
    const cols = [40, 370, 500, 620];
    ctx.font = 'bold 20px sans-serif';
    ['Показник', 'Результат', 'Од.', 'Норма'].forEach((h, i) => ctx.fillText(h, cols[i]!, yPos + 10));
    yPos += 24;
    ctx.font = '22px sans-serif';
    for (const r of doc.measurements) {
      ctx.strokeStyle = '#d0d0d0';
      ctx.beginPath();
      ctx.moveTo(40, yPos);
      ctx.lineTo(W - 40, yPos);
      ctx.stroke();
      yPos += 36;
      const value = typeof r.value === 'number' ? formatNumber(r.value) : r.value;
      [r.rawName, value, r.unit ?? '', ref(r.refLow, r.refHigh, r.refText)].forEach((t, i) => ctx.fillText(t, cols[i]!, yPos));
      yPos += 14;
    }
  }
  if (doc.summary) {
    ctx.font = '24px sans-serif';
    ctx.fillText('Висновок:', 40, yPos + 30);
    wrap(ctx, doc.summary, 40, yPos + 66, W - 80, 34);
  }

  const blob = await canvasToJpeg(canvas, 0.8);
  const thumb = drawScaled(canvas, W, H, THUMB_SIDE);
  const thumbnail = await canvasToJpeg(thumb, 0.8);
  canvas.width = canvas.height = thumb.width = thumb.height = 0;
  return { mime: 'image/jpeg', blob, thumbnail };
}
