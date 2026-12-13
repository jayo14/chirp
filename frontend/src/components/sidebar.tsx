'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Icon } from '@/components/ui/icon';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useSidebarStore } from '@/lib/store';
import { NAV_SECTIONS, isActive } from '@/components/nav-config';

const initials = (name: string) => name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'A';

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={cn('size-7 shrink-0 text-chirp-forest', className)} aria-hidden="true">
      <path d="M46 8C24 8 8 25 8 45c0 11 5 20 12 27l-6 18 22-9c4 1 7 1 10 1 22 0 38-17 38-37S68 8 46 8z" fill="currentColor" />
      <path d="M62 36a17 17 0 1 0 0 28" fill="none" stroke="hsl(var(--background))" strokeWidth="13" strokeLinecap="round" />
    </svg>
  );
}

export function Sidebar({ collapsed, onCollapsedChange, userName, userRole }: {
  collapsed: boolean; onCollapsedChange: (collapsed: boolean) => void; userName: string; userRole: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const mobileOpen = useSidebarStore((state) => state.isMobileOpen);
  const setMobileOpen = useSidebarStore((state) => state.setMobileOpen);

  const signOut = async () => {
    try { await fetch('/api/auth/logout', { method: 'POST' }); } finally { router.replace('/login'); }
  };

  return (
    <>
      {mobileOpen && <button type="button" aria-label="Close navigation" className="fixed inset-0 z-40 bg-black/40 min-[800px]:hidden" onClick={() => setMobileOpen(false)} />}
      <aside className={cn(
        'fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col border-r border-border bg-background transition-[width,transform] duration-200 motion-reduce:transition-none min-[800px]:translate-x-0',
        collapsed ? 'min-[800px]:w-[68px]' : 'min-[800px]:w-[248px]',
        mobileOpen ? 'translate-x-0' : '-translate-x-full',
      )}>
        <div className={cn('flex h-14 shrink-0 items-center gap-2 px-4', collapsed && 'min-[800px]:justify-center min-[800px]:px-0')}>
          <Link href="/dashboard" onClick={() => setMobileOpen(false)} aria-label="Chirp dashboard" className="flex items-center gap-2.5">
            <Logo />
            <span className={cn('font-heading text-[19px] font-extrabold tracking-tight', collapsed && 'min-[800px]:hidden')}>Chirp</span>
          </Link>
          <button type="button" onClick={() => onCollapsedChange(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-pressed={collapsed}
            className={cn('ml-auto hidden rounded-lg p-1.5 text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/25 min-[800px]:inline-flex', collapsed && 'min-[800px]:hidden')}>
            <Icon name="left_panel_close" className="size-[18px]" />
          </button>
          <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="ml-auto rounded-lg p-1.5 text-muted-foreground hover:bg-muted min-[800px]:hidden"><Icon name="close" className="size-[18px]" /></button>
        </div>
        {collapsed && (
          <button type="button" onClick={() => onCollapsedChange(false)} aria-label="Expand sidebar" className="mx-auto mb-1 hidden rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground min-[800px]:inline-flex"><Icon name="left_panel_open" className="size-[18px]" /></button>
        )}

        <nav aria-label="Main navigation" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-3 pt-1">
          {NAV_SECTIONS.map((section) => (
            <React.Fragment key={section.label || 'top'}>
              {section.label && <p className={cn('mb-1 mt-5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80', collapsed && 'min-[800px]:hidden')}>{section.label}</p>}
              {section.items.map((item) => {
                const active = isActive(pathname, item);
                const link = (
                  <Link href={item.href} aria-current={active ? 'page' : undefined} onClick={() => setMobileOpen(false)}
                    className={cn(
                      'group relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] font-medium outline-none transition-colors focus-visible:ring-4 focus-visible:ring-ring/25',
                      collapsed && 'min-[800px]:justify-center',
                      active ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}>
                    <Icon name={item.icon} className="size-[18px]" />
                    <span className={cn('truncate', collapsed && 'min-[800px]:hidden')}>{item.name}</span>
                  </Link>
                );
                return collapsed ? (
                  <Tooltip key={item.href}><TooltipTrigger render={link} /><TooltipContent side="right">{item.name}</TooltipContent></Tooltip>
                ) : <React.Fragment key={item.href}>{link}</React.Fragment>;
              })}
            </React.Fragment>
          ))}
        </nav>

        <div className="border-t border-border p-3">
          <DropdownMenu>
            <DropdownMenuTrigger className={cn('flex w-full items-center gap-2.5 rounded-xl p-2 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-4 focus-visible:ring-ring/25', collapsed && 'min-[800px]:justify-center')} aria-label="Account menu">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary font-heading text-xs font-extrabold text-primary-foreground">{initials(userName)}</span>
              <span className={cn('min-w-0 flex-1', collapsed && 'min-[800px]:hidden')}>
                <span className="block truncate text-sm font-semibold leading-tight">{userName}</span>
                <span className="block text-xs capitalize text-muted-foreground">{userRole.replace('_', ' ')}</span>
              </span>
              <Icon name="expand_more" className={cn('size-4 text-muted-foreground', collapsed && 'min-[800px]:hidden')} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuItem onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
                <Icon name={resolvedTheme === 'dark' ? 'light_mode' : 'dark_mode'} className="size-4" />{resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode'}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={signOut}><Icon name="logout" className="size-4" />Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </>
  );
}
