'use client';

import React from 'react';
import { DashboardLayoutHeader } from '@/components/top-nav';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableCaption,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/lib/hooks';
import { backend } from '@/lib/api';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import { DialogForm } from '@/components/dialog-form';
import { StatCard, StatStrip } from '@/components/stat-strip';
import { StatusDot } from '@/components/status-dot';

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
  const [assignments, setAssignments] = React.useState<AssignmentRow[]>([]);
  const [filter, setFilter] = React.useState<AssignmentStatus>('pending_review');
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [sort, setSort] = React.useState('created_at');
  const [range, setRange] = React.useState<'24h' | '7d' | '30d'>('7d');
  const [metrics, setMetrics] = React.useState<AssignmentMetrics | null>(null);
  const [metricsRange, setMetricsRange] = React.useState<'24h' | '7d' | '30d' | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [rejectDialog, setRejectDialog] = React.useState<{ open: boolean; id: string } | null>(null);
  const [rejectReason, setRejectReason] = React.useState('');
  const [pendingAction, setPendingAction] = React.useState<string | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [createBusy, setCreateBusy] = React.useState(false);
  const [draft, setDraft] = React.useState({ courseCode: '', courseTitle: '', title: '', description: '', deadline: '' });
  const requestGeneration = React.useRef(0);
  const { toast } = useToast();

  const loadAssignments = React.useCallback(async () => {
    const generation = ++requestGeneration.current;
    setLoading(true);
    try {
      const data = await backend.listAssignments({ status: filter === 'all' ? undefined : filter, search: search || undefined, page, page_size: 25, sort, order: 'desc' });
      if (generation !== requestGeneration.current) return;
      setAssignments(Array.isArray(data) ? data : data.items ?? []);
      setTotal(Array.isArray(data) ? data.length : data.total ?? 0);
      setLoadError(null);
    } catch {
      if (generation !== requestGeneration.current) return;
      setLoadError('Assignments could not be loaded. Refresh to retry.');
      toast({ title: 'Assignments could not be loaded. Refresh to retry.', type: 'error' });
    } finally {
      if (generation === requestGeneration.current) setLoading(false);
    }
  }, [filter, page, search, sort, toast]);

  React.useEffect(() => { void loadAssignments(); }, [loadAssignments]);

  React.useEffect(() => {
    let cancelled = false;
    backend.getMetrics(range).then((result) => { if (!cancelled) { setMetrics(result); setMetricsRange(range); } }).catch(() => {
      if (!cancelled) toast({ title: 'Assignment metrics could not be loaded. Try again.', type: 'error' });
    });
    return () => { cancelled = true; };
  }, [range, toast]);

  React.useEffect(() => {
    const query = new URLSearchParams(window.location.search).get('search');
    if (query) setSearch(query);
  }, []);

  async function approve(id: string) {
    setPendingAction(id);
    try {
      await backend.approveAssignment(id);
      toast({ title: 'Assignment approved', type: 'success' });
      await loadAssignments();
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
      await loadAssignments();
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
      if (page === 1) await loadAssignments();
      else setPage(1);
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
        actions={<><div className="flex min-h-11 items-center gap-1 rounded-xl border border-line bg-background p-1" aria-label="Metrics range">{(['24h', '7d', '30d'] as const).map((value) => <Button key={value} variant={range === value ? 'default' : 'ghost'} size="sm" aria-pressed={range === value} onClick={() => setRange(value)}>{value}</Button>)}</div><Button className="min-h-11" onClick={() => setCreateOpen(true)}><Icon name="add" className="mr-2 h-4 w-4" />New assignment</Button></>}
      />

      <DialogForm open={createOpen} onOpenChange={setCreateOpen} title="New assignment" description="Create a draft assignment in pending review. Publication still follows the existing approval workflow." confirmLabel="Create assignment" onConfirm={createAssignment} loading={createBusy}>
        <div className="space-y-3">
          <div className="space-y-1"><Label htmlFor="new-assignment-course">Course code</Label><Input id="new-assignment-course" value={draft.courseCode} onChange={(event) => setDraft({ ...draft, courseCode: event.target.value })} required maxLength={50} /></div>
          <div className="space-y-1"><Label htmlFor="new-assignment-course-title">Course name (optional)</Label><Input id="new-assignment-course-title" value={draft.courseTitle} onChange={(event) => setDraft({ ...draft, courseTitle: event.target.value })} maxLength={255} /></div>
          <div className="space-y-1"><Label htmlFor="new-assignment-title">Assignment title</Label><Input id="new-assignment-title" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} required maxLength={255} /></div>
          <div className="space-y-1"><Label htmlFor="new-assignment-description">Instructions</Label><textarea id="new-assignment-description" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} required maxLength={10000} rows={4} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" /></div>
          <div className="space-y-1"><Label htmlFor="new-assignment-deadline">Deadline (optional)</Label><Input id="new-assignment-deadline" type="datetime-local" value={draft.deadline} onChange={(event) => setDraft({ ...draft, deadline: event.target.value })} /></div>
        </div>
      </DialogForm>

      <StatStrip cols="grid-cols-1 min-[800px]:grid-cols-2 min-[1100px]:grid-cols-4">
        <StatCard title="Detected" value={metricsRange === range ? metrics?.assignments.total_detected.toLocaleString() : '—'} icon="inbox" />
        <StatCard title="Published" value={metricsRange === range ? metrics?.assignments.published.toLocaleString() : '—'} icon="publish" />
        <StatCard title="Pending review" value={metricsRange === range ? metrics?.assignments.pending_review.toLocaleString() : '—'} icon="schedule" status="away" />
        <StatCard title="Rejected" value={metricsRange === range ? metrics?.assignments.rejected.toLocaleString() : '—'} icon="cancel" status="offline" />
      </StatStrip>

      <div className="flex flex-col lg:flex-row gap-4 items-end">
        <div className="relative flex-1 w-72">
          <Icon name="search" className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search all assignments"
            placeholder="Search assignments…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-9"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <Select value={filter} onValueChange={(v) => { setFilter(v as AssignmentStatus); setPage(1); }}>
            <SelectTrigger className="w-full sm:w-48" aria-label="Filter assignments by status">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="pending_review">Pending Review</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="published">Published</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
              <SelectItem value="overdue">Overdue</SelectItem>
            </SelectContent>
          </Select>
          <select aria-label="Sort assignments" value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm sm:w-auto">
            <option value="created_at">Newest</option><option value="deadline_at">Deadline</option><option value="course_code">Course</option><option value="title">Title</option><option value="status">Status</option>
          </select>
          <Button onClick={() => void loadAssignments()} className="col-span-2 min-h-11 flex items-center gap-1 sm:col-span-1">
            <Icon name="refresh" className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <Card className="border-line shadow-none">
        <CardHeader className="border-b border-line px-5 py-4">
          <CardTitle className="text-sm font-bold">Assignment records</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table className="dashboard-data-table">
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Course</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Deadline</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-32 flex items-center justify-center text-muted-foreground">
                      Loading assignments…
                    </TableCell>
                  </TableRow>
                ) : loadError ? (
                  <TableRow><TableCell colSpan={7} className="h-32 text-center text-muted-foreground">{loadError}<Button variant="link" onClick={() => void loadAssignments()}>Retry</Button></TableCell></TableRow>
                ) : assignments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-32 flex items-center justify-center text-muted-foreground">
                      No assignments found.
                    </TableCell>
                  </TableRow>
                ) : (
                  assignments.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell label="ID" className="font-mono text-xs font-medium">{a.short_code}</TableCell>
                      <TableCell label="Course">
                        <div className="font-medium">{a.course_code}</div>
                        {a.course_title && <div className="text-xs text-muted-foreground">{a.course_title}</div>}
                      </TableCell>
                      <TableCell label="Title" className="font-medium max-w-[200px] truncate">{a.title}</TableCell>
                      <TableCell label="Status"><StatusDot status={statusTone(a.status)} label={a.status.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())}/></TableCell>
                      <TableCell label="Deadline" className="text-sm">
                        {a.deadline_at ? new Date(a.deadline_at).toLocaleDateString() : '—'}
                      </TableCell>
                      <TableCell label="Created" className="text-xs text-muted-foreground">
                        {new Date(a.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell label="Actions" className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          {a.status === 'pending_review' && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="min-h-11"
                              onClick={() => approve(a.id)}
                              disabled={pendingAction === a.id}
                            >
                              {pendingAction === a.id ? 'Approving…' : 'Approve'}
                            </Button>
                          )}
                          {a.status === 'pending_review' && <Button
                            variant="outline"
                            size="sm"
                            className="min-h-11"
                            onClick={() => setRejectDialog({ open: true, id: a.id })}
                            disabled={pendingAction === a.id}
                          >
                            {pendingAction === a.id ? 'Rejecting…' : 'Reject'}
                          </Button>}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
              <TableCaption>Total: {total} assignment(s)</TableCaption>
            </Table>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Page {page} of {Math.max(1, Math.ceil(total / 25))}</p>
            <div className="flex gap-2">
              <Button variant="outline" className="min-h-11" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</Button>
              <Button variant="outline" className="min-h-11" disabled={page >= Math.ceil(total / 25) || loading} onClick={() => setPage((current) => current + 1)}>Next</Button>
            </div>
          </div>
        </CardContent>
      </Card>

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
