'use client';

import * as React from 'react';
import { ThemeProvider } from 'next-themes';
import { AppSidebar } from '@/components/app-sidebar';
import { SiteHeader } from '@/components/site-header';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';

function Frame({ children, userName, userRole, defaultOpen }: { children: React.ReactNode; userName: string; userRole: string; defaultOpen: boolean }) {
  React.useEffect(() => {
    // The dark class belongs to the dashboard only; the public site is light.
    return () => document.documentElement.classList.remove('dark');
  }, []);

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar userName={userName} userRole={userRole} />
      <SidebarInset className="min-w-0">
        <SiteHeader />
        <div className="flex-1 px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1320px] space-y-6">{children}</div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

export function DashboardShell(props: { children: React.ReactNode; userKey: string; userName: string; userRole: string; defaultOpen?: boolean }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange storageKey="chirp-theme">
      <Frame userName={props.userName} userRole={props.userRole} defaultOpen={props.defaultOpen ?? true}>{props.children}</Frame>
    </ThemeProvider>
  );
}
