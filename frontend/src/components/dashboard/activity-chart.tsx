'use client';

import * as React from 'react';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { cn } from '@/lib/utils';

export interface ActivityPoint {
  timestamp: string;
  assignments: number;
  notifications_sent: number;
  notifications_failed: number;
}

const chartConfig = {
  assignments: { label: 'Assignments detected', color: 'hsl(var(--primary))' },
  notifications_sent: { label: 'Reminders delivered', color: 'var(--status-online)' },
  notifications_failed: { label: 'Reminders failed', color: 'var(--status-offline)' },
} satisfies ChartConfig;

type SeriesKey = keyof typeof chartConfig;
const SERIES = Object.keys(chartConfig) as SeriesKey[];

export function ActivityChart({ data, range }: { data: ActivityPoint[]; range: '24h' | '7d' | '30d' }) {
  const [active, setActive] = React.useState<SeriesKey>('assignments');
  const hourly = range === '24h';

  const rows = React.useMemo(() => data.map((item) => ({ ...item, date: new Date(item.timestamp) })), [data]);
  const totals = React.useMemo(
    () => Object.fromEntries(SERIES.map((key) => [key, rows.reduce((sum, row) => sum + row[key], 0)])) as Record<SeriesKey, number>,
    [rows],
  );
  const deliveryRate = totals.notifications_sent + totals.notifications_failed
    ? Math.round((totals.notifications_sent / (totals.notifications_sent + totals.notifications_failed)) * 100)
    : null;

  const formatTick = (value: Date) =>
    hourly ? value.toLocaleTimeString(undefined, { hour: 'numeric' }) : value.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return (
    <div>
      <div className="grid grid-cols-1 border-b border-line sm:grid-cols-3">
        {SERIES.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={active === key}
            onClick={() => setActive(key)}
            className={cn(
              'flex flex-col gap-1 border-line px-5 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:border-l sm:first:border-l-0',
              active === key && 'bg-muted/60',
            )}
          >
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="h-2 w-2 rounded-[2px]" style={{ background: chartConfig[key].color }} />
              {chartConfig[key].label}
            </span>
            <span className="font-heading text-2xl font-extrabold tabular-nums leading-none">{totals[key].toLocaleString()}</span>
          </button>
        ))}
      </div>
      <div className="px-3 py-4 sm:px-5">
        {rows.length < 2 ? (
          <p className="grid h-[250px] place-items-center text-sm text-muted-foreground">No activity in this range yet.</p>
        ) : (
          <ChartContainer config={chartConfig} className="aspect-auto h-[250px] w-full">
            <AreaChart data={rows} margin={{ left: 0, right: 12, top: 8 }}>
              <defs>
                <linearGradient id="fill-active" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={`var(--color-${active})`} stopOpacity={0.4} />
                  <stop offset="95%" stopColor={`var(--color-${active})`} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} tickFormatter={formatTick} />
              <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} />
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent labelFormatter={(label) => (label instanceof Date ? label : new Date(String(label))).toLocaleString(undefined, hourly ? { month: 'short', day: 'numeric', hour: 'numeric' } : { month: 'short', day: 'numeric' })} />}
              />
              <Area
                key={active}
                dataKey={active}
                type="monotone"
                stroke={`var(--color-${active})`}
                strokeWidth={2}
                fill="url(#fill-active)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ChartContainer>
        )}
        {deliveryRate !== null && (
          <p className="mt-2 text-center text-xs text-muted-foreground">
            {deliveryRate}% of reminders delivered in this range
          </p>
        )}
      </div>
    </div>
  );
}
