'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Circular progress ring with a gradient stroke. `value` is 0..100. */
export function ProgressRing({ value, size = 64, stroke = 6, children, className }: { value: number; size?: number; stroke?: number; children?: ReactNode; className?: string }) {
  const v = Math.max(0, Math.min(100, value));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const id = `ring-${Math.round(size)}-${stroke}`;
  return (
    <div className={cn('relative inline-flex items-center justify-center', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8b5cf6" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (v / 100) * c}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

export function ProgressBar({ value, className, tone = 'brand' }: { value: number; className?: string; tone?: 'brand' | 'success' | 'danger' | 'warning' }) {
  const v = Math.max(0, Math.min(100, value));
  const bar = { brand: 'bg-gradient-to-r from-violet-500 to-cyan-400', success: 'bg-success-500', danger: 'bg-danger-500', warning: 'bg-warning-400' }[tone];
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]', className)} role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full transition-[width] duration-700 ease-out', bar)} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('shimmer animate-shimmer rounded-xl bg-ink-800', className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return (
    <div className={cn('inline-flex items-center justify-center', className)}>
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/10 border-t-brand-400" />
    </div>
  );
}

/** Conic "processing" halo used around previews while a provider renders. */
export function ProcessingHalo({ label, children, className }: { label?: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('relative flex items-center justify-center', className)}>
      <div className="absolute inset-0 rounded-[inherit] opacity-60 blur-xl animate-conic" style={{ background: 'conic-gradient(from 0deg, rgba(139,92,246,0), rgba(139,92,246,0.8), rgba(34,211,238,0.8), rgba(139,92,246,0))' }} />
      <div className="relative flex flex-col items-center gap-3 rounded-[inherit] bg-ink-950/80 p-8 text-center">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand-500/30 border-t-brand-400" />
        {label && <p className="text-xs font-medium tracking-wide text-mist-300 uppercase">{label}</p>}
        {children}
      </div>
    </div>
  );
}
