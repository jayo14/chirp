'use client';

import * as React from 'react';
import { useToastStore } from '@/lib/store';

export function useToast() {
  const { toasts, addToast, removeToast } = useToastStore();

  const toast = React.useCallback(
    (props: { title: string; description?: string; type?: 'success' | 'error' | 'warning' | 'info' }) => {
      addToast({
        type: 'info',
        ...props,
      });
    },
    [addToast]
  );

  return { toasts, toast, removeToast };
}
