'use client';

import dynamic from 'next/dynamic';

// Toasts are only needed after an interaction, so keep sonner out of the initial bundle.
// Children render on the server as usual; only the toaster itself is client-only.
const LazyToaster = dynamic(() => import('@/components/ui/sonner').then((mod) => mod.Toaster), { ssr: false });

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <LazyToaster />
    </>
  );
}
