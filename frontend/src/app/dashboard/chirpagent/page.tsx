'use client';

import * as React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EntityPanel } from '@/components/entity-panel';
import { StatusDot } from '@/components/status-dot';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';

interface Workflow { id: string; name: string; description?: string; steps: Array<{ action: string }>; enabled: boolean; last_run_at?: string | null }
interface Run { id: string; workflow: string; status: string; dry_run: boolean; triggered_by: string; started_at: string; finished_at?: string; error?: string; step_results: Array<{ step: number; action: string; status: string; detail: string; duration_ms?: number }> }
interface ActionInfo { action: string; description: string }

const tone = (s: string): 'online' | 'away' | 'offline' => (s === 'succeeded' ? 'online' : s === 'failed' ? 'offline' : 'away');

export default function ChirpAgentPage() {
  const { toast } = useToast();
  const [actions, setActions] = React.useState<ActionInfo[]>([]);
  const [tick, setTick] = React.useState(0);
  const [lastRun, setLastRun] = React.useState<Run | null>(null);
  React.useEffect(() => { backend.agentActions().then(setActions).catch(() => toast({ title: 'Could not load available actions', type: 'error' })); }, [toast]);

  const loadWorkflows = React.useCallback(async () => {
    const items: Workflow[] = await backend.listWorkflows();
    return { items, page: 1, total: items.length, total_pages: 1 };
  }, []);
  const loadRuns = React.useCallback((page: number) => backend.listAgentRuns({ page }), []);
  const describe = (a: string) => actions.find((x) => x.action === a)?.description ?? a;

  return (
    <div className="space-y-6">
      <DashboardLayoutHeader title="ChirpAgent" description="Automations built from Chirp's own actions. Always try a dry run first: it reports what would change without changing anything." />

      <EntityPanel<Workflow>
        title="Workflows" description="A workflow runs its steps in order and stops at the first failure." load={loadWorkflows} onChanged={() => setTick((t) => t + 1)}
        columns={[
          { header: 'Name', render: (w) => <div><div className="font-medium">{w.name}</div>{w.description && <div className="text-xs text-muted-foreground">{w.description}</div>}</div> },
          { header: 'Steps', render: (w) => <ol className="list-decimal pl-4 text-xs">{w.steps.map((s, i) => <li key={i}>{describe(s.action)}</li>)}</ol> },
          { header: 'Status', render: (w) => <Badge variant="outline">{w.enabled ? 'enabled' : 'disabled'}</Badge> },
          { header: 'Last run', render: (w) => (w.last_run_at ? new Date(w.last_run_at).toLocaleString() : 'Never') },
        ]}
        createLabel="New workflow"
        createFields={[
          { key: 'name', label: 'Name', required: true }, { key: 'description', label: 'Description', type: 'textarea' },
          { key: 'step1', label: 'Step 1', type: 'select', required: true, options: actions.map((a) => ({ label: a.description, value: a.action })) },
          { key: 'step2', label: 'Step 2 (optional)', type: 'select', options: actions.map((a) => ({ label: a.description, value: a.action })) },
          { key: 'step3', label: 'Step 3 (optional)', type: 'select', options: actions.map((a) => ({ label: a.description, value: a.action })) },
        ]}
        onCreate={(p) => backend.createWorkflow({ name: p.name, description: p.description, steps: [p.step1, p.step2, p.step3].filter(Boolean).map((action) => ({ action })) })}
        rowActions={(w) => [
          { label: 'Dry run', run: async () => { const r = await backend.runWorkflow(w.id, true); setLastRun(r); }, success: 'Dry run finished' },
          { label: 'Run now', hidden: !w.enabled, confirm: 'This performs the real actions (messages may be sent).', run: async () => { const r = await backend.runWorkflow(w.id, false); setLastRun(r); }, success: 'Workflow run finished' },
          { label: w.enabled ? 'Disable' : 'Enable', run: () => backend.updateWorkflow(w.id, { enabled: !w.enabled }) },
          { label: 'Delete', danger: true, confirm: `Delete “${w.name}” and its run history?`, run: () => backend.deleteWorkflow(w.id), success: 'Workflow deleted' },
        ]}
        emptyText="No workflows yet."
      />

      {lastRun && (
        <Card>
          <CardHeader><CardTitle>Result: {lastRun.workflow}{lastRun.dry_run ? ' (dry run)' : ''}</CardTitle><CardDescription>{lastRun.error ?? 'All steps completed.'}</CardDescription></CardHeader>
          <CardContent><ol className="space-y-2">{lastRun.step_results.map((s) => (
            <li key={s.step} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3 text-sm">
              <span><strong>{s.step}.</strong> {describe(s.action)} — {s.detail}</span><StatusDot status={tone(s.status)} label={s.status} />
            </li>))}</ol></CardContent>
        </Card>
      )}

      <EntityPanel<Run>
        title="Run history" refreshKey={tick} load={loadRuns}
        columns={[
          { header: 'Started', render: (r) => new Date(r.started_at).toLocaleString() },
          { header: 'Workflow', render: (r) => r.workflow },
          { header: 'Mode', render: (r) => <Badge variant="outline">{r.dry_run ? 'dry run' : 'live'}</Badge> },
          { header: 'Result', render: (r) => <StatusDot status={tone(r.status)} label={r.status} /> },
          { header: 'Steps', render: (r) => <ul className="text-xs">{r.step_results.map((s) => <li key={s.step}>{s.step}. {s.status}{s.duration_ms != null ? ` (${s.duration_ms} ms)` : ''}</li>)}</ul> },
          { header: 'By', render: (r) => <span className="text-xs text-muted-foreground">{r.triggered_by}</span> },
        ]}
        emptyText="No runs yet. Try a dry run above."
      />
    </div>
  );
}
