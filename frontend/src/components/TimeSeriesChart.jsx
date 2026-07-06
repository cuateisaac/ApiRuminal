import { formatMetric } from '../lib/telemetry';

function buildPath(points, width, height, padding) {
  if (!points.length) return '';

  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const usableWidth = width - padding * 2;
  const usableHeight = height - padding * 2;

  return points
    .map((point, index) => {
      const x = padding + (index / Math.max(points.length - 1, 1)) * usableWidth;
      const y = padding + (1 - (point.value - min) / range) * usableHeight;
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ');
}

export function TimeSeriesChart({ title, unit, points, color = '#1b7f5a', minLabel, maxLabel }) {
  const width = 640;
  const height = 210;
  const padding = 24;
  const values = points.map((point) => point.value);
  const latest = values.at(-1);
  const min = values.length ? Math.min(...values) : null;
  const max = values.length ? Math.max(...values) : null;
  const path = buildPath(points, width, height, padding);

  return (
    <article className="chart-card">
      <div className="chart-header">
        <div>
          <span>{title}</span>
          <strong>{formatMetric(latest, unit === 'dBm' ? 0 : 1, unit ? ` ${unit}` : '')}</strong>
        </div>
        <small>
          {points.length ? `${points.length} muestras` : 'Sin datos'}
        </small>
      </div>
      <div className="chart-frame">
        {points.length ? (
          <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Serie ${title}`}>
            <line x1="24" y1="24" x2="24" y2="186" className="chart-axis" />
            <line x1="24" y1="186" x2="616" y2="186" className="chart-axis" />
            <path
              d="M 24 145 L 616 145 M 24 105 L 616 105 M 24 65 L 616 65"
              className="chart-grid"
            />
            <path d={path} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" />
            {points.map((point, index) => {
              const valuesRange = (max ?? 1) - (min ?? 0) || 1;
              const x = padding + (index / Math.max(points.length - 1, 1)) * (width - padding * 2);
              const y = padding + (1 - (point.value - (min ?? 0)) / valuesRange) * (height - padding * 2);

              return (
                <circle
                  key={`${point.label}-${index}`}
                  cx={x}
                  cy={y}
                  r={index === points.length - 1 ? 5 : 3}
                  fill={color}
                />
              );
            })}
          </svg>
        ) : (
          <div className="chart-empty">Sin lecturas suficientes</div>
        )}
      </div>
      <div className="chart-scale">
        <span>{minLabel || formatMetric(min, 1, unit ? ` ${unit}` : '')}</span>
        <span>{maxLabel || formatMetric(max, 1, unit ? ` ${unit}` : '')}</span>
      </div>
    </article>
  );
}
