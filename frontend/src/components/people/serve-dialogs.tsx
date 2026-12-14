'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AdminChips } from '@/components/people/groups-panel';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import type { WaGroup } from '@/lib/people';

function useRefreshPeople() {
  const queryClient = useQueryClient();
  return () => Promise.all(['wa-groups', 'class-signups'].map((k) => queryClient.invalidateQueries({ queryKey: [k] }))
    .concat(queryClient.invalidateQueries({ queryKey: ['admin-resource', 'classes'] })));
}

const courseCodeFrom = (subject: string) => (subject.match(/[A-Za-z]{2,4}\s?-?\d{3}/)?.[0] ?? '').toUpperCase();

/** Make a group Chirp is in serve as a class: either link the matching sign-up, or register a new class. */
export function ServeGroupDialog({ group, onClose }: { group: WaGroup | null; onClose: () => void }) {
  const { toast } = useToast();
  const refresh = useRefreshPeople();
  const [name, setName] = React.useState('');
  const [code, setCode] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (group) { setName(group.suggested_signup?.class_name ?? group.subject); setCode(courseCodeFrom(group.subject)); } }, [group]);
  const suggestion = group?.suggested_signup ?? null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!group) return;
    setBusy(true);
    try {
      if (suggestion) await backend.linkSignupToGroup(suggestion.signup_id, group.jid);
      else await backend.createAdminResource('classes', { name: name.trim(), status: 'active', data: { course_code: code.trim() || 'GENERAL', group_jid: group.jid } });
      await refresh();
      toast({ title: `${suggestion?.class_name ?? name} is now served by Chirp`, description: 'Assignments posted in the group will be picked up.', type: 'success' });
      onClose();
    } catch (err) { toast({ title: 'Could not set up the class', description: err instanceof Error ? err.message : 'Try again.', type: 'error' }); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open={Boolean(group)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        {group && (
          <form className="space-y-4" onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>{suggestion ? 'Link sign-up to this group' : 'Serve this group as a class'}</DialogTitle>
              <DialogDescription>{suggestion ? `“${suggestion.class_name}” was requested by ${suggestion.rep_name}, who is an admin of this group. Linking starts the free trial and tells the group.` : 'Chirp will read assignments posted in this group and share approved ones back to it.'}</DialogDescription>
            </DialogHeader>
            <div className="rounded-xl bg-muted/40 p-3 text-sm"><p className="font-medium">{group.subject}</p><p className="mb-2 text-xs text-muted-foreground">{group.size.toLocaleString()} members</p><AdminChips admins={group.admins} limit={4} /></div>
            {!suggestion && (
              <>
                <div className="space-y-1.5"><Label htmlFor="cls-name">Class name</Label><Input id="cls-name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="cls-code">Course code <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="cls-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="CSC 301" /></div>
              </>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={busy || (!suggestion && name.trim().length < 2)}>{busy ? 'Working…' : suggestion ? 'Link sign-up' : 'Serve as class'}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Link a pending sign-up to one of the groups Chirp is already in, without waiting for the rep to send the code. */
export function LinkSignupDialog({ signup, groups, onClose }: { signup: { id: string; class_name: string; rep_name: string; rep_phone: string } | null; groups: WaGroup[]; onClose: () => void }) {
  const { toast } = useToast();
  const refresh = useRefreshPeople();
  const [jid, setJid] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const free = groups.filter((g) => !g.monitored);
  const suggested = free.find((g) => g.suggested_signup?.signup_id === signup?.id);
  React.useEffect(() => { setJid(suggested?.jid ?? ''); }, [signup, suggested?.jid]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!signup || !jid) return;
    setBusy(true);
    try { await backend.linkSignupToGroup(signup.id, jid); await refresh(); toast({ title: `${signup.class_name} linked`, type: 'success' }); onClose(); }
    catch (err) { toast({ title: 'Could not link the group', description: err instanceof Error ? err.message : 'Try again.', type: 'error' }); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open={Boolean(signup)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <form className="space-y-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>Link “{signup?.class_name}” to a group</DialogTitle>
            <DialogDescription>Pick the WhatsApp group of this class. Groups where {signup?.rep_name} is an admin are marked as a match.</DialogDescription>
          </DialogHeader>
          {free.length === 0 ? <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Chirp is not in any unlinked group yet. Ask the course rep to add the Chirp number to the class group, then refresh.</p> : (
            <div className="space-y-1.5">
              <Label>WhatsApp group</Label>
              <Select value={jid} onValueChange={setJid}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Choose a group…" /></SelectTrigger>
                <SelectContent>{[...free].sort((a, b) => Number(b.jid === suggested?.jid) - Number(a.jid === suggested?.jid)).map((g) => <SelectItem key={g.jid} value={g.jid}>{g.subject}{g.jid === suggested?.jid ? ' · match' : ''} ({g.size})</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy || !jid}>{busy ? 'Linking…' : 'Link group'}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
