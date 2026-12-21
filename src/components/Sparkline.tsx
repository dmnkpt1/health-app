import type { Point } from '@/domain/series';

/** Маленький графік без осей для списків. Значення дублюються текстом поруч, тож aria-hidden. */
export function Sparkline({ points, width = 96, height = 32 }: { points: Point[]; width?: number; height?: number }) {
  const pts = points.filter((p) => p.y !== undefined);
  if (pts.length < 2) return <span style={{ width, height }} className="inline-block" aria-hidden="true" />;
  const ys = pts.map((p) => p.y!);
  const ts = pts.map((p) => p.t);
  const [minY, maxY] = [Math.min(...ys), Math.max(...ys)];
  const [minT, maxT] = [Math.min(...ts), Math.max(...ts)];
  const pad = 6; // ≥ радіуса останньої точки, щоб її не обрізало
  const x = (t: number) => pad + ((t - minT) / (maxT - minT || 1)) * (width - 2 * pad);
  const y = (v: number) => height - pad - ((v - minY) / (maxY - minY || 1)) * (height - 2 * pad);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.y!).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1]!;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="h-auto min-w-0 max-w-[45%] shrink">
      <path d={d} fill="none" stroke="#0f5f8c" strokeWidth={2} />
      <circle cx={x(last.t)} cy={y(last.y!)} r={3.5} fill={last.flag === 'L' || last.flag === 'H' ? '#a61b1b' : '#0f5f8c'} />
    </svg>
  );
}
