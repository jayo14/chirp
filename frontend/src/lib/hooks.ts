'use client';

import { toast as sonnerToast } from 'sonner';

type ToastProps = {
  title: string;
  description?: string;
  type?: 'success' | 'error' | 'warning' | 'info';
};

// Module-level so every render gets the same function; effects and callbacks that depend on it must not re-run.
const toast = (props: ToastProps) => {
  const method = props.type ?? 'success';
  return (sonnerToast as any)[method](props.title, { description: props.description });
};
const toastApi = { toast };

export function useToast() {
  return toastApi;
}
