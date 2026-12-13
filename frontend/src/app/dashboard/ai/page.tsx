'use client';

import * as React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { StatusDot } from '@/components/status-dot';
import { AdminResourceWorkbench } from '@/components/admin-resource-workbench';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { DataTable, MonoIdCell, StatusDotCell } from '@/components/data-table';
import { AIProvidersPanel } from '@/components/ai-providers-panel';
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
  const [usageLoading, setUsageLoading] = React.useState(true);
  const [usageRefresh, setUsageRefresh] = React.useState(0);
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
      backend.aiUsageSummary(usageRange)
        .then((summary) => { if (alive) setUsageSummary(summary); })
        .catch((error) => { if (alive) toast({ title: 'AI usage data could not be loaded', description: error instanceof Error ? error.message : 'Try again.', type: 'error' }); })
        .finally(() => { if (alive) setUsageLoading(false); });
    }, 180);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [usageRange, usageRefresh, toast]);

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
        actions={<Button variant="outline" onClick={testConnection} disabled={testing || loading || !config?.primary.configured || config.primary.mock}><Icon name="bolt" className="mr-2 h-4 w-4" />{testing ? 'Testing…' : 'Test connection'}</Button>}
      />

      <Tabs defaultValue="providers" className="space-y-5">
        <TabsList>
          <TabsTrigger value="providers">Providers</TabsTrigger>
          <TabsTrigger value="usage">Usage</TabsTrigger>
          <TabsTrigger value="pricing">Pricing</TabsTrigger>
          <TabsTrigger value="prompts">Prompts</TabsTrigger>
        </TabsList>
        <TabsContent value="providers" className="space-y-5">
      <AIProvidersPanel />

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div><CardTitle>Environment provider (backstop)</CardTitle><CardDescription>Primary remains first; fallback order is persisted and applied by the backend. Credentials are never returned to this page.</CardDescription></div>
          {orderChanged && <Button onClick={() => void saveFallbackOrder()} disabled={savingOrder}>{savingOrder ? 'Saving…' : 'Save order'}</Button>}
        </CardHeader>
        <CardContent>
          {loading ? <div className="h-24 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" aria-label="Loading AI provider configuration" /> : !config ? <p role="alert" className="text-sm text-muted-foreground">Provider configuration is unavailable. Refresh to try again.</p> : (
            <div className="space-y-3">
              {!config.fallback_configuration_valid && <p role="alert" className="rounded-lg border border-status-away/40 bg-status-away/10 p-3 text-sm">The fallback configuration could not be parsed. Check the backend environment value.</p>}
              {providers.map((provider, index) => (
                <div key={`${provider.provider}-${index}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border shadow-card p-4">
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

        </TabsContent>
        <TabsContent value="usage" className="space-y-5">
      <Card><CardHeader className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle>AI usage</CardTitle><CardDescription>Actual provider request metadata. No prompts or model responses are stored in this log.</CardDescription></div><div className="flex gap-1 rounded-xl border border-border p-1">{(['24h', '7d', '30d'] as const).map((value) => <Button key={value} variant={usageRange === value ? 'secondary' : 'ghost'} className=" px-3" aria-pressed={usageRange === value} onClick={() => setUsageRange(value)}>{value}</Button>)}</div></CardHeader><CardContent>
        <StatStrip cols="grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard title="Requests" value={usageLoading ? '—' : usageSummary?.request_count?.toLocaleString() ?? '0'} icon="description" />
          <StatCard title="Input tokens" value={usageLoading ? '—' : usageSummary?.input_tokens?.toLocaleString() ?? '0'} icon="input" />
          <StatCard title="Output tokens" value={usageLoading ? '—' : usageSummary?.output_tokens?.toLocaleString() ?? '0'} icon="output" />
          <StatCard title="Successful / failed" value={usageLoading ? '—' : `${usageSummary?.successful_requests ?? 0} / ${usageSummary?.failed_requests ?? 0}`} icon="check_circle" status={usageLoading || (usageSummary?.successful_requests ?? 0) > 0 ? 'online' : 'offline'} />
        </StatStrip>
        <p className="mt-3 text-sm text-muted-foreground">{usageSummary?.token_counts_complete === false ? 'Some providers did not return token metadata; those request counts remain visible while token totals include only reported usage.' : 'Token totals use provider-reported metadata only.'}</p>
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,0.7fr)]"><div><h3 className="mb-2 text-sm font-semibold">Cost by currency</h3>{Object.entries(usageSummary?.cost_micros_by_currency || {}).length ? Object.entries(usageSummary.cost_micros_by_currency).map(([currency, micros]) => <div key={currency} className="flex justify-between border-b border-line py-2 text-sm"><span>{currency}</span><strong className="tabular-nums">{new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(micros) / 1_000_000)}</strong></div>) : <p className="text-sm text-muted-foreground">No matching active pricing record exists for the logged usage.</p>}</div><div><h3 className="mb-2 text-sm font-semibold">Usage by feature</h3>{usageSummary?.by_feature?.length ? usageSummary.by_feature.map((item: any) => <div key={`${item.feature}-${item.cost_currency}`} className="flex items-center justify-between gap-2 border-b border-line py-2 text-sm"><span className="capitalize">{String(item.feature).replaceAll('_', ' ')}</span><span className="tabular-nums text-muted-foreground">{Number(item.requests).toLocaleString()} requests · {Number(item.tokens).toLocaleString()} tokens</span></div>) : <p className="text-sm text-muted-foreground">No provider calls recorded in this range.</p>}</div></div>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Provider request log</CardTitle></CardHeader><CardContent>
          <DataTable
            columns={[
              { key: 'created_at', header: 'Time', accessor: (row: any) => <MonoIdCell value={new Date(row.created_at).toLocaleString()} />, sortable: true },
              { key: 'provider', header: 'Provider / model', accessor: (row: any) => (
                <>
                  <div className="font-medium">{row.provider}</div>
                  {row.model && <div className="text-xs text-muted-foreground">{row.model}</div>}
                </>
              ), sortable: true },
              { key: 'feature', header: 'Feature', accessor: (row: any) => <span className="capitalize">{String(row.feature).replaceAll('_', ' ')}</span>, sortable: true },
              { key: 'success', header: 'Status', accessor: (row: any) => <StatusDotCell status={row.success ? 'online' : 'offline'} label={row.success ? 'Succeeded' : 'Failed'} />, sortable: true },
              { key: 'tokens', header: 'Tokens', accessor: (row: any) => {
                if (row.input_tokens == null || row.output_tokens == null) return 'Not reported';
                return `${Number(row.input_tokens).toLocaleString()} in · ${Number(row.output_tokens).toLocaleString()} out`;
              }, sortable: true },
              { key: 'latency_ms', header: 'Latency', accessor: (row: any) => `${row.latency_ms} ms`, sortable: true },
              { key: 'cost', header: 'Cost', accessor: (row: any) => {
                if (row.cost_micros == null || !row.cost_currency) return 'Unpriced';
                return new Intl.NumberFormat(undefined, { style: 'currency', currency: row.cost_currency }).format(row.cost_micros / 1_000_000);
              }, sortable: true },
              { key: 'versions', header: 'Versions', accessor: (row: any) => {
                const pv = row.pricing_version ? `Pricing v${row.pricing_version}` : '—';
                const pm = row.prompt_version ? ` · Prompt v${row.prompt_version}` : '';
                return `${pv}${pm}`;
              }, sortable: true },
            ]}
            fetchData={async ({ page, page_size, search, filters }) => {
              const data = await backend.listAIUsage({
                search: search || undefined,
                page,
                page_size,
              });
              const items = Array.isArray(data) ? data : data.items ?? [];
              return {
                items: items as any[],
                page,
                page_size,
                total: Array.isArray(data) ? data.length : data.total ?? 0,
                total_pages: Math.ceil((Array.isArray(data) ? data.length : data.total ?? 0) / page_size),
              };
            }}
            idAccessor={(r) => r.id}
            caption="Provider request log"
            emptyState={<span>No AI requests have been recorded.</span>}
          />
        </CardContent></Card>
        </TabsContent>
        <TabsContent value="pricing">
      <AdminResourceWorkbench kind="ai_pricing" title="Model pricing records" description="Versioned rates per million tokens. The rate active when a call is logged is recorded with that usage event. Retained versions can be archived." noDelete fields={[{ key: 'provider', label: 'Provider', required: true }, { key: 'model', label: 'Model', required: true }, { key: 'input_per_million', label: 'Input price / 1M', type: 'number', required: true }, { key: 'output_per_million', label: 'Output price / 1M', type: 'number', required: true }, { key: 'currency', label: 'Currency', required: true }]} />
        </TabsContent>
        <TabsContent value="prompts">
      <AdminResourceWorkbench kind="ai_prompts" title="Prompt versions" description="Active prompt instructions are appended to the built-in assignment classifier/extractor policy. Each call logs the prompt version used. Versions are retained; archive to deactivate." noDelete fields={[{ key: 'prompt_key', label: 'Prompt key', required: true }, { key: 'content', label: 'Instructions', type: 'long', required: true }]} statuses={['draft', 'active', 'archived']} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
