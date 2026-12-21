'use client';

import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, GraduationCap, RefreshCw, Search, ShieldCheck, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { GroupMaintenanceSwitch } from '@/components/people/maintenance';
import { backend } from '@/lib/api';
import { FRESH } from '@/lib/query-client';
import { formatPhone, type WaGroup } from '@/lib/people';
import { useToast } from '@/lib/hooks';
import { cn } from '@/lib/utils';

/** Shared by the Classes, Groups and Sign-ups views so they all read the same cached list. */
export function useWhatsAppGroups() {
  return useQuery({ queryKey: ['wa-groups'], queryFn: async () => ((await backend.whatsappGroups()).items ?? []) as WaGroup[], ...FRESH.slow, retry: false });
}

export function AdminChips({ admins, limit = 3 }: { admins: WaGroup['admins']; limit?: number }) {
  const [all, setAll] = React.useState(false);
  const shown = all ? admins : admins.slice(0, limit);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {shown.map((a) => (
        <span key={a.phone} title={a.chirp_admin ? `${a.name ?? 'Chirp admin'} is also a Chirp admin` : 'Group admin'} className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium', a.chirp_admin ? 'border-chirp-forest/30 bg-chirp-soft text-chirp-forest' : 'border-border text-muted-foreground')}>
          {a.chirp_admin && <BadgeCheck className="size-3" />}{a.name ?? formatPhone(a.phone)}
        </span>
      ))}
      {admins.length > limit && (
        <button type="button" onClick={() => setAll((v) => !v)} className="rounded-full px-2 py-0.5 text-xs font-medium text-muted-foreground underline-offset-2 hover:underline">{all ? 'Show less' : `+${admins.length - limit} more`}</button>
      )}
    </div>
  );
}

export function GroupsPanel({ onServe }: { onServe: (group: WaGroup) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const groups = useWhatsAppGroups();
  const [search, setSearch] = React.useState('');
  const [refreshing, setRefreshing] = React.useState(false);

  async function refresh() {
    setRefreshing(true);
    try {
      const fresh = await backend.whatsappGroups(true);
      queryClient.setQueryData(['wa-groups'], fresh.items ?? []);
      toast({ title: 'Groups refreshed from WhatsApp', type: 'success' });
    } catch (e) { toast({ title: 'Could not refresh groups', description: e instanceof Error ? e.message : 'Is WhatsApp connected?', type: 'error' }); }
    finally { setRefreshing(false); }
  }

  const items = (groups.data ?? []).filter((g) => !search.trim() || g.subject.toLowerCase().includes(search.trim().toLowerCase()));
  const sorted = [...items].sort((a, b) => Number(b.monitored) - Number(a.monitored) || b.size - a.size);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input type="search" aria-label="Search groups" placeholder="Search groups…" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button variant="outline" onClick={() => void refresh()} disabled={refreshing}><RefreshCw className={cn('size-4', refreshing && 'animate-spin')} />Refresh from WhatsApp</Button>
      </div>

      {groups.isPending ? (
        <div className="grid gap-4 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>
      ) : groups.isError ? (
        <Empty icon="warning" title="Chirp can’t see its groups right now" description="WhatsApp may be disconnected. Reconnect it on the WhatsApp page, then refresh." action={<Button variant="outline" onClick={() => void groups.refetch()}>Try again</Button>} />
      ) : sorted.length === 0 ? (
        <Empty icon="users" title={search ? 'No groups match that search' : 'Chirp is not in any groups yet'} description={search ? undefined : 'Add the Chirp number to a class group and it appears here.'} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {sorted.map((g) => (
            <Card key={g.jid} className="flex flex-col gap-3 p-4">
              <div className="flex items-start gap-3">
                <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', g.monitored ? 'bg-chirp-soft text-chirp-forest' : 'bg-muted text-muted-foreground')}>{g.monitored ? <GraduationCap className="size-5" /> : <Users className="size-5" />}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-heading text-sm font-extrabold" title={g.subject}>{g.subject || 'Unnamed group'}</p>
                  <p className="text-xs text-muted-foreground">{g.size.toLocaleString()} members · {g.admins.length} admin{g.admins.length === 1 ? '' : 's'}</p>
                </div>
                {g.monitored ? <Badge variant="success">Serving as class</Badge> : <Badge variant="outline">Not a class</Badge>}
              </div>
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><ShieldCheck className="size-3.5" />Group admins</p>
                {g.admins.length ? <AdminChips admins={g.admins} /> : <p className="text-xs text-muted-foreground">WhatsApp did not list any admins.</p>}
              </div>
              {g.monitored && <div className="mt-auto"><GroupMaintenanceSwitch jid={g.jid} name={g.subject || 'this group'} /></div>}
              {!g.monitored && (
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  {g.suggested_signup ? <p className="text-xs text-chirp-forest">Matches the sign-up “{g.suggested_signup.class_name}” by {g.suggested_signup.rep_name}</p> : <span className="text-xs text-muted-foreground">Chirp ignores this group</span>}
                  <Button size="sm" onClick={() => onServe(g)}>{g.suggested_signup ? 'Link sign-up' : 'Serve as class'}</Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
