'use client';

import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { DataTable, MonoIdCell } from '@/components/data-table';

interface AuditLog {
  id: string;
  entity_id?: string | null;
  entity_type: string;
  action: string;
  actor?: string | null;
  details?: unknown;
  created_at: string;
}

const ACTION_BADGE: Record<string, string> = {
  detected: 'bg-blue-50 text-blue-700 border-blue-100',
  approved: 'bg-chirp-soft text-chirp-forest border-chirp-forest/20',
  rejected: 'bg-red-50 text-red-700 border-red-100',
  published: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  updated: 'bg-amber-50 text-amber-700 border-amber-100',
  cancelled: 'bg-slate-50 text-slate-700 border-slate-100',
};

export default function AuditLogsPage() {
  const [logs, setLogs] = React.useState<AuditLog[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [action, setAction] = React.useState('');
  const [actor, setActor] = React.useState('');
  const [dateFrom, setDateFrom] = React.useState('');
  const [dateTo, setDateTo] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const { toast } = useToast();

  const loadLogs = React.useCallback(async () => {
    const data = await backend.listAuditLogs({
      search: search || undefined,
      action: action || undefined,
      actor: actor || undefined,
      date_from: dateFrom ? `${dateFrom}T00:00:00Z` : undefined,
      date_to: dateTo ? `${dateTo}T23:59:59Z` : undefined,
      page,
      page_size: 25,
    });
    const items = Array.isArray(data) ? data : data.items ?? [];
    setLogs(items);
    setTotal(Array.isArray(data) ? data.length : data.total ?? 0);
    setLoadError(null);
  }, [page, search, action, actor, dateFrom, dateTo]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      await loadLogs();
    } catch (err) {
      setLoadError('Audit events could not be loaded. Refresh to retry.');
      toast({ title: 'Failed to load audit logs', type: 'error' });
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [loadLogs, toast]);

  React.useEffect(() => { void load(); }, [load]);

  async function exportLogs() {
    try {
      const csv = await backend.exportAuditLogs({
        search: search || undefined,
        action: action || undefined,
        actor: actor || undefined,
        date_from: dateFrom ? `${dateFrom}T00:00:00Z` : undefined,
        date_to: dateTo ? `${dateTo}T23:59:59Z` : undefined,
      });
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'chirp-audit.csv'; anchor.click(); URL.revokeObjectURL(url);
      toast({ title: 'Audit export downloaded', type: 'success' });
    } catch (error) { toast({ title: 'Audit export failed', description: error instanceof Error ? error.message : 'Try again.', type: 'error' }); }
  }

  const columns = React.useMemo(() => [
    { key: 'created_at', header: 'Time', accessor: (r: AuditLog) => <MonoIdCell value={new Date(r.created_at).toLocaleString()} />, sortable: true },
    { key: 'entity', header: 'Entity', accessor: (r: AuditLog) => <span className="font-mono text-xs">{r.entity_type}{r.entity_id ? ` · ${r.entity_id}` : ''}</span>, sortable: true },
    { key: 'action', header: 'Action', accessor: (r: AuditLog) => (
      <Badge variant="outline" className={cn(ACTION_BADGE[r.action] || '', 'text-xs')}>
        {r.action.replace(/[._]/g, ' ').replace(/\w/g, (l) => l.toUpperCase())}
      </Badge>
    ), sortable: true, filterable: true },
    { key: 'actor', header: 'Actor', accessor: (r: AuditLog) => <MonoIdCell value={r.actor || '—'} />, sortable: true, filterable: true },
    { key: 'details', header: 'Details', accessor: (r: AuditLog) => (
      <details className="text-left"><summary className="cursor-pointer text-sm">View</summary><pre className="max-h-40 max-w-sm overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(r.details ?? {}, null, 2)}</pre></details>
    ), sortable: false },
    { key: 'actions', header: 'Actions', accessor: () => null },
  ], []);

  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="Audit Logs"
        description="Review assignment state changes and administrative actions."
      />

      <Card>
        <div className="px-6 pt-5">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="relative">
              <Icon name="search" className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="search"
                aria-label="Search audit events"
                placeholder="Search entity or details…"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className="pl-9 min-h-11 w-full"
              />
            </div>
            <input
              aria-label="Filter by action"
              placeholder="Filter by action"
              value={action}
              onChange={(e) => { setAction(e.target.value); setPage(1); }}
              className="min-h-11 w-full"
            />
            <input
              aria-label="Filter by actor"
              placeholder="Filter by actor"
              value={actor}
              onChange={(e) => { setActor(e.target.value); setPage(1); }}
              className="min-h-11 w-full"
            />
            <input
              type="date"
              aria-label="From date"
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
              className="min-h-11 w-full"
            />
          </div>
        </div>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Audit Trail</CardTitle>
          <div className="flex gap-2">
            <Button variant="outline" className="min-h-11" onClick={() => void exportLogs()}>
              <Icon name="download" className="h-4 w-4" /> Export CSV
            </Button>
            <Button variant="outline" className="min-h-11" onClick={() => void load()}>
              <Icon name="autorenew" className="h-4 w-4" /> Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={columns}
            fetchData={async ({ page, page_size, search, filters }) => {
              // Filters (action, actor) are applied server-side via backend.listAuditLogs.
              // Search is applied server-side too; date filters are in state.
              const data = await backend.listAuditLogs({
                search: search || undefined,
                action: (filters?.action || action) || undefined,
                actor: (filters?.actor || actor) || undefined,
                date_from: dateFrom ? `${dateFrom}T00:00:00Z` : undefined,
                date_to: dateTo ? `${dateTo}T23:59:59Z` : undefined,
                page,
                page_size,
              });
              const items = Array.isArray(data) ? data : data.items ?? [];
              return {
                items: items as AuditLog[],
                page,
                page_size,
                total: Array.isArray(data) ? data.length : data.total ?? 0,
                total_pages: Math.max(1, Math.ceil((Array.isArray(data) ? data.length : data.total ?? 0) / page_size)),
              };
            }}
            idAccessor={(r) => r.id}
            caption="Audit Trail"
            emptyState={<span>No audit logs found.</span>}
          />
        </CardContent>
      </Card>
    </div>
  );
}
