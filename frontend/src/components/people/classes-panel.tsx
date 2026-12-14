'use client';

import * as React from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { GraduationCap, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/dialog-form';
import { AdminChips, useWhatsAppGroups } from '@/components/people/groups-panel';
import { backend } from '@/lib/api';
import { FRESH } from '@/lib/query-client';
import { useToast } from '@/lib/hooks';
import type { ClassRecord } from '@/lib/people';

export function useClasses() {
  return useQuery({
    queryKey: ['admin-resource', 'classes', 'all'],
    queryFn: async () => ((await backend.listAdminResources('classes', { page: 1, page_size: 100, sort: 'updated_at', order: 'desc' })).items ?? []) as ClassRecord[],
    placeholderData: keepPreviousData,
    ...FRESH.slow,
  });
}

export function ClassesPanel({ onAdd }: { onAdd: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const classes = useClasses();
  const groups = useWhatsAppGroups();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [removing, setRemoving] = React.useState<ClassRecord | null>(null);
  const byJid = new Map((groups.data ?? []).map((g) => [g.jid, g]));

  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['admin-resource', 'classes'] }),
    queryClient.invalidateQueries({ queryKey: ['wa-groups'] }),
  ]);

  async function act(key: string, fn: () => Promise<unknown>, success: string) {
    setBusy(key);
    try { await fn(); await refresh(); toast({ title: success, type: 'success' }); }
    catch (e) { toast({ title: 'That did not work', description: e instanceof Error ? e.message : 'Try again.', type: 'error' }); }
    finally { setBusy(null); }
  }

  const rows = classes.data ?? [];
  if (classes.isPending) return <div className="grid gap-4 lg:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-44 rounded-2xl" />)}</div>;
  if (rows.length === 0) {
    return <Empty icon="school" title="No classes yet" description="A class is a WhatsApp group Chirp reads assignments from. Pick one of the groups Chirp is already in, or wait for a course rep to sign up." action={<Button onClick={onAdd}><Plus className="size-4" />Add a class</Button>} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={onAdd}><Plus className="size-4" />Add a class</Button></div>
      <div className="grid gap-4 lg:grid-cols-2">
        {rows.map((c) => {
          const jid = String(c.data?.group_jid ?? '');
          const group = byJid.get(jid);
          const active = c.status === 'active';
          return (
            <Card key={c.id} className="flex flex-col gap-3 p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-chirp-soft text-chirp-forest"><GraduationCap className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-heading text-sm font-extrabold">{c.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{[c.data?.school, c.data?.course_code].filter(Boolean).join(' · ') || 'No details'}</p>
                </div>
                <Badge variant={active ? 'success' : 'secondary'}>{active ? 'Active' : 'Paused'}</Badge>
              </div>

              <div className="rounded-xl bg-muted/40 p-3 text-xs">
                {group ? (
                  <div className="space-y-2">
                    <p className="font-medium text-foreground">{group.subject} <span className="font-normal text-muted-foreground">· {group.size.toLocaleString()} members</span></p>
                    <AdminChips admins={group.admins} limit={3} />
                  </div>
                ) : jid ? (
                  <p className="text-muted-foreground">{groups.isPending ? 'Looking up the group…' : 'Chirp can’t see this group right now. It may have been removed from it.'}</p>
                ) : <p className="text-muted-foreground">No WhatsApp group is attached to this class yet.</p>}
              </div>

              {c.data?.rep_name && <p className="text-xs text-muted-foreground">Signed up by {String(c.data.rep_name)}{c.data.rep_phone ? ` · ${c.data.rep_phone}` : ''}</p>}

              <div className="mt-auto flex flex-wrap gap-2 border-t border-border pt-3">
                <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void act(`s-${c.id}`, () => backend.updateAdminResource('classes', c.id, { name: c.name, status: active ? 'paused' : 'active', data: c.data }), active ? 'Class paused: Chirp ignores its group' : 'Class resumed')}>
                  {active ? <><Pause className="size-3.5" />Pause</> : <><Play className="size-3.5" />Resume</>}
                </Button>
                <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={busy !== null} onClick={() => setRemoving(c)}><Trash2 className="size-3.5" />Remove</Button>
              </div>
            </Card>
          );
        })}
      </div>
      <ConfirmDialog open={Boolean(removing)} onOpenChange={(o) => !o && setRemoving(null)} title={`Remove ${removing?.name ?? 'class'}?`} description="Chirp stops reading assignments from its group. Past assignments are kept." confirmLabel="Remove class" loading={busy !== null}
        onConfirm={async () => { if (removing) { const c = removing; setRemoving(null); await act(`d-${c.id}`, () => backend.deleteAdminResource('classes', c.id), 'Class removed'); } }} />
    </div>
  );
}
