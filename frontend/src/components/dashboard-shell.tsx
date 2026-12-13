'use client';

import * as React from 'react';
import { Sidebar } from '@/components/sidebar';
import { TopNav } from '@/components/top-nav';
import { useSidebarStore } from '@/lib/store';

export function DashboardShell({ children, userKey, userName, userRole }: { children: React.ReactNode; userKey: string; userName: string; userRole: string }) {
  const isCollapsed = useSidebarStore((state) => state.isCollapsed);
  const setCollapsed = useSidebarStore((state) => state.setCollapsed);

  React.useEffect(() => {
    setCollapsed(window.localStorage.getItem(`chirp-sidebar-collapsed:${userKey}`) === 'true');
  }, [setCollapsed, userKey]);

  const updateCollapsed = (collapsed: boolean) => {
    window.localStorage.setItem(`chirp-sidebar-collapsed:${userKey}`, String(collapsed));
    setCollapsed(collapsed);
  };

  return (
    <div className="min-h-screen bg-canvas text-foreground min-[800px]:h-screen min-[800px]:overflow-hidden">
      <Sidebar collapsed={isCollapsed} onCollapsedChange={updateCollapsed} userName={userName} userRole={userRole} />
      <div className={`flex min-h-screen flex-col transition-[margin] duration-200 motion-reduce:transition-none min-[800px]:h-screen ${isCollapsed ? 'min-[800px]:ml-[72px]' : 'min-[800px]:ml-[244px]'}`}>
        <TopNav />
        <main className="min-w-0 flex-1 overflow-y-auto px-4 pb-12 pt-[26px] sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1440px] space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
