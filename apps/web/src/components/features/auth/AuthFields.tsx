'use client';
import { forwardRef, InputHTMLAttributes, ReactNode, useState } from 'react';
import { Check, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Inputs for the sign-in and sign-up screens. They are taller and roomier than
 * the dense controls inside the app: these pages are a first impression and are
 * often filled in on a phone.
 */
const fieldBase =
  'h-11 w-full rounded-lg border bg-white px-3.5 text-sm text-neutral-900 placeholder-neutral-400 shadow-sm transition-colors focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:bg-neutral-50';
const fieldOk = 'border-neutral-300 hover:border-neutral-400 focus:border-blue-600 focus:ring-blue-600/10';
const fieldBad = 'border-red-400 focus:border-red-500 focus:ring-red-500/10';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  /** Shown at the right of the label row, e.g. a "Forgot password?" link. */
  labelAside?: ReactNode;
}

function FieldShell({
  id,
  label,
  error,
  hint,
  labelAside,
  children,
}: Pick<FieldProps, 'id' | 'label' | 'error' | 'hint' | 'labelAside'> & { children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label htmlFor={id} className="text-[13px] font-medium text-neutral-700">
          {label}
        </label>
        {labelAside}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs font-medium text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-neutral-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export const AuthField = forwardRef<HTMLInputElement, FieldProps>(
  ({ id, label, error, hint, labelAside, className, ...props }, ref) => (
    <FieldShell id={id} label={label} error={error} hint={hint} labelAside={labelAside}>
      <input
        ref={ref}
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={cn(fieldBase, error ? fieldBad : fieldOk, className)}
        {...props}
      />
    </FieldShell>
  )
);
AuthField.displayName = 'AuthField';

export const PasswordField = forwardRef<HTMLInputElement, Omit<FieldProps, 'type'>>(
  ({ id, label, error, hint, labelAside, className, ...props }, ref) => {
    const [visible, setVisible] = useState(false);
    return (
      <FieldShell id={id} label={label} error={error} hint={hint} labelAside={labelAside}>
        <div className="relative">
          <input
            ref={ref}
            id={id}
            type={visible ? 'text' : 'password'}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
            className={cn(fieldBase, 'pr-11', error ? fieldBad : fieldOk, className)}
            {...props}
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-neutral-400 transition-colors hover:text-neutral-700 focus-visible:text-neutral-700 focus-visible:outline-none"
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
          >
            {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </FieldShell>
    );
  }
);
PasswordField.displayName = 'PasswordField';

/** The same rules the API enforces, shown as the user types. */
export const PASSWORD_RULES = [
  { label: 'At least 8 characters', test: (v: string) => v.trim().length >= 8 },
  { label: 'One uppercase letter', test: (v: string) => /[A-Z]/.test(v) },
  { label: 'One lowercase letter', test: (v: string) => /[a-z]/.test(v) },
  { label: 'One number', test: (v: string) => /\d/.test(v) },
];

export function PasswordChecklist({ value }: { value: string }) {
  const passed = PASSWORD_RULES.filter((r) => r.test(value)).length;
  const strength = ['bg-neutral-200', 'bg-red-500', 'bg-amber-500', 'bg-amber-500', 'bg-blue-600'][passed];
  const strengthLabel = ['', 'Weak', 'Fair', 'Almost there', 'Strong'][passed];

  return (
    <div className="mt-2.5" aria-live="polite">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1">
          {PASSWORD_RULES.map((_, i) => (
            <span
              key={i}
              className={cn('h-1 flex-1 rounded-full transition-colors', i < passed ? strength : 'bg-neutral-200')}
            />
          ))}
        </div>
        <span className="w-20 text-right text-[11px] font-medium text-neutral-500">{value ? strengthLabel : ''}</span>
      </div>
      <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
        {PASSWORD_RULES.map((r) => {
          const ok = r.test(value);
          return (
            <li
              key={r.label}
              className={cn('flex items-center gap-1.5 text-xs transition-colors', ok ? 'text-blue-700' : 'text-neutral-500')}
            >
              <span
                className={cn(
                  'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border transition-colors',
                  ok ? 'border-blue-600 bg-blue-600 text-white' : 'border-neutral-300'
                )}
              >
                {ok && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
              </span>
              {r.label}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Pulls the API's error message out of an axios error, with a fallback. */
export function apiErrorMessage(err: unknown, fallback: string): string {
  const e = err as {
    response?: { status?: number; data?: { message?: string } | string };
    code?: string;
    message?: string;
  };
  const data = e?.response?.data;
  if (data && typeof data === 'object' && data.message) return data.message;
  // The rate limiter answers in plain text, not JSON.
  if (typeof data === 'string' && data && !data.startsWith('<')) return data;
  if (e?.response?.status === 429) return 'Too many attempts. Please wait a few minutes and try again.';
  if (e?.code === 'ERR_NETWORK' || e?.message === 'Network Error')
    return 'Can’t reach the server. Check your connection and try again.';
  if (e?.code === 'ECONNABORTED') return 'The server took too long to respond. Please try again.';
  return fallback;
}
