'use client';

import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { Input } from '@/components/ui/input';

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
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [action, setAction] = React.useState('');
  const [actor, setActor] = React.useState('');
  const [dateFrom, setDateFrom] = React.useState('');
  const [dateTo, setDateTo] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const { toast } = useToast();

  React.useEffect(() => {
    loadLogs();
  }, [page, search, action, actor, dateFrom, dateTo]);

  async function loadLogs() {
    setLoading(true);
    try {
      const data = await backend.listAuditLogs({ search: search || undefined, action: action || undefined, actor: actor || undefined, date_from: dateFrom ? `${dateFrom}T00:00:00Z` : undefined, date_to: dateTo ? `${dateTo}T23:59:59Z` : undefined, page, page_size: 25 });
      setLogs(Array.isArray(data) ? data : data.items ?? []);
      setTotal(Array.isArray(data) ? data.length : data.total ?? 0);
      setLoadError(null);
    } catch (err) {
      setLoadError('Audit events could not be loaded. Refresh to retry.');
      toast({ title: 'Failed to load audit logs', type: 'error' });
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function exportLogs() {
    try {
      const csv = await backend.exportAuditLogs({ search: search || undefined, action: action || undefined, actor: actor || undefined, date_from: dateFrom ? `${dateFrom}T00:00:00Z` : undefined, date_to: dateTo ? `${dateTo}T23:59:59Z` : undefined });
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'chirp-audit.csv'; anchor.click(); URL.revokeObjectURL(url);
      toast({ title: 'Audit export downloaded', type: 'success' });
    } catch (error) { toast({ title: 'Audit export failed', description: error instanceof Error ? error.message : 'Try again.', type: 'error' }); }
  }

  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="Audit Logs"
        description="Review assignment state changes and administrative actions."
      />

      <Card>
        <div className="px-6 pt-5">
          <div className="grid gap-3 md:grid-cols-3">
            <Input type="search" aria-label="Search audit events" placeholder="Search entity or details…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="min-h-11" />
            <Input aria-label="Filter by action" placeholder="Filter by action" value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }} className="min-h-11" />
            <Input aria-label="Filter by actor" placeholder="Filter by actor" value={actor} onChange={(event) => { setActor(event.target.value); setPage(1); }} className="min-h-11" />
            <Input type="date" aria-label="From date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} className="min-h-11" />
            <Input type="date" aria-label="To date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }} className="min-h-11" />
          </div>
        </div>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Audit Trail</CardTitle>
          <div className="flex gap-2"><Button variant="outline" className="min-h-11" onClick={() => void exportLogs()}><Icon name="download" className="h-4 w-4" /> Export CSV</Button>
          <Button variant="outline" className="min-h-11" onClick={() => void loadLogs()}><Icon name="autorenew" className="h-4 w-4" /> Refresh</Button></div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table className="dashboard-data-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Entity</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead className="text-right">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-48 flex items-center justify-center text-muted-foreground">
                      Loading audit logs…
                    </TableCell>
                  </TableRow>
                ) : loadError ? (
                  <TableRow><TableCell colSpan={5} className="h-48 text-center text-muted-foreground">{loadError}<Button variant="link" onClick={() => void loadLogs()}>Retry</Button></TableCell></TableRow>
                ) : logs.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-48 flex items-center justify-center text-muted-foreground">
                      No audit logs found.
                    </TableCell>
                  </TableRow>
                ) : (
                  logs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell label="Time" className="font-mono text-xs text-muted-foreground">
                        {new Date(log.created_at).toLocaleString()}
                      </TableCell>
                      <TableCell label="Entity" className="font-mono text-xs">{log.entity_type}{log.entity_id ? ` · ${log.entity_id}` : ''}</TableCell>
                      <TableCell label="Action">
                        <Badge
                          variant="outline"
                          className={cn(ACTION_BADGE[log.action] || '', 'text-xs')}
                        >
                        {log.action.replace(/[._]/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
                        </Badge>
                      </TableCell>
                      <TableCell label="Actor" className="font-mono text-xs text-muted-foreground truncate" style={{ maxWidth: 160 }}>
                        {log.actor || '—'}
                      </TableCell>
                      <TableCell label="Details" className="text-right">
                        <details className="text-left"><summary className="cursor-pointer text-sm">View</summary><pre className="max-h-40 max-w-sm overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(log.details ?? {}, null, 2)}</pre></details>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{total} event(s) · page {page} of {Math.max(1, Math.ceil(total / 25))}</p>
            <div className="flex gap-2"><Button variant="outline" className="min-h-11" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</Button><Button variant="outline" className="min-h-11" disabled={page >= Math.ceil(total / 25) || loading} onClick={() => setPage((current) => current + 1)}>Next</Button></div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
