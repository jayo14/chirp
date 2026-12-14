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
import { StatusDot } from '@/components/status-dot';
import { BreakdownChart } from '@/components/dashboard/breakdown-chart';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { FRESH } from '@/lib/query-client';
import { AdminResourceWorkbench } from '@/components/admin-resource-workbench';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface HealthPayload {
  status: string;
  backend_status?: string;
  connected_phone?: string | null;
  uptime?: number;
}

export default function WhatsAppPage() {
  const [qrOpen, setQrOpen] = React.useState(false);
  const [metricRange, setMetricRange] = React.useState<'24h' | '7d' | '30d'>('30d');
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Connection state is the most time-sensitive thing here: poll often while a pairing dialog is open, calmly otherwise.
  const statusQuery = useQuery({
    queryKey: ['wa-status'],
    queryFn: async (): Promise<HealthPayload> => {
      const [backendData, gatewayData]: any[] = await Promise.all([backend.health(), backend.whatsappStatus()]);
      return {
        status: backendData.status === 'healthy' ? gatewayData.status : 'unreachable',
        backend_status: backendData.status ?? 'unknown',
        connected_phone: gatewayData.connected_phone ?? null,
        uptime: gatewayData.uptime ?? null,
      };
    },
    staleTime: 5_000,
    refetchInterval: (query) => (qrOpen && query.state.data?.status !== 'connected' ? 4_000 : 15_000),
  });
  const health = statusQuery.data ?? null;
  const connected = health?.status === 'connected';
  React.useEffect(() => { if (statusQuery.error) toast({ title: 'Could not reach WhatsApp gateway', type: 'error' }); }, [statusQuery.error, toast]);

  const metricsQuery = useQuery({ queryKey: ['wa-metrics', metricRange], queryFn: () => backend.whatsappMetrics(metricRange), placeholderData: keepPreviousData, ...FRESH.fast });
  const messageMetrics: any = metricsQuery.isPlaceholderData ? null : metricsQuery.data;

  // A pairing code is single-use and expires in about 20 seconds, so it is never cached and is renewed while the dialog is open.
  const qrQuery = useQuery({
    queryKey: ['wa-qr'],
    queryFn: async () => {
      const result = await backend.whatsappPairing();
      return (result.qr_data_url as string | null) || null;
    },
    enabled: qrOpen && !connected,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchInterval: 8_000,
  });
  const qr = qrOpen ? qrQuery.data ?? null : null;
  const qrLoading = qrQuery.isFetching;
  const loadQr = () => qrQuery.refetch();
  React.useEffect(() => {
    if (qrQuery.error) toast({ title: 'Could not load pairing QR', description: qrQuery.error instanceof Error ? qrQuery.error.message : 'Check gateway availability and retry.', type: 'error' });
  }, [qrQuery.error, toast]);
  React.useEffect(() => {
    if (qrQuery.isSuccess && !qrQuery.data) toast({ title: 'No pairing QR is available', description: 'The gateway may still be connecting, or the account may already be linked.', type: 'error' });
  }, [qrQuery.isSuccess, qrQuery.data, toast]);
  React.useEffect(() => {
    if (qrOpen && connected) { setQrOpen(false); toast({ title: 'WhatsApp linked', description: health?.connected_phone ?? undefined }); }
  }, [qrOpen, connected, health?.connected_phone, toast]);
  const refreshStatus = () => queryClient.invalidateQueries({ queryKey: ['wa-status'] });

  const [busy, setBusy] = React.useState(false);
  const sessionAction = async (run: () => Promise<unknown>, done: string, openQr = false) => {
    setBusy(true);
    try {
      await run();
      toast({ title: done });
      if (openQr) setQrOpen(true);
      setTimeout(() => void refreshStatus(), 2500);
    } catch (error) {
      toast({ title: 'Could not complete that action', description: error instanceof Error ? error.message : 'Check the gateway and try again.', type: 'error' });
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="WhatsApp Operations"
        description="Monitor gateway connection, message delivery, and integration health."
        actions={
          <div className="flex flex-wrap gap-2">
            {!connected && <Button onClick={() => setQrOpen(true)}><Icon name="qr_code_2" className="mr-2 h-4 w-4" />Pair a number</Button>}
            <Button variant="outline" disabled={busy} onClick={() => void sessionAction(() => backend.whatsappReconnect(), 'Reconnecting to WhatsApp…')}>Reconnect</Button>
            <Button variant="outline" disabled={busy} onClick={() => { if (window.confirm('Unlink the current WhatsApp number? Chirp stops receiving messages until you scan a new code.')) void sessionAction(() => backend.whatsappUnlink(), 'Number unlinked. Scan the new code to link again.', true); }}>Unlink and re-link</Button>
          </div>}
      />

      <StatStrip cols="lg:grid-cols-4">
        <StatCard
          title="Gateway Status"
          value={connected ? 'Connected' : 'Disconnected'}
          subtitle="WhatsApp gateway"
          icon="smartphone"
          status={connected ? 'online' : 'offline'}
        />
        <StatCard
          title="Connected Number"
          value={health?.connected_phone ? health.connected_phone.replace(':1@s.whatsapp.net', '') : '—'}
          subtitle="Baileys session"
          icon="phone"
        />
        <StatCard
          title="Uptime"
          value={health?.uptime ? Math.floor(health.uptime / 60) + 'm' : '—'}
          subtitle="Session active"
          icon="access_time"
          status={connected ? 'online' : 'offline'}
        />
        <StatCard
          title="Backend"
          value={health?.backend_status === 'healthy' ? 'Healthy' : 'Unhealthy'}
          subtitle="FastAPI service"
          icon="cloud"
          status={health?.backend_status === 'healthy' ? 'online' : 'offline'}
        />
      </StatStrip>

      <Tabs defaultValue="gateway" className="space-y-5">
        <TabsList>
          <TabsTrigger value="gateway">Gateway</TabsTrigger>
          <TabsTrigger value="templates">Templates</TabsTrigger>
          <TabsTrigger value="webhooks">Webhooks</TabsTrigger>
        </TabsList>
        <TabsContent value="gateway" className="space-y-5">
      <Card><CardHeader className="flex flex-row space-y-0 flex-wrap items-center justify-between gap-3"><div><CardTitle>Outbound message funnel</CardTitle><p className="mt-1 text-sm text-muted-foreground">Scheduled notification records in the selected period. Delivery rate excludes pending and cancelled jobs.</p></div><div className="flex gap-1 rounded-xl border border-border p-1">{(['24h', '7d', '30d'] as const).map((value) => <Button key={value} variant={metricRange === value ? 'secondary' : 'ghost'} className=" px-3" onClick={() => setMetricRange(value)} aria-pressed={metricRange === value}>{value}</Button>)}</div></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[['Scheduled', messageMetrics?.scheduled], ['Sent', messageMetrics?.sent], ['Pending', messageMetrics?.pending], ['Failed', messageMetrics?.failed], ['Cancelled', messageMetrics?.cancelled]].map(([label, value]) => <div key={String(label)} className="rounded-xl border border-border p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="font-heading text-2xl font-bold tabular-nums">{value == null ? '—' : Number(value).toLocaleString()}</p></div>)}<p className="text-sm text-muted-foreground sm:col-span-2 xl:col-span-5">{messageMetrics?.delivery_rate_percent == null ? 'No completed deliveries in this period.' : `${messageMetrics.delivery_rate_percent}% delivery success across completed outbound notifications.`}</p><div className="sm:col-span-2 xl:col-span-5"><BreakdownChart items={[{ key: 'scheduled', label: 'Scheduled', value: Number(messageMetrics?.scheduled ?? 0), color: 'hsl(var(--primary))' }, { key: 'sent', label: 'Sent', value: Number(messageMetrics?.sent ?? 0), color: 'var(--status-online)' }, { key: 'pending', label: 'Pending', value: Number(messageMetrics?.pending ?? 0), color: 'var(--status-away)' }, { key: 'failed', label: 'Failed', value: Number(messageMetrics?.failed ?? 0), color: 'var(--status-offline)' }, { key: 'cancelled', label: 'Cancelled', value: Number(messageMetrics?.cancelled ?? 0), color: 'hsl(var(--muted-foreground))' }]} /></div></CardContent></Card>

      <Card>
        <CardHeader>
          <CardTitle>Gateway Configuration</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between p-3 rounded-xl border border-border">
            <div className="flex items-center gap-3">
              <Icon name="smart_toy" className="h-5 w-5 text-chirp-forest" />
              <div>
                <div className="text-sm font-medium">Baileys Gateway</div>
                <div className="text-xs text-muted-foreground">WhatsApp integration service</div>
              </div>
            </div>
            <StatusDot
              status={connected ? 'online' : 'offline'}
              label={connected ? 'Online' : 'Offline'}
            />
          </div>
          <div className="flex items-center justify-between p-3 rounded-xl border border-border">
            <div className="flex items-center gap-3">
              <Icon name="link" className="h-5 w-5 text-chirp-forest" />
              <div>
                <div className="text-sm font-medium">Webhook Endpoint</div>
                <div className="text-xs text-muted-foreground">POST /api/v1/webhook/whatsapp</div>
              </div>
            </div>
            <span className="text-xs font-mono text-muted-foreground">localhost:8000</span>
          </div>
          <div className="flex items-center justify-between p-3 rounded-xl border border-border">
            <div className="flex items-center gap-3">
              <Icon name="wifi" className="h-5 w-5 text-chirp-forest" />
              <div>
                <div className="text-sm font-medium">Session Auth</div>
                <div className="text-xs text-muted-foreground">Persistent Baileys session</div>
              </div>
            </div>
            <span className="text-xs font-medium text-muted-foreground">{connected ? 'Active' : 'Inactive'}</span>
          </div>
          <p className="text-xs text-muted-foreground mt-3">This gateway supports one linked Baileys session. Pairing QR codes are temporary and only returned to this authenticated admin session.</p>
        </CardContent>
      </Card>
        </TabsContent>
        <TabsContent value="templates" className="space-y-5">
      <AdminResourceWorkbench kind="whatsapp_templates" title="Template drafts" description="Local template drafts only. This Baileys integration has no provider template API, so approval status and outbound template sending are unavailable." fields={[{ key: 'category', label: 'Category' }, { key: 'language', label: 'Language' }, { key: 'body', label: 'Message body', type: 'long', required: true }]} statuses={['draft', 'inactive']} />
        </TabsContent>
        <TabsContent value="webhooks" className="space-y-5">
      <AdminResourceWorkbench kind="whatsapp_webhooks" title="Webhook definitions" description="Internal endpoint records only. The gateway currently forwards inbound events to one configured backend URL; these records do not change provider routing." fields={[{ key: 'url', label: 'Endpoint URL', required: true }, { key: 'events', label: 'Events' }]} statuses={['configured', 'disabled']} />
        </TabsContent>
      </Tabs>
      <Dialog open={qrOpen} onOpenChange={setQrOpen}><DialogContent><DialogHeader><DialogTitle>Pair WhatsApp number</DialogTitle><DialogDescription>Scan this short-lived QR from WhatsApp → Linked devices. It links the gateway account to Chirp.</DialogDescription></DialogHeader><div className="flex min-h-56 flex-col items-center justify-center gap-3">{qrLoading ? <p role="status" className="text-sm text-muted-foreground">Loading pairing code…</p> : qr ? <img src={qr} alt="Temporary WhatsApp device pairing QR code" className="h-56 w-56 rounded-lg border bg-white p-2" /> : <p className="text-sm text-muted-foreground">No QR is currently available.</p>}<Button variant="outline" onClick={() => void loadQr()} disabled={qrLoading}>Refresh QR</Button></div></DialogContent></Dialog>
    </div>
  );
}
