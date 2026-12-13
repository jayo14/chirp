'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

interface LineChartProps {
  data: { label: string; value: number }[];
  height?: number;
  color?: string;
  showPoints?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function LineChart({
  data,
  height = 100,
  color = 'var(--chirp-forest)',
  showPoints = true,
  className,
  ariaLabel = 'Trend chart',
}: LineChartProps) {
  const [activePoint, setActivePoint] = React.useState<{ x: number; y: number; label: string; value: number } | null>(null);

  if (!data || data.length < 2) {
    return (
      <div className={cn('h-full w-full flex items-center justify-center', className)}>
        <span className="text-[10px] text-muted-foreground">No data</span>
      </div>
    );
  }

  const width = 1000;
  const values = data.map((d) => d.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const padY = 18;

  const points = data.map((d, i) => {
    const x = (i / (data.length - 1)) * (width - 48) + 24;
    const y = height - padY - ((d.value - min) / range) * (height - 2 * padY);
    return { x, y, ...d };
  });

  const areaPath = points
    .map((p, i) => (i === 0 ? `M${p.x} ${p.y}` : `L${p.x} ${p.y}`))
    .join(' ') +
    ` L${points[points.length - 1].x} ${height - padY} L${points[0].x} ${height - padY} Z`;

  const linePath = points
    .map((p, i) => (i === 0 ? `M${p.x} ${p.y}` : `L${p.x} ${p.y}`))
    .join(' ');

  return (
    <div className={cn('relative w-full', className)}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        fill="none"
        preserveAspectRatio="none"
        role="group"
        aria-label={ariaLabel}
        className="block h-full w-full"
      >
        {[0.25, 0.55, 0.85].map((fraction) => <line key={fraction} x1="0" x2={width} y1={height * fraction} y2={height * fraction} stroke="currentColor" strokeOpacity=".12" strokeWidth="1" />)}
        <path d={areaPath} fill={color} opacity=".1" />
        <path d={linePath} stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {showPoints && points.map((point) => <circle
          key={point.x}
          cx={point.x}
          cy={point.y}
          r={activePoint?.x === point.x ? 7 : 5}
          fill="white"
          stroke={color}
          strokeWidth="3"
          tabIndex={0}
          aria-label={`${point.label}: ${point.value.toLocaleString()}`}
          onMouseEnter={() => setActivePoint(point)}
          onMouseLeave={() => setActivePoint(null)}
          onFocus={() => setActivePoint(point)}
          onBlur={() => setActivePoint(null)}
        />)}
      </svg>
      {activePoint && <div
        role="status"
        className="pointer-events-none absolute z-10 min-w-32 rounded-xl border border-border bg-background px-3 py-2 text-xs shadow-md"
        style={{ left: `${Math.max(9, Math.min(91, activePoint.x / width * 100))}%`, top: `${activePoint.y / height * 100}%`, transform: activePoint.y < 70 ? 'translate(-50%, 14px)' : 'translate(-50%, calc(-100% - 12px))' }}
      ><span className="block text-muted-foreground">{activePoint.label}</span><strong className="mt-0.5 block font-heading text-sm tabular-nums">{activePoint.value.toLocaleString()}</strong></div>}
      <ul className="sr-only">{data.map((point) => <li key={`${point.label}-${point.value}`}>{point.label}: {point.value.toLocaleString()}</li>)}</ul>
    </div>
  );
}
