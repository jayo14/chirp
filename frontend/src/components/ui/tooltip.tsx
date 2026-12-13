'use client';

import * as React from 'react';
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { cn } from '@/lib/utils';

const TooltipProvider = BaseTooltip.Provider;
const Tooltip = BaseTooltip.Root;
const TooltipTrigger = BaseTooltip.Trigger;

function TooltipContent({ className, sideOffset = 6, side, children, ...props }: React.ComponentPropsWithoutRef<typeof BaseTooltip.Popup> & { sideOffset?: number; side?: 'top' | 'right' | 'bottom' | 'left' }) {
  return (
    <BaseTooltip.Portal>
      <BaseTooltip.Positioner sideOffset={sideOffset} side={side}>
        <BaseTooltip.Popup className={cn('z-50 rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-medium text-background shadow-pop transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0', className)} {...props}>
          {children}
        </BaseTooltip.Popup>
      </BaseTooltip.Positioner>
    </BaseTooltip.Portal>
  );
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
