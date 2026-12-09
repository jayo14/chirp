'use client';

import * as React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { AdminResourceWorkbench } from '@/components/admin-resource-workbench';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { backend } from '@/lib/api';
import { LineChart } from '@/components/line-chart';
import { useToast } from '@/lib/hooks';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';

export default function BillingPage() {
  const [range, setRange] = React.useState<'24h' | '7d' | '30d'>('30d');
  const [summary, setSummary] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const { toast } = useToast();
  React.useEffect(() => { let alive = true; setLoading(true); backend.billingSummary(range).then((data) => { if (alive) setSummary(data); }).catch((error) => toast({ title: 'Could not load manual ledger summary', description: error instanceof Error ? error.message : 'Try again.', type: 'error' })).finally(() => { if (alive) setLoading(false); }); return () => { alive = false; }; }, [range, toast]);
  const formatNaira = (minor: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 2 }).format(minor / 100);
  return (
    <div className="space-y-6">
      <DashboardLayoutHeader
        title="Billing & Payments"
        description="Record manual payment entries and subscription records. No payment provider is configured for collections, refunds, or reconciliation."
        actions={<div className="flex gap-1 rounded-lg border border-line p-1" aria-label="Revenue date range">{(['24h', '7d', '30d'] as const).map((value) => <Button key={value} variant={range === value ? 'secondary' : 'ghost'} className="min-h-10 px-3" onClick={() => setRange(value)} aria-pressed={range === value}>{value}</Button>)}</div>}
      />
      <Card><CardHeader><CardTitle>Recorded manual payments</CardTitle><CardDescription>Summed from persisted ledger entries recorded within the selected range. This is not provider-reconciled revenue.</CardDescription></CardHeader><CardContent>
        <StatStrip cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard title="Total" value={loading ? '—' : formatNaira(summary?.total_minor || 0)} icon="attach_money" subtitle="Manual payment entries in NGN" />
          <StatCard title="Entries" value={loading ? '—' : (summary?.transaction_count || 0).toLocaleString()} icon="receipt" subtitle="Ledger entries recorded" />
        </StatStrip>
        <div className="mt-4 h-52"><LineChart data={(summary?.trend || []).map((point: any) => ({ label: new Date(point.timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: range === '24h' ? 'numeric' : undefined }), value: point.amount_minor / 100 }))} ariaLabel="Manual payment entry totals in naira" /></div>
      </CardContent></Card>
      <AdminResourceWorkbench kind="billing_payments" title="Manual payment ledger" description="Amounts are stored as integer kobo. Every record requires NGN and a reason, and is audited with its creator and timestamp. Entries are append-only." statuses={['recorded']} appendOnly fields={[{ key: 'amount_minor', label: 'Amount (kobo)', type: 'number', required: true }, { key: 'currency', label: 'Currency', required: true }, { key: 'reference', label: 'Reference' }, { key: 'reason', label: 'Reason', type: 'long', required: true }]} />
      <AdminResourceWorkbench kind="subscriptions" title="Subscriptions" description="Persisted subscription records. Automatic billing and provider sync are unavailable." statuses={['active', 'paused', 'cancelled']} fields={[{ key: 'customer', label: 'Customer', required: true }, { key: 'plan', label: 'Plan', required: true }, { key: 'amount_minor', label: 'Amount (minor units)', type: 'number' }, { key: 'provider_reference', label: 'Provider reference' }]} />
      <Card className="border-line shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Billing integration status</CardTitle>
          <CardDescription>
            Billing, payments, refunds, subscriptions, and wallet data are not yet
            implemented in the backend and are not exposed through the admin API.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <Icon name="attach_money" className="h-12 w-12 text-muted-foreground" />
            <Badge variant="outline">Not supported yet</Badge>
            <p className="text-sm text-muted-foreground max-w-md">
              Revenue tracking, transaction history, refunds, and payment-provider
              configuration will be added once the billing service and API are available.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
