'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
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

const initials = (name: string) => name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'A';

export function Sidebar({
  collapsed,
  onCollapsedChange,
  userName,
  userRole,
}: {
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  userName: string;
  userRole: string;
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
        'fixed inset-y-0 left-0 z-50 flex w-[244px] flex-col gap-0.5 overflow-hidden border-r border-line bg-white px-3 py-3.5 transition-[width,transform] duration-200 motion-reduce:transition-none min-[800px]:translate-x-0',
        collapsed ? 'min-[800px]:w-[72px]' : 'min-[800px]:w-[244px]',
        mobileOpen ? 'translate-x-0' : '-translate-x-full',
      )}>
        <div className={cn('flex items-center gap-2.5 px-1.5 pb-3 pt-0.5', collapsed && 'min-[800px]:hidden')}>
          <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5" onClick={() => setMobileOpen(false)} aria-label="Chirp dashboard">
            <svg width="28" height="28" viewBox="0 0 100 100" className="shrink-0 text-chirp-forest" aria-hidden="true">
              <path d="M46 8C24 8 8 25 8 45c0 11 5 20 12 27l-6 18 22-9c4 1 7 1 10 1 22 0 38-17 38-37S68 8 46 8z" fill="currentColor" />
              <path d="M62 36a17 17 0 1 0 0 28" fill="none" stroke="#fff" strokeWidth="13" strokeLinecap="round" />
            </svg>
            <span className="font-heading text-xl font-extrabold tracking-[-.02em]">Chirp</span>
          </Link>
          <button type="button" className="ml-auto hidden rounded-md p-1.5 text-muted-foreground hover:bg-[#EEF1E9] min-[800px]:inline-flex" aria-label="Collapse sidebar" aria-pressed={collapsed} onClick={() => onCollapsedChange(true)}>
            <Icon name="left_panel_close" size={18} className="h-[18px] w-[18px]" />
          </button>
          <button type="button" className="ml-auto inline-flex rounded-md p-1.5 text-muted-foreground hover:bg-[#EEF1E9] min-[800px]:hidden" aria-label="Close navigation" onClick={() => setMobileOpen(false)}>
            <Icon name="close" size={18} className="h-[18px] w-[18px]" />
          </button>
        </div>
        {collapsed && (
          <button type="button" className="mx-auto mb-2 hidden rounded-md p-1.5 text-muted-foreground hover:bg-[#EEF1E9] min-[800px]:inline-flex" aria-label="Expand sidebar" aria-pressed={collapsed} onClick={() => onCollapsedChange(false)}>
            <Icon name="left_panel_open" size={18} className="h-[18px] w-[18px]" />
          </button>
        )}

        <nav aria-label="Main navigation" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
          {sections.map((section) => (
            <React.Fragment key={section.label || 'top'}>
              {section.label && <p className={cn('mx-2.5 mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-[.06em] text-[#7A8A80]', collapsed && 'min-[800px]:hidden')}>{section.label}</p>}
              {section.items.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.name : undefined}
                  aria-current={active(item.href) ? 'page' : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    'flex items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-[9px] text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    collapsed && 'min-[800px]:justify-center',
                    active(item.href) ? 'bg-chirp-soft font-semibold text-chirp-forest' : 'font-medium text-[#4B5F52] hover:bg-[#F3F5EE]',
                  )}
                >
                  <Icon name={item.icon} size={18} className="h-[18px] w-[18px] shrink-0" />
                  <span className={cn(collapsed && 'min-[800px]:hidden')}>{item.name}</span>
                </Link>
              ))}
            </React.Fragment>
          ))}
        </nav>

        <div className="mt-auto grid gap-1 border-t border-line pt-3">
          <div className={cn('flex items-center gap-2.5 p-1.5', collapsed && 'min-[800px]:justify-center')}>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-chirp-forest font-heading text-[13px] font-extrabold text-white" aria-hidden="true">{initials(userName)}</span>
            <div className={cn('min-w-0', collapsed && 'min-[800px]:hidden')}>
              <b className="block truncate text-sm font-semibold">{userName}</b>
              <div className="text-xs capitalize text-[#7A8A80]">{userRole.replace('_', ' ')}</div>
            </div>
          </div>
          <button type="button" onClick={signOut} title={collapsed ? 'Sign out' : undefined} className={cn('flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-[9px] text-left text-sm font-medium text-[#4B5F52] hover:bg-[#F3F5EE]', collapsed && 'min-[800px]:justify-center')}>
            <Icon name="logout" size={18} className="h-[18px] w-[18px] shrink-0" />
            <span className={cn(collapsed && 'min-[800px]:hidden')}>Sign out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
