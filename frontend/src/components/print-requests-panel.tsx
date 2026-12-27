'use client';

import * as React from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { naira } from '@/components/entity-panel';
import { backend } from '@/lib/api';

interface PrintRequest { id: string; code: string; student: string; file_name: string; pages?: number | null; copies: number; price_minor: number; status: string; allowed_next: string[] }

const LABEL: Record<string, string> = { printing: 'Start printing', ready: 'Mark ready', delivered: 'Mark handed over', cancelled: 'Cancel and refund' };

/** Files students sent with /print. Each step messages the student. */
export function PrintRequestsPanel() {
  const rows = useQuery({ queryKey: ['print-requests'], queryFn: () => backend.listPrintRequests() as Promise<PrintRequest[]>, refetchInterval: 30_000 });
  const move = useMutation({
    mutationFn: (v: { id: string; status: string }) => backend.setPrintStatus(v.id, v.status),
    onSuccess: () => { rows.refetch(); },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Print requests</CardTitle>
        <CardDescription>Students send a finished file to Chirp with /print and pay from their wallet. Cancelling a paid one refunds it.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {move.error && <p role="alert" className="text-sm text-red-700">{move.error instanceof Error ? move.error.message : 'Could not update.'}</p>}
        {rows.data?.length ? rows.data.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3 text-sm">
            <div className="min-w-0">
              <div className="font-semibold">{r.code} · {r.file_name} <Badge variant="outline">{r.status}</Badge></div>
              <div className="text-muted-foreground">{r.student} · {r.copies} {r.copies === 1 ? 'copy' : 'copies'}{r.pages ? ` · ${r.pages} pages` : ''} · {naira(r.price_minor)}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline"><a href={`/api/backend/api/v1/admin/print-requests/${r.id}/file`} download>Download file</a></Button>
              {r.allowed_next.map((s) => (
                <Button key={s} size="sm" variant={s === 'cancelled' ? 'destructive' : 'default'} disabled={move.isPending}
                  onClick={() => { if (s !== 'cancelled' || window.confirm('Cancel this print and refund the student?')) move.mutate({ id: r.id, status: s }); }}>{LABEL[s]}</Button>
              ))}
            </div>
          </div>
        )) : <p className="text-sm text-muted-foreground">{rows.isPending ? 'Loading…' : 'No print requests yet.'}</p>}
      </CardContent>
    </Card>
  );
}
