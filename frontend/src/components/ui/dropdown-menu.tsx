'use client';

import * as React from 'react';
import { Menu } from '@base-ui/react/menu';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { asRender } from './slot';

const DropdownMenu = Menu.Root;
const DropdownMenuGroup = Menu.Group;

function DropdownMenuTrigger({ asChild, children, ...props }: React.ComponentPropsWithoutRef<typeof Menu.Trigger> & { asChild?: boolean }) {
  return <Menu.Trigger {...props} {...asRender(asChild, children)} />;
}

function DropdownMenuContent({ className, children, align = 'end', sideOffset = 6, ...props }: React.ComponentPropsWithoutRef<typeof Menu.Popup> & { align?: 'start' | 'center' | 'end'; sideOffset?: number }) {
  return (
    <Menu.Portal>
      <Menu.Positioner align={align} sideOffset={sideOffset} className="z-50">
        <Menu.Popup className={cn('min-w-44 origin-[var(--transform-origin)] rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-pop outline-none transition-all duration-150 data-[ending-style]:scale-95 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0', className)} {...props}>
          {children}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  );
}

function DropdownMenuItem({ className, ...props }: React.ComponentPropsWithoutRef<typeof Menu.Item>) {
  return <Menu.Item className={cn('relative flex cursor-default select-none items-center gap-2 rounded-lg px-3 py-2 text-sm outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-muted', className)} {...props} />;
}

function DropdownMenuCheckboxItem({ className, children, ...props }: React.ComponentPropsWithoutRef<typeof Menu.CheckboxItem>) {
  return (
    <Menu.CheckboxItem className={cn('relative flex cursor-default select-none items-center gap-2 rounded-lg py-2 pl-8 pr-3 text-sm outline-none data-[highlighted]:bg-muted', className)} {...props}>
      <Menu.CheckboxItemIndicator className="absolute left-2.5"><Check className="size-4" /></Menu.CheckboxItemIndicator>
      {children}
    </Menu.CheckboxItem>
  );
}

const DropdownMenuLabel = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn('px-3 py-1.5 text-xs font-medium text-muted-foreground', className)} {...props} />;
const DropdownMenuSeparator = ({ className }: { className?: string }) => <Menu.Separator className={cn('-mx-1 my-1 h-px bg-border', className)} />;

export { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuCheckboxItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuGroup };
