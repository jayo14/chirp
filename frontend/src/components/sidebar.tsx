'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';

const COLLAPSED_KEY = 'chirp-sidebar-collapsed';

const navItems = [
  { name: 'Overview', href: '/dashboard', icon: 'home' },
  { name: 'Assignments', href: '/dashboard/assignments', icon: 'description' },
  { name: 'Users & Classes', href: '/dashboard/users', icon: 'group' },
  { name: 'WhatsApp', href: '/dashboard/whatsapp', icon: 'smart_toy' },
  { name: 'AI Operations', href: '/dashboard/ai', icon: 'smart_toy' },
  { name: 'ChirpAgent', href: '/dashboard/chirpagent', icon: 'robot' },
  { name: 'Queues & Jobs', href: '/dashboard/queues', icon: 'schedule' },
  { name: 'ChirpPartner', href: '/dashboard/chirppartner', icon: 'handshake' },
  { name: 'Billing', href: '/dashboard/billing', icon: 'credit_card' },
  { name: 'Settings', href: '/dashboard/settings', icon: 'settings' },
  { name: 'Audit Logs', href: '/dashboard/audit', icon: 'verified' },
];

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(COLLAPSED_KEY) === 'true';
  });
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(COLLAPSED_KEY, String(collapsed));
    }
  }, [collapsed]);

  const toggleCollapse = () => setCollapsed((prev) => !prev);

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      {/* Mobile dimmed overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Desktop sidebar */}
      <aside
        className={cn(
          'fixed left-0 top-0 bottom-0 border-r border-border bg-background z-50 flex flex-col transition-all duration-300 ease-in-out',
          collapsed ? 'w-16' : 'w-64'
        )}
      >
        <div className="flex flex-col h-full">
          <div className="p-4 border-b border-border">
            <button
              onClick={toggleCollapse}
              aria-label="Collapse sidebar"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <Icon
                name={collapsed ? 'arrow_right' : 'arrow_left'}
                className="h-5 w-5"
              />
              <span className="sr-only">
                {collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              </span>
            </button>
            {!collapsed && (
              <Link href="/dashboard" className="mt-4 flex items-center gap-2">
                <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-chirp-forest">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-white">
                    <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
                  </svg>
                </div>
                <span className="font-semibold text-lg tracking-tight">Chirp</span>
              </Link>
            )}
          </div>

          <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto">
            {navItems.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors group',
                    active
                      ? 'bg-chirp-soft text-chirp-forest'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  <span className="flex h-5 w-5 items-center justify-center shrink-0">
                    <Icon name={item.icon} className="h-5 w-5" />
                  </span>
                  {!collapsed && item.name}
                </Link>
              );
            })}
          </nav>

          <div className="p-3 border-t border-border">
            <button
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors group"
            >
              <span className="flex h-5 w-5 items-center justify-center shrink-0">
                <Icon name="logout" className="h-5 w-5" />
              </span>
              {!collapsed && <span>Sign out</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile drawer */}
      <div
        className={cn(
          'fixed left-0 top-0 bottom-0 border-r border-border bg-background z-50 transform transition-transform duration-300 ease-in-out w-64',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex h-full flex-col">
          <div className="p-4 border-b border-border flex items-center justify-between">
            <Link href="/dashboard" className="flex items-center gap-2">
              <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-chirp-forest">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-white">
                  <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
                </svg>
              </div>
              <span className="font-semibold text-lg tracking-tight">Chirp</span>
            </Link>
            <button
              onClick={() => setMobileOpen(false)}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              aria-label="Close menu"
            >
              <Icon name="close" className="h-5 w-5" />
            </button>
          </div>

          <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
            {navItems.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    active
                      ? 'bg-chirp-soft text-chirp-forest'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  <Icon name={item.icon} className="w-5 h-5" />
                  {item.name}
                </Link>
              );
            })}
          </nav>

          <div className="p-4 border-t border-border">
            <button
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <Icon name="logout" className="w-5 h-5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
