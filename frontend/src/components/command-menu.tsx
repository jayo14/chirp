'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { Icon } from '@/components/ui/icon';
import { ALL_NAV_ITEMS } from '@/components/nav-config';
import { backend } from '@/lib/api';
import { cn } from '@/lib/utils';

interface Result { key: string; label: string; detail?: string; icon: string; href: string }

export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [query, setQuery] = React.useState('');
  const [records, setRecords] = React.useState<Result[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [index, setIndex] = React.useState(0);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); onOpenChange(!open); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  React.useEffect(() => { if (!open) { setQuery(''); setRecords([]); setIndex(0); } }, [open]);

  React.useEffect(() => {
    const term = query.trim();
    if (term.length < 2) { setRecords([]); return; }
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const response = await backend.globalSearch(term);
        if (active) setRecords((response.items || []).slice(0, 8).map((r: any) => ({
          key: `${r.type}-${r.id}`, label: r.label, detail: `${r.detail ?? ''} · ${String(r.type).replaceAll('_', ' ')}`, icon: 'search', href: `${r.href}?search=${encodeURIComponent(term)}`,
        })));
      } catch { if (active) setRecords([]); } finally { if (active) setLoading(false); }
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query]);

  const pages: Result[] = ALL_NAV_ITEMS
    .filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase()))
    .map((item) => ({ key: item.href, label: item.name, icon: item.icon, href: item.href }));
  const all = [...pages, ...records];

  const go = (result: Result | undefined) => { if (!result) return; onOpenChange(false); router.push(result.href); };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') { event.preventDefault(); setIndex((i) => Math.min(i + 1, all.length - 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
    else if (event.key === 'Enter') { event.preventDefault(); go(all[index]); }
  };

  const row = (result: Result, i: number) => (
    <button key={result.key} type="button" onClick={() => go(result)} onMouseMove={() => setIndex(i)} role="option" aria-selected={i === index}
      className={cn('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm outline-none', i === index && 'bg-muted')}>
      <Icon name={result.icon} className="size-4 text-muted-foreground" />
      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{result.label}</span>{result.detail && <span className="block truncate text-xs capitalize text-muted-foreground">{result.detail}</span>}</span>
    </button>
  );

  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-[60] bg-black/40 backdrop-blur-[2px] transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <BaseDialog.Popup aria-label="Command menu" onKeyDown={onKeyDown}
          className="fixed left-1/2 top-[14vh] z-[60] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-popover shadow-pop outline-none transition-all duration-150 data-[ending-style]:scale-95 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0">
          <BaseDialog.Title className="sr-only">Search the dashboard</BaseDialog.Title>
          <div className="flex items-center gap-3 border-b border-border px-4">
            <Icon name="search" className="size-4 text-muted-foreground" />
            <input autoFocus value={query} onChange={(e) => { setQuery(e.target.value); setIndex(0); }} placeholder="Jump to a page or search records…" aria-label="Search"
              className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground/70" />
            <kbd className="rounded-md border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">Esc</kbd>
          </div>
          <div role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
            {pages.length > 0 && <p className="px-3 pb-1 pt-2 text-xs font-medium text-muted-foreground">Pages</p>}
            {pages.map((r, i) => row(r, i))}
            {query.trim().length >= 2 && <p className="px-3 pb-1 pt-3 text-xs font-medium text-muted-foreground">Records</p>}
            {records.map((r, i) => row(r, pages.length + i))}
            {query.trim().length >= 2 && !loading && records.length === 0 && <p className="px-3 py-3 text-sm text-muted-foreground">No matching records found.</p>}
            {loading && <p className="px-3 py-3 text-sm text-muted-foreground">Searching…</p>}
          </div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
