// Звіт «Показати лікарю» у PDF: A4, 1–3 сторінки, таблиця показників за датами + список документів.
// Розкладка (buildReportModel) — чиста функція; малювання — canvas → JPEG → pdfWriter.
import type { MedDocument } from '@/db/types';
import type { SeriesSummary } from '@/domain/series';
import { formatDate } from '@/domain/dates';
import { formatValue } from '@/domain/numbers';
import { uk } from '@/i18n/uk';
import { buildPdf, type PdfImagePage } from './pdfWriter';

export const MAX_DATE_COLUMNS = 5;
export const MAX_PAGES = 3;

export interface ReportModel {
  title: string;
  subtitle: string;
  dates: string[];
  rows: { name: string; unit: string; cells: string[] }[];
  docs: { date: string; title: string; institution: string }[];
}

const flagMark = (f?: string) => (f === 'L' ? ' ↓' : f === 'H' ? ' ↑' : '');

export function buildReportModel(p: {
  profileName: string;
  topicTitle: string;
  series: SeriesSummary[];
  docs: MedDocument[];
  generatedAt: string;
}): ReportModel {
  const allDates = [...new Set(p.series.flatMap((s) => s.points.map((pt) => pt.date)))].sort().reverse();
  const dates = allDates.slice(0, MAX_DATE_COLUMNS).reverse();
  const rows = p.series
    .filter((s) => s.points.some((pt) => dates.includes(pt.date)))
    .map((s) => {
      const unit = s.latest.unit ?? s.biomarker?.canonicalUnit ?? '';
      const cells = dates.map((d) => {
        const pts = s.points.filter((pt) => pt.date === d);
        return pts
          .map((pt) => `${formatValue(pt.value)}${pt.unit && pt.unit !== unit ? ` ${pt.unit}` : ''}${flagMark(pt.flag)}`)
          .join('; ');
      });
      return { name: s.name, unit, cells };
    });
  return {
    title: `${uk.doctor.reportTitle}: ${p.topicTitle}`,
    subtitle: `${p.profileName} · ${uk.doctor.generated(formatDate(p.generatedAt))}`,
    dates: dates.map(formatDate),
    rows,
    docs: p.docs.map((d) => ({ date: formatDate(d.date), title: d.title, institution: d.institution ?? '' })),
  };
}

// --- Малювання (лише в браузері) ---

const W = 1240; // A4 при 150 dpi
const H = 1754;
const M = 80;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width <= width || !line) line = test;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function renderReport(model: ReportModel): Promise<Blob> {
  const pages: HTMLCanvasElement[] = [];
  let ctx!: CanvasRenderingContext2D;
  let y = 0;
  let truncated = false;

  const newPage = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#111';
    ctx.textBaseline = 'top';
    pages.push(c);
    y = M;
  };
  /** Чи вміщується блок заввишки h; якщо ні — нова сторінка (не більше MAX_PAGES). */
  const ensure = (h: number): boolean => {
    if (y + h <= H - M - 40) return true;
    if (pages.length >= MAX_PAGES) {
      truncated = true;
      return false;
    }
    newPage();
    return true;
  };
  const text = (s: string, x: number, size: number, bold = false, color = '#111') => {
    ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  };

  newPage();
  ctx.font = `bold 40px ${FONT}`;
  for (const l of wrap(ctx, model.title, W - 2 * M)) {
    text(l, M, 40, true);
    y += 50;
  }
  text(model.subtitle, M, 24, false, '#444');
  y += 36;
  text(uk.doctor.reportDisclaimer, M, 20, false, '#444');
  y += 50;

  // Таблиця показників
  if (model.rows.length) {
    text(uk.doctor.keyBiomarkers, M, 30, true);
    y += 46;
    const nameW = 330;
    const unitW = 130;
    const colW = (W - 2 * M - nameW - unitW) / Math.max(1, model.dates.length);
    const header = () => {
      ctx.fillStyle = '#e8eef3';
      ctx.fillRect(M, y - 6, W - 2 * M, 40);
      text(uk.doctor.colName, M + 8, 22, true);
      text(uk.doctor.colUnit, M + nameW + 8, 22, true);
      model.dates.forEach((d, i) => text(d, M + nameW + unitW + i * colW + 8, 22, true));
      y += 42;
    };
    header();
    for (const r of model.rows) {
      ctx.font = `22px ${FONT}`;
      const nameLines = wrap(ctx, r.name, nameW - 16);
      const cellLines = r.cells.map((c) => wrap(ctx, c, colW - 16));
      const rowH = Math.max(nameLines.length, ...cellLines.map((l) => l.length), 1) * 28 + 12;
      if (y + rowH > H - M - 40) {
        if (!ensure(rowH + 60)) break;
        header();
      }
      const top = y;
      nameLines.forEach((l, i) => {
        y = top + i * 28;
        text(l, M + 8, 22);
      });
      y = top;
      text(r.unit, M + nameW + 8, 22, false, '#444');
      cellLines.forEach((lines, ci) =>
        lines.forEach((l, li) => {
          y = top + li * 28;
          const flagged = /[↓↑]$/.test(r.cells[ci] ?? '');
          text(l, M + nameW + unitW + ci * colW + 8, 22, flagged, flagged ? '#a61b1b' : '#111');
        }),
      );
      y = top + rowH;
      ctx.strokeStyle = '#ccc';
      ctx.beginPath();
      ctx.moveTo(M, y - 6);
      ctx.lineTo(W - M, y - 6);
      ctx.stroke();
    }
    y += 10;
    text(uk.doctor.flagLegend, M, 20, false, '#444');
    y += 50;
  }

  // Документи
  if (!truncated && model.docs.length && ensure(100)) {
    text(uk.doctor.documents, M, 30, true);
    y += 46;
    for (const d of model.docs) {
      ctx.font = `22px ${FONT}`;
      const lines = wrap(ctx, `${d.title}${d.institution ? ` — ${d.institution}` : ''}`, W - 2 * M - 180);
      const h = lines.length * 28 + 10;
      if (!ensure(h)) break;
      text(d.date, M, 22, true);
      const top = y;
      lines.forEach((l, i) => {
        y = top + i * 28;
        text(l, M + 180, 22);
      });
      y = top + h;
    }
  }

  // Номери сторінок і позначка про обрізання
  pages.forEach((c, i) => {
    const g = c.getContext('2d')!;
    g.font = `18px ${FONT}`;
    g.fillStyle = '#666';
    g.textBaseline = 'alphabetic';
    const footer = `${uk.appName} · ${i + 1} / ${pages.length}${truncated && i === pages.length - 1 ? ` · ${uk.doctor.truncated}` : ''}`;
    g.fillText(footer, M, H - M / 2);
  });

  const images: PdfImagePage[] = [];
  for (const c of pages) {
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/jpeg', 0.9));
    images.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height });
  }
  return new Blob([buildPdf(images)], { type: 'application/pdf' });
}
