'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Wrench } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { ConfirmDialog } from '@/components/dialog-form';
import { backend } from '@/lib/api';
import { FRESH } from '@/lib/query-client';
import { useToast } from '@/lib/hooks';
import { cn } from '@/lib/utils';

export interface MaintenanceState { all: boolean; groups: string[] }

function useMaintenance() {
  return useQuery({ queryKey: ['maintenance'], queryFn: () => backend.maintenance() as Promise<MaintenanceState>, ...FRESH.fast });
}

/** `jid` switches one group; without it, everything. */
function useSwitch() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ paused, jid }: { paused: boolean; jid?: string }) =>
      (jid ? backend.setGroupMaintenance(jid, paused) : backend.setGlobalMaintenance(paused)) as Promise<MaintenanceState>,
    onSuccess: (state, { paused }) => {
      queryClient.setQueryData(['maintenance'], state);
      toast({ title: paused ? 'Paused for maintenance' : 'Chirp is sending again', type: 'success' });
    },
    onError: (e) => toast({ title: 'The maintenance switch did not change', description: e instanceof Error ? e.message : 'Try again.', type: 'error' }),
  });
}

export function GroupMaintenanceSwitch({ jid, name }: { jid: string; name: string }) {
  const state = useMaintenance();
  const change = useSwitch();
  const everything = state.data?.all ?? false;
  const paused = everything || (state.data?.groups.includes(jid) ?? false);
  return (
    <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
      <p className={cn('text-xs', paused ? 'font-medium text-destructive' : 'text-muted-foreground')}>
        {!state.data ? 'Checking maintenance state…' : everything ? 'Paused: all of Chirp is under maintenance' : paused ? 'Paused for maintenance' : 'Chirp is sending to this group'}
      </p>
      <Switch
        aria-label={`Chirp active in ${name}`}
        checked={!paused}
        disabled={!state.data || everything || change.isPending}
        onCheckedChange={(on) => change.mutate({ jid, paused: !on })}
      />
    </div>
  );
}
