'use client';

import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';

export default function AIPage() {
  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="AI Operations"
        description="Manage AI providers, fallback configuration, prompts, and usage analytics."
      />

      <Card>
        <CardHeader>
          <CardTitle>Provider Configuration</CardTitle>
          <CardDescription>
            AI provider, model, and fallback-chain configuration is managed server-side
            and is not yet exposed through the admin API.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <Icon name="smart_toy" className="h-12 w-12 text-muted-foreground" />
            <Badge variant="outline">Not yet exposed via API</Badge>
            <p className="text-sm text-muted-foreground max-w-md">
              Configure the primary provider, fallback models, and base URL in the
              backend environment. A settings endpoint for these values is planned.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Prompt & System Instructions</CardTitle>
        </CardHeader>
        <CardContent className="p-6 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <Icon name="description" className="h-12 w-12 text-muted-foreground" />
            <Badge variant="outline">Not yet exposed via API</Badge>
            <p className="text-sm text-muted-foreground max-w-md">
              Assignment classification and extraction prompts are defined in the
              backend code and are not yet editable from this console.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Usage & Performance</CardTitle>
        </CardHeader>
        <CardContent className="p-6 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <Icon name="analytics" className="h-12 w-12 text-muted-foreground" />
            <Badge variant="outline">Not yet exposed via API</Badge>
            <p className="text-sm text-muted-foreground max-w-md">
              Token usage, success rate, and per-model analytics require a metrics
              endpoint that is not yet implemented.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
