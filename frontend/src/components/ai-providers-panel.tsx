'use client';

import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import * as React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { StatusDot } from '@/components/status-dot';
import { SecretField } from '@/components/secret-field';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';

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

export function AIProvidersPanel() {
  const { toast } = useToast();
  const [accounts, setAccounts] = React.useState<AIAccount[]>([]);
  const [chain, setChain] = React.useState<ChainRow[]>([]);
  const [kinds, setKinds] = React.useState<Kind[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [form, setForm] = React.useState({ kind: 'gemini', name: '', api_key: '', base_url: '' });

  const load = React.useCallback(async () => {
    try {
      const [a, r, k] = await Promise.all([backend.aiProviders(), backend.aiRouting(), backend.aiCatalog()]);
      setAccounts(a); setChain(r.chain); setKinds(k);
    } catch (error) {
      toast({ title: 'Could not load AI providers', description: error instanceof Error ? error.message : 'Try again.', type: 'error' });
    } finally { setLoading(false); }
  }, [toast]);
  React.useEffect(() => { void load(); }, [load]);

  async function run(key: string, fn: () => Promise<unknown>, success: string) {
    setBusy(key);
    try { await fn(); await load(); toast({ title: success, type: 'success' }); }
    catch (error) { toast({ title: 'Action failed', description: error instanceof Error ? error.message : 'Try again.', type: 'error' }); }
    finally { setBusy(null); }
  }

  const kind = kinds.find((k) => k.kind === form.kind);

  async function addProvider(event: React.FormEvent) {
    event.preventDefault();
    setBusy('add');
    try {
      const created: AIAccount = await backend.addAIProvider({ kind: form.kind, api_key: form.api_key, name: form.name || undefined, base_url: form.base_url || undefined });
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
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Failover chain</CardTitle>
            <CardDescription>Requests try models top to bottom. A failing model rests with growing back-off, then the next one takes over. Images only go to vision-capable models.</CardDescription>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="min-h-11" disabled={busy !== null || chain.length < 2} onClick={() => void run('rank', () => backend.autoRankAIModels(), 'Models ranked automatically')}><Icon name="auto_awesome" className="mr-2 h-4 w-4" />Auto-rank</Button>
            <Button className="min-h-11" onClick={() => setAdding((v) => !v)}><Icon name="add" className="mr-2 h-4 w-4" />Add provider</Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {adding && (
            <form onSubmit={addProvider} className="grid gap-3 rounded-2xl border border-border shadow-card p-4 md:grid-cols-2">
              <label className="text-sm font-medium">Provider
                <Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v, base_url: '' })}>
                  <SelectTrigger className="mt-1 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{kinds.map((k) => <SelectItem key={k.kind} value={k.kind}>{k.label}</SelectItem>)}</SelectContent>
                </Select>
              </label>
              <label className="text-sm font-medium">Label (optional)
                <Input className="mt-1" value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={kind?.label} />
              </label>
              <SecretField label="API key" value={form.api_key} onChange={(v) => setForm({ ...form, api_key: v })} placeholder="Paste key; it is encrypted and never shown again" />
              {(kind?.needs_base_url || form.kind !== 'gemini') && (
                <label className="text-sm font-medium">Base URL {kind?.needs_base_url ? '' : '(optional)'}
                  <Input className="mt-1" value={form.base_url} onChange={(e) => setForm({ ...form, base_url: e.target.value })} placeholder={kind?.base_url ?? 'https://host/v1'} required={kind?.needs_base_url} />
                </label>
              )}
              <div className="flex items-center gap-3 md:col-span-2">
                <Button type="submit" className="min-h-11" disabled={busy === 'add' || form.api_key.length < 8}>{busy === 'add' ? 'Discovering and testing models…' : 'Connect and test models'}</Button>
                <p className="text-sm text-muted-foreground">Lists the key&apos;s models, runs a real request against the best candidates, and enables the ones that work.</p>
              </div>
            </form>
          )}
          {loading ? <div className="h-20 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" /> : chain.length === 0 ? (
            <p className="text-sm text-muted-foreground">No provider models are enabled. Add a provider and key to start; until then the server environment configuration is used.</p>
          ) : (
            <ol className="space-y-2">
              {chain.map((m, i) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border shadow-card p-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-6 text-center text-sm font-semibold tabular-nums">{i + 1}</span>
                    <div className="min-w-0">
                      <p className="break-all font-medium">{m.model_id}</p>
                      <p className="text-sm text-muted-foreground">{m.provider}{m.probe_latency_ms != null ? ` · ${m.probe_latency_ms} ms` : ''} · {m.success_count} ok / {m.failure_count} failed</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {m.supports_vision && <Badge variant="outline">Vision</Badge>}
                    {m.manual && <Badge variant="outline">Manual order</Badge>}
                    <StatusDot status={m.cooling_down ? 'away' : 'online'} label={m.cooling_down ? 'Resting after failure' : 'Ready'} />
                    <Button variant="outline" size="icon" className="h-11 w-11" aria-label={`Move ${m.model_id} earlier`} disabled={busy !== null || i === 0} onClick={() => move(i, -1)}><Icon name="arrow_upward" className="h-4 w-4" /></Button>
                    <Button variant="outline" size="icon" className="h-11 w-11" aria-label={`Move ${m.model_id} later`} disabled={busy !== null || i === chain.length - 1} onClick={() => move(i, 1)}><Icon name="arrow_downward" className="h-4 w-4" /></Button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      {accounts.map((a) => (
        <Card key={a.id}>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{a.name} <span className="text-sm font-normal text-muted-foreground">· {a.label} · key {a.key_hint}</span></CardTitle>
              <CardDescription>{a.last_error ? <span role="alert">{a.last_error}</span> : a.last_synced_at ? `Models checked ${new Date(a.last_synced_at).toLocaleString()}` : 'Not checked yet'}</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="min-h-11" disabled={busy !== null} onClick={() => void run(`sync-${a.id}`, () => backend.syncAIProvider(a.id), 'Models re-checked')}><Icon name="sync" className="mr-2 h-4 w-4" />{busy === `sync-${a.id}` ? 'Checking…' : 'Rediscover & test'}</Button>
              <Button variant="outline" className="min-h-11" disabled={busy !== null} onClick={() => void run(`en-${a.id}`, () => backend.updateAIProvider(a.id, { enabled: !a.enabled }), a.enabled ? 'Provider paused' : 'Provider resumed')}>{a.enabled ? 'Pause' : 'Resume'}</Button>
              <Button variant="outline" className="min-h-11" disabled={busy !== null} onClick={() => { if (window.confirm(`Remove ${a.name} and its stored key?`)) void run(`del-${a.id}`, () => backend.deleteAIProvider(a.id), 'Provider removed'); }}>Remove</Button>
            </div>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-line">
              {a.models.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="break-all text-sm font-medium">{m.model_id}</p>
                    <p className="text-xs text-muted-foreground">{m.probe_ok === false ? `Check failed: ${m.last_error ?? 'no response'}` : m.probe_ok ? `Verified${m.probe_latency_ms != null ? ` · ${m.probe_latency_ms} ms` : ''}` : 'Not verified'}{m.supports_vision ? ' · vision' : ''}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" className="min-h-10" disabled={busy !== null} onClick={() => void run(`t-${m.id}`, () => backend.testAIModel(m.id), 'Model tested')}>Test</Button>
                    <Button variant={m.enabled ? 'secondary' : 'outline'} className="min-h-10" aria-pressed={m.enabled} disabled={busy !== null} onClick={() => void run(`m-${m.id}`, () => backend.updateAIModel(m.id, { enabled: !m.enabled }), m.enabled ? 'Model disabled' : 'Model enabled')}>{m.enabled ? 'Enabled' : 'Enable'}</Button>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
