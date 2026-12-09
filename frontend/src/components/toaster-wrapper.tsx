'use client';

import { Toaster } from 'sonner';

export function ToasterWrapper() {
  return <Toaster position="top-right" richColors offset="20px" closeButton={true} />;
}