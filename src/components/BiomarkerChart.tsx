import { CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Point, RefSegment } from '@/domain/series';
import { formatDate } from '@/domain/dates';
import { formatNumber } from '@/domain/numbers';

const DAY = 86_400_000;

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

/** Графік показника: точки значень, смуга норми бланка між датами, вісь Y у canonicalUnit. */
export function BiomarkerChart({ points, segments, unit, label, baseline, bands = [], height = 260 }: Props) {
  const data = points.filter((p) => p.y !== undefined);
  if (data.length === 0) return null;
  const ts = data.map((p) => p.t);
  const span = Math.max(...ts) - Math.min(...ts);
  const pad = Math.max(span * 0.08, 20 * DAY);
  const domain: [number, number] = [Math.min(...ts) - pad, Math.max(...ts) + pad];
  return (
    <figure role="img" aria-label={label} className="rounded-xl border-2 border-gray-300 p-2" data-testid="biomarker-chart">
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={data} margin={{ top: 12, right: 12, bottom: 4, left: 0 }}>
          <CartesianGrid stroke="#e5e5e5" />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={domain}
            ticks={ts.length <= 4 ? ts : undefined}
            tickFormatter={fmtShort}
            tick={{ fontSize: 14, fill: '#4a4a4a' }}
          />
          <YAxis
            domain={['auto', 'auto']}
            tickFormatter={(v: number) => formatNumber(v, 2)}
            tick={{ fontSize: 14, fill: '#4a4a4a' }}
            width={52}
            label={unit ? { value: unit, angle: -90, position: 'insideLeft', fontSize: 14, fill: '#4a4a4a' } : undefined}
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
                  value: b.label,
                  position: from > (domain[0] + domain[1]) / 2 ? 'insideTopRight' : 'insideTopLeft',
                  fontSize: 14,
                  fill: '#5c3d00',
                }}
              />
            );
          })}
          <Tooltip
            labelFormatter={(t: number) => formatDate(new Date(t).toISOString())}
            formatter={(v: number) => [`${formatNumber(v, 2)} ${unit}`, '']}
          />
          <Line
            // Пряма між точками: згладжена крива «вигадувала» б проміжні значення.
            type="linear"
            dataKey="y"
            stroke="#0f5f8c"
            strokeWidth={3}
            isAnimationActive={false}
            dot={(props: { cx?: number; cy?: number; payload?: Point; index?: number }) => {
              const flagged = props.payload?.flag === 'L' || props.payload?.flag === 'H';
              return (
                <circle
                  key={props.index}
                  cx={props.cx}
                  cy={props.cy}
                  r={7}
                  fill={flagged ? '#a61b1b' : '#0f5f8c'}
                  stroke="#fff"
                  strokeWidth={2}
                  data-testid="chart-dot"
                />
              );
            }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </figure>
  );
}
