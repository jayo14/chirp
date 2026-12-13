'use client';

import { Textarea } from '@/components/ui/textarea';
import * as React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';

export type FieldType = 'text' | 'email' | 'number' | 'password' | 'textarea' | 'select' | 'switch';

export interface FieldValidation {
  required?: boolean | string;
  minLength?: number | { value: number; message: string };
  maxLength?: number | { value: number; message: string };
  min?: number | { value: number; message: string };
  max?: number | { value: number; message: string };
  pattern?: RegExp | { value: RegExp; message: string };
  email?: boolean | string;
  custom?: (value: unknown) => string | undefined;
}

export interface FieldOption { label: string; value: string | number }

export interface DialogFieldProps {
  id: string;
  label?: string;
  type?: FieldType;
  name?: string;
  value: unknown;
  defaultValue?: unknown;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  validation?: FieldValidation;
  options?: FieldOption[];
  onChange: (value: unknown) => void;
  error?: string;
  helperText?: string;
  className?: string;
  'aria-describedby'?: string;
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function resolveMessage<T>(spec: T | { value: T; message: string } | undefined, key: keyof FieldValidation, fallback: string): { value: T; message: string } {
  if (spec === undefined) return { value: null as any, message: fallback };
  if (typeof spec === 'object' && spec !== null && 'value' in spec && 'message' in spec) return spec as { value: T; message: string };
  return { value: spec as T, message: fallback };
}

export function validateField(value: unknown, validation: FieldValidation | undefined): string | undefined {
  if (!validation) return undefined;
  const str = value == null ? '' : String(value);
  const num = value == null ? NaN : Number(value);

  if (validation.required && (str === '' || (typeof value === 'boolean' ? false : num !== num))) {
    const req = typeof validation.required === 'string' ? validation.required : 'This field is required.';
    return req;
  }
  if (str === '' && !validation.required) return undefined;

  const minLen = resolveMessage(validation.minLength, 'minLength', 'Too short.');
  if (minLen.value != null && str.length < minLen.value) return minLen.message;
  const maxLen = resolveMessage(validation.maxLength, 'maxLength', 'Too long.');
  if (maxLen.value != null && str.length > maxLen.value) return maxLen.message;

  if (validation.email) {
    if (!isValidEmail(str)) return typeof validation.email === 'string' ? validation.email : 'Enter a valid email address.';
  }

  const min = resolveMessage(validation.min, 'min', 'Value too low.');
  if (min.value != null && !isNaN(num) && num < min.value) return min.message;
  const max = resolveMessage(validation.max, 'max', 'Value too high.');
  if (max.value != null && !isNaN(num) && num > max.value) return max.message;

  const pat = resolveMessage(validation.pattern, 'pattern', 'Invalid format.');
  if (pat.value instanceof RegExp && !pat.value.test(str)) return pat.message;

  if (validation.custom) return validation.custom(value);
  return undefined;
}

export function DialogField({
  id,
  label,
  type = 'text',
  name,
  value,
  defaultValue,
  placeholder,
  required = false,
  disabled = false,
  readOnly = false,
  validation,
  options,
  onChange,
  error: errorProp,
  helperText,
  className,
  'aria-describedby': ariaDescribedby,
}: DialogFieldProps) {
  const [internalValue, setInternalValue] = React.useState(defaultValue ?? value);
  const [touched, setTouched] = React.useState(false);
  const [focused, setFocused] = React.useState(false);

  const controlled = value !== undefined;
  const currentValue = controlled ? value : internalValue;

  const computedError = errorProp ?? (touched || focused ? validateField(currentValue, validation) : undefined);

  const handleChange = (next: unknown) => {
    if (!controlled) setInternalValue(next);
    onChange(next);
  };

  const inputId = id;
  const errorId = `${inputId}-error`;
  const helperId = `${inputId}-helper`;

  const commonInputProps = {
    id: inputId,
    disabled,
    readOnly,
    required,
    className: cn(
      'min-h-11 w-full rounded-md border bg-background px-3 py-2 text-sm transition-colors',
      focused ? 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-focus-ring' : '',
      computedError ? 'border-destructive focus-visible:ring-destructive' : 'border-input',
      disabled ? 'bg-muted/50 text-muted-foreground cursor-not-allowed' : '',
      className,
    ),
    'aria-invalid': computedError ? true : undefined,
    'aria-required': required || undefined,
    'aria-describedby': [ariaDescribedby, computedError ? errorId : helperText ? helperId : undefined].filter(Boolean).join(' ') || undefined,
  };

  const showError = Boolean(computedError) && (touched || focused);

  const renderInput = () => {
    switch (type) {
      case 'textarea':
        return (
          <Textarea
            {...commonInputProps}
            name={name}
            placeholder={placeholder}
            value={currentValue == null ? '' : String(currentValue)}
            onChange={(e) => handleChange(e.target.value)}
            onBlur={() => setTouched(true)}
            onFocus={() => setFocused(true)}
            className={cn(commonInputProps.className as string, 'min-h-[100px]')}
          />
        );
      case 'select':
        if (!options) throw new Error(`DialogField type "select" requires options for id "${id}"`);
        return (
          <Select value={String(currentValue ?? '')} onValueChange={(v) => handleChange(v)} disabled={disabled} required={required}>
            <SelectTrigger className="min-h-11 w-full"><SelectValue placeholder={placeholder} /></SelectTrigger>
            <SelectContent>
              {options.map((opt) => (
                <SelectItem key={String(opt.value)} value={String(opt.value)}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      case 'switch':
        return (
          <Switch
            checked={Boolean(currentValue)}
            onCheckedChange={(checked) => handleChange(checked)}
            disabled={disabled}
            required={required}
           
          />
        );
      case 'password':
        return (
          <Input
            {...commonInputProps}
            type="password"
            name={name}
            placeholder={placeholder}
            value={currentValue == null ? '' : String(currentValue)}
            onChange={(e) => handleChange(e.target.value)}
            onBlur={() => setTouched(true)}
            onFocus={() => setFocused(true)}
            autoComplete="new-password"
          />
        );
      case 'number':
        return (
          <Input
            {...commonInputProps}
            type="number"
            name={name}
            placeholder={placeholder}
            value={currentValue == null ? '' : String(currentValue)}
            onChange={(e) => handleChange(e.target.value === '' ? '' : Number(e.target.value))}
            onBlur={() => setTouched(true)}
            onFocus={() => setFocused(true)}
          />
        );
      case 'email':
        return (
          <Input
            {...commonInputProps}
            type="email"
            name={name}
            placeholder={placeholder}
            value={currentValue == null ? '' : String(currentValue)}
            onChange={(e) => handleChange(e.target.value)}
            onBlur={() => setTouched(true)}
            onFocus={() => setFocused(true)}
            autoComplete="email"
          />
        );
      default:
        return (
          <Input
            {...commonInputProps}
            type="text"
            name={name}
            placeholder={placeholder}
            value={currentValue == null ? '' : String(currentValue)}
            onChange={(e) => handleChange(e.target.value)}
            onBlur={() => setTouched(true)}
            onFocus={() => setFocused(true)}
          />
        );
    }
  };

  return (
    <div className={cn('space-y-1', className)}>
      {label && (
        <Label htmlFor={inputId} className={cn(computedError ? 'text-destructive' : 'text-xs font-medium text-foreground', required && 'after:content-["*"] after:ml-0.5 after:text-destructive')}>
          {label}
        </Label>
      )}
      {renderInput()}
      {computedError && showError && (
        <p id={errorId} className="text-[10px] text-destructive" role="alert">
          {computedError}
        </p>
      )}
      {!computedError && helperText && (
        <p id={helperId} className="text-[10px] text-muted-foreground">
          {helperText}
        </p>
      )}
    </div>
  );
}

/** Password field with visibility toggle. */
export function PasswordField({
  id,
  label,
  value = '',
  placeholder,
  required = false,
  disabled = false,
  validation,
  onChange,
  helperText,
  className,
}: Omit<DialogFieldProps, 'type'> & { value?: string; defaultValue?: string }) {
  const [visible, setVisible] = React.useState(false);
  return (
    <div className={cn('relative w-full', className)}>
      {label && <Label htmlFor={id} className="text-xs font-medium text-foreground">{label}{required && <span className="ml-0.5 text-destructive">*</span>}</Label>}
      <Input
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        autoComplete="new-password"
        onChange={(e) => onChange(e.target.value)}
        className={cn('pr-16 min-h-11 w-full rounded-md border bg-background px-3 py-2 text-sm', disabled ? 'border-input bg-muted/50 text-muted-foreground cursor-not-allowed' : 'border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-focus-ring')}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-focus-ring disabled:opacity-50"
        disabled={disabled}
      >
        <Icon name={visible ? 'visibility_off' : 'visibility'} className="h-5 w-5" />
      </button>
      {helperText && <p className="text-[10px] text-muted-foreground">{helperText}</p>}
    </div>
  );
}