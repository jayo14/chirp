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
import { StatCard, StatStrip } from '@/components/stat-strip';
import { StatusDot } from '@/components/status-dot';
import { LineChart } from '@/components/line-chart';
import { LiveFeed } from '@/components/live-feed';
import { BarList } from '@/components/bar-list';

interface MetricsSummary {
  assignments: {
    total_detected: number;
    published: number;
    pending_review: number;
    rejected: number;
  };
  delivery_reliability: {
    reminder_delivery_rate_percent: number;
    reminders_sent: number;
    reminders_pending: number;
    reminders_failed: number;
    duplicate_publications: number;
  };
  traffic: {
    total_source_messages_ingested: number;
  };
}

interface HealthPayload {
  status: string;
  connected_phone?: string | null;
  database?: string;
  whatsapp_gateway?: string;
}

export default function OverviewPage() {
  const [metrics, setMetrics] = React.useState<MetricsSummary | null>(null);
  const [health, setHealth] = React.useState<HealthPayload | null>(null);
  const [notifications, setNotifications] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const { toast } = useToast();

  React.useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [m, h, n] = await Promise.all([
          backend.getMetrics(),
          backend.health(),
          backend.listNotifications().catch(() => []),
        ]);
        if (cancelled) return;
        setMetrics(m);
        setHealth(h);
        setNotifications(Array.isArray(n) ? n : []);
      } catch (err) {
        if (cancelled) return;
        toast({ title: 'Failed to load overview data', type: 'error' });
        console.error(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const dr = metrics?.delivery_reliability;
  const asg = metrics?.assignments;

  if (loading) {
    return (
      <div className="space-y-8">
        <DashboardLayoutHeader title="Overview" description="Platform health and key metrics at a glance." />
        <StatStrip cols="lg:grid-cols-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Card key={i} className="p-5">
              <div className="h-8 w-32 rounded-full bg-muted animate-pulse" />
              <div className="mt-4 h-4 w-24 rounded-full bg-muted animate-pulse" />
            </Card>
          ))}
        </StatStrip>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="Overview"
        description="Platform health and key metrics at a glance."
      />

      <StatStrip cols="lg:grid-cols-4">
        <StatCard
          title="Total Assignments Detected"
          value={asg?.total_detected?.toLocaleString() ?? '0'}
          subtitle="All sources"
          icon="description"
        />
        <StatCard
          title="Published"
          value={asg?.published?.toLocaleString() ?? '0'}
          subtitle="Live to students"
          icon="publish"
        />
        <StatCard
          title="Pending Review"
          value={asg?.pending_review?.toLocaleString() ?? '0'}
          subtitle="Awaiting action"
          icon="schedule"
          trend={{ label: 'needs attention', value: String(asg?.pending_review ?? 0), positive: false }}
        />
        <StatCard
          title="Rejected"
          value={asg?.rejected?.toLocaleString() ?? '0'}
          subtitle="Not published"
          icon="cancel"
        />
      </StatStrip>

      <StatStrip cols="lg:grid-cols-4">
        <StatCard
          title="Delivery Rate"
          value={(dr?.reminder_delivery_rate_percent ?? 0).toFixed(1) + '%'}
          subtitle="Reminders delivered"
          icon="wifi"
          status={dr ? (dr.reminder_delivery_rate_percent >= 95 ? 'online' : dr.reminder_delivery_rate_percent >= 80 ? 'away' : 'offline') : 'idle'}
        />
        <StatCard
          title="Reminders Sent"
          value={dr?.reminders_sent?.toLocaleString() ?? '0'}
          icon="send"
        />
        <StatCard
          title="Reminders Pending"
          value={dr?.reminders_pending?.toLocaleString() ?? '0'}
          subtitle="Awaiting delivery"
          icon="hourglass_bottom"
          trend={{ label: 'in queue', value: String(dr?.reminders_pending ?? 0), positive: false }}
        />
        <StatCard
          title="Source Messages"
          value={metrics?.traffic.total_source_messages_ingested?.toLocaleString() ?? '0'}
          subtitle="Ingested"
          icon="inbox"
        />
      </StatStrip>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="col-span-2 lg:col-span-2">
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Recent Activity</CardTitle>
            <Button variant="outline" size="sm" onClick={() => {}}>
              <Icon name="refresh" className="h-4 w-4" /> Refresh
            </Button>
          </CardHeader>
          <CardContent>
            <LiveFeed
              items={notifications.slice(0, 8).map((n) => ({
                id: n.id,
                title: `${n.notification_type} for assignment ${n.assignment_id ?? '—'}`,
                subtitle: n.target_jid,
                time: new Date(n.created_at).toLocaleString(),
                icon: n.status === 'sent' ? 'send' : n.status === 'failed' ? 'error' : 'schedule',
                status: n.status === 'sent' ? 'online' : n.status === 'failed' ? 'offline' : 'away',
                badge: n.status === 'sent'
                  ? { label: 'Sent', variant: 'success' }
                  : n.status === 'failed'
                  ? { label: 'Failed', variant: 'destructive' }
                  : { label: n.status.charAt(0).toUpperCase() + n.status.slice(1), variant: 'pending' },
              }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>System Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between p-3 rounded-lg border border-line">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-chirp-soft flex items-center justify-center">
                  <Icon name="cloud" className="h-5 w-5 text-chirp-forest" />
                </div>
                <div>
                  <div className="text-sm font-medium">Chirp Backend</div>
                  <div className="text-xs text-muted-foreground">FastAPI service</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <StatusDot
                  status={health?.status === 'ok' ? 'online' : 'offline'}
                  label={health ? (health.status === 'ok' ? 'Healthy' : 'Unhealthy') : 'Checking…'}
                />
              </div>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg border border-line">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-chirp-soft flex items-center justify-center">
                  <Icon name="smartphone" className="h-5 w-5 text-chirp-forest" />
                </div>
                <div>
                  <div className="text-sm font-medium">WhatsApp Gateway</div>
                  <div className="text-xs text-muted-foreground">{health?.connected_phone ?? 'Not connected'}</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <StatusDot
                  status={health?.connected_phone ? 'online' : 'offline'}
                  label={health?.connected_phone ? 'Connected' : 'Disconnected'}
                />
              </div>
            </div>
            {health?.database && (
              <div className="flex items-center justify-between p-3 rounded-lg border border-line">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-chirp-soft flex items-center justify-center">
                    <Icon name="storage" className="h-5 w-5 text-chirp-forest" />
                  </div>
                  <div>
                    <div className="text-sm font-medium">Database</div>
                    <div className="text-xs text-muted-foreground">Connected</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusDot status="online" label="Healthy" />
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="col-span-2 lg:col-span-2">
          <CardHeader>
            <CardTitle>Delivery Breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            <BarList
              items={[
                { label: 'Sent', value: dr?.reminders_sent ?? 0, color: 'var(--chirp-forest)' },
                { label: 'Pending', value: dr?.reminders_pending ?? 0, color: 'var(--status-away)' },
                { label: 'Failed', value: dr?.reminders_failed ?? 0, color: 'var(--status-offline)' },
                { label: 'Duplicates', value: dr?.duplicate_publications ?? 0, color: 'var(--status-idle)' },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Activity Trend</CardTitle>
          </CardHeader>
          <CardContent className="h-[200px] flex items-center justify-center">
            <LineChart
              data={[
                { label: 'Mon', value: asg?.total_detected ?? 0 },
                { label: 'Tue', value: asg?.published ?? 0 },
                { label: 'Wed', value: asg?.pending_review ?? 0 },
                { label: 'Thu', value: asg?.rejected ?? 0 },
                { label: 'Fri', value: dr?.reminders_sent ?? 0 },
              ]}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
