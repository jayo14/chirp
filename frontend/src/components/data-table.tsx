'use client';

import { Checkbox } from '@/components/ui/checkbox';
import * as React from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { FRESH } from '@/lib/query-client';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableCaption,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusDot } from '@/components/status-dot';
import { cn } from '@/lib/utils';
import { type PageResult } from '@/lib/api';

export interface ColumnDef<T, F extends string = string> {
  key: F | string;
  header: string;
  accessor?: (row: T) => unknown;
  sortable?: boolean;
  cell?: (value: unknown, row: T) => React.ReactNode;
  className?: string;
  headerClassName?: string;
  align?: 'left' | 'center' | 'right';
  filterable?: boolean;
  filterOptions?: { label: string; value: string }[];
}

export interface TableParams<F extends string = string> {
  page: number;
  page_size: number;
  search?: string;
  sort?: F | string;
  order?: 'asc' | 'desc';
  filters?: Record<string, string>;
}

export interface RowAction<T> {
  label: string;
  icon?: string;
  variant?: 'default' | 'destructive' | 'outline' | 'ghost';
  disabled?: boolean | ((row: T) => boolean);
  onClick: (row: T) => void | Promise<void>;
}

export interface DataTableProps<T, F extends string = string> {
  columns: ColumnDef<T, F>[];
  fetchData: (params: TableParams<F>) => Promise<PageResult<T>>;
  rowActions?: (row: T) => RowAction<T>[];
  loading?: boolean;
  pageSizeOptions?: number[];
  defaultPageSize?: number;
  emptyState?: React.ReactNode;
  showPagination?: boolean;
  className?: string;
  caption?: string;
  onRowClick?: (row: T) => void;
  enableSelection?: boolean;
  onSelectionChange?: (selected: T[]) => void;
  idAccessor?: (row: T) => string;
  /** Stable name for this table's data in the cache. Invalidate it after a mutation: queryClient.invalidateQueries({ queryKey: ['table', name] }). */
  queryKey?: string;
  /** Outside inputs the fetch depends on (e.g. page-level filters). A change refetches and returns to page 1. */
  extraKey?: unknown;
  initialSearch?: string;
  /** How quickly the data goes stale; see FRESH in lib/query-client. */
  freshness?: keyof typeof FRESH;
}

export function MonoIdCell({ value }: { value: unknown }) {
  return (
    <span className="font-mono text-xs text-muted-foreground tabular-nums truncate" title={String(value)}>
      {value == null ? '—' : String(value)}
    </span>
  );
}

export function StatusDotCell({ status, label }: { status: 'online' | 'away' | 'offline' | 'idle'; label: string }) {
  return <StatusDot status={status} label={label} />;
}

export function ProgressCell({ value, max, showValue = true }: { value: number; max?: number; showValue?: boolean }) {
  const pct = max && max > 0 ? Math.round((value / max) * 10000) / 100 : 0;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <div className="flex-1 h-2 rounded-full border border-line bg-muted overflow-hidden">
          <div className="h-full bg-chirp-forest" style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
        <span className="shrink-0 text-[10px] tabular-nums font-medium text-foreground">
          {value}
          {max != null ? ` / ${max}` : ''}
        </span>
      </div>
      {showValue && <span className="text-[10px] text-muted-foreground">{pct}%</span>}
    </div>
  );
}

export function ToggleCell<T>({ checked, onToggle, row, disabled = false }: { checked: boolean; onToggle: (row: T, checked: boolean) => void | Promise<void>; row: T; disabled?: boolean }) {
  const [pending, setPending] = React.useState(false);
  const handleChange = async () => {
    if (pending || disabled) return;
    setPending(true);
    try { await onToggle(row, !checked); } finally { setPending(false); }
  };
  return (
    <Switch checked={checked} onCheckedChange={handleChange} disabled={disabled || pending} aria-label={checked ? 'Enabled' : 'Disabled'} />
  );
}

export function DataTable<T, F extends string = string>({
  columns,
  fetchData,
  rowActions,
  loading: externalLoading = false,
  pageSizeOptions = [10, 25, 50, 100],
  defaultPageSize = 25,
  emptyState,
  showPagination = true,
  className,
  caption,
  onRowClick,
  enableSelection = false,
  onSelectionChange,
  idAccessor,
  queryKey,
  extraKey,
  initialSearch = '',
  freshness = 'slow',
}: DataTableProps<T, F>) {
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(defaultPageSize);
  const [search, setSearch] = React.useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = React.useState(initialSearch.trim());
  const [sort, setSort] = React.useState<F | string | undefined>(undefined);
  const [order, setOrder] = React.useState<'asc' | 'desc'>('desc');
  const [filters, setFilters] = React.useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const anonKey = React.useId();
  const queryClient = useQueryClient();

  // Search is debounced; page, sort and filters apply at once.
  const extraSig = JSON.stringify(extraKey ?? null);
  React.useEffect(() => { setPage(1); }, [extraSig]);
  React.useEffect(() => {
    const t = window.setTimeout(() => { setDebouncedSearch(search.trim()); setPage(1); }, 250);
    return () => window.clearTimeout(t);
  }, [search]);

  // Pages pass fetchData inline; a ref keeps a new function each render from triggering a new request.
  const fetchRef = React.useRef(fetchData);
  fetchRef.current = fetchData;
  const params = { page, page_size: pageSize, search: debouncedSearch || undefined, sort, order, filters };
  const tableKey = queryKey ?? anonKey;
  const query = useQuery({
    queryKey: ['table', tableKey, params, extraKey ?? null],
    queryFn: () => fetchRef.current(params),
    placeholderData: keepPreviousData, // keep the old rows visible while the next page loads
    ...FRESH[freshness],
  });
  const data: T[] = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const error = query.error ? (query.error instanceof Error ? query.error.message : 'Failed to load data.') : null;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const load = () => queryClient.invalidateQueries({ queryKey: ['table', tableKey] });

  const retry = () => { void query.refetch(); };
  const handleSort = (key: F | string) => { if (sort === key) setOrder(order === 'asc' ? 'desc' : 'asc'); else { setSort(key); setOrder('desc'); } setPage(1); };
  const handleFilter = (key: string, value: string) => { setPage(1); setFilters((prev) => (value === '' ? Object.fromEntries(Object.entries(prev).filter(([k]) => k !== key)) : { ...prev, [key]: value })); };
  const handlePageChange = (delta: number) => { const next = page + delta; if (next < 1 || next > totalPages) return; setPage(next); };

  const handleSelectRow = (id: string, checked: boolean) => {
    const next = new Set(selectedIds);
    if (checked) next.add(id); else next.delete(id);
    setSelectedIds(next);
    if (onSelectionChange) { onSelectionChange([...next].map((id) => data.find((r) => (idAccessor ? idAccessor(r) : String((r as any).id)) === id)).filter((r): r is T => Boolean(r))); }
  };

  const selectAllChecked = enableSelection && data.length > 0 && data.every((r) => selectedIds.has(idAccessor ? idAccessor(r) : String((r as any).id)));
  const runRowAction = async (row: T, action: RowAction<T>) => { if (action.disabled !== undefined) { const d = typeof action.disabled === 'function' ? action.disabled(row) : action.disabled; if (d) return; } await action.onClick(row); await load(); };
  const renderCell = (column: ColumnDef<T, F>, row: T) => {
    const value = column.accessor ? column.accessor(row) : (row as any)[column.key];
    if (column.cell) return column.cell(value, row);
    // Accessors may return ready-made elements or plain text; only raw row fields get the mono style.
    if (React.isValidElement(value)) return value;
    if (column.accessor) return value == null || value === '' ? <span className="text-muted-foreground">—</span> : <span>{String(value)}</span>;
    return <MonoIdCell value={value} />;
  };

  const renderRowActions = (row: T) => {
    const actions = rowActions ? rowActions(row) : [];
    if (!actions.length) return null;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className=" min-w-10" aria-label="Row actions">
            <Icon name="more_vert" className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-[200px]">
          {actions.map((action, i) => {
            const disabled = action.disabled !== undefined ? (typeof action.disabled === 'function' ? action.disabled(row) : action.disabled) : false;
            return (
              <React.Fragment key={action.label + i}>
                {i > 0 && <DropdownMenuSeparator key={`sep-${i}`} />}
                <DropdownMenuItem key={action.label} onClick={() => void runRowAction(row, action)} disabled={disabled} className={cn(disabled ? 'text-muted-foreground' : '', ' ')}>
                  {action.icon && <Icon name={action.icon} className="mr-2 h-4 w-4" />}
                  {action.label}
                </DropdownMenuItem>
              </React.Fragment>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const renderSkeletonRows = () => (
    <TableBody>{[...Array(6)].map((_, i) => (
      <TableRow key={i} className="hover:bg-transparent">
        {columns.map((_, ci) => (<TableCell key={ci} className="h-12 px-4"><Skeleton className="h-4 w-3/4" /></TableCell>))}
        {rowActions && <TableCell key="actions" className="h-12 px-4 text-right"><Skeleton className="h-4 w-16" /></TableCell>}
      </TableRow>
    ))}</TableBody>
  );

  const isLoading = externalLoading || query.isPending;

  return (
    <div className={cn('w-full', className)}>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        {columns.filter((c) => c.filterable || c.filterOptions).length > 0 && (
          <div className="relative w-full sm:w-64">
            <Icon name="search" className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input type="search" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" aria-label="Search table" />
          </div>
        )}
        {columns.filter((c) => c.filterable || c.filterOptions).map((column) => (
          <div key={column.key} className="w-full sm:w-44">
            {column.filterOptions ? (
              <Select value={filters[String(column.key)] || '__all'} onValueChange={(value) => handleFilter(String(column.key), value === '__all' ? '' : value ?? '')}>
                <SelectTrigger className="w-full" aria-label={`Filter by ${column.header}`}><SelectValue placeholder={column.header} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all">All {column.header.toLowerCase()}</SelectItem>
                  {column.filterOptions.map((opt) => (<SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>))}
                </SelectContent>
              </Select>
            ) : (
              <Input id={`filter-${String(column.key)}`} value={filters[String(column.key)] ?? ''} onChange={(e) => handleFilter(String(column.key), e.target.value)} placeholder={`Filter ${column.header.toLowerCase()}…`} aria-label={`Filter by ${column.header}`} />
            )}
          </div>
        ))}
        <div className="flex items-center gap-2 sm:ml-auto">
          <span className="text-xs text-muted-foreground">Rows</span>
          <Select value={String(pageSize)} onValueChange={(value) => { setPageSize(Number(value)); setPage(1); }}>
            <SelectTrigger className="w-20" aria-label="Rows per page"><SelectValue /></SelectTrigger>
            <SelectContent>{pageSizeOptions.map((opt) => (<SelectItem key={opt} value={String(opt)}>{opt}</SelectItem>))}</SelectContent>
          </Select>
        </div>
        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
            <Button variant="ghost" size="icon" onClick={retry} className="h-8 w-8 p-0" aria-label="Retry"><Icon name="autorenew" className="h-4 w-4" /></Button>
          </div>
        )}
      </div>

      <div className={cn('overflow-x-auto rounded-xl border border-border transition-opacity', query.isPlaceholderData && 'opacity-60')} aria-busy={query.isFetching}>
        <Table className="dashboard-data-table">
          {caption && <TableCaption>{caption}</TableCaption>}
          <TableHeader>
            <TableRow>
              {enableSelection && (
                <TableHead className="w-10" style={{ padding: 0 }}>
                  <Checkbox checked={selectAllChecked} onCheckedChange={(checked: boolean) => { if (checked) { const ids = data.map((r) => idAccessor ? idAccessor(r) : String((r as any).id)); setSelectedIds(new Set(ids)); if (onSelectionChange) onSelectionChange([...data]); } else { setSelectedIds(new Set()); if (onSelectionChange) onSelectionChange([]); } }} aria-label="Select all rows" />
                </TableHead>
              )}
              {columns.map((column) => (
                <TableHead key={column.key} className={cn(column.headerClassName, column.sortable ? 'cursor-pointer select-none hover:bg-muted' : '', column.align === 'center' ? 'text-center' : column.align === 'right' ? 'text-right' : '')} onClick={() => column.sortable && handleSort(column.key)}>
                  <div className="flex items-center gap-1.5">{column.header}{column.sortable && <span className="text-[10px] text-muted-foreground">{sort === column.key ? (order === 'asc' ? '▲' : '▼') : '↕'}</span>}</div>
                </TableHead>
              ))}
              {rowActions && <TableHead className="w-16 text-right" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && !error ? renderSkeletonRows() : data.length === 0 ? (
              error ? (
                <TableRow><TableCell colSpan={columns.length + (enableSelection ? 1 : 0) + (rowActions ? 1 : 0)} className="h-32 text-center text-muted-foreground">{error} <Button variant="link" onClick={retry} size="sm">Retry</Button></TableCell></TableRow>
              ) : emptyState ? (
                <TableRow><TableCell colSpan={columns.length + (enableSelection ? 1 : 0) + (rowActions ? 1 : 0)} className="h-32 text-center text-muted-foreground">{emptyState}</TableCell></TableRow>
              ) : (
                <TableRow><TableCell colSpan={columns.length + (enableSelection ? 1 : 0) + (rowActions ? 1 : 0)} className="h-32 text-center text-muted-foreground">No records found.</TableCell></TableRow>
              )
            ) : (
              data.map((row) => {
                const id = idAccessor ? idAccessor(row) : String((row as any).id);
                const isSelected = selectedIds.has(id);
                return (
                  <TableRow key={id} className={cn(isSelected ? 'bg-muted' : '', onRowClick ? 'cursor-pointer hover:bg-muted/50' : '')} onClick={() => onRowClick?.(row)}>
                    {enableSelection && (<TableCell className="w-10" style={{ padding: 0 }}><Checkbox checked={isSelected} onCheckedChange={(checked: boolean) => handleSelectRow(id, checked)} aria-label={`Select row ${id}`} /></TableCell>)}
                    {columns.map((column) => (<TableCell key={column.key} className={cn(column.align === 'center' ? 'text-center' : column.align === 'right' ? 'text-right' : '', column.className)} data-label={column.header}>{renderCell(column, row)}</TableCell>))}
                    {rowActions && (<TableCell className="w-16 text-right" data-label="Actions">{renderRowActions(row)}</TableCell>)}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {showPagination && total > 0 && (
        <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-sm text-muted-foreground">{total} {total === 1 ? 'record' : 'records'} &nbsp;·&nbsp; page {page} of {totalPages}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => handlePageChange(-1)}>Previous</Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => handlePageChange(1)}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
}