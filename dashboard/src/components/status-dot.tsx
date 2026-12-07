'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface StatusDotProps {
  status: 'online' | 'away' | 'offline' | 'idle';
  label: string;
  className?: string;
}

const STATUS_TOKENS: Record<string, string> = {
  online: 'var(--status-online)',
  away: 'var(--status-away)',
  offline: 'var(--status-offline)',
  idle: 'var(--status-idle)',
};

export function StatusDot({ status, label, className }: StatusDotProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-medium',
        className
      )}
    >
      <span
        aria-hidden="true"
        className="inline-block h-2 w-2 rounded-full"
        style={{ backgroundColor: STATUS_TOKENS[status] }}
      />
      {label}
    </span>
  );
}
