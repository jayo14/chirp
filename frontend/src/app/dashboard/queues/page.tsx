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
import { StatCard, StatStrip } from '@/components/stat-strip';
import { ConfirmDialog } from '@/components/dialog-form';
import { Input } from '@/components/ui/input';
import { useVisiblePolling } from '@/lib/hooks/use-visible-polling';

interface NotificationJob {
  id: string;
  assignment_id?: string | null;
  notification_type: string;
  target_jid: string;
  scheduled_for: string;
  status: 'pending' | 'claimed' | 'sent' | 'failed' | 'cancelled';
  retry_count: number;
  max_retries: number;
  last_error?: string | null;
  sent_at?: string | null;
  created_at: string;
}

const STATUS_VARIANTS: Record<string, { badge: string; dot: 'online' | 'away' | 'offline' | 'idle' }> = {
  pending: { badge: 'bg-blue-50 text-blue-700 border-blue-100', dot: 'away' },
  claimed: { badge: 'bg-amber-50 text-amber-700 border-amber-100', dot: 'away' },
  sent: { badge: 'bg-chirp-soft text-chirp-forest border-chirp-forest/20', dot: 'online' },
  failed: { badge: 'bg-red-50 text-red-700 border-red-100', dot: 'offline' },
  cancelled: { badge: 'bg-slate-50 text-slate-700 border-slate-100', dot: 'idle' },
};

export default function QueuesPage() {
  const [jobs, setJobs] = React.useState<NotificationJob[]>([]);
  const [deadLetters, setDeadLetters] = React.useState<any[]>([]);
  const [deadLetterTotal, setDeadLetterTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState('all');
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [refreshKey, setRefreshKey] = React.useState(0);
  useVisiblePolling(() => setRefreshKey((key) => key + 1), 20000);
  const [pendingAction, setPendingAction] = React.useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = React.useState<string | null>(null);
  const hasLoaded = React.useRef(false);
  const { toast } = useToast();

  React.useEffect(() => {
    loadJobs();
  }, [search, filter, page, refreshKey]);

  async function loadJobs() {
    if (!hasLoaded.current) setLoading(true);
    try {
      const data = await backend.listNotifications({ search: search || undefined, status: filter === 'all' ? undefined : filter, page, page_size: 25 });
      setJobs(Array.isArray(data) ? data : data.items ?? []);
      setTotal(Array.isArray(data) ? data.length : data.total ?? 0);
      const deadLetterResult = await backend.listDeadLetters({ search: search || undefined, page: 1, page_size: 10 });
      setDeadLetters(deadLetterResult.items || []); setDeadLetterTotal(deadLetterResult.total || 0);
      setLoadError(null);
    } catch (err) {
      setLoadError('Queue jobs could not be loaded. Refresh to retry.');
      toast({ title: 'Failed to load queue jobs', type: 'error' });
      console.error(err);
    } finally {
      hasLoaded.current = true;
      setLoading(false);
    }
  }

  async function actionJob(id: string, type: 'retry' | 'cancel') {
    setPendingAction(id);
    try {
      if (type === 'retry') await backend.retryNotification(id);
      else await backend.cancelNotification(id);
      toast({ title: `Job ${type}d`, type: 'success' });
      loadJobs();
    } catch (err) {
      toast({ title: `Failed to ${type} job`, type: 'error' });
    } finally {
      setPendingAction(null);
    }
  }

  const counts = {
    pending: jobs.filter((j) => j.status === 'pending').length,
    claimed: jobs.filter((j) => j.status === 'claimed').length,
    sent: jobs.filter((j) => j.status === 'sent').length,
    failed: jobs.filter((j) => j.status === 'failed').length,
    cancelled: jobs.filter((j) => j.status === 'cancelled').length,
  };

  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="Queues & Background Jobs"
        description="Monitor scheduled WhatsApp notifications and retry or cancel supported jobs."
      />

      <StatStrip cols="lg:grid-cols-5">
        <StatCard title="Pending (page)" value={counts.pending.toLocaleString()} icon="schedule" status="away" />
        <StatCard title="Claimed (page)" value={counts.claimed.toLocaleString()} icon="autorenew" status="away" />
        <StatCard title="Sent (page)" value={counts.sent.toLocaleString()} icon="send" status="online" />
        <StatCard title="Failed (page)" value={counts.failed.toLocaleString()} icon="error" status="offline" />
        <StatCard title="Cancelled (page)" value={counts.cancelled.toLocaleString()} icon="block" status="idle" />
      </StatStrip>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Job Queue</CardTitle>
          <Button variant="outline" size="sm" onClick={loadJobs}>
            <Icon name="autorenew" className="h-4 w-4" /> Refresh
          </Button>
        </CardHeader>
        <CardContent>
          <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
            <Input type="search" aria-label="Search notification jobs" placeholder="Search job ID, assignment or target" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="min-h-11" />
            <select aria-label="Filter notification status" value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }} className="h-11 rounded-md border border-input bg-background px-3 text-sm"><option value="all">All statuses</option>{['pending', 'claimed', 'sent', 'failed', 'cancelled'].map((status) => <option key={status} value={status}>{status}</option>)}</select>
          </div>
          <div className="overflow-x-auto">
            <Table className="dashboard-data-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Job ID</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Scheduled</TableHead>
                  <TableHead>Attempts</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-48 flex items-center justify-center text-muted-foreground">
                      Loading queue jobs…
                    </TableCell>
                  </TableRow>
                ) : loadError ? (
                  <TableRow><TableCell colSpan={7} className="h-48 text-center text-muted-foreground">{loadError}<Button variant="link" onClick={() => void loadJobs()}>Retry</Button></TableCell></TableRow>
                ) : jobs.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-48 flex items-center justify-center text-muted-foreground">
                      No jobs in queue.
                    </TableCell>
                  </TableRow>
                ) : (
                  jobs.map((job) => {
                    const v = STATUS_VARIANTS[job.status];
                    return (
                      <TableRow key={job.id}>
                        <TableCell label="Job ID" className="font-mono text-xs">{job.id}</TableCell>
                        <TableCell label="Type">
                          <div className="text-sm font-medium">{job.notification_type.replace(/_/g, ' ')}</div>
                          {job.assignment_id && (
                            <div className="text-xs text-muted-foreground">Assignment {job.assignment_id}</div>
                          )}
                        </TableCell>
                        <TableCell label="Target" className="text-xs font-mono text-muted-foreground truncate" style={{ maxWidth: 140 }}>
                          {job.target_jid}
                        </TableCell>
                        <TableCell label="Status">
                          <Badge
                            variant="outline"
                            className={cn(v.badge, 'text-xs')}
                          >
                            {job.status.replace(/\b\w/g, (l) => l.toUpperCase())}
                          </Badge>
                        </TableCell>
                        <TableCell label="Scheduled" className="text-sm text-muted-foreground">
                          {new Date(job.scheduled_for).toLocaleString()}
                        </TableCell>
                        <TableCell label="Attempts" className="text-xs text-muted-foreground">
                          {job.retry_count} / {job.max_retries}
                        </TableCell>
                        <TableCell label="Actions" className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {job.status === 'failed' && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="min-h-11"
                                onClick={() => actionJob(job.id, 'retry')}
                                disabled={pendingAction === job.id}
                                title="Retry failed job"
                              >
                                <Icon name="autorenew" className="h-3 w-3" />
                              </Button>
                            )}
                            {job.status === 'pending' && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="min-h-11"
                                onClick={() => setCancelTarget(job.id)}
                                disabled={pendingAction === job.id}
                                title="Cancel job"
                              >
                                <Icon name="block" className="h-3 w-3" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{total} job(s) · page {page} of {Math.max(1, Math.ceil(total / 25))}</p><div className="flex gap-2"><Button variant="outline" className="min-h-11" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</Button><Button variant="outline" className="min-h-11" disabled={page >= Math.ceil(total / 25) || loading} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div>
        </CardContent>
      </Card>
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => !open && setCancelTarget(null)}
        title="Cancel queued job?"
        description="The worker will no longer send this pending notification."
        confirmLabel="Cancel job"
        loading={Boolean(pendingAction)}
        onConfirm={async () => {
          if (!cancelTarget) return;
          const id = cancelTarget;
          await actionJob(id, 'cancel');
          setCancelTarget(null);
        }}
      />

      <Card>
        <CardHeader><CardTitle>Dead-letter queue · {deadLetterTotal.toLocaleString()}</CardTitle><p className="text-sm text-muted-foreground">Failed deliveries that exhausted their configured retries. Requeue creates a real retry job.</p></CardHeader>
        <CardContent>
          {deadLetters.length === 0 ? <p className="py-5 text-sm text-muted-foreground">No dead-lettered notification jobs.</p> : <div className="space-y-3">{deadLetters.map((job) => <div key={job.id} className="flex flex-col gap-3 rounded-lg border border-line bg-muted/50 p-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><div className="mb-1 flex flex-wrap items-center gap-2"><span className="break-all font-mono text-xs text-muted-foreground">{job.id}</span><Badge variant="destructive" className="text-xs">Retries exhausted</Badge></div><p className="break-words text-sm">{job.last_error || 'No stored error detail.'}</p><p className="mt-1 text-xs text-muted-foreground">{job.retry_count} attempts · {job.notification_type.replaceAll('_', ' ')}</p></div><Button variant="outline" className="min-h-11 shrink-0" disabled={pendingAction === job.id} onClick={() => void actionJob(job.id, 'retry')}>{pendingAction === job.id ? 'Requeuing…' : 'Requeue'}</Button></div>)}</div>}
        </CardContent>
      </Card>
    </div>
  );
}
