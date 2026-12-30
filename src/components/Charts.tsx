export interface BarItem {
  label: string;
  value: number;
  display?: string;
  color?: string;
}

interface BarChartProps {
  title: string;
  subtitle?: string;
  source?: string;
  items: BarItem[];
  log?: boolean;
  maxOverride?: number;
  refValue?: number;
  refLabel?: string;
  heightPerRow?: number;
}

/** Horizontal SVG bar chart built only from supplied numeric data. */
export default function BarChart({
  title,
  subtitle,
  source,
  items,
  log,
  maxOverride,
  refValue,
  refLabel,
  heightPerRow = 26,
}: BarChartProps) {
  const width = 680;
  const labelW = 190;
  const valueW = 72;
  const top = 14;
  const plotW = width - labelW - valueW - 18;
  const height = top + items.length * heightPerRow + 22;
  const rawMax = Math.max(...items.map((i) => i.value), 1e-9);
  const max = maxOverride ?? rawMax;
  const scale = (v: number) => {
    if (v <= 0) return 0;
    if (log) return (Math.log10(1 + v) / Math.log10(1 + max)) * plotW;
    return (v / max) * plotW;
  };
  const barH = Math.min(15, heightPerRow - 9);
  return (
    <figure className="chart-card">
      <figcaption>
        <div className="chart-title">{title}</div>
        {subtitle ? <div className="chart-sub">{subtitle}</div> : null}
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} className="bar-chart" role="img" aria-label={title}>
        <line x1={labelW} y1={top - 4} x2={labelW} y2={height - 22} stroke="#173F3533" strokeWidth={1} />
        {refValue !== undefined ? (
          <>
            <line
              x1={labelW + scale(refValue)}
              y1={top - 6}
              x2={labelW + scale(refValue)}
              y2={height - 22}
              stroke="#b03a2e"
              strokeWidth={1.2}
              strokeDasharray="4 3"
            />
            {refLabel ? (
              <text x={labelW + scale(refValue) + 4} y={top - 1} fontSize={10} fill="#b03a2e">
                {refLabel}
              </text>
            ) : null}
          </>
        ) : null}
        {items.map((it, i) => {
          const y = top + i * heightPerRow;
          const w = Math.max(it.value > 0 ? 1.5 : 0, scale(it.value));
          const color = it.color ?? '#173F35';
          return (
            <g key={i}>
              <text x={labelW - 8} y={y + barH - 3} fontSize={11.5} fill="#173F35" textAnchor="end" style={{ direction: 'rtl' }}>
                {it.label}
              </text>
              <rect x={labelW} y={y} width={plotW} height={barH} rx={2} fill="rgba(23,63,53,0.06)" />
              <rect x={labelW} y={y} width={w} height={barH} rx={2} fill={color} opacity={0.9} />
              <text x={labelW + w + 5} y={y + barH - 3} fontSize={11} fontWeight={700} fill="#173F35" style={{ direction: 'ltr' }}>
                {it.display ?? it.value.toFixed(2)}
              </text>
            </g>
          );
        })}
        {log ? (
          <text x={labelW} y={height - 6} fontSize={10} fill="#173F3555">
            مقیاس لگاریتمی (log10(1+x))
          </text>
        ) : null}
      </svg>
      {source ? <div className="chart-source">{source}</div> : null}
    </figure>
  );
}
