'use client';

import * as React from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronDown, Clock, FlaskConical, Play, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Empty } from '@/components/ui/empty';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/dialog-form';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { backend } from '@/lib/api';
import { ACTION_META, SCHEDULES, TEMPLATES, actionMeta, scheduleLabel, type Template } from '@/lib/agent-catalog';
import { useToast } from '@/lib/hooks';
import { FRESH } from '@/lib/query-client';
import { cn } from '@/lib/utils';

interface Workflow { id: string; name: string; description?: string | null; steps: Array<{ action: string }>; enabled: boolean; interval_minutes?: number | null; last_run_at?: string | null }
interface StepResult { step: number; action: string; status: string; detail: string; duration_ms?: number }
interface Run { id: string; workflow_id?: string; workflow: string | null; status: string; dry_run: boolean; triggered_by: string; started_at: string; finished_at?: string; error?: string | null; step_results: StepResult[] }
interface ActionInfo { action: string; description: string }

const runTone = (s: string) => (s === 'succeeded' ? 'text-chirp-forest bg-chirp-soft' : s === 'failed' ? 'text-destructive bg-destructive/10' : 'text-muted-foreground bg-muted');
const when = (v?: string | null) => (v ? new Date(v).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Never');

function StatusPill({ status }: { status: string }) {
  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize', runTone(status))}>{status}</span>;
}

/** The ordered steps of a workflow as a compact chain. */
function StepChain({ steps }: { steps: string[] }) {
  return (
    <ol className="flex flex-wrap items-center gap-1.5">
      {steps.map((action, i) => {
        const meta = actionMeta(action);
        return (
          <React.Fragment key={`${action}-${i}`}>
            {i > 0 && <span aria-hidden="true" className="text-muted-foreground/60">→</span>}
            <li className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2 py-1 text-xs font-medium"><Icon name={meta.icon} className="size-3.5 text-chirp-forest" />{meta.label}</li>
          </React.Fragment>
        );
      })}
    </ol>
  );
}

function RunDetail({ run }: { run: Run }) {
  return (
    <ol className="space-y-2">
      {run.step_results.map((s) => (
        <li key={s.step} className="flex items-start justify-between gap-3 rounded-xl border border-border p-3 text-sm">
          <div className="min-w-0">
            <p className="font-medium">{s.step}. {actionMeta(s.action).label}</p>
            <p className="mt-0.5 break-words text-muted-foreground">{s.detail || '—'}</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1"><StatusPill status={s.status} />{s.duration_ms != null && <span className="text-xs text-muted-foreground">{s.duration_ms} ms</span>}</div>
        </li>
      ))}
    </ol>
  );
}

export default function ChirpAgentPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<Run | null>(null);
  const [builder, setBuilder] = React.useState<{ name: string; description: string; schedule: string; steps: string[] } | null>(null);
  const [deleting, setDeleting] = React.useState<Workflow | null>(null);
  const [live, setLive] = React.useState<Workflow | null>(null);
  const [goal, setGoal] = React.useState('');
  const [plan, setPlan] = React.useState<string[] | null>(null);
  const [openRun, setOpenRun] = React.useState<string | null>(null);

  const actionsQuery = useQuery({ queryKey: ['agent', 'actions'], queryFn: () => backend.agentActions() as Promise<ActionInfo[]>, staleTime: 10 * 60_000 }); // a fixed registry
  const workflowsQuery = useQuery({ queryKey: ['agent', 'workflows'], queryFn: () => backend.listWorkflows() as Promise<Workflow[]>, ...FRESH.fast });
  const runsQuery = useQuery({ queryKey: ['agent', 'runs'], queryFn: async () => ((await backend.listAgentRuns({ page: 1 })).items ?? []) as Run[], placeholderData: keepPreviousData, ...FRESH.fast });
  const actions = actionsQuery.data ?? [];
  const workflows = workflowsQuery.data ?? [];
  const runs = runsQuery.data ?? [];
  React.useEffect(() => { if (workflowsQuery.error) toast({ title: 'Could not load workflows', type: 'error' }); }, [workflowsQuery.error, toast]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['agent'] });
  const fail = (e: unknown, title: string) => toast({ title, description: e instanceof Error ? e.message : 'Try again.', type: 'error' });

  async function act(key: string, fn: () => Promise<unknown>, success?: string, failure = 'Action failed') {
    setBusy(key);
    try { await fn(); if (success) toast({ title: success, type: 'success' }); await refresh(); }
    catch (e) { fail(e, failure); }
    finally { setBusy(null); }
  }

  const run = (w: Workflow, dry: boolean) => act(`${dry ? 'dry' : 'run'}-${w.id}`, async () => { setResult(await backend.runWorkflow(w.id, dry)); }, dry ? 'Dry run finished: nothing was changed' : 'Workflow ran', dry ? 'Dry run failed' : 'Run failed');

  const create = (body: { name: string; description?: string; steps: string[]; interval_minutes: number | null; enabled: boolean }, success: string) =>
    act('create', () => backend.createWorkflow({ ...body, steps: body.steps.map((action) => ({ action })) }), success, 'Workflow was not created');

  const existing = new Set(workflows.map((w) => w.name));
  const scheduled = workflows.filter((w) => w.enabled && w.interval_minutes).length;
  const lastRun = runs[0];

  async function suggest(e: React.FormEvent) {
    e.preventDefault(); setBusy('plan'); setPlan(null);
    try {
      const r = await backend.planWorkflow(goal);
      const steps = (r.steps as ActionInfo[]).map((s) => s.action);
      setPlan(steps);
      if (!steps.length) toast({ title: 'No built-in action fits that goal', description: 'Try describing a recurring chore, like chasing reviews or tidying overdue work.', type: 'error' });
    } catch { toast({ title: 'AI planner unavailable', description: 'You can still build a workflow by hand.', type: 'error' }); }
    finally { setBusy(null); }
  }

  return (
    <div className="space-y-6">
      <DashboardLayoutHeader
        title="ChirpAgent"
        description="Automations that run Chirp's own actions in order, on demand or on a schedule. Every workflow can be dry-run first."
        actions={<Button onClick={() => setBuilder({ name: '', description: '', schedule: 'manual', steps: [] })}><Plus className="size-4" />New workflow</Button>}
      />

      <StatStrip cols="sm:grid-cols-3">
        <StatCard title="Workflows" value={workflows.length.toLocaleString()} subtitle={`${workflows.filter((w) => w.enabled).length} switched on`} icon="workflow" />
        <StatCard title="Running on a schedule" value={scheduled.toLocaleString()} subtitle="Enabled with a schedule" icon="schedule" />
        <StatCard title="Last run" value={lastRun ? <span className="text-lg capitalize">{lastRun.status}</span> : '—'} subtitle={lastRun ? `${lastRun.workflow ?? 'Workflow'} · ${when(lastRun.started_at)}` : 'No runs yet'} icon="history" />
      </StatStrip>

      <Tabs defaultValue="workflows" className="space-y-5">
        <TabsList>
          <TabsTrigger value="workflows">Workflows</TabsTrigger>
          <TabsTrigger value="history">Run history</TabsTrigger>
          <TabsTrigger value="actions">Building blocks</TabsTrigger>
        </TabsList>

        {/* ── Workflows ─────────────────────────────── */}
        <TabsContent value="workflows" className="space-y-6">
          {workflowsQuery.isPending ? (
            <div className="grid gap-4 lg:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}</div>
          ) : workflows.length === 0 ? (
            <Empty icon="workflow" title="No workflows yet" description="Start from a template below, describe a goal to the AI planner, or build one step by step." />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {workflows.map((w) => (
                <Card key={w.id} className="flex flex-col">
                  <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">{w.name}</CardTitle>
                      {w.description && <CardDescription className="mt-1 line-clamp-2">{w.description}</CardDescription>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch aria-label={`${w.enabled ? 'Switch off' : 'Switch on'} ${w.name}`} checked={w.enabled} disabled={busy !== null} onCheckedChange={(next) => void act(`en-${w.id}`, () => backend.updateWorkflow(w.id, { enabled: next }), next ? 'Workflow switched on' : 'Workflow switched off')} />
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`More actions for ${w.name}`}><Icon name="more_vert" className="size-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent>
                          {SCHEDULES.map((s) => (
                            <DropdownMenuItem key={s.value} onClick={() => void act(`sch-${w.id}`, () => backend.updateWorkflow(w.id, { interval_minutes: s.value === 'manual' ? null : Number(s.value) }), 'Schedule updated')}>
                              <Clock className="size-4 text-muted-foreground" />{s.label}{(w.interval_minutes ? String(w.interval_minutes) : 'manual') === s.value && <span className="ml-auto text-xs text-muted-foreground">current</span>}
                            </DropdownMenuItem>
                          ))}
                          <DropdownMenuItem className="text-destructive" onClick={() => setDeleting(w)}><Trash2 className="size-4" />Delete workflow</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col gap-4">
                    <StepChain steps={w.steps.map((s) => s.action)} />
                    <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5"><Clock className="size-3.5" />{scheduleLabel(w.interval_minutes)}</span>
                      <span>Last run: {when(w.last_run_at)}</span>
                      {!w.enabled && <Badge variant="outline">Switched off</Badge>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void run(w, true)}><FlaskConical className="size-3.5" />{busy === `dry-${w.id}` ? 'Checking…' : 'Dry run'}</Button>
                      <Button size="sm" disabled={busy !== null || !w.enabled} title={w.enabled ? undefined : 'Switch the workflow on to run it for real'} onClick={() => setLive(w)}><Play className="size-3.5" />Run now</Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* Templates */}
          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold">Start from a template</h2>
              <p className="text-sm text-muted-foreground">Templates are added switched off. Dry-run one to see what it would do, then switch it on.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {TEMPLATES.map((t: Template) => {
                const added = existing.has(t.name);
                return (
                  <Card key={t.name} className="flex flex-col p-4">
                    <div className="flex items-center gap-2.5">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-chirp-soft text-chirp-forest"><Icon name={t.icon} className="size-[18px]" /></span>
                      <p className="font-heading text-sm font-extrabold">{t.name}</p>
                    </div>
                    <p className="mt-2 flex-1 text-sm text-muted-foreground">{t.description}</p>
                    <p className="mt-3 text-xs text-muted-foreground">{t.steps.length} step{t.steps.length > 1 ? 's' : ''} · {t.schedule}</p>
                    <Button variant="outline" size="sm" className="mt-3" disabled={added || busy !== null} onClick={() => void create({ name: t.name, description: t.description, steps: t.steps, interval_minutes: t.interval_minutes, enabled: false }, `“${t.name}” added. Dry-run it, then switch it on.`)}>{added ? 'Added' : <><Plus className="size-3.5" />Add</>}</Button>
                  </Card>
                );
              })}
            </div>
          </section>

          {/* AI planner */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base"><Sparkles className="size-4 text-chirp-forest" />Describe a goal</CardTitle>
              <CardDescription>The AI proposes steps from the building blocks. Nothing is saved until you add the workflow.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form className="flex flex-col gap-2 sm:flex-row" onSubmit={suggest}>
                <Input aria-label="Goal" className="flex-1" minLength={5} maxLength={500} required value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Keep the class informed about overdue work" />
                <Button type="submit" disabled={busy === 'plan'}>{busy === 'plan' ? 'Planning…' : 'Suggest steps'}</Button>
              </form>
              {plan && plan.length > 0 && (
                <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
                  <StepChain steps={plan} />
                  <Button size="sm" disabled={busy !== null} onClick={() => setBuilder({ name: goal.slice(0, 60), description: goal, schedule: 'manual', steps: plan })}>Review and create</Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Run history ───────────────────────────── */}
        <TabsContent value="history">
          <Card>
            <CardContent className="p-0">
              {runsQuery.isPending ? <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
                : runs.length === 0 ? <div className="p-6"><Empty icon="history" title="No runs yet" description="Dry-run a workflow from the Workflows tab and its result appears here." /></div>
                : (
                  <ul className="divide-y divide-border">
                    {runs.map((r) => {
                      const open = openRun === r.id;
                      return (
                        <li key={r.id}>
                          <button type="button" aria-expanded={open} onClick={() => setOpenRun(open ? null : r.id)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-muted/40">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold">{r.workflow ?? 'Deleted workflow'}</p>
                              <p className="truncate text-xs text-muted-foreground">{when(r.started_at)} · by {r.triggered_by}</p>
                            </div>
                            <Badge variant="outline">{r.dry_run ? 'Dry run' : 'Live'}</Badge>
                            <StatusPill status={r.status} />
                            <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
                          </button>
                          {open && <div className="space-y-2 px-5 pb-4">{r.error && <p role="alert" className="text-sm text-destructive">{r.error}</p>}<RunDetail run={r} /></div>}
                        </li>
                      );
                    })}
                  </ul>
                )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Building blocks ───────────────────────── */}
        <TabsContent value="actions">
          <div className="grid gap-3 sm:grid-cols-2">
            {(actions.length ? actions : Object.keys(ACTION_META).map((a) => ({ action: a, description: ACTION_META[a].summary }))).map((a) => {
              const meta = actionMeta(a.action, a.description);
              return (
                <Card key={a.action} className="flex items-start gap-3 p-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-chirp-soft text-chirp-forest"><Icon name={meta.icon} className="size-5" /></span>
                  <div>
                    <p className="font-heading text-sm font-extrabold">{meta.label}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{meta.summary || a.description}</p>
                  </div>
                </Card>
              );
            })}
          </div>
          <p className="mt-4 text-sm text-muted-foreground">Workflows are chains of these actions. They run in order and stop at the first failure, so later steps never act on a broken earlier one.</p>
        </TabsContent>
      </Tabs>

      {/* Run result */}
      <Dialog open={Boolean(result)} onOpenChange={(o) => !o && setResult(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{result?.workflow ?? 'Workflow'} · {result?.dry_run ? 'dry run' : 'live run'}</DialogTitle>
            <DialogDescription>{result?.error ?? (result?.dry_run ? 'Nothing was changed. This is what the workflow would do.' : 'All steps completed.')}</DialogDescription>
          </DialogHeader>
          {result && <RunDetail run={result} />}
          <DialogFooter><Button onClick={() => setResult(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog open={Boolean(live)} onOpenChange={(o) => !o && setLive(null)} variant="default" title={`Run “${live?.name ?? ''}” now?`} description="This performs the real actions, and messages may be sent to WhatsApp. Run a dry run first if you are unsure." confirmLabel="Run now" loading={busy !== null}
        onConfirm={async () => { if (live) { const w = live; setLive(null); await run(w, false); } }} />
      <ConfirmDialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)} title={`Delete “${deleting?.name ?? ''}”?`} description="The workflow and its run history are removed. This cannot be undone." confirmLabel="Delete workflow" loading={busy !== null}
        onConfirm={async () => { if (deleting) { const w = deleting; setDeleting(null); await act(`del-${w.id}`, () => backend.deleteWorkflow(w.id), 'Workflow deleted'); } }} />

      {/* Builder */}
      <Dialog open={Boolean(builder)} onOpenChange={(o) => !o && setBuilder(null)}>
        <DialogContent className="max-w-xl">
          {builder && (
            <form className="space-y-5" onSubmit={async (e) => {
              e.preventDefault();
              await create({ name: builder.name.trim(), description: builder.description.trim() || undefined, steps: builder.steps, interval_minutes: builder.schedule === 'manual' ? null : Number(builder.schedule), enabled: false }, 'Workflow created and switched off. Dry-run it, then switch it on.');
              setBuilder(null);
            }}>
              <DialogHeader>
                <DialogTitle>New workflow</DialogTitle>
                <DialogDescription>Pick the actions in the order they should run. It is created switched off.</DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5"><Label htmlFor="wf-name">Name</Label><Input id="wf-name" required minLength={2} maxLength={200} value={builder.name} onChange={(e) => setBuilder({ ...builder, name: e.target.value })} placeholder="e.g. Friday review nudge" /></div>
              <div className="space-y-1.5"><Label htmlFor="wf-desc">Description <span className="font-normal text-muted-foreground">(optional)</span></Label><Textarea id="wf-desc" rows={2} maxLength={2000} value={builder.description} onChange={(e) => setBuilder({ ...builder, description: e.target.value })} /></div>
              <div className="space-y-1.5">
                <Label>Run automatically</Label>
                <Select value={builder.schedule} onValueChange={(v) => setBuilder({ ...builder, schedule: v })}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{SCHEDULES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Steps</Label>
                {builder.steps.length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">No steps yet. Add at least one.</p>}
                <ol className="space-y-2">
                  {builder.steps.map((a, i) => {
                    const meta = actionMeta(a);
                    const swap = (to: number) => { const next = [...builder.steps]; [next[i], next[to]] = [next[to], next[i]]; setBuilder({ ...builder, steps: next }); };
                    return (
                      <li key={`${a}-${i}`} className="flex items-center gap-2 rounded-xl border border-border p-2.5">
                        <span className="grid size-6 place-items-center rounded-full bg-muted text-xs font-semibold tabular-nums">{i + 1}</span>
                        <Icon name={meta.icon} className="size-4 text-chirp-forest" />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{meta.label}</span>
                        <Button type="button" variant="ghost" size="icon" aria-label="Move earlier" disabled={i === 0} onClick={() => swap(i - 1)}><ArrowUp className="size-4" /></Button>
                        <Button type="button" variant="ghost" size="icon" aria-label="Move later" disabled={i === builder.steps.length - 1} onClick={() => swap(i + 1)}><ArrowDown className="size-4" /></Button>
                        <Button type="button" variant="ghost" size="icon" aria-label="Remove step" onClick={() => setBuilder({ ...builder, steps: builder.steps.filter((_, n) => n !== i) })}><X className="size-4" /></Button>
                      </li>
                    );
                  })}
                </ol>
                <Select value="" onValueChange={(v) => v && setBuilder({ ...builder, steps: [...builder.steps, v] })}>
                  <SelectTrigger className="w-full" aria-label="Add a step"><SelectValue placeholder="Add a step…" /></SelectTrigger>
                  <SelectContent>{(actions.length ? actions.map((a) => a.action) : Object.keys(ACTION_META)).map((a) => <SelectItem key={a} value={a}>{actionMeta(a).label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setBuilder(null)}>Cancel</Button>
                <Button type="submit" disabled={busy === 'create' || builder.steps.length === 0 || builder.name.trim().length < 2}>{busy === 'create' ? 'Creating…' : 'Create workflow'}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
