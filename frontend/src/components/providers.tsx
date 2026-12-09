'use client';

import dynamic from 'next/dynamic';
import { useAuthStore } from '@/lib/store';

const ClientProviders = dynamic(
  async () => {
    const mod = await import('@/components/providers-impl');
    return { default: mod.Providers };
  },
  { ssr: false }
);

export { ClientProviders as Providers };
