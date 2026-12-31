'use client';

import { ChevronDown } from 'lucide-react';
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export function Field({ label, hint, error, children, className, required }: { label?: string; hint?: string; error?: string; children: ReactNode; className?: string; required?: boolean }) {
  return (
    <div className={cn('w-full', className)}>
      {label && (
        <label className="mb-1.5 block text-xs font-medium tracking-wide text-mist-300">
          {label}
          {required && <span className="ms-1 text-brand-400">*</span>}
        </label>
      )}
      {children}
      {error ? <p className="mt-1 text-xs text-danger-400">{error}</p> : hint ? <p className="mt-1 text-xs text-mist-500">{hint}</p> : null}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  left?: ReactNode;
  right?: ReactNode;
  wrapperClass?: string;
}

export function Input({ label, hint, error, left, right, wrapperClass, className, ...rest }: InputProps) {
  return (
    <Field label={label} hint={hint} error={error} className={wrapperClass}>
      <div className="relative">
        {left && <span className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3 text-mist-500 [&>svg]:h-4 [&>svg]:w-4">{left}</span>}
        <input
          className={cn('field h-10', left && 'ps-10', right && 'pe-10', error && 'border-danger-500/60 focus:border-danger-400 focus:ring-danger-500/15', className)}
          {...rest}
        />
        {right && <span className="absolute inset-y-0 end-0 flex items-center pe-3 text-mist-500 [&>svg]:h-4 [&>svg]:w-4">{right}</span>}
      </div>
    </Field>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  wrapperClass?: string;
}

export function Textarea({ label, hint, error, wrapperClass, className, rows = 4, ...rest }: TextareaProps) {
  return (
    <Field label={label} hint={hint} error={error} className={wrapperClass}>
      <textarea rows={rows} className={cn('field min-h-24 resize-y leading-relaxed', error && 'border-danger-500/60', className)} {...rest} />
    </Field>
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  wrapperClass?: string;
  options?: { value: string; label: string; disabled?: boolean }[];
  placeholder?: string;
}

export function Select({ label, hint, error, wrapperClass, options, placeholder, className, children, ...rest }: SelectProps) {
  return (
    <Field label={label} hint={hint} error={error} className={wrapperClass}>
      <div className="relative">
        <select className={cn('field h-10 cursor-pointer appearance-none pe-10', error && 'border-danger-500/60', className)} {...rest}>
          {placeholder && <option value="">{placeholder}</option>}
          {options?.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mist-500" />
      </div>
    </Field>
  );
}

/** Compact inline select without a label wrapper (for toolbar controls). */
export function InlineSelect({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={cn('relative', className)}>
      <select className="field h-9 cursor-pointer appearance-none pe-9 text-xs" {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute end-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mist-500" />
    </div>
  );
}
