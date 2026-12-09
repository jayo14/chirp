'use client';

import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { DialogForm, ConfirmDialog } from '@/components/dialog-form';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AdminResourceWorkbench } from '@/components/admin-resource-workbench';

interface AdminUser {
  id: string;
  phone_or_jid: string;
  name?: string | null;
  is_active: boolean;
  role: string;
  created_at: string;
}

const ROLE_BADGE: Record<string, string> = {
  super_admin: 'border-line text-foreground',
  admin: 'border-line text-foreground',
  moderator: 'border-line text-foreground',
};

export default function UsersPage() {
  const [users, setUsers] = React.useState<AdminUser[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'all' | 'active' | 'suspended'>('all');
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [activeTotal, setActiveTotal] = React.useState(0);
  const [inactiveTotal, setInactiveTotal] = React.useState(0);
  const [suspendTarget, setSuspendTarget] = React.useState<AdminUser | null>(null);
  const [savingStatus, setSavingStatus] = React.useState(false);
  const [addingAdmin, setAddingAdmin] = React.useState(false);
  const [addDialogOpen, setAddDialogOpen] = React.useState(false);
  const [newJid, setNewJid] = React.useState('');
  const [newName, setNewName] = React.useState('');
  const [newRole, setNewRole] = React.useState('admin');
  const requestGeneration = React.useRef(0);
  const { toast } = useToast();

  const loadUsers = React.useCallback(async () => {
    const generation = ++requestGeneration.current;
    setLoading(true);
    try {
      const [data, active, inactive] = await Promise.all([
        backend.listAdmins({ search: search || undefined, is_active: statusFilter === 'all' ? undefined : statusFilter === 'active', page, page_size: 25 }),
        backend.listAdmins({ is_active: true, page: 1, page_size: 1 }),
        backend.listAdmins({ is_active: false, page: 1, page_size: 1 }),
      ]);
      if (generation !== requestGeneration.current) return;
      setUsers(Array.isArray(data) ? data : data.items ?? []);
      setTotal(Array.isArray(data) ? data.length : data.total ?? 0);
      setActiveTotal(Array.isArray(active) ? active.length : active.total ?? 0);
      setInactiveTotal(Array.isArray(inactive) ? inactive.length : inactive.total ?? 0);
      setLoadError(null);
    } catch {
      if (generation !== requestGeneration.current) return;
      setLoadError('Administrators could not be loaded. Refresh to retry.');
      toast({ title: 'Administrators could not be loaded. Refresh to retry.', type: 'error' });
    } finally {
      if (generation === requestGeneration.current) setLoading(false);
    }
  }, [page, search, statusFilter, toast]);

  React.useEffect(() => { void loadUsers(); }, [loadUsers]);

  async function handleAddAdmin() {
    const jid = newJid.trim();
    if (!jid) {
      toast({ title: 'Enter a WhatsApp JID or phone number.', type: 'error' });
      return;
    }
    setAddingAdmin(true);
    try {
      await backend.addAdmin(jid, newName.trim() || undefined, newRole);
      toast({ title: 'Administrator added', type: 'success' });
      setAddDialogOpen(false);
      setNewJid('');
      setNewName('');
      setNewRole('admin');
      if (page === 1) await loadUsers();
      else setPage(1);
    } catch (error) {
      toast({ title: 'Administrator was not added.', description: error instanceof Error ? error.message : 'Check the JID and try again.', type: 'error' });
    } finally {
      setAddingAdmin(false);
    }
  }

  async function toggleAdmin(id: string, isActive: boolean): Promise<boolean> {
    setSavingStatus(true);
    try {
      await backend.setAdminActive(id, !isActive);
      toast({ title: `Administrator ${!isActive ? 'activated' : 'suspended'}`, type: 'success' });
      await loadUsers();
      return true;
    } catch (error) {
      toast({ title: 'Administrator status was not changed.', description: error instanceof Error ? error.message : 'Refresh and try again.', type: 'error' });
      return false;
    } finally {
      setSavingStatus(false);
    }
  }

  return (
    <div className="space-y-5">
      <DashboardLayoutHeader
        title="Users & Classes"
        description="Manage WhatsApp command administrators. Class management is not available in the current backend."
      />

      <StatStrip cols="lg:grid-cols-3">
        <StatCard
          title="Administrators"
          value={loading ? '—' : (activeTotal + inactiveTotal).toLocaleString()}
          subtitle={loading ? 'Loading administrator totals' : `${activeTotal} active`}
          icon="people"
          status={activeTotal + inactiveTotal === 0 ? 'idle' : inactiveTotal ? 'away' : 'online'}
        />
        <StatCard
          title="Active"
          value={loading ? '—' : activeTotal.toLocaleString()}
          subtitle="Can issue WhatsApp admin commands"
          icon="check_circle"
          status="online"
        />
        <StatCard
          title="Suspended"
          value={loading ? '—' : inactiveTotal.toLocaleString()}
          subtitle="Blocked from WhatsApp admin commands"
          icon="block"
          status={inactiveTotal > 0 ? 'away' : 'online'}
        />
      </StatStrip>

      <Card className="border-line shadow-none">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <CardTitle className="text-sm font-bold">WhatsApp administrators</CardTitle>
          <DialogForm
            trigger={
              <Button variant="outline" size="sm" className="min-h-11 flex items-center gap-1">
                <Icon name="person_add" className="h-4 w-4" /> Add Admin
              </Button>
            }
            title="Add Administrator"
            description="Add a WhatsApp JID or phone number to the administrator allow-list."
            confirmLabel="Add Administrator"
            onConfirm={handleAddAdmin}
            loading={addingAdmin}
            open={addDialogOpen}
            onOpenChange={(open) => {
              setAddDialogOpen(open);
              if (!open) { setNewJid(''); setNewName(''); setNewRole('admin'); }
            }}
          >
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="add-jid">WhatsApp JID / Phone</Label>
                <Input
                  id="add-jid"
                  value={newJid}
                  onChange={(e) => setNewJid(e.target.value)}
                  placeholder="Digits or WhatsApp JID"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="add-name">Name (optional)</Label>
                <Input
                  id="add-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Display name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="add-role">Role</Label>
                <select id="add-role" value={newRole} onChange={(event) => setNewRole(event.target.value)} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm">
                  <option value="admin">Admin</option><option value="moderator">Moderator</option><option value="super_admin">Super admin</option>
                </select>
              </div>
            </div>
          </DialogForm>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row">
            <Input type="search" aria-label="Search all WhatsApp administrators" placeholder="Search JID, name or role" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="min-h-11 w-full sm:max-w-md" />
            <Select value={statusFilter} onValueChange={(value) => { setStatusFilter(value as typeof statusFilter); setPage(1); }}>
              <SelectTrigger className="min-h-11 w-full sm:w-48" aria-label="Filter administrators by status"><SelectValue/></SelectTrigger>
              <SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="suspended">Suspended</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="overflow-x-auto">
            <Table className="dashboard-data-table">
              <TableHeader>
                <TableRow>
                  <TableHead>JID / Phone</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-32 flex items-center justify-center text-muted-foreground">
                      Loading administrators…
                    </TableCell>
                  </TableRow>
                ) : loadError ? (
                  <TableRow><TableCell colSpan={5} className="h-32 text-center text-muted-foreground">{loadError}<Button variant="link" onClick={() => void loadUsers()}>Retry</Button></TableCell></TableRow>
                ) : users.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-32 flex items-center justify-center text-muted-foreground">
                      No WhatsApp administrators found. Add an administrator above.
                    </TableCell>
                  </TableRow>
                ) : (
                  users.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell label="JID / Phone" className="font-mono text-xs">{u.phone_or_jid}</TableCell>
                      <TableCell label="Name">{u.name || '—'}</TableCell>
                      <TableCell label="Role">
                        <Badge
                          variant="outline"
                          className={cn(ROLE_BADGE[u.role] || '', 'text-xs')}
                        >
                          {u.role.replace(/\b\w/g, (l) => l.toUpperCase())}
                        </Badge>
                      </TableCell>
                      <TableCell label="Status">
                        <Badge
                          variant={u.is_active ? 'success' : 'outline'}
                          className="text-xs"
                        >
                          {u.is_active ? 'Active' : 'Suspended'}
                        </Badge>
                      </TableCell>
                      <TableCell label="Actions" className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="min-h-11 min-w-11"
                          onClick={() => u.is_active ? setSuspendTarget(u) : toggleAdmin(u.id, u.is_active)}
                          disabled={savingStatus}
                          aria-label={u.is_active ? 'Suspend administrator' : 'Activate administrator'}
                        >
                          <Icon
                            name={u.is_active ? 'block' : 'check_circle'}
                            className="h-4 w-4"
                          />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <div className="mt-4 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <p className="text-sm text-muted-foreground">{total} administrator(s) · page {page} of {Math.max(1, Math.ceil(total / 25))}</p>
            <div className="flex gap-2"><Button variant="outline" className="min-h-11" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</Button><Button variant="outline" className="min-h-11" disabled={page >= Math.ceil(total / 25) || loading} onClick={() => setPage((current) => current + 1)}>Next</Button></div>
          </div>
        </CardContent>
      </Card>
      <AdminResourceWorkbench kind="classes" title="Classes" description="Register WhatsApp class groups. Active group JIDs are monitored for assignment intake, and assignments detected there are delivered back to that group." fields={[{ key: 'course_code', label: 'Course code', required: true }, { key: 'group_jid', label: 'WhatsApp group JID' }, { key: 'description', label: 'Description' }]} />
      <Card className="border-line shadow-none"><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3"><CardTitle className="text-sm font-bold">Learner invitations</CardTitle><Badge variant="outline">Email delivery unavailable</Badge></CardHeader><CardContent><p className="text-sm text-muted-foreground">This application has no learner account store or email delivery provider. Administrator accounts are managed above; class invitations cannot yet be sent or accepted.</p></CardContent></Card>
      <ConfirmDialog
        open={Boolean(suspendTarget)}
        onOpenChange={(open) => !open && setSuspendTarget(null)}
        title="Suspend WhatsApp administrator?"
        description={`${suspendTarget?.name || suspendTarget?.phone_or_jid || 'This administrator'} will no longer be authorized for WhatsApp admin commands.`}
        confirmLabel="Suspend administrator"
        loading={savingStatus}
        onConfirm={async () => {
          if (!suspendTarget) return;
          const updated = await toggleAdmin(suspendTarget.id, true);
          if (updated) setSuspendTarget(null);
        }}
      />
    </div>
  );
}
