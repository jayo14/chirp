'use client';

import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';

type Tunable = {
  key: string; label: string; description: string; unit: string;
  min: number; max: number; default: number; value: number; customised: boolean;
};

function Row({ item, onSaved }: { item: Tunable; onSaved: () => void }) {
  const [text, setText] = React.useState(String(item.value));
  const [busy, setBusy] = React.useState(false);
  const { toast } = useToast();
  React.useEffect(() => setText(String(item.value)), [item.value]);

  async function save(value: number | null) {
    setBusy(true);
    try {
      await backend.setTunable(item.key, value);
      toast({ title: value === null ? 'Restored the default' : 'Saved', description: 'Applies to the next message.', type: 'success' });
      onSaved();
    } catch (error) {
      toast({ title: 'Not saved', description: error instanceof Error ? error.message : 'Try again.', type: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const num = Number(text);
  const valid = text.trim() !== '' && Number.isFinite(num) && num >= item.min && num <= item.max;
  return (
    <div className="flex flex-col gap-3 border-b py-4 last:border-b-0 md:flex-row md:items-center md:justify-between">
      <div className="max-w-xl space-y-1">
        <div className="flex items-center gap-2 text-sm font-medium">
          {item.label}
          {item.customised ? <Badge>Customised</Badge> : <Badge variant="outline">Default</Badge>}
        </div>
        <p className="text-xs text-muted-foreground">{item.description}</p>
        <p className="text-xs text-muted-foreground">Allowed {item.min}–{item.max} {item.unit} · default {item.default}</p>
      </div>
      <div className="flex items-center gap-2">
        <Input type="number" className="w-28" value={text} min={item.min} max={item.max} aria-label={item.label} onChange={(e) => setText(e.target.value)} />
        <span className="w-14 text-xs text-muted-foreground">{item.unit}</span>
        <Button disabled={busy || !valid || num === item.value} onClick={() => save(num)}>Save</Button>
        <Button variant="outline" disabled={busy || !item.customised} onClick={() => save(null)}>Reset</Button>
      </div>
    </div>
  );
}

export function TunableSettings() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery<Tunable[]>({ queryKey: ['tunables'], queryFn: () => backend.listTunables() });
  return (
    <Card>
      <CardHeader><CardTitle>Bot behaviour</CardTitle></CardHeader>
      <CardContent>
        {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
        {error ? <p className="text-sm text-destructive">Could not load these settings.</p> : null}
        {(data ?? []).map((item) => (
          <Row key={item.key} item={item} onSaved={() => queryClient.invalidateQueries({ queryKey: ['tunables'] })} />
        ))}
      </CardContent>
    </Card>
  );
}
