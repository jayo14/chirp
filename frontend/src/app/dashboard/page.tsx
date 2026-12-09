'use client';

import React from 'react';
import Link from 'next/link';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { StatusDot } from '@/components/status-dot';
import { LineChart } from '@/components/line-chart';
import { LiveFeed } from '@/components/live-feed';
import { useVisiblePolling } from '@/lib/hooks/use-visible-polling';

interface MetricsSummary {
  assignments: { total_detected: number; published: number; pending_review: number; rejected: number };
  delivery_reliability: { reminder_delivery_rate_percent: number; reminders_sent: number; reminders_pending: number; reminders_failed: number; duplicate_publications: number };
  traffic: { total_source_messages_ingested: number };
  activity?: Array<{ timestamp: string; assignments: number; notifications_sent: number; notifications_failed: number }>;
}
interface HealthPayload { status: string; connected_phone?: string | null; database?: string; gateway_status?: string }
type Range = '24h' | '7d' | '30d';
type TrendMetric = 'assignments' | 'notifications';

const metricLabels: Record<TrendMetric, string> = { assignments: 'Assignments', notifications: 'Notifications' };

export default function OverviewPage() {
  const [metrics, setMetrics] = React.useState<MetricsSummary | null>(null);
  const [health, setHealth] = React.useState<HealthPayload | null>(null);
  const [notifications, setNotifications] = React.useState<any[]>([]);
  const [attention, setAttention] = React.useState({ pendingAssignments: 0, failedNotifications: 0 });
  const [range, setRange] = React.useState<Range>('7d');
  const [trendMetric, setTrendMetric] = React.useState<TrendMetric>('notifications');
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const { toast } = useToast();
  useVisiblePolling(() => setRefreshKey((key) => key + 1), 15000);

  React.useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [summary, system, feed, whatsapp, pending, failed] = await Promise.all([
          backend.getMetrics(range),
          backend.health(),
          backend.listNotifications({ page: 1, page_size: 25 }).catch(() => ({ items: [] })),
          backend.whatsappStatus().catch(() => ({ status: 'unreachable' })),
          backend.listPending().catch(() => []),
          backend.listNotifications({ status: 'failed', page: 1, page_size: 1 }).catch(() => ({ total: 0 })),
        ]);
        if (cancelled) return;
        setMetrics(summary);
        setHealth({ ...system, gateway_status: whatsapp.status, connected_phone: whatsapp.connected_phone ?? null });
        setNotifications(Array.isArray(feed) ? feed : feed.items ?? []);
        setAttention({
          pendingAssignments: Array.isArray(pending) ? pending.length : 0,
          failedNotifications: failed.total ?? (Array.isArray(failed) ? failed.length : 0),
        });
      } catch {
        if (!cancelled) toast({ title: 'Overview data could not be refreshed. Try again in a moment.', type: 'error' });
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [range, refreshKey, toast]);

  const assignmentStats = metrics?.assignments;
  const delivery = metrics?.delivery_reliability;
  const trendData = (metrics?.activity ?? []).map((item) => ({
    label: new Date(item.timestamp).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric' }),
    value: trendMetric === 'assignments' ? item.assignments : item.notifications_sent + item.notifications_failed,
  }));
  const stats = [
    { label: 'Assignments detected', value: assignmentStats?.total_detected ?? 0, icon: 'description' },
    { label: 'Published', value: assignmentStats?.published ?? 0, icon: 'publish' },
    { label: 'Pending review', value: assignmentStats?.pending_review ?? 0, icon: 'schedule' },
    { label: 'Reminders sent', value: delivery?.reminders_sent ?? 0, icon: 'send' },
    { label: 'Reminders pending', value: delivery?.reminders_pending ?? 0, icon: 'hourglass_bottom' },
    { label: 'Reminders failed', value: delivery?.reminders_failed ?? 0, icon: 'error' },
  ];

  const pageHeader = <DashboardLayoutHeader
    title="Overview"
    description="A live view of assignments, notifications and service health."
    actions={<div className="flex min-h-11 items-center gap-1 rounded-xl border border-line bg-background p-1" aria-label="Metrics range">{(['24h', '7d', '30d'] as const).map((value) => <Button key={value} variant={range === value ? 'default' : 'ghost'} size="sm" aria-pressed={range === value} onClick={() => setRange(value)}>{value}</Button>)}</div>}
  />;

  if (loading) return <div className="space-y-6" aria-busy="true">{pageHeader}<div className="grid grid-cols-1 gap-3 min-[800px]:grid-cols-3 min-[1100px]:grid-cols-6">{stats.map((stat) => <div key={stat.label} className="h-[108px] animate-pulse rounded-xl border border-line bg-background p-4"><div className="h-3 w-28 rounded bg-muted"/><div className="mt-5 h-7 w-20 rounded bg-muted"/></div>)}</div><div className="h-[330px] animate-pulse rounded-xl border border-line bg-background"/><div className="grid gap-5 lg:grid-cols-2"><div className="h-64 animate-pulse rounded-xl border border-line bg-background"/><div className="h-64 animate-pulse rounded-xl border border-line bg-background"/></div></div>;

  return (
    <div className="space-y-5">
      {pageHeader}

      <div className="grid grid-cols-1 gap-3 min-[800px]:grid-cols-3 min-[1100px]:grid-cols-6" aria-label="Current overview metrics">
        {stats.map((stat) => <article key={stat.label} className="min-h-[108px] rounded-xl border border-line bg-background px-4 py-4">
          <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><Icon name={stat.icon} className="h-4 w-4 text-chirp-forest"/>{stat.label}</p>
          <p className="mt-3 font-heading text-[25px] font-extrabold tabular-nums">{stat.value.toLocaleString()}</p>
        </article>)}
      </div>

      <Card className="overflow-hidden border-line shadow-none">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <CardTitle className="text-sm font-bold">Usage trend</CardTitle>
          <div className="flex gap-1 rounded-lg border border-line p-1" aria-label="Trend metric">{(Object.keys(metricLabels) as TrendMetric[]).map((metric) => <Button key={metric} variant={trendMetric === metric ? 'default' : 'ghost'} size="sm" aria-pressed={trendMetric === metric} onClick={() => setTrendMetric(metric)}>{metricLabels[metric]}</Button>)}</div>
        </CardHeader>
        <CardContent className="px-5 py-4">
          <div className="h-[250px] sm:h-[300px]">
            <LineChart data={trendData} height={300} className="h-full" ariaLabel={`${metricLabels[trendMetric]} trend for the last ${range}`} />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <Card className="border-line shadow-none">
          <CardHeader className="flex flex-row items-center justify-between border-b border-line px-5 py-4"><CardTitle className="text-sm font-bold">Service health</CardTitle><span className="text-xs text-muted-foreground">Live checks</span></CardHeader>
          <CardContent className="space-y-2 p-4">
            <HealthRow icon="cloud" label="Chirp API" detail="Application health endpoint" status={health?.status === 'healthy' ? 'Healthy' : health?.status === 'degraded' ? 'Degraded' : 'Unavailable'} tone={health?.status === 'healthy' ? 'online' : health?.status === 'degraded' ? 'away' : 'offline'} />
            <HealthRow icon="chat" label="WhatsApp gateway" detail={health?.connected_phone ?? 'Connection status'} status={health?.gateway_status === 'connected' ? 'Connected' : health?.gateway_status === 'connecting' ? 'Connecting' : 'Unavailable'} tone={health?.gateway_status === 'connected' ? 'online' : health?.gateway_status === 'connecting' ? 'away' : 'offline'} />
            {health?.database && <HealthRow icon="storage" label="Database" detail="Backend health check" status={health.database === 'ok' ? 'Connected' : 'Unhealthy'} tone={health.database === 'ok' ? 'online' : 'offline'} />}
          </CardContent>
        </Card>

        <Card className="border-line shadow-none">
          <CardHeader className="flex flex-row items-center justify-between border-b border-line px-5 py-4"><CardTitle className="text-sm font-bold">Live activity</CardTitle><Button variant="ghost" size="sm" onClick={() => setRefreshKey((key) => key + 1)}><Icon name="refresh" className="mr-1 h-4 w-4"/>Refresh</Button></CardHeader>
          <CardContent className="max-h-[310px] overflow-y-auto p-0">
            {notifications.length ? <LiveFeed items={notifications.slice(0, 6).map((item) => ({
              id: String(item.id), title: `${item.notification_type} notification`, subtitle: item.target_jid,
              time: new Date(item.created_at).toLocaleString(), icon: item.status === 'failed' ? 'error' : 'send',
              status: item.status === 'sent' ? 'online' : item.status === 'failed' ? 'offline' : 'away',
            }))} className="gap-0 [&>a]:rounded-none [&>a]:border-x-0 [&>a]:border-t-0 [&>a]:border-b-line [&>a]:px-5 [&>a]:py-3 [&>a]:shadow-none [&>a]:hover:bg-muted/50"/> : <p className="p-5 text-sm text-muted-foreground">No notification activity is available for this range.</p>}
          </CardContent>
        </Card>
      </div>

      <Card className="border-line shadow-none">
        <CardHeader className="border-b border-line px-5 py-4"><CardTitle className="text-sm font-bold">Needs attention</CardTitle></CardHeader>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2">
          <AttentionLink href="/dashboard/assignments" label="Pending assignment reviews" count={attention.pendingAssignments} icon="description"/>
          <AttentionLink href="/dashboard/queues" label="Failed notifications" count={attention.failedNotifications} icon="error"/>
        </CardContent>
      </Card>
    </div>
  );
}

function HealthRow({ icon, label, detail, status, tone }: { icon: string; label: string; detail: string; status: string; tone: 'online' | 'away' | 'offline' }) {
  return <div className="flex min-h-[58px] items-center justify-between gap-4 rounded-lg border border-line px-3 py-2">
    <div className="flex min-w-0 items-center gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-chirp-soft text-chirp-forest"><Icon name={icon} className="h-4 w-4"/></span><div className="min-w-0"><p className="truncate text-sm font-semibold">{label}</p><p className="truncate text-xs text-muted-foreground">{detail}</p></div></div><StatusDot status={tone} label={status}/>
  </div>;
}

function AttentionLink({ href, label, count, icon }: { href: string; label: string; count: number; icon: string }) {
  return <Link href={href} className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-line px-4 py-3 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="flex items-center gap-2 text-sm font-medium"><Icon name={icon} className="h-4 w-4 text-chirp-forest"/>{label}</span><span className="font-heading font-extrabold tabular-nums">{count.toLocaleString()}</span></Link>;
}
