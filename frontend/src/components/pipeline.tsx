'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

interface PipelineStepProps {
  title: string;
  subtitle?: string;
  status: 'pending' | 'active' | 'done' | 'failed';
  time?: string;
}

const STATUS_CLASS: Record<string, string> = {
  pending: 'bg-muted text-muted-foreground',
  active: 'bg-chirp-forest text-white',
  done: 'bg-chirp-soft text-chirp-forest border-chirp-forest/20',
  failed: 'bg-destructive text-white',
};

export function PipelineStep({
  title,
  subtitle,
  status,
  time,
}: PipelineStepProps) {
  const isDone = status === 'done';
  const isActive = status === 'active';
  return (
    <div className="flex gap-3 mb-6 relative last:mb-0">
      <div className="relative z-10 flex shrink-0 items-center">
        <span className="relative z-20 h-6 w-6 rounded-full flex items-center justify-center font-semibold text-xs border shadow-sm">
          {status === 'done' ? (
            <svg className="h-3 w-3 text-white" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586l-1.293-1.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                clipRule="evenodd"
              />
            </svg>
          ) : (
            <span className="text-current">{isActive ? '…' : '○'}</span>
          )}
        </span>
        {!isDone && (
          <span className="absolute inset-0 flex items-center justify-center opacity-30">
            <span className="h-[1px] w-full bg-current"></span>
          </span>
        )}
      </div>
      <div className="flex-1">
        <div className="flex items-baseline gap-2">
          <h4 className="text-sm font-semibold">{title}</h4>
          {time && <span className="text-[10px] text-muted-foreground">{time}</span>}
        </div>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      <span className={cn('text-xs font-medium rounded-full px-2 py-0.5 shrink-0 whitespace-nowrap shadow-sm', STATUS_CLASS[status])}>
        {status.replace(/\b\w/g, (l) => l.toUpperCase())}
      </span>
    </div>
  );
}

interface PipelineProps {
  steps: PipelineStepProps[];
  className?: string;
}

export function Pipeline({ steps, className }: PipelineProps) {
  return (
    <div className={cn('space-y-0', className)}>
      {steps.map((step, i) => (
        <PipelineStep key={i} {...step} />
      ))}
    </div>
  );
}
