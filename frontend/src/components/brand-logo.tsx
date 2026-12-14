import * as React from 'react';
import { cn } from '@/lib/utils';
import type { Brand } from '@/lib/ai-brands';

const SIZES = { sm: 'size-6 rounded-md', md: 'size-9 rounded-xl', lg: 'size-11 rounded-xl' } as const;

/** Square brand tile. Falls back to the first letter of `fallback` when no logo is known. */
export function BrandLogo({ brand, fallback, size = 'md', className }: { brand: Brand | null; fallback: string; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span className={cn('inline-grid shrink-0 place-items-center overflow-hidden border border-border bg-white', SIZES[size], className)} title={brand?.name ?? fallback}>
      {brand ? (
        // Plain <img>: tiny static icons, no optimisation needed.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logo} alt="" width={64} height={64} loading="lazy" decoding="async" className="size-[78%] object-contain" />
      ) : (
        <span className="text-xs font-bold uppercase text-neutral-600">{fallback.trim().charAt(0) || '?'}</span>
      )}
    </span>
  );
}
