'use client';

import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SecretField } from '@/components/secret-field';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { DialogForm } from '@/components/dialog-form';

interface BotSetting {
  key: string;
  value: string;
  description?: string | null;
}

export default function SettingsPage() {
  const [settings, setSettings] = React.useState<BotSetting[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [addDialogOpen, setAddDialogOpen] = React.useState(false);
  const [editDialogOpen, setEditDialogOpen] = React.useState<BotSetting | null>(null);
  const [newKey, setNewKey] = React.useState('');
  const [newValue, setNewValue] = React.useState('');
  const [newDesc, setNewDesc] = React.useState('');
  const [editKey, setEditKey] = React.useState('');
  const [editValue, setEditValue] = React.useState('');
  const [editDesc, setEditDesc] = React.useState('');
  const { toast } = useToast();

  React.useEffect(() => {
    loadSettings();
  }, []);

  async function loadSettings() {
    setLoading(true);
    try {
      const data = await backend.listSettings();
      setSettings(Array.isArray(data) ? data : []);
    } catch (err) {
      toast({ title: 'Failed to load settings', type: 'error' });
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function handleAddSetting() {
    if (!newKey) return;
    try {
      await backend.setSetting(newKey, newValue, newDesc || undefined);
      toast({ title: 'Setting added', type: 'success' });
      setAddDialogOpen(false);
      setNewKey('');
      setNewValue('');
      setNewDesc('');
      loadSettings();
    } catch (err) {
      toast({ title: 'Failed to add setting', type: 'error' });
    }
  }

  async function handleSaveSetting() {
    if (!editDialogOpen) return;
    try {
      await backend.updateSetting(editDialogOpen.key, editValue, editDesc || undefined);
      toast({ title: 'Setting updated', type: 'success' });
      setEditDialogOpen(null);
      loadSettings();
    } catch (err) {
      toast({ title: 'Failed to update setting', type: 'error' });
    }
  }

  async function deleteSetting(key: string) {
    if (!window.confirm(`Delete setting "${key}"?`)) return;
    try {
      await backend.deleteSetting(key);
      toast({ title: 'Setting deleted', type: 'success' });
      loadSettings();
    } catch (err) {
      toast({ title: 'Failed to delete setting', type: 'error' });
    }
  }

  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="System Settings"
        description="Manage platform configuration as key/value settings."
      />

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Configuration Settings</CardTitle>
          <DialogForm
            trigger={
              <Button variant="outline" size="sm" className="flex items-center gap-1">
                <Icon name="add" className="h-4 w-4" /> Add Setting
              </Button>
            }
            title="Add Setting"
            description="Add a new configuration key/value pair."
            confirmLabel="Add"
            onConfirm={handleAddSetting}
          >
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="setting-key">Key</Label>
                <Input
                  id="setting-key"
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                  placeholder="e.g. ai_provider"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="setting-value">Value</Label>
                <Input
                  id="setting-value"
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                  placeholder="e.g. openai_compatible"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="setting-desc">Description (optional)</Label>
                <Input
                  id="setting-desc"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Human-readable description"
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
                  <TableHead>Key</TableHead>
                  <TableHead>Value</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={4} className="h-32 flex items-center justify-center text-muted-foreground">
                      Loading settings…
                    </TableCell>
                  </TableRow>
                ) : settings.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="h-32 flex items-center justify-center text-muted-foreground">
                      No settings configured. Add your first setting above.
                    </TableCell>
                  </TableRow>
                ) : (
                  settings.map((s) => (
                    <TableRow key={s.key}>
                      <TableCell className="font-mono text-xs font-medium">{s.key}</TableCell>
                      <TableCell>
                        {s.key.toLowerCase().includes('key') ||
                        s.key.toLowerCase().includes('secret') ||
                        s.key.toLowerCase().includes('token') || s.key.toLowerCase().includes('password') ? (
                          <SecretField
                            value={s.value}
                            onChange={(v) => setEditValue(v)}
                            disabled
                          />
                        ) : (
                          <span className="text-xs font-mono text-muted-foreground truncate" style={{ maxWidth: 200 }}>
                            {s.value}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground truncate" style={{ maxWidth: 200 }}>
                        {s.description || '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditDialogOpen(s);
                              setEditKey(s.key);
                              setEditValue(s.value);
                              setEditDesc(s.description || '');
                            }}
                            aria-label="Edit setting"
                          >
                            <Icon name="edit" className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => deleteSetting(s.key)}
                            className="text-destructive hover:bg-destructive/10"
                            aria-label="Delete setting"
                          >
                            <Icon name="delete" className="h-3 w-3" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {editDialogOpen && (
        <DialogForm
          trigger={<div />}
          open={true}
          onOpenChange={(open) => setEditDialogOpen(open ? editDialogOpen : null)}
          title="Edit Setting"
          description={`Edit the value for "${editDialogOpen.key}".`}
          confirmLabel="Save"
          onConfirm={handleSaveSetting}
        >
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edit-setting-key">Key</Label>
              <Input id="edit-setting-key" value={editKey} readOnly className="bg-muted" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-setting-value">Value</Label>
              <Input
                id="edit-setting-value"
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-setting-desc">Description (optional)</Label>
              <Input
                id="edit-setting-desc"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
              />
            </div>
          </div>
        </DialogForm>
      )}
    </div>
  );
}
