'use client';

import { useSearchParams, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

type Range = '24h' | '7d' | '30d';

export function OverviewControls({ initialRange }: { initialRange: Range }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const range = (searchParams.get('range') ?? initialRange) as Range;

  const setRange = (value: Range) => {
    void router.push(`/dashboard?range=${value}`);
    void router.refresh();
  };

  const handleRefresh = () => {
    void router.refresh();
  };

  return (
    <div className="flex min-h-11 items-center gap-1 rounded-xl border border-line bg-background p-1" aria-label="Metrics range">
      {(['24h', '7d', '30d'] as const).map((value) => (
        <Button
          key={value}
          variant={range === value ? 'default' : 'ghost'}
          size="sm"
          aria-pressed={range === value}
          onClick={() => setRange(value)}
        >
          {value}
        </Button>
      ))}
      <Button variant="outline" size="sm" onClick={handleRefresh}>
        Refresh
      </Button>
    </div>
  );
}
