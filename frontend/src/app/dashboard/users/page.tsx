'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FRESH } from '@/lib/query-client';
import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
import { ClassesPanel, useClasses } from '@/components/people/classes-panel';
import { GroupsPanel, useWhatsAppGroups } from '@/components/people/groups-panel';
import { GlobalMaintenanceCard } from '@/components/people/maintenance';
import { ServeGroupDialog } from '@/components/people/serve-dialogs';
import type { WaGroup } from '@/lib/people';
import { ClassSignupsPanel } from '@/components/class-signups-panel';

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
  const [suspendTarget, setSuspendTarget] = React.useState<AdminUser | null>(null);
  const [savingStatus, setSavingStatus] = React.useState(false);
  const [addingAdmin, setAddingAdmin] = React.useState(false);
  const [addDialogOpen, setAddDialogOpen] = React.useState(false);
  const [newJid, setNewJid] = React.useState('');
  const [newName, setNewName] = React.useState('');
  const [newRole, setNewRole] = React.useState('admin');
  const { toast } = useToast();
  const [tab, setTab] = React.useState('admins');
  const [serving, setServing] = React.useState<WaGroup | null>(null);
  const classCount = useClasses().data?.length ?? 0;
  const groupCount = useWhatsAppGroups().data?.length ?? 0;
  const waiting = (useQuery({ queryKey: ['class-signups'], queryFn: () => backend.classSignups() as Promise<Array<{ status: string }>>, ...FRESH.fast }).data ?? []).filter((r) => r.status === 'pending').length;

  const queryClient = useQueryClient();
  const counts = useQuery({
    queryKey: ['admin-counts'],
    queryFn: async () => {
      const [active, inactive] = await Promise.all([
        backend.listAdmins({ is_active: true, page: 1, page_size: 1 }),
        backend.listAdmins({ is_active: false, page: 1, page_size: 1 }),
      ]);
      const count = (r: any) => (Array.isArray(r) ? r.length : r.total ?? 0);
      return { active: count(active), inactive: count(inactive) };
    },
    ...FRESH.slow,
  });
  const activeTotal = counts.data?.active ?? 0;
  const inactiveTotal = counts.data?.inactive ?? 0;
  // Anything that changes who is an administrator refreshes both the counts and the table.
  const refreshAdmins = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['admin-counts'] }),
    queryClient.invalidateQueries({ queryKey: ['table', 'admins'] }),
  ]);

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
      await refreshAdmins();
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
      await refreshAdmins();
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
        description="Who can run Chirp, the classes it serves, the WhatsApp groups it is in, and new class sign-ups."
      />

      <GlobalMaintenanceCard />

      <StatStrip cols="sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Administrators" value={activeTotal.toLocaleString()} subtitle={inactiveTotal ? `${inactiveTotal} suspended` : 'All active'} icon="people" />
        <StatCard title="Classes served" value={classCount.toLocaleString()} subtitle="Groups Chirp reads from" icon="school" />
        <StatCard title="WhatsApp groups" value={groupCount.toLocaleString()} subtitle={groupCount ? `${Math.max(groupCount - classCount, 0)} not served` : 'Chirp is in none yet'} icon="forum" />
        <StatCard title="Sign-ups waiting" value={waiting.toLocaleString()} subtitle={waiting ? 'Need a group linked' : 'Nothing to link'} icon="hourglass_empty" />
      </StatStrip>

      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="space-y-5">
        <TabsList>
          <TabsTrigger value="admins">Administrators</TabsTrigger>
          <TabsTrigger value="classes">Classes{classCount ? <span className="ml-1.5 text-xs text-muted-foreground">{classCount}</span> : null}</TabsTrigger>
          <TabsTrigger value="groups">WhatsApp groups{groupCount ? <span className="ml-1.5 text-xs text-muted-foreground">{groupCount}</span> : null}</TabsTrigger>
          <TabsTrigger value="signups">Sign-ups</TabsTrigger>
        </TabsList>
        <TabsContent value="admins">
      <Card>
        <CardHeader className="flex flex-row space-y-0 flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <CardTitle className="text-sm font-bold">WhatsApp administrators</CardTitle>
          <DialogForm
            trigger={
              <Button variant="outline" size="sm" className=" flex items-center gap-1">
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
            queryKey="admins"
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
        </TabsContent>
        <TabsContent value="classes">
          <ClassesPanel onAdd={() => setTab('groups')} />
        </TabsContent>
        <TabsContent value="groups">
          <GroupsPanel onServe={setServing} />
        </TabsContent>
        <TabsContent value="signups">
          <ClassSignupsPanel />
        </TabsContent>
      </Tabs>
      <ServeGroupDialog group={serving} onClose={() => setServing(null)} />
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
