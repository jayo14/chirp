'use client';

import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';

export default function ChirpPartnerPage() {
  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="ChirpPartner"
        description="Manage partner institutions, orders, and fulfillment."
      />

      <Card>
        <CardHeader>
          <CardTitle>Partner Orders</CardTitle>
          <CardDescription>
            ChirpPartner orders, partner institutions, and fulfillment tracking are not
            yet implemented in the backend and are not exposed through the admin API.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <Icon name="handshake" className="h-12 w-12 text-muted-foreground" />
            <Badge variant="outline">Not yet implemented</Badge>
            <p className="text-sm text-muted-foreground max-w-md">
              Partner onboarding, order management, and fulfillment will be added once
              the partner service and API are available.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
