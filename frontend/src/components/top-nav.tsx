'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { CommandMenu } from '@/components/command-menu';
import { currentSection } from '@/components/nav-config';
import { useSidebarStore } from '@/lib/store';
import { backend } from '@/lib/api';

export function TopNav() {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const toggleMobile = useSidebarStore((state) => state.toggleMobile);
  const [commandOpen, setCommandOpen] = React.useState(false);
  const [environment, setEnvironment] = React.useState<string | null>(null);
  const [activeSessions, setActiveSessions] = React.useState<number | null>(null);

  React.useEffect(() => {
    let active = true;
    backend.environment().then((data) => { if (active) setEnvironment(data.environment || null); }).catch(() => setEnvironment(null));
    return () => { active = false; };
  }, []);

  React.useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const heartbeat = async () => {
      if (document.visibilityState !== 'visible') return;
      try { const result = await backend.heartbeatPresence(); if (active) setActiveSessions(Number(result.active_sessions)); }
      catch { if (active) setActiveSessions(null); }
    };
    const start = () => {
      if (timer !== undefined) window.clearInterval(timer);
      void heartbeat();
      timer = window.setInterval(() => void heartbeat(), 60_000);
    };
    start();
    document.addEventListener('visibilitychange', start);
    return () => { active = false; if (timer !== undefined) window.clearInterval(timer); document.removeEventListener('visibilitychange', start); };
  }, []);

  const { section, item } = currentSection(pathname);
  const crumbs = [{ label: 'Dashboard', href: '/dashboard' }, ...(section ? [{ label: section }] : []), ...(item && item.href !== '/dashboard' ? [{ label: item.name }] : [])];

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <Button type="button" variant="ghost" size="icon" className="min-[800px]:hidden" aria-label="Open navigation" onClick={toggleMobile}><Icon name="menu" className="size-5" /></Button>
      <Breadcrumb items={crumbs.length > 1 ? crumbs : [{ label: 'Overview' }]} className="hidden sm:flex" />
      <div className="ml-auto flex items-center gap-2">
        <button type="button" onClick={() => setCommandOpen(true)} aria-label="Search dashboard"
          className="flex h-9 w-9 items-center gap-2 rounded-xl border border-input bg-background px-0 text-sm text-muted-foreground shadow-card outline-none transition-colors hover:bg-muted focus-visible:ring-4 focus-visible:ring-ring/25 sm:w-64 sm:px-3">
          <Icon name="search" className="mx-auto size-4 sm:mx-0" />
          <span className="hidden flex-1 text-left sm:inline">Search…</span>
          <kbd className="hidden rounded-md border border-border px-1.5 py-0.5 text-[11px] sm:inline">⌘K</kbd>
        </button>
        {activeSessions !== null && (
          <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground lg:inline-flex">
            <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-chirp-fresh motion-reduce:animate-none" />Live · {activeSessions} online
          </span>
        )}
        {environment && <span className="hidden rounded-full border border-border px-2.5 py-1 text-xs font-medium capitalize text-muted-foreground md:inline-flex">{environment}</span>}
        <Button asChild variant="ghost" size="icon" aria-label="Open notification queue"><Link href="/dashboard/queues"><Icon name="notifications" className="size-[18px]" /></Link></Button>
        <Button type="button" variant="ghost" size="icon" aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
          <Icon name={resolvedTheme === 'dark' ? 'light_mode' : 'dark_mode'} className="size-[18px]" />
        </Button>
      </div>
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
    </header>
  );
}

export function DashboardLayoutHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-heading text-[26px] font-extrabold leading-tight tracking-tight sm:text-[30px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
