'use client';

import { toast as sonnerToast } from 'sonner';

export function useToast() {
  return {
    toast: (props: {
      title: string;
      description?: string;
      type?: 'success' | 'error' | 'warning' | 'info';
    }) => {
      const method = props.type ?? 'success';
      return (sonnerToast as any)[method](props.title, {
        description: props.description,
      });
    },
  };
}
