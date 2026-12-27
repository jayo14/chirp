'use client';

import * as React from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { naira } from '@/components/entity-panel';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { backend } from '@/lib/api';

interface Wallet { student: string; balance_minor: number; last_activity: string }

/** Student wallets for ChirpAgent. An admin records money after receiving it; nothing is collected here. */
export function WalletPanel() {
  const wallets = useQuery({ queryKey: ['wallets'], queryFn: () => backend.listWallets() as Promise<Wallet[]> });
  const credit = useMutation({
    mutationFn: (body: object) => backend.creditWallet(body),
    onSuccess: () => { wallets.refetch(); },
  });
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    credit.mutate(
      { phone: data.get('phone'), amount_naira: Number(data.get('amount')), reference: data.get('reference') },
      { onSuccess: () => form.reset() },
    );
  };
  const problem = credit.error ?? wallets.error;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Student wallets</CardTitle>
        <CardDescription>Add money only after you have received it. Draft prices are set under System Settings.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={submit} className="grid items-end gap-3 sm:grid-cols-4">
          <div><Label htmlFor="w-phone">Student WhatsApp number</Label><Input id="w-phone" name="phone" required minLength={7} /></div>
          <div><Label htmlFor="w-amount">Amount (₦)</Label><Input id="w-amount" name="amount" type="number" min={1} step={1} required /></div>
          <div><Label htmlFor="w-ref">Transfer reference</Label><Input id="w-ref" name="reference" required minLength={3} /></div>
          <Button type="submit" disabled={credit.isPending}>{credit.isPending ? 'Adding…' : 'Add money'}</Button>
        </form>
        {problem && <p role="alert" className="text-sm text-red-700">{problem instanceof Error ? problem.message : 'Something went wrong.'}</p>}
        {wallets.data?.length ? (
          <ul className="divide-y divide-line rounded-xl border border-border text-sm">
            {wallets.data.map((w) => <li key={w.student} className="flex justify-between gap-3 px-3 py-2"><span className="break-all">{w.student}</span><strong>{naira(w.balance_minor)}</strong></li>)}
          </ul>
        ) : <p className="text-sm text-muted-foreground">{wallets.isPending ? 'Loading…' : 'No wallets yet.'}</p>}
      </CardContent>
    </Card>
  );
}
