import type { FC } from 'react';
import { motion } from 'framer-motion';
import { formatINR, getOrderStatusLabel } from '../../utils/scanzaFormatters';
import type { ForecastPoint, OrderStatus, RevenuePoint } from '../../types/scanza';

export const OrderStatusBadge: FC<{ status: OrderStatus }> = ({ status }) => {
  const clsMap: Record<OrderStatus, string> = {
    new: 'blue',
    accepted: 'neutral',
    preparing: 'amber',
    ready: 'lime',
    served: 'green',
    completed: 'green',
    cancelled: 'red',
  };
  return <span className={`os-badge ${clsMap[status]}`}>{getOrderStatusLabel(status)}</span>;
};

export const RevenueSvgChart: FC<{ data: RevenuePoint[]; multiplier: number }> = ({
  data,
  multiplier,
}) => {
  if (!data || data.length === 0) {
    return (
      <div className="os-empty-state">
        No revenue series available yet. Orders will appear here once recorded.
      </div>
    );
  }
  const w = 680;
  const h = 230;
  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 34;

  const scaled = data.map((d) => ({
    ...d,
    revenue: Math.round(d.revenue * multiplier),
    previous: Math.round(d.previous * multiplier),
  }));

  const maxVal = Math.max(...scaled.map((d) => Math.max(d.revenue, d.previous)), 1000) * 1.12;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const stepX = innerW / Math.max(scaled.length - 1, 1);

  const pts = scaled.map((d, i) => ({
    x: padL + i * stepX,
    y: padT + innerH - (d.revenue / maxVal) * innerH,
    py: padT + innerH - (d.previous / maxVal) * innerH,
    ...d,
  }));

  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const prevPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.py}`).join(' ');
  const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${padT + innerH} L ${pts[0].x} ${
    padT + innerH
  } Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 230, display: 'block' }}>
      <defs>
        <linearGradient id="osRevFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
        const y = padT + innerH * (1 - t);
        const val = maxVal * t;
        return (
          <g key={t}>
            <line
              x1={padL}
              y1={y}
              x2={w - padR}
              y2={y}
              stroke="var(--color-border)"
              strokeDasharray="3 3"
            />
            <text
              x={padL - 8}
              y={y + 4}
              textAnchor="end"
              fontSize="10"
              fill="var(--color-text-muted)"
            >
              {formatINR(Math.round(val), true)}
            </text>
          </g>
        );
      })}
      <path d={areaPath} fill="url(#osRevFill)" />
      <path
        d={prevPath}
        fill="none"
        stroke="var(--color-border-strong)"
        strokeWidth="1.6"
        strokeDasharray="4 4"
      />
      <motion.path
        d={linePath}
        fill="none"
        stroke="var(--color-primary)"
        strokeWidth="2.5"
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
      />
      {pts.map((p) => (
        <g key={p.label}>
          <circle
            cx={p.x}
            cy={p.y}
            r="4"
            fill="var(--color-primary)"
            stroke="var(--color-surface)"
            strokeWidth="2"
          />
          <text
            x={p.x}
            y={h - 10}
            textAnchor="middle"
            fontSize="10.5"
            fill="var(--color-text-secondary)"
          >
            {p.label}
          </text>
        </g>
      ))}
    </svg>
  );
};

export const ForecastSvgChart: FC<{ data: ForecastPoint[] }> = ({ data }) => {
  if (!data || data.length === 0) {
    return <div className="os-empty-state">No forecast series available yet.</div>;
  }
  const w = 680;
  const h = 220;
  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 34;

  const maxVal = Math.max(...data.map((d) => d.high), 1000) * 1.1;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const stepX = innerW / Math.max(data.length - 1, 1);

  const pts = data.map((d, i) => ({
    x: padL + i * stepX,
    y: padT + innerH - (d.forecast / maxVal) * innerH,
    yLow: padT + innerH - (d.low / maxVal) * innerH,
    yHigh: padT + innerH - (d.high / maxVal) * innerH,
    yActual: d.actual ? padT + innerH - (d.actual / maxVal) * innerH : null,
    ...d,
  }));

  const forecastLine = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const bandPath = [
    ...pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.yHigh}`),
    ...pts
      .slice()
      .reverse()
      .map((p) => `L ${p.x} ${p.yLow}`),
    'Z',
  ].join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 220, display: 'block' }}>
      {[0, 0.33, 0.66, 1].map((t) => {
        const y = padT + innerH * (1 - t);
        return (
          <g key={t}>
            <line
              x1={padL}
              y1={y}
              x2={w - padR}
              y2={y}
              stroke="var(--color-border)"
              strokeDasharray="3 3"
            />
            <text
              x={padL - 8}
              y={y + 4}
              textAnchor="end"
              fontSize="10"
              fill="var(--color-text-muted)"
            >
              {formatINR(Math.round(maxVal * t), true)}
            </text>
          </g>
        );
      })}
      <path d={bandPath} fill="var(--color-primary-soft)" />
      <path
        d={forecastLine}
        fill="none"
        stroke="var(--color-secondary)"
        strokeWidth="2.2"
        strokeDasharray="5 4"
      />
      {pts.map((p) => (
        <g key={p.day}>
          <circle
            cx={p.x}
            cy={p.y}
            r="4"
            fill="var(--color-surface)"
            stroke="var(--color-secondary)"
            strokeWidth="2"
          />
          {p.yActual !== null && (
            <circle
              cx={p.x}
              cy={p.yActual}
              r="4.5"
              fill="var(--color-primary)"
              stroke="var(--color-background)"
              strokeWidth="1.5"
            />
          )}
          <text
            x={p.x}
            y={h - 10}
            textAnchor="middle"
            fontSize="11"
            fill="var(--color-text-secondary)"
          >
            {p.day}
          </text>
        </g>
      ))}
    </svg>
  );
};
