'use client';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import * as React from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { FRESH } from '@/lib/query-client';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { TrendChart } from '@/components/dashboard/trend-chart';
import { EntityPanel, naira } from '@/components/entity-panel';
import { WalletPanel } from '@/components/wallet-panel';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';

interface Txn { id: string; kind: 'payment' | 'refund'; amount_minor: number; customer?: string; reference?: string; reason: string; created_by: string; created_at: string }
interface Sub { id: string; customer: string; plan: string; amount_minor: number; interval: string; status: string; allowed_next: string[]; current_period_end: string }

export default function BillingPage() {
  const [range, setRange] = React.useState<'24h' | '7d' | '30d'>('30d');
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const summaryQuery = useQuery({ queryKey: ['billing-summary', range], queryFn: () => backend.billingOverview(range), placeholderData: keepPreviousData, ...FRESH.fast });
  const summary: any = summaryQuery.isPlaceholderData ? null : summaryQuery.data; // never show another range's totals
  React.useEffect(() => {
    if (summaryQuery.error) toast({ title: 'Could not load billing summary', description: summaryQuery.error instanceof Error ? summaryQuery.error.message : 'Try again.', type: 'error' });
  }, [summaryQuery.error, toast]);

  const loadTxns = React.useCallback((page: number, kind: string) => backend.listTransactions({ page, ...(kind ? { kind } : {}) }), []);
  const loadSubs = React.useCallback((page: number, status: string) => backend.listSubscriptions({ page, ...(status ? { status } : {}) }), []);
  // A recorded payment, refund or renewal changes the totals and the other list too.
  const changed = () => { void queryClient.invalidateQueries({ queryKey: ['billing-summary'] }); void queryClient.invalidateQueries({ queryKey: ['entity'] }); };
  const dash = (v: unknown) => (summary ? v : '—');

  return (
    <div className="space-y-6">
      <DashboardLayoutHeader
        title="Billing & Payments"
        description="An append-only ledger of payments and refunds, plus subscriptions. Entries are recorded by admins; no payment provider is connected, so nothing here is reconciled against a bank or gateway."
        actions={<div className="flex gap-1 rounded-xl border border-border p-1" aria-label="Date range">{(['24h', '7d', '30d'] as const).map((v) => <Button key={v} variant={range === v ? 'secondary' : 'ghost'} className=" px-3" aria-pressed={range === v} onClick={() => setRange(v)}>{v}</Button>)}</div>}
      />
      <Tabs defaultValue="summary" className="space-y-5">
        <TabsList>
          <TabsTrigger value="summary">Summary</TabsTrigger>
          <TabsTrigger value="transactions">Transactions</TabsTrigger>
          <TabsTrigger value="subscriptions">Subscriptions</TabsTrigger>
        </TabsList>
        <TabsContent value="summary" className="space-y-5">
      <Card>
        <CardHeader><CardTitle>Ledger summary</CardTitle><CardDescription>Net = payments minus refunds recorded in the selected range.</CardDescription></CardHeader>
        <CardContent>
          <StatStrip cols="grid-cols-2 lg:grid-cols-4">
            <StatCard title="Payments" value={dash(summary && naira(summary.payments_minor)) as string} icon="attach_money" />
            <StatCard title="Refunds" value={dash(summary && naira(summary.refunds_minor)) as string} icon="undo" />
            <StatCard title="Net" value={dash(summary && naira(summary.net_minor)) as string} icon="account_balance" />
            <StatCard title="Monthly recurring" value={dash(summary && naira(summary.monthly_recurring_minor)) as string} icon="autorenew" subtitle={summary ? `${summary.active_subscriptions} active subscription(s)` : undefined} />
          </StatStrip>
          <div className="mt-4 h-52"><TrendChart label="Net amount" color="var(--status-online)" hourly={range === '24h'} format={(v) => naira(Math.round(v * 100))} data={(summary?.trend ?? []).map((p: any) => ({ timestamp: p.timestamp, value: p.amount_minor / 100 }))} /></div>
        </CardContent>
      </Card>

        </TabsContent>
        <TabsContent value="transactions" className="space-y-5">
      <EntityPanel<Txn>
        title="Transactions" description="Corrections are made by adding a refund, never by editing history." load={loadTxns} onChanged={changed}
        filters={[{ label: 'Payments', value: 'payment' }, { label: 'Refunds', value: 'refund' }]}
        columns={[
          { header: 'Date', render: (t) => new Date(t.created_at).toLocaleString() },
          { header: 'Type', render: (t) => <Badge variant="outline">{t.kind}</Badge> },
          { header: 'Amount', render: (t) => <span className={t.kind === 'refund' ? 'text-red-700' : ''}>{t.kind === 'refund' ? '−' : ''}{naira(t.amount_minor)}</span> },
          { header: 'Customer', render: (t) => t.customer ?? '—' },
          { header: 'Reference', render: (t) => <span className="font-mono text-xs">{t.reference ?? '—'}</span> },
          { header: 'Reason', render: (t) => t.reason },
          { header: 'By', render: (t) => <span className="text-xs text-muted-foreground">{t.created_by}</span> },
        ]}
        createLabel="Record payment"
        createFields={[
          { key: 'amount_minor', label: 'Amount (₦)', type: 'naira', required: true }, { key: 'customer', label: 'Customer' },
          { key: 'reference', label: 'Reference', help: 'Must be unique, e.g. a bank transfer reference.' }, { key: 'reason', label: 'Reason', type: 'textarea', required: true },
        ]}
        onCreate={(payload) => backend.recordTransaction({ ...payload, kind: 'payment' })}
        rowActions={(t) => [{
          label: 'Refund', danger: true, hidden: t.kind !== 'payment',
          confirm: `Refund part or all of ${naira(t.amount_minor)}. The total refunded cannot exceed the payment.`,
          fields: [{ key: 'amount_minor', label: 'Refund amount (₦)', type: 'naira', required: true }, { key: 'reason', label: 'Reason', type: 'textarea', required: true }],
          run: (_r, v) => backend.recordTransaction({ ...v, kind: 'refund', related_id: t.id }), success: 'Refund recorded',
        }]}
        emptyText="No transactions recorded yet."
      />

        </TabsContent>
        <TabsContent value="subscriptions" className="space-y-5">
      <EntityPanel<Sub>
        title="Subscriptions" description="Renewing records the payment in the ledger and extends the paid period in one step." load={loadSubs} onChanged={changed}
        filters={['active', 'paused', 'cancelled'].map((s) => ({ label: s, value: s }))}
        columns={[
          { header: 'Customer', render: (s) => <span className="font-medium">{s.customer}</span> },
          { header: 'Plan', render: (s) => `${s.plan} · ${s.interval}` },
          { header: 'Price', render: (s) => naira(s.amount_minor) },
          { header: 'Paid until', render: (s) => new Date(s.current_period_end).toLocaleDateString() },
          { header: 'Status', render: (s) => <Badge variant="outline">{s.status}</Badge> },
        ]}
        createLabel="New subscription"
        createFields={[
          { key: 'customer', label: 'Customer', required: true }, { key: 'plan', label: 'Plan', required: true },
          { key: 'amount_minor', label: 'Price per period (₦)', type: 'naira', required: true },
          { key: 'interval', label: 'Billing period', type: 'select', initial: 'monthly', required: true, options: [{ label: 'Monthly', value: 'monthly' }, { label: 'Termly', value: 'termly' }, { label: 'Yearly', value: 'yearly' }] },
        ]}
        onCreate={(payload) => backend.createSubscription(payload)}
        rowActions={(s) => [
          { label: 'Record renewal', hidden: s.status !== 'active' || s.amount_minor <= 0, fields: [{ key: 'reference', label: 'Payment reference' }], run: (_r, v) => backend.renewSubscription(s.id, v.reference as string | undefined), success: 'Renewal recorded' },
          { label: 'Pause', hidden: !s.allowed_next.includes('paused'), run: () => backend.transitionSubscription(s.id, 'paused') },
          { label: 'Resume', hidden: s.status !== 'paused', run: () => backend.transitionSubscription(s.id, 'active') },
          { label: 'Cancel', danger: true, hidden: !s.allowed_next.includes('cancelled'), confirm: 'A cancelled subscription cannot be reactivated.', run: () => backend.transitionSubscription(s.id, 'cancelled') },
        ]}
        emptyText="No subscriptions."
      />
        </TabsContent>
      </Tabs>
      <WalletPanel />
    </div>
  );
}
