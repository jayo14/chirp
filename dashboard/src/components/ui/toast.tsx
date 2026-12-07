'use client';

import * as React from 'react';
import * as ToastPrimitive from '@radix-ui/react-toast';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: (string | undefined | null | boolean)[]) {
  return twMerge(clsx(inputs.filter(Boolean)));
}

const ToastProvider = ToastPrimitive.Provider;

const ToastViewport = React.forwardRef<
  React.ElementRef<typeof ToastPrimitive.Viewport>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitive.Viewport>
>(({ className, ...props }, ref) => (
  <ToastPrimitive.Viewport
    ref={ref}
    className={clsx(
      'fixed top-0 z-[100] flex max-h-screen w-full flex-col-reverse p-4 sm:bottom-0 sm:right-0 sm:top-4 sm:flex-col sm:mr-4 sm:mt-4',
      className
    )}
    {...props}
  />
));
ToastViewport.displayName = ToastPrimitive.Viewport.displayName;

const ToastTitle = React.forwardRef<
  React.ElementRef<typeof ToastPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitive.Title>
>(({ className, ...props }, ref) => (
  <ToastPrimitive.Title
    ref={ref}
    className={clsx('font-semibold', className)}
    {...props}
  />
));
ToastTitle.displayName = ToastPrimitive.Title.displayName;

const ToastDescription = React.forwardRef<
  React.ElementRef<typeof ToastPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitive.Description>
>(({ className, ...props }, ref) => (
  <ToastPrimitive.Description
    ref={ref}
    className={clsx('text-sm text-muted-foreground', className)}
    {...props}
  />
));
ToastDescription.displayName = ToastPrimitive.Description.displayName;

const ToastClose = React.forwardRef<
  React.ElementRef<typeof ToastPrimitive.Close>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitive.Close>
>(({ className, ...props }, ref) => (
  <ToastPrimitive.Close
    ref={ref}
    className={clsx(
      'absolute right-2 top-2 rounded-sm p-1 text-muted-foreground opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none',
      className
    )}
    {...props}
  />
));
ToastClose.displayName = ToastPrimitive.Close.displayName;

const ToastAction = React.forwardRef<
  React.ElementRef<typeof ToastPrimitive.Action>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitive.Action>
>(({ className, ...props }, ref) => (
  <ToastPrimitive.Action
    ref={ref}
    className={clsx('inline-flex h-8 shrink-0 items-center justify-center rounded-md border bg-transparent px-3 text-sm font-medium ring-offset-background transition-colors hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none disabled:opacity-50', className)}
    {...props}
  />
));
ToastAction.displayName = ToastPrimitive.Action.displayName;

const TOAST_LIMIT = 1;
const TOAST_REMOVE_DELAY = 5000;

type ToastActionElement = React.ReactElement;

type ToasterToast = React.ComponentProps<typeof ToastPrimitive.Toast> & {
  id: string;
  title?: string;
  description?: string;
  action?: ToastActionElement;
};

type ToastProps = ToasterToast;

const ActionType = {
  ADD_TOAST: 'ADD_TOAST',
  UPDATE_TOAST: 'UPDATE_TOAST',
  DISMISS_TOAST: 'DISMISS_TOAST',
  REMOVE_TOAST: 'REMOVE_TOAST',
} as const;

interface State {
  toasts: ToasterToast[];
}

type ToastActionType = { type: typeof ActionType.ADD_TOAST; toast: ToastProps } |
  { type: typeof ActionType.UPDATE_TOAST; toast: Partial<ToastProps> & { id: string } } |
  { type: typeof ActionType.DISMISS_TOAST; toastId?: string } |
  { type: typeof ActionType.REMOVE_TOAST; toastId?: string };

function reducer(state: State, action: ToastActionType): State {
  switch (action.type) {
    case ActionType.ADD_TOAST:
      return { ...state, toasts: [action.toast, ...state.toasts].slice(0, TOAST_LIMIT) };
    case ActionType.UPDATE_TOAST:
      return {
        ...state,
        toasts: state.toasts.map((t) =>
          t.id === action.toast.id ? { ...t, ...action.toast } : t
        ),
      };
    case ActionType.DISMISS_TOAST: {
      const { toastId } = action;
      if (toastId) {
        return {
          ...state,
          toasts: state.toasts.map((t) =>
            t.id === toastId ? { ...t, open: false } : t
          ),
        };
      }
      return {
        ...state,
        toasts: state.toasts.map((t) => ({ ...t, open: false })),
      };
    }
    case ActionType.REMOVE_TOAST:
      if (action.toastId === undefined) {
        return { ...state, toasts: [] };
      }
      return {
        ...state,
        toasts: state.toasts.filter((t) => t.id !== action.toastId),
      };
  }
}

function useToast() {
  const [state, dispatch] = React.useReducer(reducer, { toasts: [] });

  const toast = (props: Omit<ToastProps, 'id'>) => {
    const id = Math.random().toString(36).substr(2, 9);
    dispatch({ type: ActionType.ADD_TOAST, toast: { ...props, id } });
  };

  const dismiss = (toastId?: string) => {
    dispatch({ type: ActionType.DISMISS_TOAST, toastId });
  };

  return { toast, dismiss, toasts: state.toasts };
}

const Toast = React.forwardRef<
  React.ElementRef<typeof ToastPrimitive.Root>,
  ToastProps
>(({ className, title, description, action, ...props }, ref) => {
  return (
    <ToastPrimitive.Root
      ref={ref}
      className={clsx(
        'group pointer-events-auto flex flex-col items-start justify-between space-x-4 px-4 py-3 shadow-lg transition-all data-[swipe=cancel]:translate-x-0 data-[swipe=end]:translate-x-[var(--radix-toast-swipe-end-x)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[swipe=end]:animate-out data-[state=closed]:fade-out-80 data-[state=closed]:slide-out-to-right-full data-[state=closed]:sm:slide-out-to-bottom-full border border-border bg-background p-6 rounded-lg',
        className
      )}
      {...props}
    >
      <div className='flex flex-wrap items-center gap-2 pointer-events-none'>
        <div className="h-5 w-5 shrink-0 rounded-full bg-chirp-soft flex items-center justify-center text-chirp-forest">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </svg>
        </div>
        <div className='flex items-center space-y-2 pointer-events-auto flex-col sm:space-y-0 sm:space-x-3 sm:flex-row'>
          <ToastPrimitive.Title className="font-semibold">{title}</ToastPrimitive.Title>
          {description && (
            <ToastPrimitive.Description className="text-sm text-muted-foreground">{description}</ToastPrimitive.Description>
          )}
        </div>
      </div>
      <div className='flex items-center gap-2 pointer-events-auto flex-col sm:flex-row sm:space-x-2 sm:justify-end pt-1 sm:pt-0 sm:pl-2'>
        {action}
        <ToastPrimitive.Close className='hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2' />
      </div>
    </ToastPrimitive.Root>
  );
});
Toast.displayName = ToastPrimitive.Root.displayName;

export {
  ToastProvider,
  ToastViewport,
  ToastTitle,
  ToastDescription,
  ToastClose,
  ToastAction,
  Toast,
  useToast,
};
