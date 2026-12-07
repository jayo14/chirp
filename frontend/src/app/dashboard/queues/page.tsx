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
import { StatusDot } from '@/components/status-dot';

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
  const [loading, setLoading] = React.useState(true);
  const { toast } = useToast();

  React.useEffect(() => {
    loadJobs();
  }, []);

  async function loadJobs() {
    setLoading(true);
    try {
      const data = await backend.listNotifications();
      setJobs(Array.isArray(data) ? data : []);
    } catch (err) {
      toast({ title: 'Failed to load queue jobs', type: 'error' });
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function actionJob(id: string, type: 'retry' | 'cancel') {
    try {
      if (type === 'retry') await backend.retryNotification(id);
      else await backend.cancelNotification(id);
      toast({ title: `Job ${type}d`, type: 'success' });
      loadJobs();
    } catch (err) {
      toast({ title: `Failed to ${type} job`, type: 'error' });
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
        description="Monitor notification queues, retry failed jobs, and inspect worker health."
      />

      <StatStrip cols="lg:grid-cols-5">
        <StatCard title="Pending" value={counts.pending.toLocaleString()} icon="schedule" status="away" />
        <StatCard title="Claimed" value={counts.claimed.toLocaleString()} icon="autorenew" status="away" />
        <StatCard title="Sent" value={counts.sent.toLocaleString()} icon="send" status="online" />
        <StatCard title="Failed" value={counts.failed.toLocaleString()} icon="error" status="offline" />
        <StatCard title="Cancelled" value={counts.cancelled.toLocaleString()} icon="block" status="idle" />
      </StatStrip>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Job Queue</CardTitle>
          <Button variant="outline" size="sm" onClick={loadJobs}>
            <Icon name="autorenew" className="h-4 w-4" /> Refresh
          </Button>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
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
                        <TableCell className="font-mono text-xs">{job.id}</TableCell>
                        <TableCell>
                          <div className="text-sm font-medium">{job.notification_type.replace(/_/g, ' ')}</div>
                          {job.assignment_id && (
                            <div className="text-xs text-muted-foreground">Assignment {job.assignment_id}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs font-mono text-muted-foreground truncate" style={{ maxWidth: 140 }}>
                          {job.target_jid}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn(v.badge, 'text-xs')}
                          >
                            {job.status.replace(/\b\w/g, (l) => l.toUpperCase())}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {new Date(job.scheduled_for).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {job.retry_count} / {job.max_retries}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {job.status === 'failed' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => actionJob(job.id, 'retry')}
                                disabled={job.retry_count >= job.max_retries}
                                title="Retry failed job"
                              >
                                <Icon name="autorenew" className="h-3 w-3" />
                              </Button>
                            )}
                            {(job.status === 'pending' || job.status === 'claimed') && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => actionJob(job.id, 'cancel')}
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
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent Failures</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {jobs
              .filter((j) => j.status === 'failed' && j.last_error)
              .slice(0, 5)
              .map((job) => (
                <div key={job.id} className="p-3 rounded-lg border border-line bg-muted/50">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-mono text-muted-foreground">{job.id}</span>
                    <Badge variant="destructive" className="text-[10px]">
                      Failed
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground break-all">{job.last_error}</p>
                </div>
              ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
