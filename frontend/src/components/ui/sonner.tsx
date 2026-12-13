'use client';

import { Toaster as Sonner, type ToasterProps } from 'sonner';

/** shadcn/ui Sonner toaster, styled with the Chirp tokens. */
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="light"
      position="top-right"
      offset="20px"
      closeButton
      richColors
      className="toaster group"
      toastOptions={{
        classNames: {
          toast: 'group toast group-[.toaster]:rounded-xl group-[.toaster]:border-line group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:shadow-lg group-[.toaster]:font-sans',
          description: 'group-[.toast]:text-muted-foreground',
          actionButton: 'group-[.toast]:bg-chirp-forest group-[.toast]:text-white',
          cancelButton: 'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground',
        },
      }}
      {...props}
    />
  );
}
