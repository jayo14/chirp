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
  /** Optional rotate action. Shows a rotate button when provided. */
  onRotate?: () => void | Promise<void>;
  rotating?: boolean;
  rotateLabel?: string;
}

export function SecretField({
  id,
  label,
  value,
  placeholder,
  disabled = false,
  onChange,
  className,
  onRotate,
  rotating = false,
  rotateLabel = 'Rotate',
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
          className={`pr-16 ${onRotate ? 'pr-48' : 'pr-12'}`}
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
        {onRotate && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); void onRotate?.(); }}
            disabled={rotating || disabled}
            aria-label="Rotate secret"
            title="Rotate secret"
            className="absolute right-12 top-1/2 -translate-y-1/2 h-10 w-10 rounded-md flex items-center justify-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {rotating ? <Icon name="autorenew" className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Icon name="refresh" className="h-4 w-4" />}
          </button>
        )}
      </div>
      {rotating && <p className="mt-1 text-[10px] text-muted-foreground">Rotating…</p>}
    </div>
  );
}
