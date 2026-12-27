'use client';

import * as React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Badge } from '@/components/ui/badge';
import { EntityPanel, naira } from '@/components/entity-panel';
import { PrintRequestsPanel } from '@/components/print-requests-panel';
import { backend } from '@/lib/api';

interface Partner { id: string; name: string; contact_name?: string; email?: string; phone?: string; status: string; order_count: number }
interface Order { id: string; partner: string; reference: string; description?: string; amount_minor: number; status: string; allowed_next: string[]; cancel_reason?: string; created_at: string }

const when = (v?: string | null) => (v ? new Date(v).toLocaleDateString() : '—');

export default function ChirpPartnerPage() {
  const [partners, setPartners] = React.useState<Partner[]>([]);
  const [tick, setTick] = React.useState(0);
  const loadPartners = React.useCallback(async (page: number) => {
    const data = await backend.listPartners({ page });
    setPartners(data.items);
    return data;
  }, []);
  const loadOrders = React.useCallback((page: number, status: string) => backend.listPartnerOrders({ page, ...(status ? { status } : {}) }), []);
  const activePartners = partners.filter((p) => p.status === 'active');

  return (
    <div className="space-y-6">
      <DashboardLayoutHeader title="ChirpPartner" description="Partner directory and orders. Orders move through requested, confirmed and fulfilled (or cancelled with a reason); every change is audited." />
      <EntityPanel<Partner>
        title="Partners" description="Businesses and institutions Chirp works with." load={loadPartners} onChanged={() => setTick((t) => t + 1)}
        columns={[
          { header: 'Name', render: (p) => <span className="font-medium">{p.name}</span> },
          { header: 'Contact', render: (p) => <span>{[p.contact_name, p.email, p.phone].filter(Boolean).join(' · ') || '—'}</span> },
          { header: 'Orders', render: (p) => p.order_count },
          { header: 'Status', render: (p) => <Badge variant="outline">{p.status}</Badge> },
        ]}
        createLabel="Add partner"
        createFields={[
          { key: 'name', label: 'Name', required: true }, { key: 'contact_name', label: 'Contact person' },
          { key: 'email', label: 'Email', type: 'email' }, { key: 'phone', label: 'Phone' }, { key: 'notes', label: 'Notes', type: 'textarea' },
        ]}
        onCreate={(payload) => backend.createPartner(payload)}
        rowActions={(p) => [{
          label: p.status === 'active' ? 'Deactivate' : 'Activate', danger: p.status === 'active',
          confirm: p.status === 'active' ? 'Inactive partners cannot receive new orders. Existing orders are unaffected.' : undefined,
          run: () => backend.updatePartner(p.id, { status: p.status === 'active' ? 'inactive' : 'active' }),
        }]}
        emptyText="No partners yet. Add the first one to start recording orders."
      />
      <EntityPanel<Order>
        title="Orders" refreshKey={tick} load={loadOrders} filters={['requested', 'confirmed', 'fulfilled', 'cancelled'].map((s) => ({ label: s, value: s }))}
        columns={[
          { header: 'Reference', render: (o) => <span className="font-mono text-xs">{o.reference}</span> },
          { header: 'Partner', render: (o) => o.partner },
          { header: 'Amount', render: (o) => naira(o.amount_minor) },
          { header: 'Status', render: (o) => <span><Badge variant="outline">{o.status}</Badge>{o.cancel_reason ? <span className="ml-2 text-xs text-muted-foreground">{o.cancel_reason}</span> : null}</span> },
          { header: 'Placed', render: (o) => when(o.created_at) },
        ]}
        createLabel="New order"
        createFields={[
          { key: 'partner_id', label: 'Partner', type: 'select', required: true, options: activePartners.map((p) => ({ label: p.name, value: p.id })) },
          { key: 'reference', label: 'Order reference', required: true }, { key: 'amount_minor', label: 'Amount (₦)', type: 'naira', required: true },
          { key: 'description', label: 'Description', type: 'textarea' },
        ]}
        onCreate={(payload) => backend.createPartnerOrder(payload)}
        rowActions={(o) => [
          { label: 'Confirm', hidden: !o.allowed_next.includes('confirmed'), run: () => backend.transitionPartnerOrder(o.id, { status: 'confirmed' }), success: 'Order confirmed' },
          { label: 'Mark fulfilled', hidden: !o.allowed_next.includes('fulfilled'), confirm: 'This cannot be undone.', run: () => backend.transitionPartnerOrder(o.id, { status: 'fulfilled' }), success: 'Order fulfilled' },
          { label: 'Cancel', danger: true, hidden: !o.allowed_next.includes('cancelled'), fields: [{ key: 'reason', label: 'Reason', required: true, type: 'textarea' }],
            run: (_r, v) => backend.transitionPartnerOrder(o.id, { status: 'cancelled', reason: String(v.reason) }), success: 'Order cancelled' },
        ]}
        emptyText="No orders recorded."
      />
      <PrintRequestsPanel />
    </div>
  );
}
