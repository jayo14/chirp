'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface ProviderLogoProps {
  provider: string;
  /** Optional URL to an official brand SVG/PNG asset. Only use assets you have licensed to display. */
  iconUrl?: string;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

/** Known provider brand colours (text-only fallbacks; no third-party logo assets bundled). */
const PROVIDER_COLORS: Record<string, string> = {
  openai: 'var(--chirp-forest)',
  deepseek: 'var(--status-offline)',
  gemini: 'var(--status-away)',
  anthropic: 'var(--status-online)',
  mock: 'var(--muted-foreground)',
};

const SIZE_DIM: Record<string, string> = { sm: 'h-7 w-7', md: 'h-9 w-9', lg: 'h-12 w-12' };
const SIZE_TEXT: Record<string, string> = { sm: 'text-xs', md: 'text-sm', lg: 'text-base' };

export function ProviderLogo({ provider, iconUrl, className, size = 'md' }: ProviderLogoProps) {
  const initial = provider.trim().charAt(0).toUpperCase();
  const color = PROVIDER_COLORS[provider.toLowerCase()] ?? 'var(--muted-foreground)';

  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center rounded-lg font-heading font-bold tabular-nums', SIZE_DIM[size], SIZE_TEXT[size], className)}
      style={{ backgroundColor: color }}
      aria-label={provider}
    >
      {iconUrl ? (
        <img src={iconUrl} alt="" className="h-full w-full rounded-lg object-contain" />
      ) : (
        <span className="text-white">{initial}</span>
      )}
    </span>
  );
}