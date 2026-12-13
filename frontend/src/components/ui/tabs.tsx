'use client';

import * as React from 'react';
import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import { cn } from '@/lib/utils';

const Tabs = BaseTabs.Root;

function TabsList({ className, ...props }: React.ComponentPropsWithoutRef<typeof BaseTabs.List>) {
  return <BaseTabs.List className={cn('inline-flex h-10 items-center gap-1 rounded-xl bg-muted p-1 text-muted-foreground', className)} {...props} />;
}

function TabsTrigger({ className, ...props }: React.ComponentPropsWithoutRef<typeof BaseTabs.Tab>) {
  return (
    <BaseTabs.Tab
      className={cn('inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium outline-none transition-all focus-visible:ring-4 focus-visible:ring-ring/25 disabled:opacity-50 data-[active]:bg-background data-[active]:text-foreground data-[active]:shadow-card', className)}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: React.ComponentPropsWithoutRef<typeof BaseTabs.Panel>) {
  return <BaseTabs.Panel className={cn('mt-4 outline-none', className)} {...props} />;
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
