import * as React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Breadcrumb({ items, className }: { items: { label: string; href?: string }[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cn('flex min-w-0 items-center gap-1.5 text-sm', className)}>
      {items.map((item, i) => (
        <React.Fragment key={`${item.label}-${i}`}>
          {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden="true" />}
          {item.href && i < items.length - 1
            ? <Link href={item.href} className="truncate text-muted-foreground transition-colors hover:text-foreground">{item.label}</Link>
            : <span aria-current={i === items.length - 1 ? 'page' : undefined} className="truncate font-medium text-foreground">{item.label}</span>}
        </React.Fragment>
      ))}
    </nav>
  );
}
