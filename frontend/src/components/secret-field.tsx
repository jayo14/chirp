'use client';

import * as React from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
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
  const [copied, setCopied] = React.useState(false);

  const handleCopy = () => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className={cn('w-full', className)}>
      {label && <label className="block text-xs font-medium text-foreground mb-1">{label}</label>}
      <div className="relative w-full">
        <Input
          id={id}
          type={revealed ? 'text' : 'password'}
          disabled={disabled}
          value={revealed ? value || '' : ''}
          placeholder={placeholder}
          onChange={(e) => onChange?.(e.target.value)}
          className="pr-14"
          autoComplete="new-password"
        />
        <button
          type="button"
          onClick={() => setRevealed((prev) => !prev)}
          aria-label={revealed ? 'Hide value' : 'Reveal value'}
          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground transition-colors"
        >
          <Icon name={revealed ? 'visibility_off' : 'visibility'} className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleCopy}
          disabled={!value || disabled}
          aria-label={copied ? 'Copied' : 'Copy to clipboard'}
          className={cn(
            'absolute right-1 top-1/2 -translate-y-1/2 p-1 opacity-60 disabled:opacity-30 hover:opacity-100 transition-opacity',
            disabled ? 'opacity-40' : ''
          )}
        >
          <Icon
            name={copied ? 'check' : 'content_copy'}
            className={cn('h-4 w-4', disabled ? 'opacity-40' : '')}
          />
        </button>
      </div>
    </div>
  );
}
