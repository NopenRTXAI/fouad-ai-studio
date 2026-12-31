'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface TabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: ReactNode;
  badge?: ReactNode;
}

export function Tabs<T extends string>({ items, value, onChange, className, size = 'md' }: { items: TabItem<T>[]; value: T; onChange: (id: T) => void; className?: string; size?: 'sm' | 'md' }) {
  return (
    <div role="tablist" className={cn('inline-flex flex-wrap items-center gap-1 rounded-2xl border border-white/[0.07] bg-ink-900/70 p-1', className)}>
      {items.map((it) => {
        const active = value === it.id;
        return (
          <button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(it.id)}
            className={cn(
              'flex cursor-pointer items-center gap-2 rounded-xl font-medium transition-all duration-200 [&>svg]:h-4 [&>svg]:w-4',
              size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-3.5 text-sm',
              active ? 'bg-white/[0.08] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]' : 'text-mist-400 hover:bg-white/[0.04] hover:text-mist-100',
            )}
          >
            {it.icon}
            {it.label}
            {it.badge}
          </button>
        );
      })}
    </div>
  );
}

/** Chip group (single select) used for style/option picks. */
export function ChipGroup<T extends string>({ options, value, onChange, columns, className, wrap }: { options: { id: T; label: string; icon?: ReactNode }[]; value: T | ''; onChange: (id: T) => void; columns?: number; className?: string; wrap?: boolean }) {
  return (
    <div className={cn(wrap ? 'flex flex-wrap gap-2' : 'grid gap-2', !wrap && (columns === 3 ? 'grid-cols-3' : columns === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'), className)}>
      {options.map((o) => {
        const active = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            className={cn(
              'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-start text-xs font-medium transition-all duration-200 [&>svg]:h-3.5 [&>svg]:w-3.5 [&>svg]:shrink-0',
              active ? 'border-brand-400/60 bg-brand-500/15 text-white shadow-[0_0_0_1px_rgba(139,92,246,0.25)]' : 'border-white/[0.07] bg-white/[0.02] text-mist-300 hover:border-white/20 hover:bg-white/[0.04]',
            )}
          >
            {o.icon}
            <span className="min-w-0 flex-1 truncate">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
