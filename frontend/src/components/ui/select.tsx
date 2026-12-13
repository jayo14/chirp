'use client';

import * as React from 'react';
import { Select as BaseSelect } from '@base-ui/react/select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fieldClasses } from './input';

type ItemDef = { value: string; label: React.ReactNode };

function nodeText(node: React.ReactNode): React.ReactNode {
  return node;
}

// Base UI shows the label of the selected item only when it knows the items up front, so we
// read them from the <SelectItem> children. This keeps the shadcn-style composition API.
function collectItems(children: React.ReactNode, out: ItemDef[] = []): ItemDef[] {
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    const props = child.props as { value?: unknown; children?: React.ReactNode };
    if (child.type === SelectItem && typeof props.value === 'string') out.push({ value: props.value, label: nodeText(props.children) });
    else if (props.children) collectItems(props.children, out);
  });
  return out;
}

type SelectProps = Omit<React.ComponentPropsWithoutRef<typeof BaseSelect.Root>, 'onValueChange' | 'value' | 'defaultValue' | 'items'> & {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
};

function Select({ children, value, defaultValue, onValueChange, ...props }: SelectProps) {
  const items = React.useMemo(() => collectItems(children), [children]);
  return (
    <BaseSelect.Root
      items={items}
      value={value === undefined ? undefined : value}
      defaultValue={defaultValue}
      onValueChange={(next) => onValueChange?.(next == null ? '' : String(next))}
      {...(props as object)}
    >
      {children}
    </BaseSelect.Root>
  );
}

const SelectGroup = BaseSelect.Group;

function SelectValue({ placeholder, className }: { placeholder?: string; className?: string }) {
  return <BaseSelect.Value placeholder={placeholder} className={cn('truncate data-[placeholder]:text-muted-foreground', className)} />;
}

function SelectTrigger({ className, children, ...props }: React.ComponentPropsWithoutRef<typeof BaseSelect.Trigger>) {
  return (
    <BaseSelect.Trigger className={cn(fieldClasses, 'flex h-10 cursor-pointer items-center justify-between gap-2 text-left data-[popup-open]:border-primary', className)} {...props}>
      {children}
      <BaseSelect.Icon className="text-muted-foreground"><ChevronDown className="size-4" /></BaseSelect.Icon>
    </BaseSelect.Trigger>
  );
}

function SelectContent({ className, children, ...props }: React.ComponentPropsWithoutRef<typeof BaseSelect.Popup>) {
  return (
    <BaseSelect.Portal>
      <BaseSelect.Positioner sideOffset={6} alignItemWithTrigger={false} className="z-50">
        <BaseSelect.Popup className={cn('max-h-72 min-w-[var(--anchor-width)] origin-[var(--transform-origin)] overflow-y-auto rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-pop outline-none transition-all duration-150 data-[ending-style]:scale-95 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0', className)} {...props}>
          <BaseSelect.List>{children}</BaseSelect.List>
        </BaseSelect.Popup>
      </BaseSelect.Positioner>
    </BaseSelect.Portal>
  );
}

function SelectItem({ className, children, value, ...props }: Omit<React.ComponentPropsWithoutRef<typeof BaseSelect.Item>, 'value'> & { value: string }) {
  return (
    <BaseSelect.Item value={value} className={cn('relative flex cursor-default select-none items-center gap-2 rounded-lg py-2 pl-3 pr-8 text-sm outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-muted', className)} {...props}>
      <BaseSelect.ItemText>{children}</BaseSelect.ItemText>
      <BaseSelect.ItemIndicator className="absolute right-2.5"><Check className="size-4 text-primary" /></BaseSelect.ItemIndicator>
    </BaseSelect.Item>
  );
}

const SelectSeparator = () => <div role="separator" className="-mx-1 my-1 h-px bg-border" />;

export { Select, SelectGroup, SelectValue, SelectTrigger, SelectContent, SelectItem, SelectSeparator };
