/**
 * Page-local controls the shared kit does not provide: toolbar icon buttons,
 * dropdown menus, compact vector / colour fields and icon tabs.
 */
'use client';

import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactElement, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { Vec3 } from './types';

// ─── toolbar button ──────────────────────────────────────────────────────────

interface ToolButtonProps {
  icon: ReactNode;
  label: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  active?: boolean;
  disabled?: boolean;
  danger?: boolean;
  kbd?: string;
  size?: 'md' | 'sm';
  className?: string;
  children?: ReactNode;
}

/** Square icon button with tooltip (`title`), active state and optional shortcut hint. */
export function ToolButton({ icon, label, onClick, active, disabled, danger, kbd, size = 'md', className, children }: ToolButtonProps) {
  return (
    <button
      type="button"
      title={kbd ? `${label} (${kbd})` : label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/70 disabled:pointer-events-none disabled:opacity-40',
        size === 'md' ? 'h-9 min-w-9 px-2 text-xs' : 'h-8 min-w-8 px-1.5 text-[11px]',
        active ? 'border-brand-400/50 bg-brand-500/20 text-white shadow-[0_0_14px_rgba(139,92,246,0.25)]' : 'border-white/[0.06] bg-white/[0.02] text-mist-200 hover:border-white/20 hover:bg-white/[0.06] hover:text-white',
        danger && 'text-danger-400 hover:bg-danger-500/10',
        className,
      )}
    >
      <span className="[&>svg]:h-4 [&>svg]:w-4">{icon}</span>
      {children}
    </button>
  );
}

// ─── dropdown ────────────────────────────────────────────────────────────────

interface DropdownProps {
  trigger: ReactNode;
  children: ReactNode;
  className?: string;
  menuClass?: string;
  disabled?: boolean;
}

/** Click-triggered popover; closes on item click, outside press or Escape. */
export function Dropdown({ trigger, children, className, menuClass, disabled }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  type TriggerProps = { onClick?: (e: ReactMouseEvent<HTMLElement>) => void; 'aria-haspopup'?: string; 'aria-expanded'?: boolean };
  const triggerEl = isValidElement(trigger) ? (
    cloneElement(trigger as ReactElement<TriggerProps>, {
      onClick: (e: ReactMouseEvent<HTMLElement>) => {
        (trigger.props as TriggerProps).onClick?.(e);
        if (!disabled) setOpen((o) => !o);
      },
      'aria-haspopup': 'menu',
      'aria-expanded': open,
    })
  ) : (
    trigger
  );
  return (
    <div ref={root} className={cn('relative inline-flex', className)}>
      {triggerEl}
      {open && (
        <div role="menu" onClick={() => setOpen(false)} className={cn('glass-strong absolute end-0 z-50 mt-1.5 min-w-44 animate-scale-in overflow-hidden rounded-2xl p-1 shadow-2xl', menuClass)}>
          {children}
        </div>
      )}
    </div>
  );
}

export interface MenuItem {
  icon?: ReactNode;
  label?: ReactNode;
  hint?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  /** Render arbitrary content instead of the standard button (e.g. an embedded upload control). */
  node?: ReactNode;
}

export function MenuList({ items }: { items: MenuItem[] }) {
  return (
    <ul className="space-y-0.5">
      {items.map((it, i) => (
        <li key={i}>
          {it.node ? it.node : <button
            type="button"
            role="menuitem"
            disabled={!it.onClick}
            onClick={() => it.onClick?.()}
            className={cn(
              'flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-start text-xs font-medium text-mist-100 transition hover:bg-white/[0.06] disabled:cursor-default disabled:opacity-40 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0',
              it.danger && 'text-danger-400 hover:bg-danger-500/10',
            )}
          >
            {it.icon}
            <span className="min-w-0 flex-1">
              <span className="block truncate">{it.label}</span>
              {it.hint && <span className="block truncate text-[10px] text-mist-500">{it.hint}</span>}
            </span>
          </button>}
        </li>
      ))}
    </ul>
  );
}

// ─── tabs ────────────────────────────────────────────────────────────────────

export interface IconTab<T extends string> {
  id: T;
  label: string;
  icon: ReactNode;
}

/** Icon-only tab strip (labels as tooltips) — fits five tabs in a 320px panel. */
export function IconTabs<T extends string>({ tabs, value, onChange, className }: { tabs: IconTab<T>[]; value: T; onChange: (id: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cn('inline-flex items-center gap-1 rounded-2xl border border-white/[0.07] bg-ink-900/70 p-1', className)}>
      {tabs.map((tab) => {
        const active = value === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={tab.label}
            aria-label={tab.label}
            onClick={() => onChange(tab.id)}
            className={cn(
              'flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl transition-all duration-200 [&>svg]:h-4 [&>svg]:w-4',
              active ? 'bg-white/[0.08] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]' : 'text-mist-400 hover:bg-white/[0.04] hover:text-mist-100',
            )}
          >
            {tab.icon}
          </button>
        );
      })}
    </div>
  );
}

// ─── number + vector fields ──────────────────────────────────────────────────

interface NumberInputProps {
  value: number;
  onCommit: (n: number) => void;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  className?: string;
  suffix?: string;
  ariaLabel?: string;
}

/** Text input that commits on blur / Enter (so partial input like "-" is not coerced to 0). */
export function NumberInput({ value, onCommit, min, max, step, decimals = 2, className, suffix, ariaLabel }: NumberInputProps) {
  const [text, setText] = useState(value.toFixed(decimals));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(value.toFixed(decimals));
  }, [value, decimals, focused]);
  const commit = () => {
    const n = Number(text);
    if (text.trim() !== '' && Number.isFinite(n)) onCommit(Math.min(max, Math.max(min, n)));
    else setText(value.toFixed(decimals));
  };
  return (
    <div className={cn('relative', className)}>
      <input
        type="number"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={text}
        min={min}
        max={max}
        step={step}
        onFocus={() => setFocused(true)}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
          if (e.key === 'Escape') {
            setText(value.toFixed(decimals));
            (e.target as HTMLInputElement).blur();
          }
        }}
        className="field h-8 rounded-lg pe-6 text-xs tabular-nums"
      />
      {suffix && <span className="pointer-events-none absolute inset-y-0 end-2 flex items-center text-[10px] text-mist-500">{suffix}</span>}
    </div>
  );
}

interface Vec3ControlProps {
  label: string;
  value: Vec3;
  onChange: (v: Vec3) => void;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  /** Display multiplier (e.g. 180/π to edit radians in degrees). */
  displayScale?: number;
  unit?: string;
  disabled?: boolean;
  resetLabel?: string;
  onReset?: () => void;
}

const AXES: { key: 'x' | 'y' | 'z'; color: string; index: 0 | 1 | 2 }[] = [
  { key: 'x', color: '#f87171', index: 0 },
  { key: 'y', color: '#4ade80', index: 1 },
  { key: 'z', color: '#60a5fa', index: 2 },
];

const RANGE =
  'h-1.5 w-full cursor-pointer appearance-none rounded-full bg-ink-600 accent-brand-500 disabled:opacity-50 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-brand-500 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-brand-500';

/** Three axis rows: coloured axis letter, exact number input and a range slider. */
export function Vec3Control({ label, value, onChange, min, max, step, decimals, displayScale = 1, unit, disabled, resetLabel, onReset }: Vec3ControlProps) {
  const dec = decimals ?? (displayScale !== 1 ? 0 : 2);
  const dMin = min * displayScale;
  const dMax = max * displayScale;
  const dStep = step * displayScale;
  const id = useId();
  return (
    <div className={cn('rounded-2xl border border-white/[0.05] bg-white/[0.015] p-3', disabled && 'opacity-50')}>
      <div className="mb-2 flex items-center justify-between">
        <span id={id} className="text-xs font-medium text-mist-200">
          {label}
        </span>
        {resetLabel && onReset && (
          <button type="button" onClick={onReset} className="cursor-pointer text-[10px] text-mist-500 transition hover:text-white">
            {resetLabel}
          </button>
        )}
      </div>
      <div className="space-y-1.5" role="group" aria-labelledby={id}>
        {AXES.map((ax) => {
          const shown = value[ax.index] * displayScale;
          const commit = (n: number) => {
            const v: Vec3 = [...value];
            v[ax.index] = n / displayScale;
            onChange(v);
          };
          return (
            <div key={ax.key} className="flex items-center gap-2">
              <span className="w-3 font-mono text-[11px] font-bold uppercase" style={{ color: ax.color }}>
                {ax.key}
              </span>
              <NumberInput value={Number(shown.toFixed(dec))} onCommit={commit} min={dMin} max={dMax} step={dStep} decimals={dec} suffix={unit} className="w-[5.5rem] shrink-0" ariaLabel={`${label} ${ax.key}`} />
              <input type="range" aria-label={`${label} ${ax.key}`} min={dMin} max={dMax} step={dStep} value={Number.isFinite(shown) ? shown : 0} disabled={disabled} onChange={(e) => commit(Number(e.target.value))} className={RANGE} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── colour field ────────────────────────────────────────────────────────────

const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);

/** Native colour picker swatch + hex text field. Commits only valid #rrggbb values. */
export function ColorField({ label, value, onChange, disabled, className }: { label?: string; value: string; onChange: (hex: string) => void; disabled?: boolean; className?: string }) {
  const hex = isHex(value) ? value : '#ffffff';
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <div className={cn('w-full', disabled && 'opacity-50', className)}>
      {label && <span className="mb-1.5 block text-xs font-medium text-mist-200">{label}</span>}
      <div className="flex items-center gap-2">
        <label className="relative h-8 w-10 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-white/10 shadow-inner" style={{ background: hex }}>
          <input type="color" value={hex} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.value.toLowerCase())} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
        <input
          type="text"
          value={text}
          disabled={disabled}
          spellCheck={false}
          aria-label={label ? `${label} hex` : 'hex colour'}
          onChange={(e) => {
            setText(e.target.value);
            const v = e.target.value.trim().toLowerCase();
            if (isHex(v)) onChange(v);
          }}
          onBlur={() => setText(value)}
          className={cn('field h-8 font-mono text-xs uppercase', !isHex(text) && 'border-danger-500/60')}
        />
      </div>
    </div>
  );
}

// ─── misc ────────────────────────────────────────────────────────────────────

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <span className="text-[10px] font-semibold tracking-[0.18em] text-mist-500 uppercase">{children}</span>
      {right}
    </div>
  );
}

/** Compact row: label + control (toggle) used in inspector lists. */
export function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('py-1', className)}>{children}</div>;
}
