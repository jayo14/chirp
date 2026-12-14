import { QueryClient } from '@tanstack/react-query';

/**
 * Freshness classes. Pick by how quickly the data changes and how costly a stale view is:
 *  - live: delivery queues, WhatsApp connection (poll while the tab is visible)
 *  - fast: usage and metrics
 *  - slow: configuration that only changes when an admin edits it (mutations invalidate it anyway)
 */
export const FRESH = {
  live: { staleTime: 5_000, refetchInterval: 15_000 },
  fast: { staleTime: 20_000, refetchInterval: 30_000 },
  slow: { staleTime: 60_000, refetchInterval: false as const },
} as const;

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: (count, error) => {
          const status = (error as { status?: number })?.status;
          if (status && status >= 400 && status < 500) return false; // never retry auth / validation errors
          return count < 2;
        },
        refetchOnWindowFocus: true, // coming back to the tab refreshes anything older than staleTime
        refetchIntervalInBackground: false, // no polling in hidden tabs
      },
      mutations: { retry: false },
    },
  });
}
