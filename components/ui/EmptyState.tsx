'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function EmptyState({ icon, title, description, action, className, compact }: { icon: ReactNode; title: string; description?: ReactNode; action?: ReactNode; className?: string; compact?: boolean }) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.08] bg-white/[0.015] text-center', compact ? 'px-4 py-8' : 'px-6 py-14', className)}>
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-gradient-to-br from-brand-500/20 to-accent-500/10 text-brand-300 [&>svg]:h-6 [&>svg]:w-6">{icon}</div>
      <h3 className="font-display text-sm font-semibold text-mist-100">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-xs leading-relaxed text-mist-400">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
