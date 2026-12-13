'use client';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { ConfirmDialog } from '@/components/dialog-form';
import { DataTable, MonoIdCell, StatusDotCell } from '@/components/data-table';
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

const STATUS_TONE: Record<string, 'online' | 'away' | 'offline' | 'idle'> = {
  pending: 'away',
  claimed: 'away',
  sent: 'online',
  failed: 'offline',
  cancelled: 'idle',
};

export default function QueuesPage() {
  const [jobs, setJobs] = React.useState<NotificationJob[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState<'all' | 'pending' | 'claimed' | 'sent' | 'failed' | 'cancelled'>('all');
  const [deadLetters, setDeadLetters] = React.useState<any[]>([]);
  const [deadLetterTotal, setDeadLetterTotal] = React.useState(0);
  const [refreshKey, setRefreshKey] = React.useState(0);
  useVisiblePolling(() => setRefreshKey((key) => key + 1), 20000);
  const [pendingAction, setPendingAction] = React.useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = React.useState<string | null>(null);
  const { toast } = useToast();

  const loadJobs = React.useCallback(async () => {
    const [data, deadLetterResult] = await Promise.all([
      backend.listNotifications({ search: search || undefined, status: filter === 'all' ? undefined : filter, page, page_size: 25 }),
      backend.listDeadLetters({ search: search || undefined, page: 1, page_size: 10 }),
    ]);
    const items = Array.isArray(data) ? data : data.items ?? [];
    setJobs(items);
    setTotal(Array.isArray(data) ? data.length : data.total ?? 0);
    setDeadLetters(deadLetterResult.items || []);
    setDeadLetterTotal(deadLetterResult.total || 0);
  }, [page, search, filter, refreshKey]);

  React.useEffect(() => { void loadJobs(); }, [loadJobs]);

  async function actionJob(id: string, type: 'retry' | 'cancel') {
    setPendingAction(id);
    try {
      if (type === 'retry') await backend.retryNotification(id);
      else await backend.cancelNotification(id);
      toast({ title: `Job ${type}d`, type: 'success' });
      await loadJobs();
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

  const rowActions = React.useCallback((row: NotificationJob) => {
    const actions: Array<{ label: string; icon: string; disabled: boolean; onClick: () => void | Promise<void> }> = [];
    if (row.status === 'failed') {
      actions.push({
        label: 'Retry failed job',
        icon: 'autorenew',
        disabled: pendingAction === row.id,
        onClick: async () => { await actionJob(row.id, 'retry'); },
      });
    }
    if (row.status === 'pending') {
      actions.push({
        label: 'Cancel job',
        icon: 'block',
        disabled: pendingAction === row.id,
        onClick: () => { setCancelTarget(row.id); },
      });
    }
    return actions;
  }, [pendingAction]);

  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="Queues & Background Jobs"
        description="Monitor scheduled WhatsApp notifications and retry or cancel supported jobs."
      />

      <StatStrip cols="lg:grid-cols-5">
        <StatCard title="Pending" value={counts.pending.toLocaleString()} icon="schedule" status="away" />
        <StatCard title="Claimed" value={counts.claimed.toLocaleString()} icon="autorenew" status="away" />
        <StatCard title="Sent" value={counts.sent.toLocaleString()} icon="send" />
        <StatCard title="Failed" value={counts.failed.toLocaleString()} icon="error" status="offline" />
        <StatCard title="Cancelled" value={counts.cancelled.toLocaleString()} icon="block" status="idle" />
      </StatStrip>

      <Tabs defaultValue="jobs" className="space-y-5">
        <TabsList>
          <TabsTrigger value="jobs">Jobs</TabsTrigger>
          <TabsTrigger value="dead">Dead-letter ({deadLetterTotal.toLocaleString()})</TabsTrigger>
        </TabsList>
        <TabsContent value="jobs" className="space-y-5">
      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Job Queue</CardTitle>
          <Button variant="outline" size="sm" onClick={loadJobs}>
            <Icon name="autorenew" className="h-4 w-4" /> Refresh
          </Button>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={[
              { key: 'id', header: 'Job ID', accessor: (r: NotificationJob) => <MonoIdCell value={r.id} />, sortable: true },
              { key: 'notification_type', header: 'Type', accessor: (r: NotificationJob) => (
                <>
                  <div className="font-medium">{r.notification_type.replace(/_/g, ' ')}</div>
                  {r.assignment_id && <div className="text-xs text-muted-foreground">Assignment {r.assignment_id}</div>}
                </>
              ), sortable: true },
              { key: 'target_jid', header: 'Target', accessor: (r: NotificationJob) => <MonoIdCell value={r.target_jid} />, sortable: true },
              { key: 'status', header: 'Status', accessor: (r: NotificationJob) => <StatusDotCell status={STATUS_TONE[r.status]} label={r.status.replace(/\b\w/g, (l) => l.toUpperCase())} />, sortable: true, filterOptions: [
                { label: 'Pending', value: 'pending' },
                { label: 'Claimed', value: 'claimed' },
                { label: 'Sent', value: 'sent' },
                { label: 'Failed', value: 'failed' },
                { label: 'Cancelled', value: 'cancelled' },
              ] },
              { key: 'scheduled_for', header: 'Scheduled', accessor: (r: NotificationJob) => new Date(r.scheduled_for).toLocaleString(), sortable: true },
              { key: 'retry_count', header: 'Attempts', accessor: (r: NotificationJob) => `${r.retry_count} / ${r.max_retries}`, sortable: true },
              { key: 'actions', header: 'Actions', accessor: () => null },
            ]}
            fetchData={async ({ page, page_size, search, filters }) => {
              const status = filters?.status === 'all' ? undefined : filters?.status;
              const data = await backend.listNotifications({
                search: search || undefined,
                status: status as any,
                page,
                page_size,
              });
              const items = Array.isArray(data) ? data : data.items ?? [];
              return {
                items: items as NotificationJob[],
                page,
                page_size,
                total: Array.isArray(data) ? data.length : data.total ?? 0,
                total_pages: Math.ceil((Array.isArray(data) ? data.length : data.total ?? 0) / page_size),
              };
            }}
            rowActions={rowActions}
            idAccessor={(r) => r.id}
            caption="Job Queue"
            emptyState={<span>No jobs in queue.</span>}
          />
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

        </TabsContent>
        <TabsContent value="dead" className="space-y-5">
      <Card>
        <CardHeader><CardTitle>Dead-letter queue · {deadLetterTotal.toLocaleString()}</CardTitle><p className="text-sm text-muted-foreground">Failed deliveries that exhausted their configured retries. Requeue creates a real retry job.</p></CardHeader>
        <CardContent>
          {deadLetters.length === 0 ? <p className="py-5 text-sm text-muted-foreground">No dead-lettered notification jobs.</p> : <div className="space-y-3">{deadLetters.map((job) => <div key={job.id} className="flex flex-col gap-3 rounded-xl border border-border bg-muted/50 p-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><div className="mb-1 flex flex-wrap items-center gap-2"><span className="break-all font-mono text-xs text-muted-foreground">{job.id}</span><Badge variant="destructive" className="text-xs">Retries exhausted</Badge></div><p className="break-words text-sm">{job.last_error || 'No stored error detail.'}</p><p className="mt-1 text-xs text-muted-foreground">{job.retry_count} attempts · {job.notification_type.replaceAll('_', ' ')}</p></div><Button variant="outline" className=" shrink-0" disabled={pendingAction === job.id} onClick={() => void actionJob(job.id, 'retry')}>{pendingAction === job.id ? 'Requeuing…' : 'Requeue'}</Button></div>)}</div>}
        </CardContent>
      </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
