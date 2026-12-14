'use client';

import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';

export interface BreakdownItem { key: string; label: string; value: number; color: string }

/** Categories side by side as a shadcn bar chart, each bar in its own colour. */
export function BreakdownChart({ items, className }: { items: BreakdownItem[]; className?: string }) {
  const config: ChartConfig = Object.fromEntries(items.map((i) => [i.key, { label: i.label, color: i.color }]));
  if (!items.some((i) => i.value > 0)) return <p className="grid h-full min-h-[120px] place-items-center text-sm text-muted-foreground">Nothing to chart in this range yet.</p>;
  return (
    <ChartContainer config={config} className={className ?? 'aspect-auto h-[220px] w-full'}>
      <BarChart data={items} margin={{ left: 0, right: 12, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} />
        <ChartTooltip cursor={{ fill: 'hsl(var(--muted) / 0.5)' }} content={<ChartTooltipContent labelFormatter={(l) => String(l)} />} />
        <Bar dataKey="value" radius={[6, 6, 0, 0]}>
          {items.map((i) => <Cell key={i.key} fill={i.color} />)}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
