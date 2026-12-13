'use client';

import * as React from 'react';
import { Button as BaseButton } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium outline-none transition-[background-color,box-shadow,transform,color] duration-150 focus-visible:ring-4 focus-visible:ring-ring/25 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-card hover:bg-primary/90',
        green: 'bg-primary text-primary-foreground shadow-card hover:bg-primary/90',
        fresh: 'bg-chirp-fresh text-[#10361f] hover:bg-chirp-fresh/90',
        destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
        outline: 'border border-input bg-background shadow-card hover:bg-muted',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/70',
        ghost: 'hover:bg-muted',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4',
        sm: 'h-9 gap-1.5 rounded-lg px-3 text-[13px]',
        lg: 'h-11 px-6 text-[15px]',
        icon: 'size-10',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  }
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, children, type, ...props }, ref) => {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild && React.isValidElement(children)) {
    return <BaseButton ref={ref} nativeButton={false} render={children as React.ReactElement<Record<string, unknown>>} className={classes} {...(props as object)} />;
  }
  return <BaseButton ref={ref} type={type ?? 'button'} className={classes} {...(props as object)}>{children}</BaseButton>;
});
Button.displayName = 'Button';

export { Button };
