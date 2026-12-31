'use client';

import type { ReactNode } from 'react';
import { Textarea } from '@/components/ui';
import { useStrings } from '@/lib/i18n';
import { cn } from '@/lib/cn';
import { S } from './strings';

interface Props {
  /** `id` of the textarea (used by the label and for programmatic focus). */
  id?: string;
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder?: string;
  hint?: string;
  max: number;
  rows?: number;
  /** Rendered on the end side of the label row (actions, status). */
  header?: ReactNode;
  /** Notice shown under the field (errors / warnings). */
  notice?: ReactNode;
}

/** Label row + character counter + textarea. The counter turns red past `max`. */
export function PromptField({ id, value, onChange, label, placeholder, hint, max, rows, header, notice }: Props) {
  const { f } = useStrings(S);
  const over = value.length > max;
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <label htmlFor={id} className="text-xs font-medium tracking-wide text-mist-300">
          {label}
        </label>
        <div className="flex items-center gap-2">
          <span className={cn('text-[11px] tabular-nums', over ? 'text-danger-400' : 'text-mist-500')}>
            {f('charCount', { n: value.length, max })}
          </span>
          {header}
        </div>
      </div>
      <Textarea id={id} rows={rows} value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} dir="auto" />
      {hint && <p className="mt-1 text-xs leading-relaxed text-mist-500">{hint}</p>}
      {notice}
    </div>
  );
}
