'use client';

import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { AdminResourceWorkbench } from '@/components/admin-resource-workbench';

export default function ChirpAgentPage() {
  return (
    <div className="space-y-5">
      <DashboardLayoutHeader
        title="ChirpAgent"
        description="Manage persisted workflow definitions. Execution remains unavailable until a workflow runner is integrated."
      />

      <AdminResourceWorkbench kind="agent_workflows" title="Workflow definitions" description="Persist workflow definitions and enablement state. Execution traces and dry runs are not implemented by the current agent service." statuses={['enabled', 'disabled']} fields={[{ key: 'description', label: 'Description', type: 'long' }, { key: 'steps', label: 'Step names (comma separated)' }]} />
      <Card className="border-line shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Execution traces and test runs</CardTitle>
          <CardDescription>
            This backend has no ChirpAgent execution service, run traces, or dry-run endpoint.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <Icon name="robot" className="h-12 w-12 text-muted-foreground" />
            <Badge variant="outline">Not supported yet</Badge>
            <p className="text-sm text-muted-foreground max-w-md">
              Workflow definitions can be managed above. This view will show real per-step statuses and timings when the runner writes those records.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
