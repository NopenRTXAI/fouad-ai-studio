'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, Clapperboard, Copy, Download, Layers, RotateCcw, Trash2 } from 'lucide-react';
import { Badge, Button, Modal } from '@/components/ui';
import { assetUrl, formatBytes, formatDate } from '@/lib/api';
import { useI18n, useStrings } from '@/lib/i18n';
import type { Asset } from '@/lib/types';
import { S } from './strings';
import { IMAGE_MODE_IDS, MODE_LABEL, type ImageMode } from './modes';

interface Props {
  asset: Asset | null;
  /** The list the image was opened from — enables previous / next navigation. */
  siblings: Asset[];
  onClose: () => void;
  onNavigate: (a: Asset) => void;
  onReuse: (a: Asset) => void;
  onVideo: (a: Asset) => void;
  onVariation: (a: Asset) => void;
  /** Must not throw — failures are reported by the caller (toast). */
  onDelete: (a: Asset) => Promise<void>;
}

function capabilityOf(asset: Asset): ImageMode | null {
  const cap = asset.meta.capability;
  return typeof cap === 'string' && (IMAGE_MODE_IDS as string[]).includes(cap) ? (cap as ImageMode) : null;
}

/** Full-size image modal with prompt, metadata and the cross-studio actions. Delete confirms inline. */
export function Lightbox({ asset, siblings, onClose, onNavigate, onReuse, onVideo, onVariation, onDelete }: Props) {
  const { lang, dir, s, f } = useStrings(S);
  const { t } = useI18n();
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copied, setCopied] = useState(false);

  const index = asset ? siblings.findIndex((a) => a.id === asset.id) : -1;
  const many = siblings.length > 1 && index >= 0;

  // Reset the inline states whenever another image is shown.
  useEffect(() => {
    setConfirm(false);
    setCopied(false);
  }, [asset]);

  const step = useCallback(
    (delta: number) => {
      if (!many) return;
      onNavigate(siblings[(index + delta + siblings.length) % siblings.length]);
    },
    [many, index, siblings, onNavigate],
  );

  // Arrow keys: in RTL "next" points to the start side, so the keys are mirrored.
  useEffect(() => {
    if (!asset) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const forward = e.key === 'ArrowRight';
      step(dir === 'rtl' ? (forward ? -1 : 1) : forward ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [asset, dir, step]);

  const copy = async () => {
    if (!asset?.prompt) return;
    try {
      await navigator.clipboard.writeText(asset.prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  const confirmDelete = async () => {
    if (!asset) return;
    setDeleting(true);
    try {
      await onDelete(asset);
    } finally {
      setDeleting(false);
    }
  };

  let footer: ReactNode = null;
  if (asset) {
    footer = confirm ? (
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 text-xs leading-relaxed text-mist-200 text-start">{s.deleteMsg}</p>
        <div className="flex shrink-0 gap-2">
          <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
            {t('cancel')}
          </Button>
          <Button variant="danger" size="sm" loading={deleting} onClick={() => void confirmDelete()}>
            {t('delete')}
          </Button>
        </div>
      </div>
    ) : (
      <>
        <Button variant="ghost" size="sm" icon={<Trash2 className="text-danger-400" />} onClick={() => setConfirm(true)} className="me-auto">
          {t('delete')}
        </Button>
        <Button variant="outline" size="sm" icon={<RotateCcw />} disabled={!asset.prompt} onClick={() => onReuse(asset)}>
          {s.reuse}
        </Button>
        <Button variant="outline" size="sm" icon={<Layers />} onClick={() => onVariation(asset)}>
          {s.variationAction}
        </Button>
        <Button variant="secondary" size="sm" icon={<Clapperboard />} onClick={() => onVideo(asset)}>
          {s.toVideo}
        </Button>
        <a
          href={assetUrl(asset.id, true)}
          download={asset.name}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/10 bg-ink-700 px-3 text-xs font-medium text-mist-100 transition-all duration-200 hover:border-white/20 hover:bg-ink-600"
        >
          <Download className="h-4 w-4" />
          {t('download')}
        </a>
      </>
    );
  }

  const cap = asset ? capabilityOf(asset) : null;
  const model = typeof asset?.meta.model === 'string' ? asset.meta.model : '';
  const prevIcon = dir === 'rtl' ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />;
  const nextIcon = dir === 'rtl' ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />;
  const navBtn = 'absolute top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition hover:bg-black/75';

  return (
    <Modal open={Boolean(asset)} onClose={onClose} title={confirm ? s.deleteTitle : asset?.name} description={asset ? formatDate(asset.createdAt, lang) : undefined} size="lg" footer={footer}>
      {asset && (
        <div>
          <div className="relative overflow-hidden rounded-2xl bg-black/60">
            <img key={asset.id} src={asset.url} alt={asset.name} className="mx-auto max-h-[70vh] w-auto max-w-full object-contain animate-fade-in" />
            {many && (
              <>
                <button type="button" onClick={() => step(-1)} aria-label={s.navPrev} className={`${navBtn} start-3`}>
                  {prevIcon}
                </button>
                <button type="button" onClick={() => step(1)} aria-label={s.navNext} className={`${navBtn} end-3`}>
                  {nextIcon}
                </button>
                <span className="absolute bottom-3 start-3 rounded-md bg-black/60 px-2 py-0.5 text-[11px] tabular-nums text-white">{f('position', { i: index + 1, n: siblings.length })}</span>
              </>
            )}
          </div>

          <div className="mt-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 flex-1 text-sm leading-relaxed text-mist-200 whitespace-pre-wrap break-words text-start" dir="auto">
                {asset.prompt || <span className="italic text-mist-500">{s.noPrompt}</span>}
              </p>
              {asset.prompt && (
                <Button size="iconSm" variant="ghost" onClick={() => void copy()} aria-label={copied ? t('copied') : t('copy')} title={t('copy')} icon={copied ? <Check className="text-success-400" /> : <Copy />} />
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {cap && <Badge tone="brand">{s[MODE_LABEL[cap]]}</Badge>}
              {asset.width && asset.height ? <Badge tone="neutral">{`${asset.width} × ${asset.height}`}</Badge> : null}
              <Badge tone="neutral">{formatBytes(asset.size)}</Badge>
              {model && <Badge tone="accent">{model}</Badge>}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
