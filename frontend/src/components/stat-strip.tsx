'use client';

import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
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

/** Metric card in the shadcn dashboard style: quiet label, large tabular number, small icon and status. */
export function StatCard({ title, value, subtitle, icon, trend, status, live = false, className }: StatCardProps) {
  return (
    <Card className={cn(className)}>
      <CardHeader className="relative space-y-1 pb-4">
        <CardDescription className="flex items-center gap-2">
          {icon && <Icon name={icon} className="size-4 text-primary" />}
          <span className="truncate">{title}</span>
          {status && (
            <span role="img" aria-label={status} title={status.replace(/\b\w/g, (l) => l.toUpperCase())} className={cn('ml-auto size-2 shrink-0 rounded-full', STATUS_DOT[status])} />
          )}
        </CardDescription>
        <CardTitle className="flex items-baseline gap-2 text-3xl font-extrabold tabular-nums">
          {value}
          {live && <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-chirp-fresh motion-reduce:animate-none" />}
        </CardTitle>
      </CardHeader>
      {(subtitle || trend) && (
        <CardFooter className="flex-col items-start gap-1 pt-0 text-xs text-muted-foreground">
          {trend && (
            <Badge variant={trend.positive !== false ? 'success' : 'destructive'}>{trend.positive !== false ? '↑' : '↓'} {trend.label}<span className="ml-1 opacity-70">{trend.value}</span></Badge>
          )}
          {subtitle && <span className="truncate">{subtitle}</span>}
        </CardFooter>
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
