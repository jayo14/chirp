'use client';

import * as React from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { asRender } from './slot';

const Sheet = BaseDialog.Root;
const SheetClose = BaseDialog.Close;

function SheetTrigger({ asChild, children, ...props }: React.ComponentPropsWithoutRef<typeof BaseDialog.Trigger> & { asChild?: boolean }) {
  return <BaseDialog.Trigger {...props} {...asRender(asChild, children)} />;
}

const sides = {
  right: 'inset-y-0 right-0 w-full max-w-md border-l data-[ending-style]:translate-x-full data-[starting-style]:translate-x-full',
  left: 'inset-y-0 left-0 w-full max-w-xs border-r data-[ending-style]:-translate-x-full data-[starting-style]:-translate-x-full',
};

function SheetContent({ className, children, side = 'right', ...props }: React.ComponentPropsWithoutRef<typeof BaseDialog.Popup> & { side?: 'left' | 'right' }) {
  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop className="fixed inset-0 z-50 bg-black/40 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
      <BaseDialog.Popup className={cn('fixed z-50 flex flex-col gap-4 overflow-y-auto border-border bg-background p-6 shadow-pop outline-none transition-transform duration-300 ease-out', sides[side], className)} {...props}>
        {children}
        <BaseDialog.Close aria-label="Close" className="absolute right-4 top-4 rounded-lg p-1.5 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/25"><X className="size-4" /></BaseDialog.Close>
      </BaseDialog.Popup>
    </BaseDialog.Portal>
  );
}

const SheetHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn('flex flex-col gap-1.5', className)} {...props} />;
const SheetFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn('mt-auto flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...props} />;
const SheetTitle = ({ className, ...props }: React.ComponentPropsWithoutRef<typeof BaseDialog.Title>) => <BaseDialog.Title className={cn('font-heading text-lg font-extrabold tracking-tight', className)} {...props} />;
const SheetDescription = ({ className, ...props }: React.ComponentPropsWithoutRef<typeof BaseDialog.Description>) => <BaseDialog.Description className={cn('text-sm text-muted-foreground', className)} {...props} />;

export { Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetFooter, SheetTitle, SheetDescription };
