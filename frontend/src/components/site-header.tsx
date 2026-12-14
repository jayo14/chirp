'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useTheme } from 'next-themes';
import { Bell, Moon, Search, Sun } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { CommandMenu } from '@/components/command-menu';
import { currentSection } from '@/components/nav-config';
import { backend } from '@/lib/api';

export function SiteHeader() {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const [commandOpen, setCommandOpen] = React.useState(false);

  // The environment name never changes while the app runs.
  const envQuery = useQuery({ queryKey: ['environment'], queryFn: () => backend.environment(), staleTime: Infinity });
  const environment: string | null = envQuery.data?.environment || null;
  // The presence call doubles as the "who is online" count; it runs every minute while this tab is visible.
  const presenceQuery = useQuery({
    queryKey: ['presence'],
    queryFn: async () => Number((await backend.heartbeatPresence()).active_sessions),
    staleTime: 0,
    refetchInterval: 60_000,
    retry: false,
  });
  const activeSessions: number | null = presenceQuery.isError ? null : presenceQuery.data ?? null;

  const { section, item } = currentSection(pathname);
  const title = item?.name ?? 'Overview';

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 rounded-t-xl border-b bg-background/80 px-4 backdrop-blur-md">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 h-4" />
      <Breadcrumb className="hidden sm:block">
        <BreadcrumbList>
          <BreadcrumbItem><BreadcrumbLink asChild><Link href="/dashboard">Dashboard</Link></BreadcrumbLink></BreadcrumbItem>
          {section && <><BreadcrumbSeparator /><BreadcrumbItem><span className="text-muted-foreground">{section}</span></BreadcrumbItem></>}
          {item && item.href !== '/dashboard' && <><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>{title}</BreadcrumbPage></BreadcrumbItem></>}
        </BreadcrumbList>
      </Breadcrumb>
      <span className="font-heading text-sm font-extrabold sm:hidden">{title}</span>

      <div className="ml-auto flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setCommandOpen(true)} aria-label="Search dashboard" className="w-9 justify-center px-0 text-muted-foreground sm:w-60 sm:justify-start sm:px-3">
          <Search />
          <span className="hidden flex-1 text-left font-normal sm:inline">Search…</span>
          <kbd className="pointer-events-none hidden rounded border bg-muted px-1.5 font-mono text-[10px] font-medium sm:inline">⌘K</kbd>
        </Button>
        {activeSessions !== null && (
          <Badge variant="outline" className="hidden gap-1.5 whitespace-nowrap font-medium text-muted-foreground lg:inline-flex">
            <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-chirp-fresh motion-reduce:animate-none" />Live · {activeSessions} online
          </Badge>
        )}
        {environment && <Badge variant="outline" className="hidden font-medium capitalize text-muted-foreground md:inline-flex">{environment}</Badge>}
        <Button asChild variant="ghost" size="icon" aria-label="Open notification queue"><Link href="/dashboard/queues"><Bell /></Link></Button>
        <Button type="button" variant="ghost" size="icon" aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
          {resolvedTheme === 'dark' ? <Sun /> : <Moon />}
        </Button>
      </div>
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
    </header>
  );
}
