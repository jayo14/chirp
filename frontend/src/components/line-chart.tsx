'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

interface LineChartProps {
  data: { label: string; value: number }[];
  height?: number;
  color?: string;
  showPoints?: boolean;
  className?: string;
}

export function LineChart({
  data,
  height = 100,
  color = 'var(--chirp-forest)',
  showPoints = true,
  className,
}: LineChartProps) {
  if (!data || data.length < 2) {
    return (
      <div className={cn('h-full w-full flex items-center justify-center', className)}>
        <span className="text-[10px] text-muted-foreground">No data</span>
      </div>
    );
  }

  const width = 320;
  const values = data.map((d) => d.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const padY = 12;

  const points = data.map((d, i) => {
    const x = (i / (data.length - 1)) * (width - 40) + 20;
    const y = height - padY - ((d.value - min) / range) * (height - 2 * padY);
    return { x, y };
  });

  const areaPath = points
    .map((p, i) => (i === 0 ? `M${p.x} ${p.y}` : `L${p.x} ${p.y}`))
    .join(' ') +
    ` L${points[points.length - 1].x} ${height - padY} L${points[0].x} ${height - padY} Z`;

  const linePath = points
    .map((p, i) => (i === 0 ? `M${p.x} ${p.y}` : `L${p.x} ${p.y}`))
    .join(' ');

  const dots = points.map((p) => (
    <circle
      key={p.x}
      cx={p.x}
      cy={p.y}
      r={2.5}
      fill={color}
      className="fill-current"
    />
  ));

  return (
    <div className={cn('relative w-full', className)}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        fill="none"
        className="block w-full h-full"
      >
        <path
          d={areaPath}
          fill={`${color}1a`}
          className="fill-current"
        />
        <path
          d={linePath}
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-current"
        />
        {showPoints && dots}
      </svg>
    </div>
  );
}
