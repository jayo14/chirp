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
import { Badge } from '@/components/ui/badge';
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

type AssignmentStatus =
  | 'detected'
  | 'pending_review'
  | 'approved'
  | 'published'
  | 'updated'
  | 'overdue'
  | 'completed'
  | 'cancelled'
  | 'rejected';

const STATUS_COLORS: Record<string, string> = {
  detected: 'bg-blue-50 text-blue-700 border-blue-100',
  pending_review: 'bg-amber-50 text-amber-700 border-amber-100',
  approved: 'bg-blue-50 text-blue-700 border-blue-100',
  published: 'bg-chirp-soft text-chirp-forest border-chirp-forest/20',
  updated: 'bg-blue-50 text-blue-700 border-blue-100',
  overdue: 'bg-red-50 text-red-700 border-red-100',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  cancelled: 'bg-slate-50 text-slate-700 border-slate-100',
  rejected: 'bg-red-50 text-red-700 border-red-100',
};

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

export default function AssignmentsPage() {
  const [assignments, setAssignments] = React.useState<AssignmentRow[]>([]);
  const [filter, setFilter] = React.useState<AssignmentStatus>('pending_review');
  const [search, setSearch] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [rejectDialog, setRejectDialog] = React.useState<{ open: boolean; id: string } | null>(null);
  const [rejectReason, setRejectReason] = React.useState('');
  const { toast } = useToast();

  React.useEffect(() => {
    loadAssignments();
  }, [filter, search]);

  async function loadAssignments() {
    setLoading(true);
    try {
      const data = await backend.listAssignments(filter);
      const filtered = search
        ? (data as AssignmentRow[]).filter((a) =>
            a.title.toLowerCase().includes(search.toLowerCase()) ||
            a.course_code.toLowerCase().includes(search.toLowerCase()) ||
            a.short_code.toLowerCase().includes(search.toLowerCase())
          )
        : data;
      setAssignments(filtered);
    } catch (err) {
      toast({ title: 'Failed to load assignments', type: 'error' });
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function approve(id: string) {
    try {
      await backend.approveAssignment(id);
      toast({ title: 'Assignment approved', type: 'success' });
      loadAssignments();
    } catch (err) {
      toast({ title: 'Failed to approve assignment', type: 'error' });
    }
  }

  async function handleReject() {
    if (!rejectDialog || !rejectReason) return;
    try {
      await backend.rejectAssignment(rejectDialog.id, rejectReason);
      toast({ title: 'Assignment rejected', type: 'success' });
      setRejectDialog(null);
      setRejectReason('');
      loadAssignments();
    } catch (err) {
      toast({ title: 'Failed to reject assignment', type: 'error' });
    }
  }

  const statusBadge = (status: AssignmentStatus) => (
    <Badge variant={STATUS_COLORS[status] ? ('success' as const) : ('default' as const)} className={cn(STATUS_COLORS[status] || '', 'text-xs')}>
      {status.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
    </Badge>
  );

  const counts = {
    pending: assignments.filter((a) => a.status === 'pending_review').length,
    published: assignments.filter((a) => a.status === 'published').length,
    rejected: assignments.filter((a) => a.status === 'rejected').length,
  };

  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="Assignments"
        description="Review, approve, and manage all class assignments."
      />

      <StatStrip cols="lg:grid-cols-4">
        <StatCard title="Pending Review" value={counts.pending.toLocaleString()} icon="schedule" status="away" />
        <StatCard title="Approved" value={assignments.filter((a) => a.status === 'approved').length.toLocaleString()} icon="check_circle" status="online" />
        <StatCard title="Published" value={counts.published.toLocaleString()} icon="publish" status="online" />
        <StatCard title="Rejected" value={counts.rejected.toLocaleString()} icon="cancel" status="offline" />
      </StatStrip>

      <div className="flex flex-col lg:flex-row gap-4 items-end">
        <div className="relative flex-1 w-72">
          <Icon name="search" className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search assignments…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex items-center gap-2">
          <Select value={filter} onValueChange={(v) => setFilter(v as AssignmentStatus)}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All statuses</SelectItem>
              <SelectItem value="pending_review">Pending Review</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="published">Published</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
              <SelectItem value="overdue">Overdue</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={loadAssignments} size="sm" className="flex items-center gap-1">
            <Icon name="refresh" className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Assignment Records</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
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
                ) : assignments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-32 flex items-center justify-center text-muted-foreground">
                      No assignments found.
                    </TableCell>
                  </TableRow>
                ) : (
                  assignments.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="font-mono text-xs font-medium">{a.short_code}</TableCell>
                      <TableCell>
                        <div className="font-medium">{a.course_code}</div>
                        {a.course_title && <div className="text-xs text-muted-foreground">{a.course_title}</div>}
                      </TableCell>
                      <TableCell className="font-medium max-w-[200px] truncate">{a.title}</TableCell>
                      <TableCell>{statusBadge(a.status)}</TableCell>
                      <TableCell className="text-sm">
                        {a.deadline_at ? new Date(a.deadline_at).toLocaleDateString() : '—'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {new Date(a.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          {a.status !== 'published' && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => approve(a.id)}
                              disabled={a.status === 'approved'}
                            >
                              Approve
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setRejectDialog({ open: true, id: a.id })}
                            disabled={a.status === 'rejected' || a.status === 'published'}
                          >
                            Reject
                          </Button>
                          <Button variant="ghost" size="sm" className="p-1.5" aria-label="More actions">
                            <Icon name="more_vert" className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
              <TableCaption>
                Total: {assignments.length} assignment(s)
              </TableCaption>
            </Table>
          </div>
        </CardContent>
      </Card>

      {rejectDialog && (
        <DialogForm
          trigger={<div />}
          open={true}
          onOpenChange={(open) => setRejectDialog(open ? rejectDialog : null)}
          title="Reject Assignment"
          description={`Provide a reason for rejecting assignment ${rejectDialog.id}.`}
          confirmLabel="Reject"
          variant="destructive"
          loading={false}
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
