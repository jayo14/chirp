'use client';

import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FRESH } from '@/lib/query-client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty } from '@/components/ui/empty';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { backend } from '@/lib/api';
import { LinkSignupDialog } from '@/components/people/serve-dialogs';
import { useWhatsAppGroups } from '@/components/people/groups-panel';
import { formatPhone } from '@/lib/people';

interface Signup {
  id: string; created_at: string; status: 'pending' | 'linked' | 'expired'; class_name: string; school: string; class_size: number | null;
  rep_name: string; rep_phone: string; rep_email: string | null; group_jid: string | null; trial_ends_at: string | null;
}

const STATUS: Record<Signup['status'], { label: string; variant: 'success' | 'warning' | 'secondary' }> = {
  linked: { label: 'Linked', variant: 'success' },
  pending: { label: 'Waiting for group', variant: 'warning' },
  expired: { label: 'Code expired', variant: 'secondary' },
};

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/** Classes that asked for Chirp through the public "Get Chirp for my class" flow. */
export function ClassSignupsPanel() {
  const queryClient = useQueryClient();
  // A sign-up flips to "linked" the moment the rep sends the code, so keep this fresh.
  const query = useQuery({ queryKey: ['class-signups'], queryFn: () => backend.classSignups() as Promise<Signup[]>, ...FRESH.fast });
  const rows: Signup[] | null = query.data ?? (query.isError ? [] : null);
  const error = query.isError ? 'Could not load class sign-ups.' : '';
  const load = () => queryClient.invalidateQueries({ queryKey: ['class-signups'] });

  const groups = useWhatsAppGroups();
  const [linking, setLinking] = React.useState<Signup | null>(null);
  const matched = new Set((groups.data ?? []).map((g) => g.suggested_signup?.signup_id).filter(Boolean));
  const pending = rows?.filter((r) => r.status === 'pending').length ?? 0;

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Class sign-ups</CardTitle>
          <CardDescription>Course reps and students who used Get Chirp for my class. A class goes live once its group is linked.</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          {pending > 0 && <Badge variant="warning">{pending} waiting</Badge>}
          <Button variant="outline" size="sm" onClick={() => void load()}><Icon name="refresh" className="size-4" />Refresh</Button>
        </div>
      </CardHeader>
      <CardContent>
        {rows === null ? <div className="space-y-2"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
          : error ? <p role="alert" className="text-sm text-destructive">{error}</p>
          : rows.length === 0 ? <Empty icon="school" title="No sign-ups yet" description="When someone completes the form on the website, they appear here." />
          : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <Table>
                <TableHeader><TableRow className="hover:bg-transparent"><TableHead>Class</TableHead><TableHead>Signed up by</TableHead><TableHead>Status</TableHead><TableHead>Trial ends</TableHead><TableHead>Signed up</TableHead><TableHead className="text-right">Action</TableHead></TableRow></TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell><div className="font-medium">{r.class_name}</div><div className="text-xs text-muted-foreground">{r.school}{r.class_size ? ` · ${r.class_size} students` : ''}</div></TableCell>
                      <TableCell><div>{r.rep_name}</div><a className="text-xs text-muted-foreground hover:underline" href={`https://wa.me/${r.rep_phone}`} target="_blank" rel="noopener noreferrer">{formatPhone(r.rep_phone)}</a></TableCell>
                      <TableCell><Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge></TableCell>
                      <TableCell className="tabular-nums">{date(r.trial_ends_at)}</TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">{date(r.created_at)}</TableCell>
                      <TableCell className="text-right">{r.status === 'pending' ? <Button size="sm" variant={matched.has(r.id) ? 'default' : 'outline'} onClick={() => setLinking(r)}>{matched.has(r.id) ? 'Link matching group' : 'Link to group'}</Button> : <span className="text-xs text-muted-foreground">{r.status === 'linked' ? 'Done' : 'Ask them to re-register'}</span>}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
      </CardContent>
      <LinkSignupDialog signup={linking} groups={groups.data ?? []} onClose={() => setLinking(null)} />
    </Card>
  );
}
