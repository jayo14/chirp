import * as React from 'react';
import { cn } from '@/lib/utils';
import { Icon } from './icon';

export function Empty({ icon = 'inbox', title, description, action, className }: { icon?: string; title: string; description?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border px-6 py-12 text-center', className)}>
      <span className="grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground"><Icon name={icon} className="size-5" /></span>
      <p className="font-heading text-base font-extrabold tracking-tight">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
