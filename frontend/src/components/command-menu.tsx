'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Icon } from '@/components/ui/icon';
import { ALL_NAV_ITEMS } from '@/components/nav-config';
import { backend } from '@/lib/api';

interface Result { key: string; label: string; detail?: string; icon: string; href: string }

export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [query, setQuery] = React.useState('');
  const [term, setTerm] = React.useState(''); // debounced copy of the query

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); onOpenChange(!open); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  React.useEffect(() => { if (!open) { setQuery(''); setTerm(''); } }, [open]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setTerm(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const search = useQuery({
    queryKey: ['global-search', term],
    queryFn: () => backend.globalSearch(term),
    enabled: open && term.length >= 2,
    staleTime: 30_000,
  });
  const loading = search.isFetching;
  const records: Result[] = term.length < 2 ? [] : (search.data?.items || []).slice(0, 8).map((r: any) => ({
    key: `${r.type}-${r.id}`, label: r.label, detail: `${r.detail ?? ''} · ${String(r.type).replaceAll('_', ' ')}`, icon: 'search', href: `${r.href}?search=${encodeURIComponent(term)}`,
  }));

  const pages: Result[] = ALL_NAV_ITEMS
    .filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase()))
    .map((item) => ({ key: item.href, label: item.name, icon: item.icon, href: item.href }));
  const all = [...pages, ...records];

  const go = (result: Result | undefined) => { if (!result) return; onOpenChange(false); router.push(result.href); };

  const item = (result: Result) => (
    <CommandItem key={result.key} value={result.key} onSelect={() => go(result)} className="gap-3">
      <Icon name={result.icon} className="size-4 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{result.label}</span>
        {result.detail && <span className="block truncate text-xs capitalize text-muted-foreground">{result.detail}</span>}
      </span>
    </CommandItem>
  );

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} shouldFilter={false}>
      {/* Pages are filtered here and records come from the server, so cmdk's own filtering is switched off. */}
      <CommandInput value={query} onValueChange={setQuery} placeholder="Jump to a page or search records…" aria-label="Search" />
      <CommandList>
        {pages.length > 0 && <CommandGroup heading="Pages">{pages.map(item)}</CommandGroup>}
        {records.length > 0 && <CommandGroup heading="Records">{records.map(item)}</CommandGroup>}
        {query.trim().length >= 2 && !loading && records.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">No matching records found.</p>}
        {loading && <p className="px-4 py-3 text-sm text-muted-foreground">Searching…</p>}
        {pages.length === 0 && query.trim().length < 2 && <CommandEmpty>No pages match.</CommandEmpty>}
      </CommandList>
    </CommandDialog>
  );
}
