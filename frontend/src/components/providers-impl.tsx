'use client';

import dynamic from 'next/dynamic';
import { useAuthStore } from '@/lib/store';

const ClientToaster = dynamic(
  () => import('@/components/toaster-wrapper').then((mod) => ({ default: mod.ToasterWrapper })),
  { ssr: false }
);

export function Providers({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuthStore();
  return (
    <>
      <ClientToaster />
      {children}
    </>
  );
}