'use client';

import * as React from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { FRESH } from '@/lib/query-client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/lib/hooks';

export type FieldType = 'text' | 'email' | 'textarea' | 'number' | 'naira' | 'select';
export interface Field {
  key: string; label: string; type?: FieldType; required?: boolean; placeholder?: string; help?: string;
  options?: Array<{ label: string; value: string }>; initial?: string;
}
export interface Column<T> { header: string; render: (row: T) => React.ReactNode }
export interface RowAction<T> {
  label: string; danger?: boolean; hidden?: boolean;
  /** Collect input first; values are passed to run. */
  fields?: Field[]; confirm?: string;
  run: (row: T, values: Record<string, unknown>) => Promise<unknown>;
  success?: string;
}
interface Page<T> { items: T[]; page: number; total: number; total_pages: number }

export const naira = (kobo: number, currency = 'NGN') =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency, maximumFractionDigits: 2 }).format(kobo / 100);

/** Convert dialog values to API values (naira -> kobo, numbers, trimmed strings, empty -> omitted). */
export function toPayload(fields: Field[], values: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = (values[f.key] ?? '').trim();
    if (!raw) continue;
    if (f.type === 'naira') out[f.key] = Math.round(Number(raw) * 100);
    else if (f.type === 'number') out[f.key] = Number(raw);
    else out[f.key] = raw;
  }
  return out;
}

function FieldInput({ f, value, onChange }: { f: Field; value: string; onChange: (v: string) => void }) {
  const id = `f-${f.key}`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{f.label}{f.required ? ' *' : ''}</Label>
      {f.type === 'textarea' ? <Textarea id={id} rows={3} value={value} required={f.required} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
        : f.type === 'select' ? (
          <Select value={value} onValueChange={onChange}>
            <SelectTrigger id={id} className="w-full"><SelectValue placeholder="Select…" /></SelectTrigger>
            <SelectContent>{f.options?.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
          </Select>
        ) : <Input id={id} type={f.type === 'naira' || f.type === 'number' ? 'number' : f.type === 'email' ? 'email' : 'text'}
            step={f.type === 'naira' ? '0.01' : f.type === 'number' ? '1' : undefined} min={f.type === 'naira' || f.type === 'number' ? 0 : undefined}
            value={value} required={f.required} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />}
      {f.help && <span className="block text-xs font-normal text-muted-foreground">{f.help}</span>}
    </div>
  );
}

function FormDialog({ open, title, description, fields, submitLabel, danger, onClose, onSubmit }: {
  open: boolean; title: string; description?: string; fields: Field[]; submitLabel: string; danger?: boolean;
  onClose: () => void; onSubmit: (values: Record<string, string>) => Promise<void>;
}) {
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const fieldsRef = React.useRef(fields);
  fieldsRef.current = fields;
  // Reset only when the dialog opens; a parent re-render must not wipe what the user typed.
  React.useEffect(() => { if (open) setValues(Object.fromEntries(fieldsRef.current.map((f) => [f.key, f.initial ?? '']))); }, [open]);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try { await onSubmit(values); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>{title}</DialogTitle>{description && <DialogDescription>{description}</DialogDescription>}</DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          {fields.map((f) => <FieldInput key={f.key} f={f} value={values[f.key] ?? ''} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />)}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" variant={danger ? 'destructive' : 'default'} disabled={busy}>{busy ? 'Working…' : submitLabel}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EntityPanel<T extends { id: string }>({ title, description, load, columns, createFields, createLabel, onCreate, rowActions, filters, refreshKey, onChanged, emptyText, queryKey }: {
  title: string; description?: string; load: (page: number, filter: string) => Promise<Page<T>>; columns: Column<T>[];
  createFields?: Field[]; createLabel?: string; onCreate?: (payload: Record<string, unknown>) => Promise<unknown>;
  rowActions?: (row: T) => RowAction<T>[]; filters?: Array<{ label: string; value: string }>; refreshKey?: number;
  onChanged?: () => void; emptyText?: string; queryKey?: string;
}) {
  const { toast } = useToast();
  const [page, setPage] = React.useState(1);
  const [filter, setFilter] = React.useState('');
  const [creating, setCreating] = React.useState(false);
  const [action, setAction] = React.useState<{ row: T; spec: RowAction<T> } | null>(null);

  const queryClient = useQueryClient();
  const loadRef = React.useRef(load);
  loadRef.current = load; // callers may pass an inline function; it must not change the cache key
  const key = queryKey ?? title;
  const query = useQuery({
    queryKey: ['entity', key, page, filter, refreshKey ?? 0],
    queryFn: () => loadRef.current(page, filter),
    placeholderData: keepPreviousData,
    ...FRESH.slow,
  });
  const data: Page<T> | null = query.data ?? null;
  const error = query.error ? (query.error instanceof Error ? query.error.message : 'Could not load records.') : null;
  // A change here can alter totals elsewhere on the page, so the owner is told as well.
  const reload = () => { void queryClient.invalidateQueries({ queryKey: ['entity', key] }); onChanged?.(); };
  const fail = (e: unknown, title: string) => toast({ title, description: e instanceof Error ? e.message : 'Try again.', type: 'error' });

  async function execute(row: T, spec: RowAction<T>, values: Record<string, unknown>) {
    try { await spec.run(row, values); toast({ title: spec.success ?? `${spec.label} done`, type: 'success' }); setAction(null); reload(); }
    catch (e) { fail(e, `${spec.label} failed`); }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row space-y-0 flex-wrap items-center justify-between gap-3">
        <div><CardTitle>{title}</CardTitle>{description && <CardDescription>{description}</CardDescription>}</div>
        <div className="flex flex-wrap items-center gap-2">
          {filters && (
            <Select value={filter || '__all'} onValueChange={(v) => { setFilter(v === '__all' ? '' : v); setPage(1); }}>
              <SelectTrigger aria-label={`Filter ${title}`} className="w-44"><SelectValue placeholder="All" /></SelectTrigger>
              <SelectContent><SelectItem value="__all">All</SelectItem>{filters.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent>
            </Select>
          )}
          {createFields && onCreate && <Button onClick={() => setCreating(true)}><Icon name="add" className="mr-2 h-4 w-4" />{createLabel ?? 'Add'}</Button>}
        </div>
      </CardHeader>
      <CardContent>
        {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : !data ? <div className="h-20 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" aria-label="Loading" /> : data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyText ?? 'Nothing here yet.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-line text-xs uppercase text-muted-foreground">{columns.map((c) => <th key={c.header} className="px-3 py-2 font-medium">{c.header}</th>)}{rowActions && <th className="px-3 py-2" />}</tr></thead>
              <tbody>{data.items.map((row) => (
                <tr key={row.id} className="border-b border-line align-top last:border-0">
                  {columns.map((c) => <td key={c.header} className="px-3 py-2">{c.render(row)}</td>)}
                  {rowActions && <td className="px-3 py-2"><div className="flex flex-wrap justify-end gap-1">{rowActions(row).filter((a) => !a.hidden).map((a) => (
                    <Button key={a.label} variant={a.danger ? 'outline' : 'ghost'} size="sm" className="min-h-9" onClick={() => (a.fields || a.confirm ? setAction({ row, spec: a }) : void execute(row, a, {}))}>{a.label}</Button>
                  ))}</div></td>}
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {data && data.total_pages > 1 && (
          <div className="mt-3 flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Page {data.page} of {data.total_pages} · {data.total} records</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <Button variant="outline" size="sm" disabled={page >= data.total_pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        )}
      </CardContent>

      {createFields && onCreate && (
        <FormDialog open={creating} title={createLabel ?? 'Add'} fields={createFields} submitLabel="Save" onClose={() => setCreating(false)}
          onSubmit={async (values) => {
            try { await onCreate(toPayload(createFields, values)); toast({ title: 'Saved', type: 'success' }); setCreating(false); reload(); }
            catch (e) { fail(e, 'Could not save'); }
          }} />
      )}
      {action && (
        <FormDialog open title={action.spec.label} description={action.spec.confirm} fields={action.spec.fields ?? []} submitLabel={action.spec.label} danger={action.spec.danger}
          onClose={() => setAction(null)} onSubmit={(values) => execute(action.row, action.spec, toPayload(action.spec.fields ?? [], values))} />
      )}
    </Card>
  );
}
