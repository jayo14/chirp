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
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import { backend } from '@/lib/api';
import { useToast } from '@/lib/hooks';

interface AuditLog {
  id: string;
  assignment_id: string;
  action: string;
  actor_jid?: string | null;
  previous_state?: any;
  new_state?: any;
  created_at: string;
}

const ACTION_BADGE: Record<string, string> = {
  detected: 'bg-blue-50 text-blue-700 border-blue-100',
  approved: 'bg-chirp-soft text-chirp-forest border-chirp-forest/20',
  rejected: 'bg-red-50 text-red-700 border-red-100',
  published: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  updated: 'bg-amber-50 text-amber-700 border-amber-100',
  cancelled: 'bg-slate-50 text-slate-700 border-slate-100',
};

export default function AuditLogsPage() {
  const [logs, setLogs] = React.useState<AuditLog[]>([]);
  const [loading, setLoading] = React.useState(true);
  const { toast } = useToast();

  React.useEffect(() => {
    loadLogs();
  }, []);

  async function loadLogs() {
    setLoading(true);
    try {
      const data = await backend.listAuditLogs();
      setLogs(Array.isArray(data) ? data : []);
    } catch (err) {
      toast({ title: 'Failed to load audit logs', type: 'error' });
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      <DashboardLayoutHeader
        title="Audit Logs"
        description="Review assignment state changes and administrative actions."
      />

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Audit Trail</CardTitle>
          <Button variant="outline" size="sm" onClick={loadLogs}>
            <Icon name="autorenew" className="h-4 w-4" /> Refresh
          </Button>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Assignment</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead className="text-right">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-48 flex items-center justify-center text-muted-foreground">
                      Loading audit logs…
                    </TableCell>
                  </TableRow>
                ) : logs.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-48 flex items-center justify-center text-muted-foreground">
                      No audit logs found.
                    </TableCell>
                  </TableRow>
                ) : (
                  logs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {new Date(log.created_at).toLocaleString()}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{log.assignment_id}</TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(ACTION_BADGE[log.action] || '', 'text-xs')}
                        >
                          {log.action.replace(/\b\w/g, (l) => l.toUpperCase())}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground truncate" style={{ maxWidth: 160 }}>
                        {log.actor_jid || '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="p-1.5"
                          aria-label="View details"
                        >
                          <Icon name="visibility" className="h-4 w-4" />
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
