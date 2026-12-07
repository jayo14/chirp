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

interface HealthPayload {
  status: string;
  connected_phone?: string | null;
  uptime?: number;
}

export default function WhatsAppPage() {
  const [health, setHealth] = React.useState<HealthPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const { toast } = useToast();

  React.useEffect(() => {
    let cancelled = false;
    backend.health()
      .then((data: any) => {
        if (cancelled) return;
        setHealth({
          status: data.status ?? 'unknown',
          connected_phone: data.whatsapp_gateway?.connected_phone ?? null,
          uptime: data.whatsapp_gateway?.uptime ?? null,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        toast({ title: 'Could not reach WhatsApp gateway', type: 'error' });
        console.error(err);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [toast]);

  const connected = health?.connected_phone ? true : false;

  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="WhatsApp Operations"
        description="Monitor gateway connection, message delivery, and integration health."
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
          value={health?.status === 'ok' ? 'Healthy' : 'Unhealthy'}
          subtitle="FastAPI service"
          icon="cloud"
          status={health?.status === 'ok' ? 'online' : 'offline'}
        />
      </StatStrip>

      <Card>
        <CardHeader>
          <CardTitle>Gateway Configuration</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between p-3 rounded-lg border border-line">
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
          <div className="flex items-center justify-between p-3 rounded-lg border border-line">
            <div className="flex items-center gap-3">
              <Icon name="link" className="h-5 w-5 text-chirp-forest" />
              <div>
                <div className="text-sm font-medium">Webhook Endpoint</div>
                <div className="text-xs text-muted-foreground">POST /api/v1/webhook/whatsapp</div>
              </div>
            </div>
            <span className="text-xs font-mono text-muted-foreground">localhost:8000</span>
          </div>
          <div className="flex items-center justify-between p-3 rounded-lg border border-line">
            <div className="flex items-center gap-3">
              <Icon name="wifi" className="h-5 w-5 text-chirp-forest" />
              <div>
                <div className="text-sm font-medium">Session Auth</div>
                <div className="text-xs text-muted-foreground">Persistent Baileys session</div>
              </div>
            </div>
            <span className="text-xs font-medium text-muted-foreground">{connected ? 'Active' : 'Inactive'}</span>
          </div>
          <p className="text-xs text-muted-foreground mt-3">
            Template management, webhook configuration, and multi-account connect are handled
            outside this control plane and are not yet exposed here.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
