import { CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { splitByLesion, type Point, type RefSegment } from '@/domain/series';
import { uk } from '@/i18n/uk';
import { formatDate } from '@/domain/dates';
import { formatNumber } from '@/domain/numbers';

const DAY = 86_400_000;

// Лінії утворень відрізняються і кольором, і штрихом, і формою точки — не лише кольором (WCAG 1.4.1).
// Усі кольори мають контраст ≥ 4.5:1 на білому.
const LINE_STYLES = [
  { color: '#0f5f8c', dash: undefined, shape: 'circle' },
  { color: '#8a3b00', dash: '10 5', shape: 'square' },
  { color: '#5b2a86', dash: '3 4', shape: 'diamond' },
  { color: '#3d3d3d', dash: '14 4 3 4', shape: 'triangle' },
] as const;
type Shape = (typeof LINE_STYLES)[number]['shape'];

function Marker({ cx, cy, shape, fill, testId }: { cx: number; cy: number; shape: Shape; fill: string; testId?: string }) {
  const r = 7;
  const common = { fill, stroke: '#fff', strokeWidth: 2, 'data-testid': testId };
  if (shape === 'square') return <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} {...common} />;
  if (shape === 'diamond') return <polygon points={`${cx},${cy - r - 1} ${cx + r + 1},${cy} ${cx},${cy + r + 1} ${cx - r - 1},${cy}`} {...common} />;
  if (shape === 'triangle') return <polygon points={`${cx},${cy - r - 1} ${cx + r + 1},${cy + r} ${cx - r - 1},${cy + r}`} {...common} />;
  return <circle cx={cx} cy={cy} r={r} {...common} />;
}

export interface ChartBand {
  x1?: number;
  x2?: number;
  label: string;
  /** 'line' — вертикальна лінія (подія з одним днем), 'span' — період. */
  kind: 'line' | 'span';
}

interface Props {
  points: Point[];
  segments: RefSegment[];
  unit: string;
  label: string;
  /** Пунктирний персональний коридор (фаза 4). */
  baseline?: { low: number; high: number };
  /** Події й ліки на графіку (фаза 4). */
  bands?: ChartBand[];
  height?: number;
}

const fmtShort = (t: number) => {
  const d = new Date(t);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}.${String(d.getUTCFullYear()).slice(2)}`;
};

/** Ширина символа підпису 16 px (цифри й кирилиця вужчі; беремо з запасом). */
const CHAR = 9.5;

/**
 * Ширина осі Y за найдовшим числом. Сталі 58 px обрізали великі значення ліворуч:
 * 1234568 на графіку читалося як 34568. Знаки після коми зʼявляються, коли крок осі дробовий.
 */
function yAxisWidth(values: number[], hasUnit: boolean): number {
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const step = (max - min) / 4;
  const digits = Math.max(...[min, max + step].map((v) => formatNumber(Math.trunc(v)).length));
  const decimals = step >= 5 ? 0 : step >= 1 ? 2 : 3; // разом із комою
  return Math.max(58, Math.ceil((digits + decimals) * CHAR) + 10 + (hasUnit ? 26 : 0));
}

/** Назва події на графіку: лише те, що вміщається; повна назва — у списку «Ліки та події». */
const shortLabel = (s: string) => (s.length > 16 ? `${s.slice(0, 15).trimEnd()}…` : s);

/** Графік показника: точки значень, смуга норми бланка між датами, вісь Y у canonicalUnit. */
export function BiomarkerChart({ points, segments, unit, label, baseline, bands = [], height = 260 }: Props) {
  const data = points.filter((p) => p.y !== undefined);
  if (data.length === 0) return null;
  const ts = data.map((p) => p.t);
  const span = Math.max(...ts) - Math.min(...ts);
  const pad = Math.max(span * 0.08, 20 * DAY);
  const domain: [number, number] = [Math.min(...ts) - pad, Math.max(...ts) + pad];
  // Кілька утворень (вузол 1, вузол 2…) — окрема лінія на кожне. Рядок даних має значення
  // лише у «своїй» колонці s0/s1…, а connectNulls зʼєднує точки однієї лінії через чужі дати.
  const lesions = splitByLesion(data);
  const multi = lesions.length > 1;
  const lineOf = new Map(lesions.flatMap((l, i) => l.points.map((p) => [p.id, i] as const)));
  const rows = multi ? data.map((p) => ({ ...p, [`s${lineOf.get(p.id)}`]: p.y })) : data;
  const lines = multi
    ? lesions.map((l, i) => ({ key: `s${i}`, name: l.label ?? uk.imaging.unlabeled, style: LINE_STYLES[i % LINE_STYLES.length]! }))
    : [{ key: 'y', name: '', style: LINE_STYLES[0] }];
  const yValues = [...data.map((p) => p.y!), ...segments.flatMap((s) => [s.y1, s.y2]), ...(baseline ? [baseline.low, baseline.high] : [])].filter(
    (v): v is number => Number.isFinite(v),
  );
  return (
    <figure role="img" aria-label={label} className="rounded-xl border-2 border-gray-300 p-2" data-testid="biomarker-chart">
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={rows} margin={{ top: 12, right: 12, bottom: 4, left: 0 }}>
          <CartesianGrid stroke="#e5e5e5" />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={domain}
            ticks={ts.length <= 4 ? ts : undefined}
            tickFormatter={fmtShort}
            tick={{ fontSize: 16, fill: '#3d3d3d' }}
          />
          <YAxis
            domain={['auto', 'auto']}
            tickFormatter={(v: number) => formatNumber(v, 2)}
            tick={{ fontSize: 16, fill: '#3d3d3d' }}
            width={yAxisWidth(yValues, !!unit)}
            // offset — щоб літери не виходили за лівий край; textAnchor — підпис по центру осі.
            label={
              unit
                ? { value: unit, angle: -90, position: 'insideLeft', offset: 12, fontSize: 16, fill: '#3d3d3d', style: { textAnchor: 'middle' } }
                : undefined
            }
          />
          {segments.map((s, i) => (
            <ReferenceArea
              key={i}
              x1={s.x1 ?? domain[0]}
              x2={s.x2 ?? domain[1]}
              y1={s.y1}
              y2={s.y2}
              fill="#1d6b35"
              fillOpacity={0.13}
              stroke="none"
              ifOverflow="extendDomain"
            />
          ))}
          {/* Однобічна норма («< 34»): recharts розширює вісь лише для смуги з двома межами, тож смуга
              опинялась поза полем графіка, поверх дат. Невидима лінія на межі тримає її у видимій частині. */}
          {segments
            .flatMap((s) => (s.y1 === undefined ? [s.y2] : s.y2 === undefined ? [s.y1] : []))
            .map((y, i) => y !== undefined && <ReferenceLine key={`edge${i}`} y={y} stroke="none" ifOverflow="extendDomain" />)}
          {baseline && (
            <ReferenceArea
              x1={domain[0]}
              x2={domain[1]}
              y1={baseline.low}
              y2={baseline.high}
              fill="none"
              stroke="#6a2c91"
              strokeDasharray="6 4"
              strokeWidth={2}
              ifOverflow="extendDomain"
            />
          )}
          {bands.map((b, i) => {
            // Обрізаємо подію до видимого проміжку; повністю поза ним — не малюємо.
            const from = Math.max(b.x1 ?? domain[0], domain[0]);
            const to = Math.min(b.kind === 'line' ? from + DAY * 2 : (b.x2 ?? domain[1]), domain[1]);
            if (to <= from || (b.x1 ?? domain[0]) > domain[1]) return null;
            if (b.kind === 'line' && b.x1 !== undefined && b.x1 < domain[0]) return null;
            return (
              <ReferenceArea
                key={`b${i}`}
                x1={from}
                x2={to}
                fill="#8a5a00"
                fillOpacity={b.kind === 'line' ? 0.6 : 0.1}
                stroke="none"
                // Подія в правій половині — підпис вирівнюємо праворуч, щоб він не виходив за графік.
                label={{
                  value: shortLabel(b.label),
                  // Сусідні назви — на різних рядках, інакше вони друкувались одна поверх одної.
                  dy: (i % 3) * 18,
                  position: from > (domain[0] + domain[1]) / 2 ? 'insideTopRight' : 'insideTopLeft',
                  fontSize: 16,
                  fill: '#5c3d00',
                }}
              />
            );
          })}
          <Tooltip
            // Вузький екран: підказка переносить рядки, а не виходить за край сторінки.
            wrapperStyle={{ maxWidth: '65%' }}
            contentStyle={{ whiteSpace: 'normal' }}
            separator={multi ? ': ' : ''}
            labelFormatter={(t: number) => formatDate(new Date(t).toISOString())}
            formatter={(v: number, name: string) => [`${formatNumber(v, 2)} ${unit}`, multi ? name : '']}
          />
          {lines.map(({ key, name, style }) => (
            <Line
              key={key}
              name={name}
              // Пряма між точками: згладжена крива «вигадувала» б проміжні значення.
              type="linear"
              dataKey={key}
              stroke={style.color}
              strokeDasharray={style.dash}
              strokeWidth={3}
              connectNulls
              isAnimationActive={false}
              dot={(props: { cx?: number; cy?: number; payload?: Point; index?: number; value?: number }) => {
                if (props.cx === undefined || props.cy === undefined || props.value === undefined || props.value === null)
                  return <g key={`${key}-${props.index}`} />;
                const flagged = props.payload?.flag === 'L' || props.payload?.flag === 'H';
                return (
                  <g key={`${key}-${props.index}`}>
                    <Marker cx={props.cx} cy={props.cy} shape={style.shape} fill={flagged ? '#a61b1b' : style.color} testId="chart-dot" />
                  </g>
                );
              }}
            />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
      {multi && (
        <figcaption>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 px-1 pt-1" data-testid="lesion-legend">
            {lines.map(({ key, name, style }) => (
              <li key={key} className="flex items-center gap-2">
                <svg width="36" height="16" aria-hidden="true">
                  <line x1="2" y1="8" x2="34" y2="8" stroke={style.color} strokeWidth="3" strokeDasharray={style.dash} />
                  <Marker cx={18} cy={8} shape={style.shape} fill={style.color} />
                </svg>
                <span>{name}</span>
              </li>
            ))}
          </ul>
        </figcaption>
      )}
    </figure>
  );
}
