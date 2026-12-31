'use client';

import { useState, type ReactNode } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { Button, type ButtonSize, type ButtonVariant } from './Button';
import { useToast } from './Toast';
import { uploadFiles } from '@/lib/upload';
import { errorMessage } from '@/lib/api';
import type { Asset, AssetKind } from '@/lib/types';
import { cn } from '@/lib/cn';

interface Props {
  onUploaded: (a: Asset) => void | Promise<void>;
  accept?: string;
  multiple?: boolean;
  kind?: AssetKind;
  projectId?: string | null;
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  disabled?: boolean;
  icon?: ReactNode;
}

/** Hidden file input + button that uploads through /api/assets with browser-side metadata probing. */
export function UploadButton({ onUploaded, accept, multiple, kind, projectId, label, variant = 'outline', size = 'md', className, disabled, icon }: Props) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <label className={cn('relative inline-flex', className, disabled && 'pointer-events-none opacity-50')}>
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        className="peer sr-only"
        disabled={busy || disabled}
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (!files.length) return;
          setBusy(true);
          try {
            const assets = await uploadFiles(files, { kind, projectId });
            for (const a of assets) await onUploaded(a);
          } catch (err) {
            toast.error('Upload failed', err);
          } finally {
            setBusy(false);
          }
        }}
      />
      <Button variant={variant} size={size} loading={busy} icon={busy ? undefined : icon ?? <Upload />} className="cursor-pointer">
        {label}
      </Button>
    </label>
  );
}

interface DropzoneProps {
  onUploaded: (a: Asset) => void | Promise<void>;
  accept?: string;
  multiple?: boolean;
  kind?: AssetKind;
  projectId?: string | null;
  title: string;
  hint?: string;
  className?: string;
  compact?: boolean;
}

/** Drag-and-drop area with a click-to-browse fallback. */
export function UploadDropzone({ onUploaded, accept, multiple, kind, projectId, title, hint, className, compact }: DropzoneProps) {
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const toast = useToast();
  const handle = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    try {
      const assets = await uploadFiles(files, { kind, projectId });
      for (const a of assets) await onUploaded(a);
    } catch (err) {
      toast.error('Upload failed', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void handle(Array.from(e.dataTransfer.files));
      }}
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed text-center transition-all duration-200',
        over ? 'border-brand-400 bg-brand-500/10' : 'border-white/[0.1] bg-white/[0.015] hover:border-white/25 hover:bg-white/[0.03]',
        compact ? 'gap-2 p-4' : 'gap-3 p-8',
        className,
      )}
    >
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        onChange={(e) => {
          void handle(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      {busy ? <Loader2 className="h-6 w-6 animate-spin text-brand-300" /> : <Upload className="h-6 w-6 text-mist-400" />}
      <div>
        <p className="text-sm font-medium text-mist-100">{title}</p>
        {hint && <p className="mt-0.5 text-xs text-mist-500">{hint}</p>}
      </div>
    </label>
  );
}
