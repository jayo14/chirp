'use client';

import * as React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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

export function StatCard({
  title,
  value,
  subtitle,
  icon,
  trend,
  status,
  live = false,
  className,
}: StatCardProps) {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return (
    <Card
      className={cn('p-5 border-line', className)}
      style={{ borderColor: 'var(--line)' }}
    >
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <div className="flex items-center gap-3">
          {icon && (
            <div
              className="h-9 w-9 rounded-xl flex items-center justify-center bg-chirp-soft text-chirp-forest"
            >
              <Icon name={icon} className="h-5 w-5" />
            </div>
          )}
          <div>
            <CardTitle className="text-sm font-medium text-muted-foreground leading-none">
              {title}
            </CardTitle>
            {subtitle && (
              <p className="text-[10px] text-muted-foreground leading-none">{subtitle}</p>
            )}
          </div>
        </div>
        {status && (
          <div className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor:
                  status === 'online'
                    ? 'var(--status-online)'
                    : status === 'away'
                    ? 'var(--status-away)'
                    : status === 'offline'
                    ? 'var(--status-offline)'
                    : 'var(--status-idle)',
              }}
            />
            <span className="text-[10px] font-semibold text-muted-foreground">
              {status.replace(/\b\w/g, (l) => l.toUpperCase())}
            </span>
          </div>
        )}
      </CardHeader>
      <CardContent className="pb-1">
        <div className="flex items-baseline gap-2">
          <span
            className="text-3xl font-heading font-bold tabular-nums"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            {value}
          </span>
          {live && !prefersReducedMotion && (
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-chirp-fresh animate-pulse"
            />
          )}
        </div>
      </CardContent>
      {trend && (
        <div className="mt-2 flex items-center gap-1.5">
          <Badge
            variant={trend.positive !== false ? 'success' : 'destructive'}
            className="text-xs px-2 py-1"
          >
            {trend.positive !== false ? '↑' : '↓'} {trend.label}
          </Badge>
          <span className="text-[10px] text-muted-foreground">{trend.value}</span>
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
  return (
    <div
      className={cn(
        'grid gap-4',
        cols
          ? `grid-cols-${cols.split(' ').length}`
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
      )}
    >
      {children}
    </div>
  );
}
