'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/api';

type Variant = 'success' | 'error' | 'info' | 'warning';
interface ToastItem {
  id: number;
  title: string;
  description?: string;
  variant: Variant;
}

interface ToastApi {
  push: (t: Omit<ToastItem, 'id'>) => number;
  dismiss: (id: number) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, descriptionOrError?: string | unknown) => void;
  info: (title: string, description?: string) => void;
  warning: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const ICONS: Record<Variant, ReactNode> = {
  success: <CheckCircle2 className="h-4 w-4 text-success-400" />,
  error: <XCircle className="h-4 w-4 text-danger-400" />,
  info: <Info className="h-4 w-4 text-accent-300" />,
  warning: <AlertTriangle className="h-4 w-4 text-warning-400" />,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  const push = useCallback(
    (t: Omit<ToastItem, 'id'>) => {
      const id = ++counter.current;
      setToasts((prev) => [...prev.slice(-3), { ...t, id }]);
      window.setTimeout(() => dismiss(id), t.variant === 'error' ? 7000 : 4200);
      return id;
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      push,
      dismiss,
      success: (title, description) => void push({ title, description, variant: 'success' }),
      error: (title, d) => void push({ title, description: typeof d === 'undefined' ? undefined : d instanceof Error ? errorMessage(d) : typeof d === 'string' ? d : undefined, variant: 'error' }),
      info: (title, description) => void push({ title, description, variant: 'info' }),
      warning: (title, description) => void push({ title, description, variant: 'warning' }),
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[200] flex flex-col items-center gap-2 px-4 sm:items-end sm:pe-6" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex w-full max-w-sm items-start gap-3 animate-fade-up rounded-xl border border-white/[0.08] bg-ink-800/95 px-4 py-3 shadow-2xl backdrop-blur-xl"
          >
            <span className="mt-0.5 shrink-0">{ICONS[t.variant]}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-mist-100">{t.title}</p>
              {t.description && <p className="mt-0.5 break-words text-xs leading-relaxed text-mist-400">{t.description}</p>}
            </div>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className={cn('cursor-pointer rounded p-0.5 text-mist-500 transition hover:text-white')}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
