'use client';

import * as React from 'react';
import { ThemeProvider } from 'next-themes';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Sidebar } from '@/components/sidebar';
import { TopNav } from '@/components/top-nav';
import { useSidebarStore } from '@/lib/store';

function Frame({ children, userKey, userName, userRole }: { children: React.ReactNode; userKey: string; userName: string; userRole: string }) {
  const isCollapsed = useSidebarStore((state) => state.isCollapsed);
  const setCollapsed = useSidebarStore((state) => state.setCollapsed);

  React.useEffect(() => {
    setCollapsed(window.localStorage.getItem(`chirp-sidebar-collapsed:${userKey}`) === 'true');
    // The dark class belongs to the dashboard only; the public site is light.
    return () => document.documentElement.classList.remove('dark');
  }, [setCollapsed, userKey]);

  const updateCollapsed = (collapsed: boolean) => {
    window.localStorage.setItem(`chirp-sidebar-collapsed:${userKey}`, String(collapsed));
    setCollapsed(collapsed);
  };

  return (
    <div className="min-h-screen bg-canvas text-foreground">
      <Sidebar collapsed={isCollapsed} onCollapsedChange={updateCollapsed} userName={userName} userRole={userRole} />
      <div className={`flex min-h-screen flex-col transition-[margin] duration-200 motion-reduce:transition-none ${isCollapsed ? 'min-[800px]:ml-[68px]' : 'min-[800px]:ml-[248px]'}`}>
        <TopNav />
        <main className="min-w-0 flex-1 px-4 pb-16 pt-8 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1320px] space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
}

export function DashboardShell(props: { children: React.ReactNode; userKey: string; userName: string; userRole: string }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange storageKey="chirp-theme">
      <TooltipProvider><Frame {...props} /></TooltipProvider>
    </ThemeProvider>
  );
}
