'use client';

import * as React from 'react';
import { Input } from '@/components/ui/input';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';

interface SecretFieldProps {
  id?: string;
  label?: string;
  value?: string;
  placeholder?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
  className?: string;
}

export function SecretField({
  id,
  label,
  value,
  placeholder,
  disabled = false,
  onChange,
  className,
}: SecretFieldProps) {
  const [revealed, setRevealed] = React.useState(false);

  return (
    <div className={cn('w-full', className)}>
      {label && <label className="block text-xs font-medium text-foreground mb-1">{label}</label>}
      <div className="relative w-full">
        <Input
          id={id}
          type={revealed ? 'text' : 'password'}
          disabled={disabled}
          value={value ?? ''}
          placeholder={placeholder}
          onChange={(e) => onChange?.(e.target.value)}
          className="pr-12"
          autoComplete="new-password"
        />
        <button
          type="button"
          onClick={() => setRevealed((prev) => !prev)}
          aria-label={revealed ? 'Hide value' : 'Reveal value'}
          aria-pressed={revealed}
          className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon name={revealed ? 'visibility_off' : 'visibility'} className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
