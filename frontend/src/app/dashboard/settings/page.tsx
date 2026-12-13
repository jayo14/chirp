'use client';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import { backend } from '@/lib/api';
import type { BotSetting } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { ConfirmDialog, DialogForm } from '@/components/dialog-form';
import { DataTable, MonoIdCell, StatusDotCell } from '@/components/data-table';
import { DialogField } from '@/components/dialog-fields';
import { SecretField } from '@/components/secret-field';
import { AdminResourceWorkbench } from '@/components/admin-resource-workbench';

type SettingDraft = { key: string; value: string; description: string; isSecret: boolean };
const emptyDraft = (): SettingDraft => ({ key: '', value: '', description: '', isSecret: false });

function isSecretKey(key: string): boolean {
  return /key|secret|token|password|credential|auth|private|signing|cookie|jwt|webhook/i.test(key);
}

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
  const secret = draft.isSecret || isSecretKey(draft.key);
  return (
    <DialogForm
      title={title}
      description={secret ? 'Sensitive values are write-only. The saved value cannot be viewed here.' : undefined}
      confirmLabel={editing ? 'Save changes' : 'Add setting'}
      onConfirm={onSave}
      loading={busy}
      open={open}
      onOpenChange={onOpenChange}
      trigger={editing ? undefined : <Button className=""><Icon name="add" className="mr-2 h-4 w-4" />Add setting</Button>}
    >
      <div className="space-y-4">
        <DialogField
          id={`${editing ? 'edit' : 'new'}-setting-key`}
          label="Key"
          type="text"
          value={draft.key}
          onChange={(value) => onDraft({ ...draft, key: String(value) })}
          placeholder="e.g. whatsapp_webhook_secret"
          required
          disabled={editing}
          validation={{ required: true, maxLength: { value: 100, message: 'Key must be 100 characters or fewer' } }}
        />
        <DialogField
          id={`${editing ? 'edit' : 'new'}-setting-description`}
          label="Description"
          type="text"
          value={draft.description}
          onChange={(value) => onDraft({ ...draft, description: String(value) })}
          validation={{ maxLength: { value: 255, message: 'Description must be 255 characters or fewer' } }}
        />
        {secret ? (
          <div className="space-y-2">
            <label className="text-xs font-medium text-foreground">Value</label>
            <SecretField
              id={`${editing ? 'edit' : 'new'}-setting-value`}
              value={draft.value}
              placeholder={editing ? 'Enter a new value to replace the saved secret' : 'Enter secret'}
              onChange={(value) => onDraft({ ...draft, value })}
            />
          </div>
        ) : (
          <DialogField
            id={`${editing ? 'edit' : 'new'}-setting-value`}
            label="Value"
            type="text"
            value={draft.value}
            onChange={(value) => onDraft({ ...draft, value: String(value) })}
            placeholder="Enter value"
            required
          />
        )}
      </div>
    </DialogForm>
  );
}

export default function SettingsPage() {
  const [settings, setSettings] = React.useState<BotSetting[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<SettingDraft>(emptyDraft());
  const [editing, setEditing] = React.useState(false);
  const [deleteKey, setDeleteKey] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const { toast } = useToast();

  const loadSettings = React.useCallback(async () => {
    const result = await backend.listSettings();
    const items = Array.isArray(result) ? result : result.items ?? [];
    setSettings(items);
    setTotal(Array.isArray(result) ? result.length : result.total ?? 0);
    setLoadError(null);
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      await loadSettings();
    } catch {
      setLoadError('Settings could not be loaded. Check your connection and try again.');
      toast({ title: 'Could not load settings', description: 'Check your connection and try again.', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [loadSettings, toast]);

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
      if (editing && draft.isSecret && !draft.value) {
        toast({ title: 'Secret unchanged', description: 'Enter a replacement value to rotate this secret.', type: 'error' });
        return;
      }
      if (editing) await backend.updateSetting(key, draft.value, draft.description);
      else await backend.setSetting(key, draft.value, draft.description);
      toast({ title: editing ? 'Setting updated' : 'Setting added', type: 'success' });
      setDialogOpen(false);
      setDraft(emptyDraft());
      setEditing(false);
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

  const columns = React.useMemo(() => [
    { key: 'key', header: 'Key', accessor: (r: BotSetting) => <MonoIdCell value={r.key} />, sortable: true, filterable: true },
    { key: 'value', header: 'Value', accessor: (r: BotSetting) => (
      r.is_secret ? <Badge variant="outline">{r.configured ? 'Configured · hidden' : 'Not configured'}</Badge> : <span className="max-w-xs break-all">{r.value}</span>
    ), sortable: false, filterable: true },
    { key: 'description', header: 'Description', accessor: (r: BotSetting) => r.description || '—', sortable: true },
    { key: 'updated_at', header: 'Updated', accessor: (r: BotSetting) => r.updated_at ? new Date(r.updated_at).toLocaleString() : '—', sortable: true },
    { key: 'actions', header: 'Actions', accessor: () => null },
  ], []);

  const rowActions = React.useCallback((row: BotSetting) => [
    {
      label: row.is_secret ? 'Rotate' : 'Edit',
      icon: 'edit',
      onClick: () => beginEdit(row),
    },
    {
      label: 'Delete',
      icon: 'delete',
      variant: 'destructive' as const,
      onClick: () => setDeleteKey(row.key),
    },
  ], []);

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
      <Tabs defaultValue="config" className="space-y-5">
        <TabsList>
          <TabsTrigger value="config">Configuration</TabsTrigger>
          <TabsTrigger value="flags">Feature flags</TabsTrigger>
          <TabsTrigger value="limits">Rate limits</TabsTrigger>
        </TabsList>
        <TabsContent value="config" className="space-y-5">
      <Card>
        <CardHeader><CardTitle>Configuration</CardTitle></CardHeader>
        <CardContent>
          <DataTable
            columns={columns}
            fetchData={async ({ page, page_size, search, filters }) => {
              await loadSettings();
              // DataTable calls fetchData directly; we use loadSettings above via useEffect on search.
              // Return current page slice from already-loaded settings (settings are small; backend
              // also paginates, but for settings we load all and slice client-side for simplicity).
              const filtered = settings.filter((s) =>
                !search || s.key.toLowerCase().includes(search.toLowerCase()) ||
                (s.description && s.description.toLowerCase().includes(search.toLowerCase()))
              );
              const start = (page - 1) * page_size;
              return {
                items: filtered.slice(start, start + page_size),
                page,
                page_size,
                total: filtered.length,
                total_pages: Math.max(1, Math.ceil(filtered.length / page_size)),
              };
            }}
            rowActions={rowActions}
            idAccessor={(r) => r.key}
            caption="Configuration"
            emptyState={<span>No settings configured.</span>}
          />
        </CardContent>
      </Card>
        </TabsContent>
        <TabsContent value="flags" className="space-y-5">
      <AdminResourceWorkbench kind="feature_flags" title="Feature flags" description="Runtime flags currently supported: whatsapp_ingestion (stops new inbound processing) and weekly_digest_scheduling (stops new scheduled and manual digests). Missing flags default to enabled to preserve current behavior." statuses={['enabled', 'disabled']} fields={[{ key: 'description', label: 'Description' }]} />
        </TabsContent>
        <TabsContent value="limits" className="space-y-5">
      <AdminResourceWorkbench kind="rate_limits" title="Rate limits" description="Active limits are enforced server-side using shared database counters. The admin API and inbound WhatsApp webhook are supported scopes." statuses={['active', 'disabled']} fields={[{ key: 'scope', label: 'Scope (admin_api or whatsapp_webhook)', required: true }, { key: 'requests', label: 'Requests', type: 'number', required: true }, { key: 'window_seconds', label: 'Window (seconds)', type: 'number', required: true }]} />
        </TabsContent>
      </Tabs>
      <ConfirmDialog open={Boolean(deleteKey)} onOpenChange={(open) => !open && setDeleteKey(null)} title="Delete setting?" description={`This removes ${deleteKey ?? 'this setting'} from persisted configuration.`} confirmLabel="Delete setting" loading={deleting} onConfirm={removeSetting} />
    </div>
  );
}
