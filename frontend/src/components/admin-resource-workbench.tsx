'use client';

import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import * as React from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { FRESH } from '@/lib/query-client';
import { backend, type AdminResourceRecord } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DialogForm, ConfirmDialog } from '@/components/dialog-form';
import { Icon } from '@/components/ui/icon';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export interface ResourceField { key: string; label: string; type?: 'text' | 'number' | 'email' | 'long'; required?: boolean }
interface Props { kind: string; title: string; description: string; fields: ResourceField[]; emptyNote?: string; statuses?: string[]; appendOnly?: boolean; noDelete?: boolean }

export function AdminResourceWorkbench({ kind, title, description, fields, emptyNote, statuses = ['active', 'paused', 'archived'], appendOnly = false, noDelete = false }: Props) {
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [sort, setSort] = React.useState('updated_at');
  const [order, setOrder] = React.useState<'asc' | 'desc'>('desc');
  const [page, setPage] = React.useState(1);
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<AdminResourceRecord | null>(null);
  const [deleting, setDeleting] = React.useState<AdminResourceRecord | null>(null);
  const [historyRecord, setHistoryRecord] = React.useState<AdminResourceRecord | null>(null);
  const [versions, setVersions] = React.useState<any[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [name, setName] = React.useState('');
  const [status, setStatus] = React.useState(statuses[0]);
  const [data, setData] = React.useState<Record<string, string>>({});
  const { toast } = useToast();

  const queryClient = useQueryClient();
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  React.useEffect(() => {
    const t = window.setTimeout(() => { setDebouncedSearch(search.trim()); setPage(1); }, 250);
    return () => window.clearTimeout(t);
  }, [search]);
  const params = { search: debouncedSearch || undefined, status: statusFilter === 'all' ? undefined : statusFilter, page, page_size: 20, sort, order };
  const query = useQuery({
    queryKey: ['admin-resource', kind, params],
    queryFn: () => backend.listAdminResources(kind, params),
    placeholderData: keepPreviousData,
    ...FRESH.slow,
  });
  const rows: AdminResourceRecord[] = query.data?.items ?? [];
  const total: number = query.data?.total ?? 0;
  const loading = query.isPending;
  const loadError = query.error ? (query.error instanceof Error ? query.error.message : 'Could not load records.') : '';
  // Saving or deleting a record refreshes every cached view of this resource kind.
  const load = () => queryClient.invalidateQueries({ queryKey: ['admin-resource', kind] });

  function beginCreate() {
    setEditing(null); setName(''); setStatus(statuses[0]); setData({}); setOpen(true);
  }
  function beginEdit(row: AdminResourceRecord) {
    setEditing(row); setName(row.name); setStatus(row.status);
    setData(Object.fromEntries(fields.map(({ key }) => [key, String(row.data?.[key] ?? '')]))); setOpen(true);
  }
  async function save() {
    if (!name.trim()) return;
    const missing = fields.find((field) => field.required && !data[field.key]?.trim());
    if (missing) { toast({ title: `${missing.label} is required`, type: 'error' }); return; }
    setBusy(true);
    const payload: Record<string, unknown> = {};
    for (const field of fields) {
      const raw = data[field.key]?.trim() ?? '';
      if (!raw) continue;
      payload[field.key] = field.type === 'number' ? Number(raw) : raw;
    }
    try {
      const result = editing
        ? await backend.updateAdminResource(kind, editing.id, { name: name.trim(), status, data: payload })
        : await backend.createAdminResource(kind, { name: name.trim(), status, data: payload });
      toast({ title: editing ? 'Record updated' : result.version > 1 ? 'New version saved' : 'Record created', type: 'success' });
      setOpen(false); await load();
    } catch (error) {
      toast({ title: 'Changes were not saved', description: error instanceof Error ? error.message : 'Try again.', type: 'error' });
    } finally { setBusy(false); }
  }
  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await backend.deleteAdminResource(kind, deleting.id);
      setDeleting(null); toast({ title: 'Record deleted', type: 'success' }); await load();
    } catch (error) { toast({ title: 'Record was not deleted', description: error instanceof Error ? error.message : 'Try again.', type: 'error' }); }
    finally { setBusy(false); }
  }
  async function showHistory(row: AdminResourceRecord) {
    setHistoryRecord(row); setVersions([]);
    try { const result = await backend.adminResourceVersions(kind, row.id); setVersions(result.items || []); }
    catch (error) { toast({ title: 'Version history could not be loaded', description: error instanceof Error ? error.message : 'Try again.', type: 'error' }); }
  }

  return <section className="space-y-4" aria-label={title}>
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><CardTitle>{title}</CardTitle><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>
        <Button onClick={beginCreate}><Icon name="add" className="mr-2 h-4 w-4" />Add record</Button>
      </CardHeader>
      <CardContent>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="grid w-full gap-2 sm:max-w-3xl sm:grid-cols-[minmax(0,1fr)_12rem_12rem]"><Input type="search" aria-label={`Search ${title}`} placeholder={`Search ${title.toLowerCase()}…`} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /><Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}><SelectTrigger aria-label={`Filter ${title} by status`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{statuses.map((value) => <SelectItem key={value} value={value}>{value.replaceAll('_', ' ')}</SelectItem>)}</SelectContent></Select><Select value={`${sort}:${order}`} onValueChange={(v) => { const [nextSort, nextOrder] = v.split(':'); setSort(nextSort); setOrder(nextOrder as 'asc' | 'desc'); }}><SelectTrigger aria-label={`Sort ${title}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="updated_at:desc">Recently updated</SelectItem><SelectItem value="created_at:desc">Newest created</SelectItem><SelectItem value="name:asc">Name A–Z</SelectItem><SelectItem value="name:desc">Name Z–A</SelectItem><SelectItem value="status:asc">Status A–Z</SelectItem></SelectContent></Select></div>
          <span className="text-sm text-muted-foreground">{total.toLocaleString()} records</span>
        </div>
        {loadError ? <div role="alert" className="rounded-lg border border-destructive/30 p-4 text-sm">{loadError} <Button variant="link" onClick={() => void load()}>Retry</Button></div> : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <Table className="dashboard-data-table"><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Status</TableHead>{(kind === 'ai_pricing' || kind === 'ai_prompts' || kind === 'feature_flags' || kind === 'rate_limits') && <TableHead>Version</TableHead>}{fields.map((field) => <TableHead key={field.key}>{field.label}</TableHead>)}<TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
              <TableBody>{loading ? <TableRow><TableCell colSpan={fields.length + 3 + (kind.startsWith('ai_') || kind === 'feature_flags' || kind === 'rate_limits' ? 1 : 0)} className="h-28 text-center text-muted-foreground">Loading…</TableCell></TableRow> : rows.length === 0 ? <TableRow><TableCell colSpan={fields.length + 3 + (kind.startsWith('ai_') || kind === 'feature_flags' || kind === 'rate_limits' ? 1 : 0)} className="h-28 text-center text-muted-foreground">{emptyNote || 'No records yet.'}</TableCell></TableRow> : rows.map((row) => <TableRow key={row.id}>
                <TableCell label="Name" className="font-medium">{row.name}</TableCell><TableCell label="Status"><span className="capitalize">{row.status.replaceAll('_', ' ')}</span></TableCell>{(kind === 'ai_pricing' || kind === 'ai_prompts' || kind === 'feature_flags' || kind === 'rate_limits') && <TableCell label="Version">v{row.version}</TableCell>}
                {fields.map((field) => { const value = row.data?.[field.key]; const formatted = field.key === 'amount_minor' && typeof value === 'number' && String(row.data?.currency || 'NGN').toUpperCase() === 'NGN' ? new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(value / 100) : value == null ? '—' : String(value); return <TableCell label={field.label} key={field.key} className="max-w-56 truncate text-sm tabular-nums">{formatted}</TableCell>; })}
                <TableCell label="Actions" className="text-right"><div className="flex justify-end gap-1">{(kind === 'ai_pricing' || kind === 'ai_prompts') && <Button variant="ghost" onClick={() => void showHistory(row)}>History</Button>}{!appendOnly && <><Button variant="ghost" onClick={() => beginEdit(row)}>Edit</Button>{!noDelete && <Button variant="ghost" className=" text-destructive" onClick={() => setDeleting(row)}>Delete</Button>}</>}</div></TableCell>
              </TableRow>)}</TableBody>
            </Table>
          </div>
        )}
        <div className="mt-4 flex items-center justify-between"><span className="text-xs text-muted-foreground">Page {page} of {Math.max(1, Math.ceil(total / 20))}</span><div className="flex gap-2"><Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><Button variant="outline" disabled={page >= Math.ceil(total / 20)} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div>
      </CardContent>
    </Card>
    <DialogForm open={open} onOpenChange={setOpen} title={editing ? `Edit ${title.toLowerCase()}` : `Add ${title.toLowerCase()}`} description="Changes are saved on the server and recorded in the audit log." confirmLabel={editing ? 'Save changes' : 'Create record'} onConfirm={save} loading={busy}>
      <div className="space-y-4"><div className="space-y-2"><Label htmlFor={`${kind}-name`}>Name</Label><Input id={`${kind}-name`} value={name} onChange={(event) => setName(event.target.value)} maxLength={200} required /></div>
        <div className="space-y-2"><Label htmlFor={`${kind}-status`}>Status</Label><Select value={status} onValueChange={setStatus}><SelectTrigger id={`${kind}-status`} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{statuses.map((value) => <SelectItem key={value} value={value}>{value.replaceAll('_', ' ')}</SelectItem>)}</SelectContent></Select></div>
        {fields.map((field) => <div className="space-y-2" key={field.key}><Label htmlFor={`${kind}-${field.key}`}>{field.label}{field.required ? ' *' : ''}</Label>{field.type === 'long' ? <Textarea id={`${kind}-${field.key}`} className="min-h-28" value={data[field.key] ?? ''} onChange={(event) => setData({ ...data, [field.key]: event.target.value })} maxLength={10000} /> : <Input id={`${kind}-${field.key}`} type={field.type || 'text'} value={data[field.key] ?? ''} onChange={(event) => setData({ ...data, [field.key]: event.target.value })} required={field.required} min={field.type === 'number' ? 0 : undefined} />}</div>)}
      </div>
    </DialogForm>
    <ConfirmDialog open={Boolean(deleting)} onOpenChange={(value) => !value && setDeleting(null)} title="Delete this record?" description="This permanently removes this admin record. The action is audited." confirmLabel="Delete record" onConfirm={remove} loading={busy} />
    <Dialog open={Boolean(historyRecord)} onOpenChange={(value) => !value && setHistoryRecord(null)}><DialogContent><DialogHeader><DialogTitle>Version history</DialogTitle><DialogDescription>{historyRecord?.name} · saved changes recorded by the server.</DialogDescription></DialogHeader><div className="max-h-[55vh] space-y-3 overflow-y-auto">{versions.length ? versions.map((version, index) => <article key={`${version.version}-${index}`} className="rounded-xl border border-border p-3"><div className="flex justify-between text-sm font-semibold"><span>Version {version.version ?? '—'}</span><time className="text-xs font-normal text-muted-foreground">{version.created_at ? new Date(version.created_at).toLocaleString() : ''}</time></div><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(version.data, null, 2)}</pre></article>) : <p className="text-sm text-muted-foreground">No saved versions were recorded.</p>}</div></DialogContent></Dialog>
  </section>;
}
