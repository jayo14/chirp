'use client';

import * as React from 'react';
import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

type CheckboxProps = Omit<React.ComponentPropsWithoutRef<typeof BaseCheckbox.Root>, 'onCheckedChange'> & {
  onCheckedChange?: (checked: boolean) => void;
};

const Checkbox = React.forwardRef<HTMLElement, CheckboxProps>(({ className, onCheckedChange, ...props }, ref) => (
  <BaseCheckbox.Root
    ref={ref as React.Ref<HTMLButtonElement>}
    onCheckedChange={(checked) => onCheckedChange?.(checked)}
    className={cn('flex size-5 shrink-0 items-center justify-center rounded-md border border-input bg-background shadow-card outline-none transition-colors focus-visible:ring-4 focus-visible:ring-ring/25 data-[checked]:border-primary data-[checked]:bg-primary data-[checked]:text-primary-foreground disabled:opacity-50', className)}
    {...props}
  >
    <BaseCheckbox.Indicator className="flex"><Check className="size-3.5" strokeWidth={3} /></BaseCheckbox.Indicator>
  </BaseCheckbox.Root>
));
Checkbox.displayName = 'Checkbox';

export { Checkbox };
