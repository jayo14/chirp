'use client';

import * as React from 'react';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';

export interface StatChip {
  label: string;
  value: number | string;
  positive?: boolean;
}

export interface StatCardProps {
  title: string;
  value: React.ReactNode;
  subtitle?: string;
  icon?: string;
  trend?: StatChip;
  status?: 'online' | 'away' | 'offline' | 'idle';
  live?: boolean;
  className?: string;
}

const STATUS_DOT: Record<string, string> = {
  online: 'bg-[var(--status-online)]',
  away: 'bg-[var(--status-away)]',
  offline: 'bg-[var(--status-offline)]',
  idle: 'bg-[var(--status-idle)]',
};

/** Stripe-style metric card: quiet label, large tabular number, optional delta chip. */
export function StatCard({ title, value, subtitle, icon, trend, status, live = false, className }: StatCardProps) {
  return (
    <Card className={cn('flex flex-col gap-3 p-5 transition-shadow hover:shadow-pop', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-muted-foreground">{title}</p>
          {subtitle && <p className="mt-0.5 truncate text-xs text-muted-foreground/70">{subtitle}</p>}
        </div>
        {icon && <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-chirp-soft text-chirp-forest"><Icon name={icon} className="size-[18px]" /></span>}
      </div>
      <div className="flex items-end justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="font-heading text-[30px] font-extrabold leading-none tracking-tight tabular-nums">{value}</span>
          {live && <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-chirp-fresh motion-reduce:animate-none" />}
        </div>
        {status && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <span aria-hidden="true" className={cn('size-2 rounded-full', STATUS_DOT[status])} />
            {status.replace(/\b\w/g, (l) => l.toUpperCase())}
          </span>
        )}
      </div>
      {trend && (
        <div className="flex items-center gap-2 text-xs">
          <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold', trend.positive !== false ? 'bg-chirp-soft text-chirp-forest' : 'bg-destructive/10 text-destructive')}>
            {trend.positive !== false ? '↑' : '↓'} {trend.label}
          </span>
          <span className="text-muted-foreground">{trend.value}</span>
        </div>
      )}
    </Card>
  );
}

interface StatStripProps {
  children: React.ReactNode;
  cols?: string;
}

export function StatStrip({ children, cols }: StatStripProps) {
  return <div className={cn('grid gap-4', cols ?? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4')}>{children}</div>;
}
