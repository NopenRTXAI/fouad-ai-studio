'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface CardProps {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  bodyClass?: string;
  padding?: boolean;
}

export function Card({ title, description, actions, children, className, bodyClass, padding = true }: CardProps) {
  return (
    <section className={cn('glass rounded-2xl shadow-[0_18px_60px_-30px_rgba(0,0,0,0.9)]', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
          <div className="min-w-0">
            {title && <h3 className="font-display text-sm font-semibold text-mist-100">{title}</h3>}
            {description && <p className="mt-0.5 text-xs text-mist-400">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn('min-w-0', padding && 'p-5', bodyClass)}>{children}</div>
    </section>
  );
}
