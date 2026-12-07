'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/lib/store';
import { useToast } from '@/lib/hooks';

export function TopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, logout } = useAuthStore();
  const { toast } = useToast();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const handleSearch = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      const q = (e.target as HTMLInputElement).value;
      if (q) router.push(`/dashboard/assignments?search=${encodeURIComponent(q)}`);
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-md">
      <div className="flex items-center justify-between px-6 py-3">
        <div className="flex items-center gap-4">
          <button
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="-ml-1 flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
          >
            <Icon name="menu" className="h-5 w-5" />
            <span className="sr-only">Open sidebar</span>
          </button>
          <div className="relative w-72">
            <Icon name="search" className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="search"
              placeholder="Search anything..."
              className="pl-9 h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-chirp-forest"
              onKeyDown={handleSearch}
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            className="relative p-1 text-muted-foreground hover:text-foreground"
            aria-label="Notifications"
          >
            <Icon name="notifications" className="h-5 w-5" />
            <span
              className="absolute -top-1 -right-1 flex h-2 w-2 items-center justify-center rounded-full bg-destructive text-[10px] text-white"
              aria-hidden="true"
            >
              3
            </span>
          </button>

          <button className="relative p-1 text-muted-foreground hover:text-foreground" aria-label="Toggle theme">
            <Icon name="light_mode" className="h-4 w-4" />
            <Icon name="dark_mode" className="h-4 w-4" />
          </button>

          <div className="ml-2 flex h-9 w-9 items-center justify-center rounded-full bg-muted" aria-hidden="true">
            <Icon name="person" className="h-5 w-5 text-muted-foreground" />
            <span className="sr-only">User profile</span>
          </div>
        </div>
      </div>
    </header>
  );
}

export function DashboardLayoutHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-8">
      <h1 className="text-2xl font-semibold leading-none tracking-tight">{title}</h1>
      {description && <p className="text-muted-foreground">{description}</p>}
    </div>
  );
}
