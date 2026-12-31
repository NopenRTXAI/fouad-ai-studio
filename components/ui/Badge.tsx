'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'accent' | 'info';

const TONES: Record<BadgeTone, string> = {
  neutral: 'border-white/10 bg-white/[0.04] text-mist-300',
  brand: 'border-brand-500/30 bg-brand-500/15 text-brand-300',
  success: 'border-success-500/30 bg-success-500/15 text-success-400',
  warning: 'border-warning-400/30 bg-warning-400/15 text-warning-400',
  danger: 'border-danger-500/30 bg-danger-500/15 text-danger-400',
  accent: 'border-accent-500/30 bg-accent-500/15 text-accent-300',
  info: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
};

export function Badge({ tone = 'neutral', icon, children, className, dot }: { tone?: BadgeTone; icon?: ReactNode; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide whitespace-nowrap', TONES[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {icon && <span className="[&>svg]:h-3 [&>svg]:w-3">{icon}</span>}
      {children}
    </span>
  );
}
