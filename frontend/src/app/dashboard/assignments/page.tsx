'use client';

import React from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { FRESH } from '@/lib/query-client';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BreakdownChart } from '@/components/dashboard/breakdown-chart';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';
import { DialogForm, ConfirmDialog } from '@/components/dialog-form';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { StatusDot } from '@/components/status-dot';
import { DataTable, MonoIdCell, StatusDotCell } from '@/components/data-table';
import { DialogField } from '@/components/dialog-fields';
import { AssignmentDetailDialog } from '@/components/assignment-detail-dialog';

type AssignmentStatus =
  | 'all'
  | 'detected'
  | 'pending_review'
  | 'approved'
  | 'published'
  | 'updated'
  | 'overdue'
  | 'completed'
  | 'cancelled'
  | 'rejected';

interface AssignmentRow {
  id: string;
  short_code: string;
  course_code: string;
  course_title?: string | null;
  title: string;
  status: AssignmentStatus;
  deadline_at?: string | null;
  created_at: string;
}

interface AssignmentMetrics {
  assignments: { total_detected: number; published: number; pending_review: number; rejected: number };
}

export default function AssignmentsPage() {
  // Deep links (?search=) from the command menu seed the table's search box.
  const [initialSearch] = React.useState(() => (typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('search') ?? ''));
  const queryClient = useQueryClient();
  const [range, setRange] = React.useState<'24h' | '7d' | '30d'>('7d');
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [rejectDialog, setRejectDialog] = React.useState<{ open: boolean; id: string } | null>(null);
  const [rejectReason, setRejectReason] = React.useState('');
  const [pendingAction, setPendingAction] = React.useState<string | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [createBusy, setCreateBusy] = React.useState(false);
  const [draft, setDraft] = React.useState({ courseCode: '', courseTitle: '', title: '', description: '', deadline: '' });
  const { toast } = useToast();

  const metricsQuery = useQuery({
    queryKey: ['metrics', range],
    queryFn: () => backend.getMetrics(range) as Promise<AssignmentMetrics>,
    placeholderData: keepPreviousData,
    ...FRESH.fast,
  });
  const metrics = metricsQuery.isPlaceholderData ? undefined : metricsQuery.data; // never show another range's numbers
  // Approving, rejecting or creating changes both the list and the totals.
  const refreshAssignments = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['table', 'assignments'] }),
    queryClient.invalidateQueries({ queryKey: ['metrics'] }),
    queryClient.invalidateQueries({ queryKey: ['assignment'] }),
  ]);

  async function approve(id: string) {
    setPendingAction(id);
    try {
      await backend.approveAssignment(id);
      toast({ title: 'Assignment approved', type: 'success' });
      await refreshAssignments();
    } catch (err) {
      toast({ title: 'Assignment was not approved', description: err instanceof Error ? err.message : 'Refresh and try again.', type: 'error' });
    } finally {
      setPendingAction(null);
    }
  }

  async function handleReject() {
    if (!rejectDialog || !rejectReason) return;
    setPendingAction(rejectDialog.id);
    try {
      await backend.rejectAssignment(rejectDialog.id, rejectReason);
      toast({ title: 'Assignment rejected', type: 'success' });
      setRejectDialog(null);
      setRejectReason('');
      await refreshAssignments();
    } catch (err) {
      toast({ title: 'Assignment was not rejected', description: err instanceof Error ? err.message : 'Refresh and try again.', type: 'error' });
    } finally {
      setPendingAction(null);
    }
  }

  async function createAssignment() {
    setCreateBusy(true);
    try {
      await backend.createAssignment({
        course_code: draft.courseCode.trim(),
        course_title: draft.courseTitle.trim() || null,
        title: draft.title.trim(),
        description: draft.description.trim(),
        questions: [],
        deadline_at: draft.deadline ? new Date(draft.deadline).toISOString() : null,
        deadline_clarification_needed: !draft.deadline,
        submission_instructions: null,
        status: 'pending_review',
      });
      toast({ title: 'Assignment created for review', type: 'success' });
      setCreateOpen(false);
      setDraft({ courseCode: '', courseTitle: '', title: '', description: '', deadline: '' });
      await refreshAssignments();
    } catch (error) {
      toast({ title: 'Assignment was not created', description: error instanceof Error ? error.message : 'Check the details and try again.', type: 'error' });
    } finally {
      setCreateBusy(false);
    }
  }

  const statusTone = (status: AssignmentStatus): 'online' | 'away' | 'offline' | 'idle' => {
    if (status === 'published' || status === 'completed') return 'online';
    if (status === 'pending_review' || status === 'approved' || status === 'detected') return 'away';
    if (status === 'overdue' || status === 'rejected' || status === 'cancelled') return 'offline';
    return 'idle';
  };

  return (
    <div className="space-y-5">
      <DashboardLayoutHeader
        title="Assignments"
        description="Review assignments captured from connected class groups."
        actions={<><div className="flex items-center gap-1 rounded-2xl border border-border shadow-card bg-background p-1" aria-label="Metrics range">{(['24h', '7d', '30d'] as const).map((value) => <Button key={value} variant={range === value ? 'default' : 'ghost'} size="sm" aria-pressed={range === value} onClick={() => setRange(value)}>{value}</Button>)}</div><Button onClick={() => setCreateOpen(true)}><Icon name="add" className="mr-2 h-4 w-4" />New assignment</Button></>}
      />

      <DialogForm open={createOpen} onOpenChange={setCreateOpen} title="New assignment" description="Create a draft assignment in pending review. Publication still follows the existing approval workflow." confirmLabel="Create assignment" onConfirm={createAssignment} loading={createBusy}>
        <div className="space-y-3">
          <DialogField
            id="new-assignment-course"
            label="Course code"
            type="text"
            value={draft.courseCode}
            onChange={(value) => setDraft({ ...draft, courseCode: String(value) })}
            placeholder="CSC 301"
            required
            validation={{ required: true, maxLength: { value: 50, message: 'Course code must be 50 characters or fewer' } }}
          />
          <DialogField
            id="new-assignment-course-title"
            label="Course name (optional)"
            type="text"
            value={draft.courseTitle}
            onChange={(value) => setDraft({ ...draft, courseTitle: String(value) })}
            placeholder="Data Structures"
          />
          <DialogField
            id="new-assignment-title"
            label="Assignment title"
            type="text"
            value={draft.title}
            onChange={(value) => setDraft({ ...draft, title: String(value) })}
            placeholder="Stack Implementation"
            required
            validation={{ required: true, maxLength: { value: 255, message: 'Title must be 255 characters or fewer' } }}
          />
          <DialogField
            id="new-assignment-description"
            label="Instructions"
            type="textarea"
            value={draft.description}
            onChange={(value) => setDraft({ ...draft, description: String(value) })}
            placeholder="Describe the assignment instructions…"
            required
            validation={{ required: true, maxLength: { value: 10000, message: 'Instructions must be 10000 characters or fewer' } }}
          />
          <DialogField
            id="new-assignment-deadline"
            label="Deadline (optional)"
            type="text"
            value={draft.deadline}
            onChange={(value) => setDraft({ ...draft, deadline: String(value) })}
            placeholder="YYYY-MM-DDTHH:MM"
          />
        </div>
      </DialogForm>

      <StatStrip cols="grid-cols-1 min-[800px]:grid-cols-2 min-[1100px]:grid-cols-4">
        <StatCard title="Detected" value={metrics ? metrics.assignments.total_detected.toLocaleString() : '—'} icon="inbox" />
        <StatCard title="Published" value={metrics ? metrics.assignments.published.toLocaleString() : '—'} icon="publish" />
        <StatCard title="Pending review" value={metrics ? metrics.assignments.pending_review.toLocaleString() : '—'} icon="schedule" status="away" />
        <StatCard title="Rejected" value={metrics ? metrics.assignments.rejected.toLocaleString() : '—'} icon="cancel" status="offline" />
      </StatStrip>

      <Card>
        <CardHeader className="border-b border-line px-5 py-4"><CardTitle className="text-sm font-bold">Assignment outcomes</CardTitle></CardHeader>
        <CardContent className="px-3 py-4 sm:px-5">
          <BreakdownChart className="aspect-auto h-[200px] w-full" items={[
            { key: 'detected', label: 'Detected', value: metrics?.assignments.total_detected ?? 0, color: 'hsl(var(--primary))' },
            { key: 'published', label: 'Published', value: metrics?.assignments.published ?? 0, color: 'var(--status-online)' },
            { key: 'pending', label: 'Pending review', value: metrics?.assignments.pending_review ?? 0, color: 'var(--status-away)' },
            { key: 'rejected', label: 'Rejected', value: metrics?.assignments.rejected ?? 0, color: 'var(--status-offline)' },
          ]} />
        </CardContent>
      </Card>

      <DataTable
        queryKey="assignments"
        freshness="fast"
        initialSearch={initialSearch}
        columns={[
          { key: 'short_code', header: 'ID', accessor: (r: AssignmentRow) => <MonoIdCell value={r.short_code} />, sortable: true },
          { key: 'course_code', header: 'Course', accessor: (r: AssignmentRow) => (
            <div className="font-medium">{r.course_code}</div>
          ), sortable: true },
          { key: 'title', header: 'Title', accessor: (r: AssignmentRow) => r.title, sortable: true },
          { key: 'status', header: 'Status', accessor: (r: AssignmentRow) => (
            <StatusDot status={statusTone(r.status)} label={r.status.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())} />
          ), sortable: true, filterOptions: [
            { label: 'Detected', value: 'detected' },
            { label: 'Pending Review', value: 'pending_review' },
            { label: 'Approved', value: 'approved' },
            { label: 'Published', value: 'published' },
            { label: 'Rejected', value: 'rejected' },
            { label: 'Overdue', value: 'overdue' },
          ] },
          { key: 'deadline_at', header: 'Deadline', accessor: (r: AssignmentRow) => r.deadline_at ? new Date(r.deadline_at).toLocaleDateString() : '—', sortable: true },
          { key: 'created_at', header: 'Created', accessor: (r: AssignmentRow) => new Date(r.created_at).toLocaleDateString(), sortable: true },
          { key: 'actions', header: 'Actions', accessor: () => null },
        ]}
        fetchData={async ({ page, page_size, search, filters }) => {
          const status = filters?.status === 'all' ? undefined : filters?.status;
          const data = await backend.listAssignments({
            status: status as AssignmentStatus | undefined,
            search: search || undefined,
            page,
            page_size,
            sort: 'created_at',
            order: 'desc',
          });
          const items = Array.isArray(data) ? data : data.items ?? [];
          return {
            items: items as AssignmentRow[],
            page,
            page_size,
            total: Array.isArray(data) ? data.length : data.total ?? 0,
            total_pages: Math.ceil((Array.isArray(data) ? data.length : data.total ?? 0) / page_size),
          };
        }}
        rowActions={(row): any[] => [
          { label: 'View details', icon: 'visibility', onClick: () => setDetailId(row.id) },
          ...(row.status === 'pending_review' ? [
            {
              label: 'Approve',
              icon: 'check_circle',
              onClick: async () => {
                setPendingAction(row.id);
                try {
                  await backend.approveAssignment(row.id);
                  toast({ title: 'Assignment approved', type: 'success' });
                  await refreshAssignments();
                } catch (err) {
                  toast({ title: 'Assignment was not approved', description: err instanceof Error ? err.message : 'Refresh and try again.', type: 'error' });
                } finally {
                  setPendingAction(null);
                }
              },
              disabled: pendingAction === row.id,
            },
            {
              label: 'Reject',
              icon: 'error',
              onClick: () => setRejectDialog({ open: true, id: row.id }),
              disabled: pendingAction === row.id,
            },
          ] : []),
        ]}
        idAccessor={(r) => r.id}
        caption="Assignment records"
        emptyState={<span>No assignments found.</span>}
      />
      <AssignmentDetailDialog assignmentId={detailId} onClose={() => setDetailId(null)} />
      {rejectDialog && (
        <DialogForm
          open={true}
          onOpenChange={(open) => setRejectDialog(open ? rejectDialog : null)}
          title="Reject Assignment"
          description={`Provide a reason for rejecting assignment ${rejectDialog.id}.`}
          confirmLabel="Reject"
          variant="destructive"
          loading={Boolean(pendingAction)}
          onConfirm={handleReject}
        >
          <div className="space-y-2">
            <Label htmlFor="reject-reason">Reason</Label>
            <Input
              id="reject-reason"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Why is this assignment being rejected?"
              required
            />
          </div>
        </DialogForm>
      )}
    </div>
  );
}
