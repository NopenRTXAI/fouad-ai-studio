'use client';

import { cn } from '@/lib/cn';

interface ToggleProps {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}

export function Toggle({ checked, onChange, label, description, disabled, className }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-1 py-1 text-start disabled:opacity-50', className)}
    >
      <span className="min-w-0">
        {label && <span className="block text-sm text-mist-100">{label}</span>}
        {description && <span className="block text-xs text-mist-500">{description}</span>}
      </span>
      <span className={cn('relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200', checked ? 'bg-brand-500 shadow-[0_0_14px_rgba(139,92,246,0.45)]' : 'bg-ink-500')}>
        <span className={cn('absolute h-5 w-5 rounded-full bg-white shadow transition-transform duration-200', checked ? 'ltr:translate-x-[22px] rtl:-translate-x-[22px]' : 'ltr:translate-x-0.5 rtl:-translate-x-0.5')} />
      </span>
    </button>
  );
}
