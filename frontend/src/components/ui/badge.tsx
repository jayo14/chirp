'use client';

import * as React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: (string | undefined | null | boolean)[]) {
  return twMerge(clsx(inputs.filter(Boolean)));
}

const badgeVariants = (
  variant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' | 'pending'
) => {
  const base = 'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2';
  const variants = {
    default: 'bg-primary text-primary-foreground',
    secondary: 'bg-secondary text-secondary-foreground',
    destructive: 'bg-destructive text-destructive-foreground',
    outline: 'border-input bg-background',
    success: 'bg-chirp-soft text-chirp-forest border-chirp-forest/20',
    warning: 'bg-amber-100 text-amber-800 border-amber-200',
    pending: 'bg-blue-100 text-blue-800 border-blue-200',
  };
  return cn(base, variants[variant ?? 'default']);
};

interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' | 'pending';
}

const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(({ className, variant, ...props }, ref) => (
  <span ref={ref} className={cn(badgeVariants(variant), className)} {...props} />
));
Badge.displayName = 'Badge';

export { Badge };
