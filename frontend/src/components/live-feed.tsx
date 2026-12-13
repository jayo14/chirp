'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { Icon } from '@/components/ui/icon';
import { Badge } from '@/components/ui/badge';

interface LiveFeedItem {
  id: string;
  title: string;
  subtitle?: string;
  time: string;
  icon?: string;
  status?: 'online' | 'away' | 'offline' | 'idle';
  badge?: { label: string; variant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' | 'pending' };
  href?: string;
}

interface LiveFeedProps {
  items: LiveFeedItem[];
  className?: string;
}

export function LiveFeed({ items, className }: LiveFeedProps) {
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {items.map((item) => (
        <a
          key={item.id}
          href={item.href}
          className={cn(
            'block rounded-xl border border-border p-3 hover:bg-muted transition-colors',
            item.href ? 'underline-offset-4 hover:underline' : ''
          )}
        >
          <div className="flex items-start gap-3">
            {item.icon && (
              <div className="shrink-0 flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-foreground">
                <Icon name={item.icon} className="h-4 w-4" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span className="text-sm font-medium truncate">{item.title}</span>
                <span className="text-[10px] text-muted-foreground">{item.time}</span>
              </div>
              {item.subtitle && (
                <p className="text-xs text-muted-foreground truncate">{item.subtitle}</p>
              )}
              {item.badge && (
                <Badge key="badge" variant={item.badge.variant} className="mt-1.5 text-[10px]">
                  {item.badge.label}
                </Badge>
              )}
            </div>
          </div>
        </a>
      ))}
    </div>
  );
}
