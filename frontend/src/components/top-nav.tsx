'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { useSidebarStore } from '@/lib/store';
import { backend } from '@/lib/api';

export function TopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const toggleMobile = useSidebarStore((state) => state.toggleMobile);
  const [search, setSearch] = React.useState('');
  const [results, setResults] = React.useState<any[]>([]);
  const [environment, setEnvironment] = React.useState<string | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [activeSessions, setActiveSessions] = React.useState<number | null>(null);

  React.useEffect(() => setSearch(''), [pathname]);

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
      try {
        const result = await backend.heartbeatPresence();
        if (active) setActiveSessions(Number(result.active_sessions));
      } catch {
        if (active) setActiveSessions(null);
      }
    };
    const start = () => {
      if (timer !== undefined) window.clearInterval(timer);
      void heartbeat();
      timer = window.setInterval(() => void heartbeat(), 30_000);
    };
    start();
    document.addEventListener('visibilitychange', start);
    return () => {
      active = false;
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', start);
    };
  }, []);

  React.useEffect(() => {
    const query = search.trim();
    if (query.length < 2) { setResults([]); return; }
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try { const response = await backend.globalSearch(query); if (active) setResults(response.items || []); }
      catch { if (active) setResults([]); }
      finally { if (active) setSearching(false); }
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [search]);

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = search.trim();
    if (query.length > 1 && results[0]?.href) router.push(`${results[0].href}?search=${encodeURIComponent(query)}`);
  };

  return (
    <header className="sticky top-0 z-30 flex h-[60px] shrink-0 items-center justify-between gap-3 border-b border-line bg-background/95 px-4 backdrop-blur sm:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11 min-[800px]:hidden" aria-label="Open navigation" onClick={toggleMobile}>
          <Icon name="menu" className="h-5 w-5" />
        </Button>
        <form onSubmit={submitSearch} role="search" className="relative w-full max-w-md">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search all dashboard data"
            placeholder="Search dashboard"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-11 pl-9"
          />
          {search.trim().length >= 2 && <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-line bg-background shadow-lg" role="listbox" aria-label="Search results">
            {searching ? <p className="p-3 text-sm text-muted-foreground">Searching all records…</p> : results.length ? results.map((result) => <button key={`${result.type}-${result.id}`} type="button" role="option" className="flex w-full items-center justify-between gap-3 border-b border-line px-3 py-3 text-left last:border-0 hover:bg-muted" onClick={() => router.push(`${result.href}?search=${encodeURIComponent(search.trim())}`)}><span className="min-w-0"><span className="block truncate text-sm font-medium">{result.label}</span><span className="block truncate text-xs capitalize text-muted-foreground">{result.detail} · {result.type.replaceAll('_', ' ')}</span></span><span className="shrink-0 text-xs capitalize text-muted-foreground">{result.status}</span></button>) : <p className="p-3 text-sm text-muted-foreground">No matching records found.</p>}
          </div>}
        </form>
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {activeSessions !== null && <span className="hidden items-center gap-2 rounded-full border border-line px-3 py-1 text-xs text-muted-foreground lg:inline-flex"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--status-online)]" />{activeSessions} dashboard {activeSessions === 1 ? 'session' : 'sessions'}</span>}
        {environment && <span className="hidden rounded-full border border-line px-3 py-1 text-xs capitalize text-muted-foreground sm:inline-flex">{environment}</span>}
        <Button asChild type="button" variant="ghost" size="icon" className="h-11 w-11" aria-label="Open notification queue">
          <Link href="/dashboard/queues"><Icon name="notifications" className="h-5 w-5" /></Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-11 w-11"
          aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        >
          <Icon name={resolvedTheme === 'dark' ? 'light_mode' : 'dark_mode'} className="h-5 w-5" />
        </Button>
      </div>
    </header>
  );
}

export function DashboardLayoutHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-heading text-2xl font-extrabold tracking-tight sm:text-[26px]">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
