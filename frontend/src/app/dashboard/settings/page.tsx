'use client';

import * as React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { DialogForm, ConfirmDialog } from '@/components/dialog-form';
import { SecretField } from '@/components/secret-field';
import { backend } from '@/lib/api';
import type { BotSetting } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { AdminResourceWorkbench } from '@/components/admin-resource-workbench';

type SettingDraft = { key: string; value: string; description: string; isSecret: boolean };
const emptyDraft = (): SettingDraft => ({ key: '', value: '', description: '', isSecret: false });

function SettingDialog({
  title,
  draft,
  onDraft,
  onSave,
  busy,
  editing,
  open,
  onOpenChange,
}: {
  title: string;
  draft: SettingDraft;
  onDraft: (draft: SettingDraft) => void;
  onSave: () => Promise<void>;
  busy: boolean;
  editing: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const secret = draft.isSecret || /key|secret|token|password|credential|auth|private|signing|cookie|jwt|webhook/i.test(draft.key);
  return (
    <DialogForm
      title={title}
      description={secret ? 'Sensitive values are write-only. The saved value cannot be viewed here.' : undefined}
      confirmLabel={editing ? 'Save changes' : 'Add setting'}
      onConfirm={onSave}
      loading={busy}
      open={open}
      onOpenChange={onOpenChange}
      trigger={editing ? undefined : <Button className="min-h-11"><Icon name="add" className="mr-2 h-4 w-4" />Add setting</Button>}
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor={`${editing ? 'edit' : 'new'}-setting-key`}>Key</Label>
          <Input id={`${editing ? 'edit' : 'new'}-setting-key`} value={draft.key} disabled={editing} autoComplete="off" onChange={(event) => onDraft({ ...draft, key: event.target.value })} required maxLength={100} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${editing ? 'edit' : 'new'}-setting-value`}>Value</Label>
          {secret ? (
            <SecretField id={`${editing ? 'edit' : 'new'}-setting-value`} value={draft.value} placeholder={editing ? 'Enter a new value to replace the saved secret' : 'Enter secret'} onChange={(value) => onDraft({ ...draft, value })} />
          ) : (
            <Input id={`${editing ? 'edit' : 'new'}-setting-value`} value={draft.value} autoComplete="off" onChange={(event) => onDraft({ ...draft, value: event.target.value })} required />
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${editing ? 'edit' : 'new'}-setting-description`}>Description</Label>
          <Input id={`${editing ? 'edit' : 'new'}-setting-description`} value={draft.description} onChange={(event) => onDraft({ ...draft, description: event.target.value })} maxLength={255} />
        </div>
      </div>
    </DialogForm>
  );
}

export default function SettingsPage() {
  const [settings, setSettings] = React.useState<BotSetting[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<SettingDraft>(emptyDraft());
  const [editing, setEditing] = React.useState(false);
  const [deleteKey, setDeleteKey] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const { toast } = useToast();

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const result = await backend.listSettings();
      setSettings(result);
      setLoadError(null);
    } catch {
      setLoadError('Settings could not be loaded. Check your connection and try again.');
      toast({ title: 'Could not load settings', description: 'Check your connection and try again.', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  React.useEffect(() => { void load(); }, [load]);

  function beginEdit(setting: BotSetting) {
    setEditing(true);
    setDraft({ key: setting.key, value: setting.is_secret ? '' : setting.value ?? '', description: setting.description ?? '', isSecret: setting.is_secret });
    setDialogOpen(true);
  }

  async function save() {
    const key = draft.key.trim();
    if (!key || (!draft.value && !(editing && settings.find((item) => item.key === key)?.is_secret))) {
      toast({ title: 'Enter a value', description: 'A setting value is required.', type: 'error' });
      return;
    }
    setSaving(true);
    try {
      // For write-only secrets, an empty edit preserves the existing server value.
      if (editing && draft.isSecret && !draft.value) {
        toast({ title: 'Secret unchanged', description: 'Enter a replacement value to rotate this secret.', type: 'error' });
        return;
      }
      if (editing) await backend.updateSetting(key, draft.value, draft.description);
      else await backend.setSetting(key, draft.value, draft.description);
      toast({ title: editing ? 'Setting updated' : 'Setting added', type: 'success' });
      setDialogOpen(false);
      setDraft(emptyDraft());
      await load();
    } catch (error) {
      toast({ title: 'Setting was not saved', description: error instanceof Error ? error.message : 'Try again.', type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function removeSetting() {
    if (!deleteKey) return;
    setDeleting(true);
    try {
      await backend.deleteSetting(deleteKey);
      toast({ title: 'Setting deleted', type: 'success' });
      setDeleteKey(null);
      await load();
    } catch (error) {
      toast({ title: 'Setting was not deleted', description: error instanceof Error ? error.message : 'Try again.', type: 'error' });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <DashboardLayoutHeader title="System Settings" description="Manage persisted bot configuration. Sensitive values are write-only in this console." actions={
        <SettingDialog
          title={editing ? 'Edit setting' : 'Add setting'}
          draft={draft}
          onDraft={setDraft}
          onSave={save}
          busy={saving}
          editing={editing}
          open={dialogOpen}
          onOpenChange={(open) => { setDialogOpen(open); if (!open) { setDraft(emptyDraft()); setEditing(false); } }}
        />
      } />
      <Card>
        <CardHeader><CardTitle>Configuration</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table className="dashboard-data-table">
              <TableHeader><TableRow><TableHead>Key</TableHead><TableHead>Value</TableHead><TableHead>Description</TableHead><TableHead>Updated</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
              <TableBody>
                {loading ? <TableRow><TableCell colSpan={5} className="h-24 text-center text-muted-foreground">Loading settings…</TableCell></TableRow> : loadError ? <TableRow><TableCell colSpan={5} className="h-24 text-center text-muted-foreground">{loadError}<Button variant="link" onClick={() => void load()}>Retry</Button></TableCell></TableRow> : settings.length === 0 ? <TableRow><TableCell colSpan={5} className="h-24 text-center text-muted-foreground">No settings configured.</TableCell></TableRow> : settings.map((setting) => (
                  <TableRow key={setting.key}>
                    <TableCell label="Key" className="font-mono text-xs">{setting.key}</TableCell>
                    <TableCell label="Value">{setting.is_secret ? <Badge variant="outline">{setting.configured ? 'Configured · hidden' : 'Not configured'}</Badge> : <span className="max-w-xs break-all">{setting.value}</span>}</TableCell>
                    <TableCell label="Description">{setting.description || '—'}</TableCell>
                    <TableCell label="Updated">{setting.updated_at ? new Date(setting.updated_at).toLocaleString() : '—'}</TableCell>
                    <TableCell label="Actions" className="text-right"><div className="flex justify-end gap-2"><Button variant="outline" size="sm" className="min-h-11" onClick={() => beginEdit(setting)}>{setting.is_secret ? 'Rotate' : 'Edit'}</Button><Button variant="ghost" size="icon" className="h-11 w-11" aria-label={`Delete ${setting.key}`} onClick={() => setDeleteKey(setting.key)}><Icon name="delete" className="h-4 w-4" /></Button></div></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      <AdminResourceWorkbench kind="feature_flags" title="Feature flags" description="Runtime flags currently supported: whatsapp_ingestion (stops new inbound processing) and weekly_digest_scheduling (stops new scheduled and manual digests). Missing flags default to enabled to preserve current behavior." statuses={['enabled', 'disabled']} fields={[{ key: 'description', label: 'Description' }]} />
      <AdminResourceWorkbench kind="rate_limits" title="Rate limits" description="Active limits are enforced server-side using shared database counters. The admin API and inbound WhatsApp webhook are supported scopes." statuses={['active', 'disabled']} fields={[{ key: 'scope', label: 'Scope (admin_api or whatsapp_webhook)', required: true }, { key: 'requests', label: 'Requests', type: 'number', required: true }, { key: 'window_seconds', label: 'Window (seconds)', type: 'number', required: true }]} />
      <ConfirmDialog open={Boolean(deleteKey)} onOpenChange={(open) => !open && setDeleteKey(null)} title="Delete setting?" description={`This removes ${deleteKey ?? 'this setting'} from persisted configuration.`} confirmLabel="Delete setting" loading={deleting} onConfirm={removeSetting} />
    </div>
  );
}
