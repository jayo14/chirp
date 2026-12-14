'use client';

import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';

/** One series over time, drawn as a shadcn area chart. */
export function TrendChart({ data, label, color = 'hsl(var(--primary))', format = (v: number) => v.toLocaleString(), hourly = false, className }: {
  data: { timestamp: string; value: number }[];
  label: string;
  color?: string;
  format?: (value: number) => string;
  hourly?: boolean;
  className?: string;
}) {
  const config = { value: { label, color } } satisfies ChartConfig;
  const rows = data.map((p) => ({ date: new Date(p.timestamp), value: p.value }));
  if (rows.length < 2) return <p className="grid h-full min-h-[120px] place-items-center text-sm text-muted-foreground">No data in this range yet.</p>;
  const tick = (d: Date) => (hourly ? d.toLocaleTimeString(undefined, { hour: 'numeric' }) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
  return (
    <ChartContainer config={config} className={className ?? 'aspect-auto h-full w-full'}>
      <AreaChart data={rows} margin={{ left: 0, right: 12, top: 8 }}>
        <defs>
          <linearGradient id="fill-trend" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-value)" stopOpacity={0.4} />
            <stop offset="95%" stopColor="var(--color-value)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} tickFormatter={tick} />
        <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={(v) => format(Number(v))} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent labelFormatter={(l) => (l instanceof Date ? l : new Date(String(l))).toLocaleString(undefined, hourly ? { month: 'short', day: 'numeric', hour: 'numeric' } : { month: 'short', day: 'numeric' })} />} />
        <Area dataKey="value" type="monotone" stroke="var(--color-value)" strokeWidth={2} fill="url(#fill-trend)" isAnimationActive={false} />
      </AreaChart>
    </ChartContainer>
  );
}
