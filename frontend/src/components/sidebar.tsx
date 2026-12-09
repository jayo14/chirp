'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import { useSidebarStore } from '@/lib/store';

const sections = [
  { label: '', items: [
    { name: 'Overview', href: '/dashboard', icon: 'home' },
  ] },
  { label: 'PEOPLE', items: [
    { name: 'Users & Classes', href: '/dashboard/users', icon: 'group' },
    { name: 'Assignments', href: '/dashboard/assignments', icon: 'description' },
    { name: 'WhatsApp', href: '/dashboard/whatsapp', icon: 'chat' },
  ] },
  { label: 'ENGINE', items: [
    { name: 'AI Operations', href: '/dashboard/ai-operations', icon: 'smart_toy' },
    { name: 'Queues & Jobs', href: '/dashboard/queues', icon: 'schedule' },
  ] },
  { label: 'PRODUCTS', items: [
    { name: 'ChirpAgent', href: '/dashboard/chirpagent', icon: 'robot' },
    { name: 'ChirpPartner', href: '/dashboard/chirppartner', icon: 'handshake' },
    { name: 'Billing & Payments', href: '/dashboard/billing-payments', icon: 'credit_card' },
  ] },
  { label: 'SYSTEM', items: [
    { name: 'System Settings', href: '/dashboard/settings', icon: 'settings' },
    { name: 'Audit Logs', href: '/dashboard/audit', icon: 'verified' },
  ] },
];

export function Sidebar({
  collapsed,
  onCollapsedChange,
}: {
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const mobileOpen = useSidebarStore((state) => state.isMobileOpen);
  const setMobileOpen = useSidebarStore((state) => state.setMobileOpen);

  const signOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/login');
    }
  };

  const active = (href: string) => href === '/dashboard'
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`) || (
      href === '/dashboard/ai-operations' && pathname === '/dashboard/ai'
    ) || (
      href === '/dashboard/billing-payments' && pathname === '/dashboard/billing'
    );

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-black/40 min-[800px]:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside className={cn(
        'fixed inset-y-0 left-0 z-50 flex w-[244px] flex-col border-r border-line bg-background transition-[width,transform] duration-200 motion-reduce:transition-none min-[800px]:translate-x-0',
        collapsed ? 'min-[800px]:w-[72px]' : 'min-[800px]:w-[244px]',
        mobileOpen ? 'translate-x-0' : '-translate-x-full',
      )}>
        <div className={cn('flex h-[60px] shrink-0 items-center border-b border-line px-4', collapsed && 'min-[800px]:justify-center min-[800px]:px-2')}>
          <Link href="/dashboard" className="flex min-w-0 items-center gap-3" onClick={() => setMobileOpen(false)}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-chirp-forest text-white" aria-hidden="true">
              <Icon name="chat" className="h-[18px] w-[18px]" />
            </span>
            <span className={cn('font-heading text-lg font-extrabold tracking-tight', collapsed && 'min-[800px]:hidden')}>Chirp</span>
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ml-auto hidden h-9 w-9 shrink-0 text-muted-foreground min-[800px]:inline-flex"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-pressed={collapsed}
            onClick={() => onCollapsedChange(!collapsed)}
          >
            <Icon name={collapsed ? 'keyboard_double_arrow_right' : 'keyboard_double_arrow_left'} className="h-5 w-5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ml-auto h-10 w-10 min-[800px]:hidden"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <Icon name="close" className="h-5 w-5" />
          </Button>
        </div>

        <nav aria-label="Main navigation" className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-0">
          {sections.map((section) => (
            <div key={section.label}>
              {section.label && <p className={cn('mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground', collapsed && 'min-[800px]:sr-only')}>
                {section.label}
              </p>}
              <div className="space-y-1">
                {section.items.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.name : undefined}
                    aria-current={active(item.href) ? 'page' : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      'flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      collapsed && 'min-[800px]:justify-center min-[800px]:px-0',
                      active(item.href)
                        ? 'bg-chirp-soft text-chirp-forest'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <Icon name={item.icon} className="h-5 w-5 shrink-0" />
                    <span className={cn('truncate', collapsed && 'min-[800px]:hidden')}>{item.name}</span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className={cn('flex shrink-0 items-center gap-2 border-t border-line p-3', collapsed && 'min-[800px]:justify-center')}>
          <Button
            type="button"
            variant="ghost"
            className={cn('min-h-11 flex-1 justify-start gap-3 px-3 text-muted-foreground', collapsed && 'min-[800px]:flex-none min-[800px]:px-0')}
            title={collapsed ? 'Sign out' : undefined}
            onClick={signOut}
          >
            <Icon name="logout" className="h-5 w-5 shrink-0" />
            <span className={cn(collapsed && 'min-[800px]:hidden')}>Sign out</span>
          </Button>
        </div>
      </aside>
    </>
  );
}
