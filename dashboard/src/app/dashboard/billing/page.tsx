'use client';

import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';

export default function BillingPage() {
  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="Billing & Payments"
        description="Manage transactions, revenue, wallets, and payment providers."
      />

      <Card>
        <CardHeader>
          <CardTitle>Transactions & Revenue</CardTitle>
          <CardDescription>
            Billing, payments, refunds, subscriptions, and wallet data are not yet
            implemented in the backend and are not exposed through the admin API.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <Icon name="attach_money" className="h-12 w-12 text-muted-foreground" />
            <Badge variant="outline">Not yet implemented</Badge>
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
