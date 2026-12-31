'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/cn';

export function PageHeader({ eyebrow, title, subtitle, actions }: { eyebrow?: string; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 animate-fade-up">
        {eyebrow && <p className="mb-1 text-[11px] font-semibold tracking-[0.22em] text-brand-300 uppercase">{eyebrow}</p>}
        <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm leading-relaxed text-mist-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 animate-fade-up">{actions}</div>}
    </div>
  );
}

/** Brand mark: an isometric prism rendered with gradients (the "3D" identity). */
export function Logo({ size = 36, wordmark = true, className }: { size?: number; wordmark?: boolean; className?: string }) {
  return (
    <Link href="/" className={cn('group flex items-center gap-3', className)} aria-label="FOUAD AI STUDIO">
      <svg width={size} height={size} viewBox="0 0 64 64" className="shrink-0 drop-shadow-[0_0_12px_rgba(139,92,246,0.55)] transition-transform duration-500 group-hover:rotate-[8deg]">
        <defs>
          <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8b5cf6" />
            <stop offset="0.55" stopColor="#c026d3" />
            <stop offset="1" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <path d="M32 6 56 19 32 32 8 19Z" fill="url(#logo-g)" opacity="0.95" />
        <path d="M8 19 32 32 32 58 8 45Z" fill="url(#logo-g)" opacity="0.5" />
        <path d="M56 19 32 32 32 58 56 45Z" fill="url(#logo-g)" opacity="0.8" />
        <circle cx="32" cy="32" r="3" fill="#fff" />
      </svg>
      {wordmark && (
        <span className="flex flex-col leading-none">
          <span className="font-display text-[15px] font-bold tracking-[0.14em] text-white">FOUAD</span>
          <span className="mt-1 text-[9px] font-semibold tracking-[0.32em] text-brand-300">AI STUDIO</span>
        </span>
      )}
    </Link>
  );
}

export function BackgroundFX() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_70%)]" />
      <div className="absolute -top-40 end-[-10%] h-[520px] w-[520px] animate-float rounded-full bg-violet-600/20 blur-[120px]" />
      <div className="absolute bottom-[-20%] start-[-10%] h-[420px] w-[420px] animate-float-delayed rounded-full bg-cyan-500/15 blur-[120px]" />
    </div>
  );
}
