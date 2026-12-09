'use client';

import * as React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { StatusDot } from '@/components/status-dot';
import { AdminResourceWorkbench } from '@/components/admin-resource-workbench';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { useVisiblePolling } from '@/lib/hooks/use-visible-polling';

interface ProviderConfig {
  id: string;
  provider: string;
  model?: string | null;
  endpoint?: string | null;
  configured: boolean;
  mock?: boolean;
}

interface AIOperations {
  primary: ProviderConfig;
  fallbacks: ProviderConfig[];
  fallback_configuration_valid: boolean;
}

export default function AIPage() {
  const [config, setConfig] = React.useState<AIOperations | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [testing, setTesting] = React.useState(false);
  const [testResult, setTestResult] = React.useState<{ latency_ms: number } | null>(null);
  const [fallbackOrder, setFallbackOrder] = React.useState<string[]>([]);
  const [savedFallbackOrder, setSavedFallbackOrder] = React.useState<string[]>([]);
  const [savingOrder, setSavingOrder] = React.useState(false);
  const [usageRange, setUsageRange] = React.useState<'24h' | '7d' | '30d'>('30d');
  const [usageSummary, setUsageSummary] = React.useState<any>(null);
  const [usageRows, setUsageRows] = React.useState<any[]>([]);
  const [usageSearch, setUsageSearch] = React.useState('');
  const [usagePage, setUsagePage] = React.useState(1);
  const [usageTotal, setUsageTotal] = React.useState(0);
  const [usageRefresh, setUsageRefresh] = React.useState(0);
  const [usageLoading, setUsageLoading] = React.useState(true);
  useVisiblePolling(() => setUsageRefresh((value) => value + 1), 30000);
  const { toast } = useToast();

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const data = await backend.getAIOperations();
      setConfig(data);
      const order = (data.fallbacks || []).map((provider: ProviderConfig) => provider.id);
      setFallbackOrder(order); setSavedFallbackOrder(order);
    } catch (error) {
      toast({ title: 'Could not load AI configuration', description: error instanceof Error ? error.message : 'Try again.', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  React.useEffect(() => { void load(); }, [load]);

  React.useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(() => {
      setUsageLoading(true);
      Promise.all([backend.aiUsageSummary(usageRange), backend.listAIUsage({ search: usageSearch || undefined, page: usagePage, page_size: 20 })])
        .then(([summary, result]) => { if (alive) { setUsageSummary(summary); setUsageRows(result.items || []); setUsageTotal(result.total || 0); } })
        .catch((error) => { if (alive) toast({ title: 'AI usage data could not be loaded', description: error instanceof Error ? error.message : 'Try again.', type: 'error' }); })
        .finally(() => { if (alive) setUsageLoading(false); });
    }, 180);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [usageRange, usageSearch, usagePage, usageRefresh, toast]);

  async function testConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await backend.testAIProvider();
      setTestResult({ latency_ms: result.latency_ms });
      toast({ title: 'AI provider responded', description: `Real provider request completed in ${result.latency_ms} ms.`, type: 'success' });
    } catch (error) {
      toast({ title: 'AI provider test failed', description: error instanceof Error ? error.message : 'Check the provider configuration and retry.', type: 'error' });
    } finally {
      setTesting(false);
    }
  }

  const providers = config ? [config.primary, ...fallbackOrder.map((id) => config.fallbacks.find((item) => item.id === id)).filter((item): item is ProviderConfig => Boolean(item))] : [];
  const orderChanged = fallbackOrder.join('|') !== savedFallbackOrder.join('|');
  function moveFallback(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= fallbackOrder.length) return;
    const next = [...fallbackOrder]; [next[index], next[nextIndex]] = [next[nextIndex], next[index]]; setFallbackOrder(next);
  }
  async function saveFallbackOrder() {
    setSavingOrder(true);
    try { await backend.updateAIFallbackOrder(fallbackOrder); setSavedFallbackOrder([...fallbackOrder]); toast({ title: 'Fallback order saved', description: 'The backend will use this order for subsequent provider calls.', type: 'success' }); }
    catch (error) { toast({ title: 'Fallback order was not saved', description: error instanceof Error ? error.message : 'Try again.', type: 'error' }); }
    finally { setSavingOrder(false); }
  }

  return (
    <div className="space-y-6">
      <DashboardLayoutHeader
        title="AI Operations"
        description="Inspect the active server-side provider configuration and test the primary provider with a real request."
        actions={<Button variant="outline" className="min-h-11" onClick={testConnection} disabled={testing || loading || !config?.primary.configured || config.primary.mock}><Icon name="bolt" className="mr-2 h-4 w-4" />{testing ? 'Testing…' : 'Test connection'}</Button>}
      />

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div><CardTitle>Provider fallback order</CardTitle><CardDescription>Primary remains first; fallback order is persisted and applied by the backend. Credentials are never returned to this page.</CardDescription></div>
          {orderChanged && <Button className="min-h-11" onClick={() => void saveFallbackOrder()} disabled={savingOrder}>{savingOrder ? 'Saving…' : 'Save order'}</Button>}
        </CardHeader>
        <CardContent>
          {loading ? <div className="h-24 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" aria-label="Loading AI provider configuration" /> : !config ? <p role="alert" className="text-sm text-muted-foreground">Provider configuration is unavailable. Refresh to try again.</p> : (
            <div className="space-y-3">
              {!config.fallback_configuration_valid && <p role="alert" className="rounded-lg border border-status-away/40 bg-status-away/10 p-3 text-sm">The fallback configuration could not be parsed. Check the backend environment value.</p>}
              {providers.map((provider, index) => (
                <div key={`${provider.provider}-${index}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-chirp-soft text-chirp-forest"><Icon name={provider.mock ? 'science' : 'smart_toy'} className="h-5 w-5" /></span>
                    <div className="min-w-0">
                      <p className="font-semibold">{index === 0 ? 'Primary' : `Fallback ${index}`} · {provider.provider}</p>
                      <p className="break-all text-sm text-muted-foreground">{provider.model || 'Model not specified'}{provider.endpoint ? ` · ${provider.endpoint}` : ''}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2"><StatusDot status={provider.mock ? 'away' : provider.configured ? 'online' : 'offline'} label={provider.mock ? 'Mock provider' : provider.configured ? 'Credential configured' : 'Credential missing'} /><Badge variant="outline">{index === 0 ? 'Primary' : `Fallback ${index}`}</Badge>{index > 1 && <Button variant="outline" size="icon" className="h-11 w-11" aria-label={`Move ${provider.provider} earlier`} onClick={() => moveFallback(index - 2, -1)}><Icon name="arrow_upward" className="h-4 w-4" /></Button>}{index > 0 && index < providers.length - 1 && <Button variant="outline" size="icon" className="h-11 w-11" aria-label={`Move ${provider.provider} later`} onClick={() => moveFallback(index - 1, 1)}><Icon name="arrow_downward" className="h-4 w-4" /></Button>}</div>
                </div>
              ))}
              {testResult && <p role="status" className="text-sm text-chirp-forest">Latest successful connection check: {testResult.latency_ms} ms.</p>}
            </div>
          )}
        </CardContent>
      </Card>

      <Card><CardHeader className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle>AI usage</CardTitle><CardDescription>Actual provider request metadata. No prompts or model responses are stored in this log.</CardDescription></div><div className="flex gap-1 rounded-lg border border-line p-1">{(['24h', '7d', '30d'] as const).map((value) => <Button key={value} variant={usageRange === value ? 'secondary' : 'ghost'} className="min-h-10 px-3" aria-pressed={usageRange === value} onClick={() => setUsageRange(value)}>{value}</Button>)}</div></CardHeader><CardContent>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><div className="rounded-lg border border-line p-4"><p className="text-sm text-muted-foreground">Requests</p><p className="font-heading text-2xl font-bold tabular-nums">{usageLoading ? '—' : usageSummary?.request_count?.toLocaleString() ?? '0'}</p></div><div className="rounded-lg border border-line p-4"><p className="text-sm text-muted-foreground">Input tokens</p><p className="font-heading text-2xl font-bold tabular-nums">{usageLoading ? '—' : usageSummary?.input_tokens?.toLocaleString() ?? '0'}</p></div><div className="rounded-lg border border-line p-4"><p className="text-sm text-muted-foreground">Output tokens</p><p className="font-heading text-2xl font-bold tabular-nums">{usageLoading ? '—' : usageSummary?.output_tokens?.toLocaleString() ?? '0'}</p></div><div className="rounded-lg border border-line p-4"><p className="text-sm text-muted-foreground">Successful / failed</p><p className="font-heading text-2xl font-bold tabular-nums">{usageLoading ? '—' : `${usageSummary?.successful_requests ?? 0} / ${usageSummary?.failed_requests ?? 0}`}</p></div></div>
        <p className="mt-3 text-sm text-muted-foreground">{usageSummary?.token_counts_complete === false ? 'Some providers did not return token metadata; those request counts remain visible while token totals include only reported usage.' : 'Token totals use provider-reported metadata only.'}</p>
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,0.7fr)]"><div><h3 className="mb-2 text-sm font-semibold">Cost by currency</h3>{Object.entries(usageSummary?.cost_micros_by_currency || {}).length ? Object.entries(usageSummary.cost_micros_by_currency).map(([currency, micros]) => <div key={currency} className="flex justify-between border-b border-line py-2 text-sm"><span>{currency}</span><strong className="tabular-nums">{new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(micros) / 1_000_000)}</strong></div>) : <p className="text-sm text-muted-foreground">No matching active pricing record exists for the logged usage.</p>}</div><div><h3 className="mb-2 text-sm font-semibold">Usage by feature</h3>{usageSummary?.by_feature?.length ? usageSummary.by_feature.map((item: any) => <div key={`${item.feature}-${item.cost_currency}`} className="flex items-center justify-between gap-2 border-b border-line py-2 text-sm"><span className="capitalize">{String(item.feature).replaceAll('_', ' ')}</span><span className="tabular-nums text-muted-foreground">{Number(item.requests).toLocaleString()} requests · {Number(item.tokens).toLocaleString()} tokens</span></div>) : <p className="text-sm text-muted-foreground">No provider calls recorded in this range.</p>}</div></div>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Provider request log</CardTitle></CardHeader><CardContent><Input type="search" className="mb-4 min-h-11 max-w-md" aria-label="Search AI request log" placeholder="Search provider, model or feature" value={usageSearch} onChange={(event) => { setUsageSearch(event.target.value); setUsagePage(1); }} /><div className="overflow-x-auto rounded-lg border border-line"><Table className="dashboard-data-table"><TableHeader><TableRow><TableHead>Time</TableHead><TableHead>Provider / model</TableHead><TableHead>Feature</TableHead><TableHead>Status</TableHead><TableHead>Tokens</TableHead><TableHead>Latency</TableHead><TableHead>Cost</TableHead><TableHead>Versions</TableHead></TableRow></TableHeader><TableBody>{usageLoading ? <TableRow><TableCell colSpan={8} className="h-24 text-center text-muted-foreground">Loading AI usage…</TableCell></TableRow> : usageRows.length === 0 ? <TableRow><TableCell colSpan={8} className="h-24 text-center text-muted-foreground">No AI requests have been recorded for this search.</TableCell></TableRow> : usageRows.map((row) => <TableRow key={row.id}><TableCell label="Time" className="text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString()}</TableCell><TableCell label="Provider / model"><span className="block font-medium">{row.provider}</span><span className="text-xs text-muted-foreground">{row.model}</span></TableCell><TableCell label="Feature" className="capitalize">{row.feature.replaceAll('_', ' ')}</TableCell><TableCell label="Status"><Badge variant={row.success ? 'success' : 'destructive'}>{row.success ? 'Succeeded' : 'Failed'}</Badge></TableCell><TableCell label="Tokens" className="tabular-nums">{row.input_tokens == null || row.output_tokens == null ? 'Not reported' : `${Number(row.input_tokens).toLocaleString()} in · ${Number(row.output_tokens).toLocaleString()} out`}</TableCell><TableCell label="Latency" className="tabular-nums">{row.latency_ms} ms</TableCell><TableCell label="Cost" className="tabular-nums">{row.cost_micros == null || !row.cost_currency ? 'Unpriced' : new Intl.NumberFormat(undefined, { style: 'currency', currency: row.cost_currency }).format(row.cost_micros / 1_000_000)}</TableCell><TableCell label="Versions" className="text-xs">{row.pricing_version ? `Pricing v${row.pricing_version}` : '—'}{row.prompt_version ? ` · Prompt v${row.prompt_version}` : ''}</TableCell></TableRow>)}</TableBody></Table></div><div className="mt-3 flex items-center justify-between text-sm"><span>{usageTotal.toLocaleString()} requests</span><div className="flex gap-2"><Button variant="outline" className="min-h-11" disabled={usagePage <= 1 || usageLoading} onClick={() => setUsagePage((value) => value - 1)}>Previous</Button><Button variant="outline" className="min-h-11" disabled={usagePage >= Math.ceil(usageTotal / 20) || usageLoading} onClick={() => setUsagePage((value) => value + 1)}>Next</Button></div></div></CardContent></Card>
      <AdminResourceWorkbench kind="ai_pricing" title="Model pricing records" description="Versioned rates per million tokens. The rate active when a call is logged is recorded with that usage event. Retained versions can be archived." noDelete fields={[{ key: 'provider', label: 'Provider', required: true }, { key: 'model', label: 'Model', required: true }, { key: 'input_per_million', label: 'Input price / 1M', type: 'number', required: true }, { key: 'output_per_million', label: 'Output price / 1M', type: 'number', required: true }, { key: 'currency', label: 'Currency', required: true }]} />
      <AdminResourceWorkbench kind="ai_prompts" title="Prompt versions" description="Active prompt instructions are appended to the built-in assignment classifier/extractor policy. Each call logs the prompt version used. Versions are retained; archive to deactivate." noDelete fields={[{ key: 'prompt_key', label: 'Prompt key', required: true }, { key: 'content', label: 'Instructions', type: 'long', required: true }]} statuses={['draft', 'active', 'archived']} />
    </div>
  );
}
