'use client';

import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FRESH } from '@/lib/query-client';
import { ArrowDown, ArrowUp, ChevronDown, Eye, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Empty } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/dialog-form';
import { SecretField } from '@/components/secret-field';
import { BrandLogo } from '@/components/brand-logo';
import { modelBrand, providerBrand, shortModelName } from '@/lib/ai-brands';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { cn } from '@/lib/utils';

interface AIModelRow {
  id: string; account_id: string; model_id: string; score: number; supports_vision: boolean; enabled: boolean;
  priority: number; manual: boolean; probe_ok: boolean | null; probe_latency_ms: number | null; last_error: string | null;
  cooling_down: boolean; success_count: number; failure_count: number;
}
interface AIAccount {
  id: string; kind: string; label: string; name: string; base_url: string | null; key_hint: string; enabled: boolean;
  last_synced_at: string | null; last_error: string | null; models: AIModelRow[];
}
interface ChainRow extends AIModelRow { provider: string; kind: string }
interface Kind { kind: string; label: string; base_url: string | null; needs_base_url: boolean }

function Pill({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'muted'; children: React.ReactNode }) {
  const tones = {
    ok: 'bg-chirp-soft text-chirp-forest',
    warn: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
    bad: 'bg-destructive/10 text-destructive',
    muted: 'bg-muted text-muted-foreground',
  };
  return <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium', tones[tone])}><span className="size-1.5 rounded-full bg-current" />{children}</span>;
}

/** Model tile with its maker's logo; the serving provider's logo sits in the corner when it differs. */
function ModelTile({ modelId, kind }: { modelId: string; kind?: string }) {
  const model = modelBrand(modelId);
  const host = providerBrand(kind);
  return (
    <span className="relative inline-block shrink-0">
      <BrandLogo brand={model ?? host} fallback={modelId} size="md" />
      {host && model && host.name !== model.name && <BrandLogo brand={host} fallback={host.name} size="sm" className="absolute -bottom-1.5 -right-1.5 !size-[18px] rounded-md ring-2 ring-card" />}
    </span>
  );
}

export function AIProvidersPanel() {
  const { toast } = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [removing, setRemoving] = React.useState<AIAccount | null>(null);
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
  const [form, setForm] = React.useState({ kind: 'openai', name: '', api_key: '', base_url: '' });

  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['ai-providers'],
    queryFn: async () => {
      const [accounts, routing, kinds] = await Promise.all([backend.aiProviders(), backend.aiRouting(), backend.aiCatalog()]);
      return { accounts: accounts as AIAccount[], chain: routing.chain as ChainRow[], kinds: kinds as Kind[] };
    },
    ...FRESH.fast, // cooldown and failure counts change as requests run
  });
  const accounts = query.data?.accounts ?? [];
  const chain = query.data?.chain ?? [];
  const kinds = query.data?.kinds ?? [];
  const loading = query.isPending;
  React.useEffect(() => {
    if (query.error) toast({ title: 'Could not load AI providers', description: query.error instanceof Error ? query.error.message : 'Try again.', type: 'error' });
  }, [query.error, toast]);
  // Changing providers also changes what the environment-backstop and usage views show.
  const load = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['ai-providers'] }),
    queryClient.invalidateQueries({ queryKey: ['ai-config'] }),
  ]);

  async function run(key: string, fn: () => Promise<unknown>, success: string) {
    setBusy(key);
    try { await fn(); await load(); toast({ title: success, type: 'success' }); }
    catch (error) { toast({ title: 'Action failed', description: error instanceof Error ? error.message : 'Try again.', type: 'error' }); }
    finally { setBusy(null); }
  }

  const kind = kinds.find((k) => k.kind === form.kind);
  const needsUrl = Boolean(kind?.needs_base_url);

  async function addProvider(event: React.FormEvent) {
    event.preventDefault();
    setBusy('add');
    try {
      const created: AIAccount = await backend.addAIProvider({ kind: form.kind, api_key: form.api_key, name: form.name || undefined, base_url: needsUrl ? form.base_url || undefined : undefined });
      const working = created.models.filter((m) => m.enabled).length;
      toast({ title: `${created.name} connected`, description: `${created.models.length} models found; ${working} verified and enabled by priority.`, type: working ? 'success' : 'error' });
      setForm({ kind: form.kind, name: '', api_key: '', base_url: '' }); setAdding(false); await load();
    } catch (error) {
      toast({ title: 'Provider was not added', description: error instanceof Error ? error.message : 'Check the key and try again.', type: 'error' });
    } finally { setBusy(null); }
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= chain.length) return;
    const ids = chain.map((m) => m.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void run('order', () => backend.reorderAIModels(ids), 'Priority saved');
  }

  return (
    <div className="space-y-6">
      {/* ── Failover chain ─────────────────────────────── */}
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl space-y-1">
            <CardTitle>Failover chain</CardTitle>
            <CardDescription>Chirp tries models from top to bottom. A failing model rests with a growing back-off, then the next one takes over. Images only go to vision-capable models.</CardDescription>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" disabled={busy !== null || chain.length < 2} onClick={() => void run('rank', () => backend.autoRankAIModels(), 'Models ranked automatically')}><Sparkles className="size-4" />Auto-rank</Button>
            <Button onClick={() => setAdding(true)}><Plus className="size-4" />Add provider</Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
          ) : chain.length === 0 ? (
            <Empty icon="bolt" title="No models in the chain yet" description="Add a provider and API key. Until then Chirp uses the server environment configuration shown below." action={<Button onClick={() => setAdding(true)}><Plus className="size-4" />Add provider</Button>} />
          ) : (
            <ol className="space-y-2">
              {chain.map((m, i) => (
                <li key={m.id} className="flex items-center gap-3 rounded-xl border border-border bg-background p-3 transition-colors hover:bg-muted/40">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
                  <ModelTile modelId={m.model_id} kind={m.kind} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold" title={m.model_id}>{shortModelName(m.model_id)}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {m.provider}{m.probe_latency_ms != null ? ` · ${m.probe_latency_ms} ms` : ''} · {m.success_count} ok / {m.failure_count} failed
                    </p>
                  </div>
                  <div className="hidden items-center gap-2 md:flex">
                    {m.supports_vision && <Badge variant="outline"><Eye className="size-3" />Vision</Badge>}
                    {m.manual && <Badge variant="outline">Manual</Badge>}
                  </div>
                  {m.cooling_down ? <Pill tone="warn">Resting</Pill> : <Pill tone="ok">Ready</Pill>}
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon" aria-label={`Move ${m.model_id} earlier`} disabled={busy !== null || i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button>
                    <Button variant="ghost" size="icon" aria-label={`Move ${m.model_id} later`} disabled={busy !== null || i === chain.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      {/* ── Connected providers ────────────────────────── */}
      {accounts.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground">Connected providers</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {accounts.map((a) => {
              const open = expanded[a.id] ?? false;
              const enabled = a.models.filter((m) => m.enabled).length;
              return (
                <Card key={a.id} className="flex flex-col">
                  <CardHeader className="flex-row items-start gap-3 space-y-0">
                    <BrandLogo brand={providerBrand(a.kind)} fallback={a.name} size="lg" />
                    <div className="min-w-0 flex-1">
                      <CardTitle className="truncate text-base">{a.name}</CardTitle>
                      <p className="truncate text-xs text-muted-foreground">{a.label} · key {a.key_hint}</p>
                    </div>
                    {!a.enabled ? <Pill tone="muted">Paused</Pill> : a.last_error ? <Pill tone="bad">Error</Pill> : <Pill tone="ok">Active</Pill>}
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col gap-4">
                    <p className="text-xs text-muted-foreground">
                      {a.last_error ? <span role="alert" className="text-destructive">{a.last_error}</span> : a.last_synced_at ? `${enabled} of ${a.models.length} models enabled · checked ${new Date(a.last_synced_at).toLocaleString()}` : 'Not checked yet'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void run(`sync-${a.id}`, () => backend.syncAIProvider(a.id), 'Models re-checked')}><RefreshCw className={cn('size-3.5', busy === `sync-${a.id}` && 'animate-spin')} />{busy === `sync-${a.id}` ? 'Checking…' : 'Rediscover & test'}</Button>
                      <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void run(`en-${a.id}`, () => backend.updateAIProvider(a.id, { enabled: !a.enabled }), a.enabled ? 'Provider paused' : 'Provider resumed')}>{a.enabled ? 'Pause' : 'Resume'}</Button>
                      <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={busy !== null} onClick={() => setRemoving(a)}><Trash2 className="size-3.5" />Remove</Button>
                    </div>
                    <button type="button" aria-expanded={open} onClick={() => setExpanded((s) => ({ ...s, [a.id]: !open }))} className="mt-auto flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm font-medium transition-colors hover:bg-muted/50">
                      <span>{a.models.length} models</span>
                      <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
                    </button>
                    {open && (
                      <ul className="-mt-1 divide-y divide-border rounded-xl border border-border">
                        {a.models.map((m) => (
                          <li key={m.id} className="flex items-center gap-3 p-3">
                            <ModelTile modelId={m.model_id} kind={a.kind} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium" title={m.model_id}>{shortModelName(m.model_id)}</p>
                              <p className={cn('truncate text-xs', m.probe_ok === false ? 'text-destructive' : 'text-muted-foreground')}>
                                {m.probe_ok === false ? `Check failed: ${m.last_error ?? 'no response'}` : m.probe_ok ? `Verified${m.probe_latency_ms != null ? ` · ${m.probe_latency_ms} ms` : ''}` : 'Not verified'}{m.supports_vision ? ' · vision' : ''}
                              </p>
                            </div>
                            <Button variant="ghost" size="sm" disabled={busy !== null} onClick={() => void run(`t-${m.id}`, () => backend.testAIModel(m.id), 'Model tested')}>Test</Button>
                            <Switch aria-label={`${m.enabled ? 'Disable' : 'Enable'} ${m.model_id}`} checked={m.enabled} disabled={busy !== null} onCheckedChange={(next) => void run(`m-${m.id}`, () => backend.updateAIModel(m.id, { enabled: next }), next ? 'Model enabled' : 'Model disabled')} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* ── Add provider ───────────────────────────────── */}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-w-lg">
          <form onSubmit={addProvider} className="space-y-5">
            <DialogHeader>
              <DialogTitle>Add a provider</DialogTitle>
              <DialogDescription>Paste an API key. Chirp lists the key&apos;s models, runs a real request against the best ones and enables those that work.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label>Provider</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Provider">
                {kinds.map((k) => {
                  const selected = k.kind === form.kind;
                  return (
                    <button key={k.kind} type="button" role="radio" aria-checked={selected} onClick={() => setForm({ ...form, kind: k.kind, base_url: '' })}
                      className={cn('flex items-center gap-2.5 rounded-xl border p-2.5 text-left text-sm font-medium outline-none transition-all focus-visible:ring-4 focus-visible:ring-ring/25', selected ? 'border-primary bg-chirp-soft/60 ring-1 ring-primary' : 'border-border hover:bg-muted/50')}>
                      <BrandLogo brand={providerBrand(k.kind)} fallback={k.label} size="sm" />
                      <span className="truncate">{k.label.replace(/ \(OpenAI-compatible\)/, '')}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <SecretField label="API key" value={form.api_key} onChange={(v) => setForm({ ...form, api_key: v })} placeholder="Paste key; it is encrypted and never shown again" />
            {needsUrl && (
              <div className="space-y-1.5">
                <Label htmlFor="ai-base-url">Base URL</Label>
                <Input id="ai-base-url" value={form.base_url} required onChange={(e) => setForm({ ...form, base_url: e.target.value })} placeholder="https://host/v1" />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="ai-label">Label <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <Input id="ai-label" value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={kind?.label} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
              <Button type="submit" disabled={busy === 'add' || form.api_key.length < 8 || (needsUrl && !form.base_url)}>{busy === 'add' ? 'Testing models…' : 'Connect and test'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(removing)}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove ${removing?.name ?? 'provider'}?`}
        description="Its stored key and models are deleted. Requests move to the next model in the chain."
        confirmLabel="Remove provider"
        loading={busy !== null}
        onConfirm={async () => { if (removing) { await run(`del-${removing.id}`, () => backend.deleteAIProvider(removing.id), 'Provider removed'); setRemoving(null); } }}
      />
    </div>
  );
}
