// Звіт «Показати лікарю» у PDF: A4, 1–3 сторінки, таблиця показників за датами + список документів.
// Розкладка (buildReportModel) — чиста функція; малювання — canvas → JPEG → pdfWriter.
import type { MedDocument } from '@/db/types';
import { splitByLesion, type SeriesSummary } from '@/domain/series';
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
  /** Показники без жодного значення в колонках `dates`: останнє значення і його дата. */
  older: { name: string; unit: string; value: string; date: string }[];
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
  const rows: ReportModel['rows'] = [];
  const older: ReportModel['older'] = [];
  for (const s of p.series) {
    // Кожне утворення — окремий рядок: «12; 8» в одній клітинці не каже, який вузол який.
    for (const line of splitByLesion(s.points)) {
      const last = line.points[line.points.length - 1]!;
      const name = line.label ? `${s.name} — ${line.label}` : s.name;
      const unit = last.unit ?? s.biomarker?.canonicalUnit ?? '';
      const onDate = (d: string) =>
        line.points
          .filter((pt) => pt.date === d)
          .map((pt) => `${formatValue(pt.value)}${pt.unit && pt.unit !== unit ? ` ${pt.unit}` : ''}${flagMark(pt.flag)}`)
          .join('; ');
      if (line.points.some((pt) => dates.includes(pt.date))) rows.push({ name, unit, cells: dates.map(onDate) });
      // Здавали давніше за останні дати: раніше такий показник мовчки зникав зі звіту.
      else older.push({ name, unit, value: onDate(last.date), date: formatDate(last.date) });
    }
  }
  return {
    title: `${uk.doctor.reportTitle}: ${p.topicTitle}`,
    subtitle: `${p.profileName} · ${uk.doctor.generated(formatDate(p.generatedAt))}`,
    dates: dates.map(formatDate),
    rows,
    older,
    docs: p.docs.map((d) => ({ date: formatDate(d.date), title: d.title, institution: d.institution ?? '' })),
  };
}

// --- Малювання (лише в браузері) ---

const W = 1240; // A4 при 150 dpi
const H = 1754;
const M = 80;
const BOTTOM = H - M - 40; // нижче — позначка «не вмістилося» і номер сторінки
const LINE = 28;
const MAX_LINES = 45;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

/** Слово, ширше за колонку, ділимо по літерах: інакше воно лягає на сусідню колонку або за край. */
function breakWord(ctx: CanvasRenderingContext2D, word: string, width: number): string[] {
  if (ctx.measureText(word).width <= width) return [word];
  const parts: string[] = [];
  let part = '';
  for (const ch of word) {
    if (part && ctx.measureText(part + ch).width > width) {
      parts.push(part);
      part = '';
    }
    part += ch;
  }
  return [...parts, part];
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const w of text.split(/\s+/).flatMap((word) => breakWord(ctx, word, width))) {
    const test = line ? `${line} ${w}` : w;
    if (!line || ctx.measureText(test).width <= width) line = test;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  // Рядок таблиці не може бути вищим за аркуш.
  return lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES - 1), `${lines[MAX_LINES - 1]}…`] : lines;
}

interface Column {
  title: string;
  width: number;
}

export async function renderReport(model: ReportModel): Promise<Blob> {
  const pages: HTMLCanvasElement[] = [];
  let ctx!: CanvasRenderingContext2D;
  let y = 0;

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
    if (y + h <= BOTTOM) return true;
    if (pages.length >= MAX_PAGES) return false;
    newPage();
    return true;
  };
  const text = (s: string, x: number, size: number, bold = false, color = '#111') => {
    ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  };

  const paragraph = (s: string, size: number, bold: boolean, color: string, lineH: number) => {
    ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
    for (const l of wrap(ctx, s, W - 2 * M)) {
      text(l, M, size, bold, color);
      y += lineH;
    }
  };
  /** Таблиця з шапкою на кожній сторінці. Повертає, скільки рядків намальовано (решта не вмістилася). */
  const table = (title: string, cols: Column[], rows: string[][]): number => {
    const header = () => {
      ctx.fillStyle = '#e8eef3';
      ctx.fillRect(M, y - 6, W - 2 * M, 40);
      let x = M;
      for (const c of cols) {
        // Шрифт системний, тож ширина різна: із широким «10.03.2026» вилазило б за колонку.
        let size = 20;
        do ctx.font = `bold ${size}px ${FONT}`;
        while (ctx.measureText(c.title).width > c.width - 12 && --size > 12);
        text(c.title, x + 8, size, true);
        x += c.width;
      }
      y += 42;
    };
    if (!ensure(46 + 42 + LINE + 12)) return 0;
    text(title, M, 30, true);
    y += 46;
    header();
    for (const [index, cells] of rows.entries()) {
      ctx.font = `bold 22px ${FONT}`; // жирний ширший: рядок із позначкою ↓ ↑ теж вміститься
      const lines = cells.map((c, i) => wrap(ctx, c, cols[i]!.width - 16));
      const rowH = Math.max(...lines.map((l) => l.length), 1) * LINE + 12;
      if (y + rowH > BOTTOM) {
        if (!ensure(rowH)) return index;
        header();
      }
      const top = y;
      let x = M;
      lines.forEach((cell, ci) => {
        const flagged = ci > 1 && /[↓↑]/.test(cells[ci]!);
        cell.forEach((l, li) => {
          y = top + li * LINE;
          text(l, x + 8, 22, flagged, flagged ? '#a61b1b' : ci === 1 ? '#444' : '#111');
        });
        x += cols[ci]!.width;
      });
      y = top + rowH;
      ctx.strokeStyle = '#ccc';
      ctx.beginPath();
      ctx.moveTo(M, y - 6);
      ctx.lineTo(W - M, y - 6);
      ctx.stroke();
    }
    return rows.length;
  };

  newPage();
  paragraph(model.title, 40, true, '#111', 50);
  paragraph(model.subtitle, 24, false, '#444', 32);
  y += 4;
  paragraph(uk.doctor.reportDisclaimer, 20, false, '#444', LINE);
  y += 22;

  // Показники: спершу таблиця за датами, далі — ті, що здавали давніше.
  let missedRows = 0;
  if (!model.rows.length && !model.older.length) {
    paragraph(uk.doctor.keyBiomarkers, 30, true, '#111', 46);
    paragraph(uk.doctor.noBiomarkers, 22, false, '#111', LINE);
    y += 22;
  }
  if (model.rows.length) {
    const nameW = 320;
    const unitW = 125;
    const colW = (W - 2 * M - nameW - unitW) / model.dates.length;
    const cols = [
      { title: uk.doctor.colName, width: nameW },
      { title: uk.doctor.colUnit, width: unitW },
      ...model.dates.map((d) => ({ title: d, width: colW })),
    ];
    const rows = model.rows.map((r) => [r.name, r.unit, ...r.cells]);
    missedRows += rows.length - table(uk.doctor.keyBiomarkers, cols, rows);
    y += 24;
  }
  if (model.older.length) {
    const cols = [
      { title: uk.doctor.colName, width: 480 },
      { title: uk.doctor.colUnit, width: 160 },
      { title: uk.doctor.colLast, width: 270 },
      { title: uk.doctor.colDate, width: 170 },
    ];
    const rows = model.older.map((r) => [r.name, r.unit, r.value, r.date]);
    // Якщо вже перша таблиця не вмістилася, для другої місця теж немає.
    missedRows += rows.length - (missedRows ? 0 : table(uk.doctor.olderTitle, cols, rows));
    y += 24;
  }

  // Документи
  let shownDocs = 0;
  if (!missedRows && ensure(46 + LINE + 10)) {
    text(uk.doctor.documents, M, 30, true);
    y += 46;
    if (!model.docs.length) paragraph(uk.doctor.noDocuments, 22, false, '#111', LINE);
    for (const d of model.docs) {
      ctx.font = `22px ${FONT}`;
      const lines = wrap(ctx, `${d.title}${d.institution ? ` — ${d.institution}` : ''}`, W - 2 * M - 180);
      const h = lines.length * LINE + 10;
      if (!ensure(h)) break;
      text(d.date, M, 22, true);
      const top = y;
      lines.forEach((l, i) => {
        y = top + i * LINE;
        text(l, M + 180, 22);
      });
      y = top + h;
      shownDocs++;
    }
  }

  // Звіт — до 3 сторінок (SPEC). Лікар має бачити, що це не всі дані, і скільки саме пропущено.
  const missedDocs = model.docs.length - shownDocs;
  if (missedRows || missedDocs) {
    y = BOTTOM + 14;
    text(uk.doctor.notFit(missedRows, missedDocs), M, 22, true);
  }

  // Номери сторінок
  pages.forEach((c, i) => {
    const g = c.getContext('2d')!;
    g.font = `18px ${FONT}`;
    g.fillStyle = '#666';
    g.textBaseline = 'alphabetic';
    g.fillText(`${uk.appName} · ${i + 1} / ${pages.length}`, M, H - M / 2);
  });

  const images: PdfImagePage[] = [];
  for (const c of pages) {
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/jpeg', 0.9));
    images.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height });
  }
  return new Blob([buildPdf(images)], { type: 'application/pdf' });
}
