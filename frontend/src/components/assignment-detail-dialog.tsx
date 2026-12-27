'use client';

import * as React from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { StatusDot } from '@/components/status-dot';
import { backend } from '@/lib/api';

interface Detail {
  id: string; short_code: string; status: string; course_code: string; course_title?: string | null; title: string;
  description: string; questions: string[]; deadline_at?: string | null; deadline_clarification_needed: boolean;
  submission_instructions?: string | null; published_at?: string | null; target_group_jid?: string | null;
  created_at: string; updated_at: string;
  attachments: Array<{ id: string; file_name: string; mime_type: string; file_size?: number | null }>;
}

const tone = (status: string): 'online' | 'away' | 'offline' =>
  ['published', 'approved', 'completed'].includes(status) ? 'online' : ['rejected', 'cancelled', 'overdue'].includes(status) ? 'offline' : 'away';

function size(bytes?: number | null) {
  if (!bytes) return '';
  return bytes > 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

type Draft = { draft: { content: string; created_at: string } | null };

function DraftSection({ id }: { id: string }) {
  const query = useQuery({ queryKey: ['assignment', id, 'draft'], queryFn: () => backend.getDraft(id) as Promise<Draft> });
  const write = useMutation({ mutationFn: () => backend.writeDraft(id) as Promise<Draft>, onSuccess: () => query.refetch() });
  const draft = query.data?.draft;
  const problem = write.error ?? query.error;
  return (
    <section>
      <h3 className="mb-1 font-semibold">ChirpAgent first draft</h3>
      <p className="mb-2 text-muted-foreground">Written by AI from this assignment. It can be wrong, so check it and make it your own before submitting.</p>
      {draft && <p className="mb-2 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border p-3">{draft.content}</p>}
      {draft
        ? <a className="text-chirp-forest underline" href={`/api/backend/api/v1/assignments/${id}/draft.docx`} download>Download Word file</a>
        : <Button size="sm" onClick={() => write.mutate()} disabled={write.isPending || query.isPending}>{write.isPending ? 'Writing…' : 'Write first draft'}</Button>}
      {problem && <p role="alert" className="mt-2 text-red-700">{problem instanceof Error ? problem.message : 'The draft could not be written.'}</p>}
    </section>
  );
}

export function AssignmentDetailDialog({ assignmentId, onClose }: { assignmentId: string | null; onClose: () => void }) {
  // Cached per assignment so reopening is instant, but always revalidated: its status changes when someone approves or rejects it.
  const query = useQuery({
    queryKey: ['assignment', assignmentId],
    queryFn: () => backend.getAssignment(assignmentId as string) as Promise<Detail>,
    enabled: Boolean(assignmentId),
    staleTime: 10_000,
  });
  const detail = query.data ?? null;
  const error = query.error ? (query.error instanceof Error ? query.error.message : 'Could not load this assignment.') : null;

  const when = (value?: string | null) => (value ? new Date(value).toLocaleString() : '—');

  return (
    <Dialog open={Boolean(assignmentId)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{detail ? `${detail.course_code} · ${detail.title}` : 'Assignment'}</DialogTitle>
          <DialogDescription>{detail ? `Reference ${detail.short_code}` : 'Loading assignment details'}</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {!detail && !error && <div className="h-32 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" aria-label="Loading" />}
        {detail && (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-4">
              <StatusDot status={tone(detail.status)} label={detail.status.replace(/_/g, ' ')} />
              <span><strong>Deadline:</strong> {when(detail.deadline_at)}{detail.deadline_clarification_needed ? ' (needs confirmation)' : ''}</span>
            </div>
            {detail.course_title && <p><strong>Course:</strong> {detail.course_title}</p>}
            <section><h3 className="mb-1 font-semibold">Instructions</h3><p className="whitespace-pre-wrap">{detail.description}</p></section>
            {detail.questions.length > 0 && (
              <section><h3 className="mb-1 font-semibold">Questions</h3><ol className="list-decimal space-y-1 pl-5">{detail.questions.map((q, i) => <li key={i} className="whitespace-pre-wrap">{q}</li>)}</ol></section>
            )}
            {detail.submission_instructions && <section><h3 className="mb-1 font-semibold">How to submit</h3><p className="whitespace-pre-wrap">{detail.submission_instructions}</p></section>}
            <section>
              <h3 className="mb-1 font-semibold">Original attachments</h3>
              {detail.attachments.length ? (
                <ul className="divide-y divide-line rounded-xl border border-border">{detail.attachments.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2"><a className="break-all text-chirp-forest underline" href={`/api/backend/api/v1/assignments/attachments/${a.id}/download`} download>{a.file_name}</a><span className="shrink-0 text-xs text-muted-foreground">{a.mime_type} {size(a.file_size)}</span></li>
                ))}</ul>
              ) : <p className="text-muted-foreground">No original files were attached.</p>}
            </section>
            {['approved', 'published', 'updated', 'overdue'].includes(detail.status) && <DraftSection id={detail.id} />}
            <dl className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
              <div><dt>Created</dt><dd>{when(detail.created_at)}</dd></div>
              <div><dt>Published</dt><dd>{when(detail.published_at)}</dd></div>
              <div><dt>Target group</dt><dd className="break-all">{detail.target_group_jid ?? 'Default class group'}</dd></div>
              <div><dt>Last updated</dt><dd>{when(detail.updated_at)}</dd></div>
            </dl>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
