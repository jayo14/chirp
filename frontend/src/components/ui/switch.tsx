'use client';

import * as React from 'react';
import { Switch as BaseSwitch } from '@base-ui/react/switch';
import { cn } from '@/lib/utils';

type SwitchProps = Omit<React.ComponentPropsWithoutRef<typeof BaseSwitch.Root>, 'onCheckedChange'> & {
  onCheckedChange?: (checked: boolean) => void;
};

const Switch = React.forwardRef<HTMLElement, SwitchProps>(({ className, onCheckedChange, ...props }, ref) => (
  <BaseSwitch.Root
    ref={ref as React.Ref<HTMLButtonElement>}
    onCheckedChange={(checked) => onCheckedChange?.(checked)}
    className={cn(
      'peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-input outline-none transition-colors focus-visible:ring-4 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 data-[checked]:bg-primary',
      className
    )}
    {...props}
  >
    <BaseSwitch.Thumb className="pointer-events-none block size-5 rounded-full bg-white shadow-sm ring-0 transition-transform data-[checked]:translate-x-5" />
  </BaseSwitch.Root>
));
Switch.displayName = 'Switch';

export { Switch };
