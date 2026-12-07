'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

interface BarItem {
  label: string;
  value: number;
  color?: string;
}

interface BarListProps {
  items: BarItem[];
  max?: number;
  height?: number;
  className?: string;
}

export function BarList({ items, max, height = 16, className }: BarListProps) {
  const maxValue = max ?? Math.max(0, ...items.map((i) => i.value));
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {items.map((item) => {
        const pct = maxValue === 0 ? 0 : (item.value / maxValue) * 100;
        return (
          <div key={item.label} className="flex items-center gap-2.5 text-sm">
            <span className="shrink-0 w-24 text-[11px] text-muted-foreground">{item.label}</span>
            <div className="flex-1 h-full relative overflow-hidden rounded-full border border-line bg-muted">
              <div
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: `${Math.round(pct * 100) / 100}%`,
                  backgroundColor: item.color || 'var(--chirp-forest)',
                }}
              />
            </div>
            <span className="shrink-0 w-12 text-right text-[11px] tabular-nums font-medium">
              {item.value}
            </span>
          </div>
        );
      })}
    </div>
  );
}
