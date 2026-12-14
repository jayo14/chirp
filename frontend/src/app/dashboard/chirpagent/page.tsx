'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EntityPanel } from '@/components/entity-panel';
import { StatusDot } from '@/components/status-dot';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';

interface Workflow { id: string; name: string; description?: string; steps: Array<{ action: string }>; enabled: boolean; interval_minutes?: number | null; last_run_at?: string | null }
interface Run { id: string; workflow: string; status: string; dry_run: boolean; triggered_by: string; started_at: string; finished_at?: string; error?: string; step_results: Array<{ step: number; action: string; status: string; detail: string; duration_ms?: number }> }
interface ActionInfo { action: string; description: string }

const tone = (s: string): 'online' | 'away' | 'offline' => (s === 'succeeded' ? 'online' : s === 'failed' ? 'offline' : 'away');

export default function ChirpAgentPage() {
  const { toast } = useToast();
  const [tick, setTick] = React.useState(0);
  const [goal, setGoal] = React.useState('');
  const [plan, setPlan] = React.useState<ActionInfo[] | null>(null);
  const [planning, setPlanning] = React.useState(false);
  const [lastRun, setLastRun] = React.useState<Run | null>(null);
  const actionsQuery = useQuery({ queryKey: ['agent-actions'], queryFn: () => backend.agentActions() as Promise<ActionInfo[]>, staleTime: 10 * 60_000 }); // a fixed registry
  const actions = actionsQuery.data ?? [];
  React.useEffect(() => { if (actionsQuery.error) toast({ title: 'Could not load available actions', type: 'error' }); }, [actionsQuery.error, toast]);

  const loadWorkflows = React.useCallback(async () => {
    const items: Workflow[] = await backend.listWorkflows();
    return { items, page: 1, total: items.length, total_pages: 1 };
  }, []);
  const loadRuns = React.useCallback((page: number) => backend.listAgentRuns({ page }), []);
  const describe = (a: string) => actions.find((x) => x.action === a)?.description ?? a;

  return (
    <div className="space-y-6">
      <DashboardLayoutHeader title="ChirpAgent" description="Automations built from Chirp's own actions. Always try a dry run first: it reports what would change without changing anything." />

      <Card>
        <CardHeader><CardTitle>Ask AI for a plan</CardTitle><CardDescription>Describe a goal; the AI proposes steps from the built-in actions. Nothing is saved or run until you create the workflow yourself.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <form className="flex gap-2" onSubmit={async (e) => {
            e.preventDefault(); setPlanning(true);
            try { const r = await backend.planWorkflow(goal); setPlan(r.steps); if (!r.steps.length) toast({ title: 'No built-in action fits that goal', type: 'error' }); }
            catch { toast({ title: 'AI planner unavailable', type: 'error' }); }
            finally { setPlanning(false); }
          }}>
            <Input className="flex-1" aria-label="Goal" minLength={5} maxLength={500} required value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Keep the class informed about overdue work" />
            <Button type="submit" disabled={planning}>{planning ? 'Planning…' : 'Suggest steps'}</Button>
          </form>
          {plan && plan.length > 0 && <ol className="list-decimal pl-5 text-sm">{plan.map((s) => <li key={s.action}>{s.description}</li>)}</ol>}
        </CardContent>
      </Card>

      <EntityPanel<Workflow>
        title="Workflows" description="A workflow runs its steps in order and stops at the first failure." load={loadWorkflows} onChanged={() => setTick((t) => t + 1)}
        columns={[
          { header: 'Name', render: (w) => <div><div className="font-medium">{w.name}</div>{w.description && <div className="text-xs text-muted-foreground">{w.description}</div>}</div> },
          { header: 'Steps', render: (w) => <ol className="list-decimal pl-4 text-xs">{w.steps.map((s, i) => <li key={i}>{describe(s.action)}</li>)}</ol> },
          { header: 'Status', render: (w) => <Badge variant="outline">{w.enabled ? 'enabled' : 'disabled'}</Badge> },
          { header: 'Schedule', render: (w) => (w.interval_minutes ? `Every ${w.interval_minutes % 1440 === 0 ? `${w.interval_minutes / 1440} day(s)` : w.interval_minutes % 60 === 0 ? `${w.interval_minutes / 60} hour(s)` : `${w.interval_minutes} min`}` : 'Manual') },
          { header: 'Last run', render: (w) => (w.last_run_at ? new Date(w.last_run_at).toLocaleString() : 'Never') },
        ]}
        createLabel="New workflow"
        createFields={[
          { key: 'name', label: 'Name', required: true }, { key: 'description', label: 'Description', type: 'textarea' },
          { key: 'interval', label: 'Run automatically', type: 'select', options: [{ label: 'Manual only', value: '' }, { label: 'Every hour', value: '60' }, { label: 'Every 6 hours', value: '360' }, { label: 'Every day', value: '1440' }] },
          { key: 'step1', label: 'Step 1', type: 'select', required: true, options: actions.map((a) => ({ label: a.description, value: a.action })) },
          { key: 'step2', label: 'Step 2 (optional)', type: 'select', options: actions.map((a) => ({ label: a.description, value: a.action })) },
          { key: 'step3', label: 'Step 3 (optional)', type: 'select', options: actions.map((a) => ({ label: a.description, value: a.action })) },
        ]}
        onCreate={(p) => backend.createWorkflow({ name: p.name, description: p.description, steps: [p.step1, p.step2, p.step3].filter(Boolean).map((action) => ({ action })), interval_minutes: p.interval ? Number(p.interval) : null })}
        rowActions={(w) => [
          { label: 'Dry run', run: async () => { const r = await backend.runWorkflow(w.id, true); setLastRun(r); }, success: 'Dry run finished' },
          { label: 'Run now', hidden: !w.enabled, confirm: 'This performs the real actions (messages may be sent).', run: async () => { const r = await backend.runWorkflow(w.id, false); setLastRun(r); }, success: 'Workflow run finished' },
          { label: w.interval_minutes ? 'Make manual' : 'Run every day', run: () => backend.updateWorkflow(w.id, { interval_minutes: w.interval_minutes ? null : 1440 }), success: 'Schedule updated' },
          { label: w.enabled ? 'Disable' : 'Enable', run: () => backend.updateWorkflow(w.id, { enabled: !w.enabled }) },
          { label: 'Delete', danger: true, confirm: `Delete “${w.name}” and its run history?`, run: () => backend.deleteWorkflow(w.id), success: 'Workflow deleted' },
        ]}
        emptyText="No workflows yet."
      />

      {lastRun && (
        <Card>
          <CardHeader><CardTitle>Result: {lastRun.workflow}{lastRun.dry_run ? ' (dry run)' : ''}</CardTitle><CardDescription>{lastRun.error ?? 'All steps completed.'}</CardDescription></CardHeader>
          <CardContent><ol className="space-y-2">{lastRun.step_results.map((s) => (
            <li key={s.step} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-sm">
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
