'use client';

import { DashboardLayoutHeader } from '@/components/top-nav';
import { AdminResourceWorkbench } from '@/components/admin-resource-workbench';

export default function ChirpPartnerPage() {
  return (
    <div className="space-y-6">
      <DashboardLayoutHeader
        title="ChirpPartner"
        description="Manage persisted partner directory and order records. No external fulfilment provider is connected."
      />
      <AdminResourceWorkbench kind="partners" title="Partners" description="Partner directory records stored by Chirp." fields={[{ key: 'contact', label: 'Contact' }, { key: 'email', label: 'Email', type: 'email' }, { key: 'reference', label: 'Reference' }]} />
      <AdminResourceWorkbench kind="partner_orders" title="Order records" description="Persist order references for review. The current service has no fulfilment states or payment integration, so order advancement is not offered." statuses={['recorded']} fields={[{ key: 'partner', label: 'Partner' }, { key: 'reference', label: 'Reference', required: true }, { key: 'amount_minor', label: 'Amount (minor units)', type: 'number' }]} />
    </div>
  );
}
