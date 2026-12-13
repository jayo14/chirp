import * as React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const variants = cva('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors', {
  variants: {
    variant: {
      default: 'border-transparent bg-primary text-primary-foreground',
      secondary: 'border-transparent bg-secondary text-secondary-foreground',
      destructive: 'border-transparent bg-destructive/10 text-destructive',
      outline: 'border-input bg-background text-foreground',
      success: 'border-transparent bg-chirp-soft text-chirp-forest',
      warning: 'border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-400',
      pending: 'border-transparent bg-sky-500/15 text-sky-700 dark:text-sky-400',
    },
  },
  defaultVariants: { variant: 'default' },
});

type Variant = 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' | 'pending';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: Variant;
}

const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(({ className, variant, ...props }, ref) => (
  <span ref={ref} className={cn(variants({ variant }), className)} {...props} />
));
Badge.displayName = 'Badge';

export { Badge };
