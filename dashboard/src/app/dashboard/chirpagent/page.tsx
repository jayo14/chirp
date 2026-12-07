'use client';

import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';

export default function ChirpAgentPage() {
  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="ChirpAgent"
        description="Configure and monitor autonomous AI agents that act on class assignments."
      />

      <Card>
        <CardHeader>
          <CardTitle>Agent Management</CardTitle>
          <CardDescription>
            ChirpAgent (autonomous agent creation, scheduling, and oversight) is not yet
            implemented in the backend and is not exposed through the admin API.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <Icon name="robot" className="h-12 w-12 text-muted-foreground" />
            <Badge variant="outline">Not yet implemented</Badge>
            <p className="text-sm text-muted-foreground max-w-md">
              Agent definitions, schedules, and oversight controls will be added here
              once the corresponding backend service and API are available.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
