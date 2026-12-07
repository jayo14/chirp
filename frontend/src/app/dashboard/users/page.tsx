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
import { DialogForm } from '@/components/dialog-form';
import { StatCard, StatStrip } from '@/components/stat-strip';

interface AdminUser {
  id: string;
  phone_or_jid: string;
  name?: string | null;
  is_active: boolean;
  role: string;
  created_at: string;
}

const ROLE_BADGE: Record<string, string> = {
  super_admin: 'bg-purple-50 text-purple-700 border-purple-100',
  admin: 'bg-blue-50 text-blue-700 border-blue-100',
  moderator: 'bg-amber-50 text-amber-700 border-amber-100',
};

export default function UsersPage() {
  const [users, setUsers] = React.useState<AdminUser[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [addDialogOpen, setAddDialogOpen] = React.useState(false);
  const [newJid, setNewJid] = React.useState('');
  const [newName, setNewName] = React.useState('');
  const [newRole, setNewRole] = React.useState('admin');
  const { toast } = useToast();

  React.useEffect(() => {
    loadUsers();
  }, []);

  async function loadUsers() {
    setLoading(true);
    try {
      const data = await backend.listAdmins();
      setUsers(data);
    } catch (err) {
      toast({ title: 'Failed to load administrators', type: 'error' });
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function handleAddAdmin() {
    if (!newJid) return;
    try {
      await backend.addAdmin(newJid, newName || undefined, newRole);
      toast({ title: 'Administrator added', type: 'success' });
      setAddDialogOpen(false);
      setNewJid('');
      setNewName('');
      setNewRole('admin');
      loadUsers();
    } catch (err) {
      toast({ title: 'Failed to add administrator', type: 'error' });
    }
  }

  async function toggleAdmin(id: string, isActive: boolean) {
    try {
      await backend.setAdminActive(id, !isActive);
      toast({ title: `Administrator ${!isActive ? 'activated' : 'suspended'}`, type: 'success' });
      loadUsers();
    } catch (err) {
      toast({ title: 'Failed to update administrator', type: 'error' });
    }
  }

  const activeCount = users.filter((u) => u.is_active).length;

  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="Users & Classes"
        description="Manage administrators and their access to the Chirp control plane."
      />

      <StatStrip cols="lg:grid-cols-3">
        <StatCard
          title="Administrators"
          value={users.length.toLocaleString()}
          subtitle={activeCount === users.length ? 'All active' : `${activeCount} active`}
          icon="people"
          status={users.length > 0 ? (activeCount === users.length ? 'online' : 'away') : 'idle'}
        />
        <StatCard
          title="Active"
          value={activeCount.toLocaleString()}
          subtitle="Can sign in"
          icon="check_circle"
          status="online"
        />
        <StatCard
          title="Suspended"
          value={(users.length - activeCount).toLocaleString()}
          subtitle="Cannot sign in"
          icon="block"
          status={users.length - activeCount > 0 ? 'away' : 'online'}
        />
      </StatStrip>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Administrators</CardTitle>
          <DialogForm
            trigger={
              <Button variant="outline" size="sm" className="flex items-center gap-1">
                <Icon name="person_add" className="h-4 w-4" /> Add Admin
              </Button>
            }
            title="Add Administrator"
            description="Invite a new WhatsApp administrator for class management."
            confirmLabel="Add Administrator"
            onConfirm={handleAddAdmin}
          >
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="add-jid">WhatsApp JID / Phone</Label>
                <Input
                  id="add-jid"
                  value={newJid}
                  onChange={(e) => setNewJid(e.target.value)}
                  placeholder="2348012345678@s.whatsapp.net"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="add-name">Name (optional)</Label>
                <Input
                  id="add-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="John Doe"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="add-role">Role</Label>
                <Input
                  id="add-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="admin"
                />
              </div>
            </div>
          </DialogForm>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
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
                ) : users.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-32 flex items-center justify-center text-muted-foreground">
                      No administrators found. Add your first admin above.
                    </TableCell>
                  </TableRow>
                ) : (
                  users.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell className="font-mono text-xs">{u.phone_or_jid}</TableCell>
                      <TableCell>{u.name || '—'}</TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(ROLE_BADGE[u.role] || '', 'text-xs')}
                        >
                          {u.role.replace(/\b\w/g, (l) => l.toUpperCase())}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={u.is_active ? 'success' : 'outline'}
                          className="text-xs"
                        >
                          {u.is_active ? 'Active' : 'Suspended'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="p-1.5"
                          onClick={() => toggleAdmin(u.id, u.is_active)}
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
        </CardContent>
      </Card>
    </div>
  );
}
