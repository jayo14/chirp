'use client';

import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { DialogForm, ConfirmDialog } from '@/components/dialog-form';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { DataTable, MonoIdCell, StatusDotCell } from '@/components/data-table';
import { DialogField } from '@/components/dialog-fields';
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
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'all' | 'active' | 'suspended'>('all');
  const [activeTotal, setActiveTotal] = React.useState(0);
  const [inactiveTotal, setInactiveTotal] = React.useState(0);
  const [suspendTarget, setSuspendTarget] = React.useState<AdminUser | null>(null);
  const [savingStatus, setSavingStatus] = React.useState(false);
  const [addingAdmin, setAddingAdmin] = React.useState(false);
  const [addDialogOpen, setAddDialogOpen] = React.useState(false);
  const [newJid, setNewJid] = React.useState('');
  const [newName, setNewName] = React.useState('');
  const [newRole, setNewRole] = React.useState('admin');
  const { toast } = useToast();

  const loadUsers = React.useCallback(async () => {
    const [data, active, inactive] = await Promise.all([
      backend.listAdmins({ search: search || undefined, is_active: statusFilter === 'all' ? undefined : statusFilter === 'active', page, page_size: 25 }),
      backend.listAdmins({ is_active: true, page: 1, page_size: 1 }),
      backend.listAdmins({ is_active: false, page: 1, page_size: 1 }),
    ]);
    const items = Array.isArray(data) ? data : data.items ?? [];
    setUsers(items);
    setTotal(Array.isArray(data) ? data.length : data.total ?? 0);
    setActiveTotal(Array.isArray(active) ? active.length : active.total ?? 0);
    setInactiveTotal(Array.isArray(inactive) ? inactive.length : inactive.total ?? 0);
  }, [page, search, statusFilter]);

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
          value={(activeTotal + inactiveTotal).toLocaleString()}
          subtitle={`${activeTotal} active`}
          icon="people"
          status={activeTotal + inactiveTotal === 0 ? 'idle' : inactiveTotal ? 'away' : 'online'}
        />
        <StatCard
          title="Active"
          value={activeTotal.toLocaleString()}
          subtitle="Can issue WhatsApp admin commands"
          icon="check_circle"
          status="online"
        />
        <StatCard
          title="Suspended"
          value={inactiveTotal.toLocaleString()}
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
              <DialogField
                id="add-jid"
                label="WhatsApp JID / Phone"
                type="text"
                value={newJid}
                onChange={(value) => setNewJid(String(value))}
                placeholder="Digits or WhatsApp JID"
                required
                validation={{ required: true, minLength: { value: 5, message: 'Enter a valid phone number or WhatsApp JID' } }}
              />
              <DialogField
                id="add-name"
                label="Name (optional)"
                type="text"
                value={newName}
                onChange={(value) => setNewName(String(value))}
                placeholder="Display name"
              />
              <DialogField
                id="add-role"
                label="Role"
                type="select"
                value={newRole}
                onChange={(value) => setNewRole(String(value))}
                options={[
                  { label: 'Admin', value: 'admin' },
                  { label: 'Moderator', value: 'moderator' },
                  { label: 'Super admin', value: 'super_admin' },
                ]}
              />
            </div>
          </DialogForm>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={[
              { key: 'phone_or_jid', header: 'JID / Phone', accessor: (r: AdminUser) => <MonoIdCell value={r.phone_or_jid} />, sortable: true },
              { key: 'name', header: 'Name', accessor: (r: AdminUser) => r.name || '—', sortable: true },
              { key: 'role', header: 'Role', accessor: (r: AdminUser) => (
                <Badge variant="outline" className="text-xs">{r.role.replace(/\b\w/g, (l) => l.toUpperCase())}</Badge>
              ), sortable: true, filterOptions: [
                { label: 'Admin', value: 'admin' },
                { label: 'Moderator', value: 'moderator' },
                { label: 'Super admin', value: 'super_admin' },
              ] },
              { key: 'is_active', header: 'Status', accessor: (r: AdminUser) => (
                <StatusDotCell status={r.is_active ? 'online' : 'offline'} label={r.is_active ? 'Active' : 'Suspended'} />
              ), sortable: true, filterOptions: [
                { label: 'Active', value: 'active' },
                { label: 'Suspended', value: 'suspended' },
              ] },
              { key: 'actions', header: 'Actions', accessor: () => null },
            ]}
            fetchData={async ({ page, page_size, search, filters }) => {
              const status = filters?.is_active === 'active' ? true : filters?.is_active === 'suspended' ? false : undefined;
              const data = await backend.listAdmins({
                search: search || undefined,
                is_active: status,
                page,
                page_size,
              });
              const items = Array.isArray(data) ? data : data.items ?? [];
              return {
                items: items as AdminUser[],
                page,
                page_size,
                total: Array.isArray(data) ? data.length : data.total ?? 0,
                total_pages: Math.ceil((Array.isArray(data) ? data.length : data.total ?? 0) / page_size),
              };
            }}
            rowActions={(row): any[] => [
              {
                label: row.is_active ? 'Suspend administrator' : 'Activate administrator',
                icon: row.is_active ? 'block' : 'check_circle',
                onClick: async () => {
                  if (row.is_active) setSuspendTarget(row);
                  else await toggleAdmin(row.id, row.is_active);
                },
                disabled: savingStatus,
              },
            ]}
            idAccessor={(r) => r.id}
            caption="WhatsApp administrators"
            emptyState={<span>No WhatsApp administrators found. Add an administrator above.</span>}
          />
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
