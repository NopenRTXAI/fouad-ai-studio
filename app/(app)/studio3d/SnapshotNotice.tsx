/**
 * Floating confirmation after a PNG snapshot: "Use in Video Studio" (stores the
 * VIDEO_DRAFT_KEY hand-off payload) + download. Local because the shared toast
 * API has no action buttons.
 */
'use client';

import { useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Clapperboard, Download, X } from 'lucide-react';
import { storeDraft } from '@/lib/hooks';
import { VIDEO_DRAFT_KEY } from '@/lib/options';
import type { VideoDraft } from '@/lib/types';
import { Button } from '@/components/ui';
import { useI18n, useStrings } from '@/lib/i18n';
import { S } from './strings';

export interface SnapshotResult {
  assetId: string;
  assetName: string;
  blob: Blob;
  draft: VideoDraft;
}

const DISMISS_MS = 20000;

export function SnapshotNotice({ result, onDownload, onClose }: { result: SnapshotResult; onDownload: () => void; onClose: () => void }) {
  const { s } = useStrings(S);
  const { t } = useI18n();
  const router = useRouter();
  const preview = useMemo(() => URL.createObjectURL(result.blob), [result.blob]);
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);
  useEffect(() => {
    const timer = setTimeout(onClose, DISMISS_MS);
    return () => clearTimeout(timer);
  }, [result, onClose]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-16 z-[90] flex justify-center px-4">
      <div role="status" aria-live="polite" className="glass-strong pointer-events-auto flex max-w-xl animate-fade-up items-center gap-3 rounded-2xl p-3 shadow-2xl">
        <img src={preview} alt="" className="h-14 w-20 shrink-0 rounded-lg border border-white/10 object-cover" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-mist-100">{s.snapshotSaved}</p>
          <p className="mt-0.5 truncate text-xs text-mist-400" title={result.assetName}>
            {s.snapshotSavedDesc}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="primary"
            icon={<Clapperboard />}
            onClick={() => {
              storeDraft(VIDEO_DRAFT_KEY, result.draft);
              router.push('/video');
            }}
          >
            {s.useInVideo}
          </Button>
          <Button size="sm" variant="outline" icon={<Download />} onClick={onDownload}>
            {s.downloadPng}
          </Button>
          <button type="button" onClick={onClose} aria-label={t('close')} className="cursor-pointer rounded-lg p-1.5 text-mist-400 transition hover:bg-white/5 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
