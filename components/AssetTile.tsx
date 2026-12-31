'use client';

import { useRef, useState, type ReactNode } from 'react';
import { AudioLines, Box, Download, Film, Image as ImageIcon, MoreHorizontal, Pencil, Play, Sparkles, Trash2, ExternalLink } from 'lucide-react';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Input, Modal } from './ui';
import { assetUrl, formatBytes, timeAgo } from '@/lib/api';
import { cn } from '@/lib/cn';
import type { Asset, AssetKind } from '@/lib/types';
import { useI18n } from '@/lib/i18n';

const KIND_ICON: Record<AssetKind, ReactNode> = { image: <ImageIcon />, video: <Film />, audio: <AudioLines />, '3d': <Box />, other: <Box /> };

export function AssetPreview({ asset, className }: { asset: Asset; className?: string }) {
  if (asset.kind === 'image') return <img src={asset.url} alt={asset.name} className={cn('h-full w-full object-cover no-drag', className)} loading="lazy" />;
  if (asset.kind === 'video') {
    return (
      <video
        src={asset.url}
        muted
        loop
        playsInline
        preload="metadata"
        onMouseEnter={(e) => e.currentTarget.play().catch(() => undefined)}
        onMouseLeave={(e) => { e.currentTarget.pause(); }}
        className={cn('h-full w-full object-cover no-drag', className)}
      />
    );
  }
  if (asset.kind === 'audio') return <div className={cn('flex h-full w-full items-center justify-center bg-gradient-to-br from-accent-500/25 to-brand-500/20 text-accent-300 [&>svg]:h-10 [&>svg]:w-10', className)}>{KIND_ICON.audio}</div>;
  return <div className={cn('flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-500/25 to-fuchsia-500/15 text-brand-300 [&>svg]:h-10 [&>svg]:w-10', className)}>{KIND_ICON['3d']}</div>;
}

interface TileProps {
  asset: Asset;
  onSelect?: (a: Asset) => void;
  selected?: boolean;
  onDelete?: (a: Asset) => void;
  onRename?: (a: Asset, name: string) => Promise<void> | void;
  extraActions?: (a: Asset) => ReactNode;
  compact?: boolean;
  aspect?: string;
  showKind?: boolean;
}

export function AssetTile({ asset, onSelect, selected, onDelete, onRename, extraActions, compact, aspect = 'aspect-[4/3]', showKind = true }: TileProps) {
  const { lang, t } = useI18n();
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(asset.name);
  const [playing, setPlaying] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const interactive = Boolean(onSelect);
  const hasMenu = Boolean(onDelete || onRename || extraActions);

  return (
    <div
      className={cn('group relative overflow-hidden rounded-2xl border bg-ink-900/60 transition-all duration-300', selected ? 'border-brand-400 shadow-[0_0_0_2px_rgba(139,92,246,0.35)]' : 'border-white/[0.06] hover:border-white/20', compact ? '' : 'hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/40')}
    >
      <div className={cn('relative w-full overflow-hidden', aspect)} onClick={() => interactive && onSelect?.(asset)}>
        <AssetPreview asset={asset} className="transition-transform duration-500 group-hover:scale-[1.03]" />
        {showKind && (
          <div className="absolute start-2 top-2 flex gap-1">
            <Badge tone="neutral" className="border-black/30 bg-black/50 text-white backdrop-blur-sm">
              {asset.kind === '3d' ? '3D' : asset.kind.toUpperCase()}
            </Badge>
            {asset.source === 'generated' && (
              <Badge tone="brand" className="border-black/30 bg-black/50 backdrop-blur-sm">
                <Sparkles /> AI
              </Badge>
            )}
          </div>
        )}
        {asset.kind === 'video' && !compact && (
          <button type="button" aria-label={t('play')} onClick={(e) => { e.stopPropagation(); setPlaying(true); }} className="absolute inset-0 flex cursor-pointer items-center justify-center bg-black/10 text-white opacity-0 transition group-hover:opacity-100">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 backdrop-blur-md [&>svg]:h-5 [&>svg]:w-5">
              <Play />
            </span>
          </button>
        )}
        {asset.kind === 'audio' && (
          <button
            type="button"
            aria-label={t('playAudio')}
            onClick={(e) => {
              e.stopPropagation();
              const el = audioRef.current;
              if (!el) return;
              if (el.paused) void el.play();
              else el.pause();
            }}
            className="absolute inset-0 flex cursor-pointer items-center justify-center"
          >
            <audio ref={audioRef} src={asset.url} preload="none" onPlay={() => setAudioPlaying(true)} onPause={() => setAudioPlaying(false)} onEnded={() => setAudioPlaying(false)} />
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md [&>svg]:h-4 [&>svg]:w-4">{audioPlaying ? <span className="text-xs">◼</span> : <Play />}</span>
          </button>
        )}
      </div>
      {!compact && (
        <div className={cn('flex items-center justify-between gap-2 px-3 py-2.5', interactive && 'cursor-pointer')} onClick={() => interactive && onSelect?.(asset)}>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-mist-100" title={asset.name}>
              {asset.name}
            </p>
            <p className="truncate text-[10px] text-mist-500">
              {formatBytes(asset.size)} · {timeAgo(asset.createdAt, lang)}
            </p>
          </div>
          {hasMenu && (
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <Button size="iconSm" variant="ghost" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => setMenu((m) => !m)} aria-label={t('actions')}>
                <MoreHorizontal />
              </Button>
              {menu && (
                <div className="absolute end-0 bottom-full z-20 mb-1 w-44 animate-scale-in overflow-hidden rounded-xl border border-white/[0.08] bg-ink-800 py-1 shadow-2xl" onMouseLeave={() => setMenu(false)}>
                  <a href={assetUrl(asset.id, true)} download={asset.name} onClick={() => setMenu(false)} className="flex items-center gap-2 px-3 py-2 text-xs text-mist-200 hover:bg-white/5">
                    <Download className="h-3.5 w-3.5" /> {t('download')}
                  </a>
                  {extraActions?.(asset)}
                  {onRename && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenu(false);
                        setName(asset.name);
                        setRenaming(true);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-xs text-mist-200 hover:bg-white/5"
                    >
                      <Pencil className="h-3.5 w-3.5" /> {t('rename')}
                    </button>
                  )}
                  {onDelete && (
                    <button type="button" onClick={() => (setMenu(false), onDelete(asset))} className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-xs text-danger-400 hover:bg-danger-500/10">
                      <Trash2 className="h-3.5 w-3.5" /> {t('delete')}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {playing && asset.kind === 'video' && (
        <Modal open onClose={() => setPlaying(false)} title={asset.name} size="lg">
          <video src={asset.url} controls autoPlay className="max-h-[70vh] w-full rounded-xl bg-black" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <a href={assetUrl(asset.id, true)} download={asset.name} className="inline-flex items-center gap-1.5 text-xs text-accent-300 hover:underline">
              <ExternalLink className="h-3.5 w-3.5" /> {t('download')}
            </a>
            <span className="text-xs text-mist-500">{formatBytes(asset.size)}</span>
          </div>
        </Modal>
      )}
      <Modal
        open={renaming}
        onClose={() => setRenaming(false)}
        title={t('renameAsset')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenaming(false)}>{t('cancel')}</Button>
            <Button variant="primary" onClick={async () => { if (name.trim()) await onRename?.(asset, name.trim()); setRenaming(false); }}>{t('save')}</Button>
          </>
        }
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus onKeyDown={async (e) => { if (e.key === 'Enter' && name.trim()) { await onRename?.(asset, name.trim()); setRenaming(false); } }} />
      </Modal>
    </div>
  );
}

export function AssetGrid({
  assets,
  onSelect,
  selectedId,
  onDelete,
  onRename,
  empty,
  compact,
  extraActions,
  cols = 4,
  aspect,
}: {
  assets: Asset[];
  onSelect?: (a: Asset) => void;
  selectedId?: string | null;
  onDelete?: (a: Asset) => void;
  onRename?: (a: Asset, name: string) => Promise<void> | void;
  empty?: ReactNode;
  compact?: boolean;
  extraActions?: (a: Asset) => ReactNode;
  cols?: number;
  aspect?: string;
}) {
  if (!assets.length) return empty ? <>{empty}</> : null;
  const grid = cols === 6 ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6' : cols === 3 ? 'grid-cols-2 md:grid-cols-3' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4';
  return (
    <div className={cn('grid gap-3', grid)}>
      {assets.map((a) => (
        <AssetTile key={a.id} asset={a} onSelect={onSelect} selected={selectedId === a.id} onDelete={onDelete} onRename={onRename} extraActions={extraActions} compact={compact} aspect={aspect} />
      ))}
    </div>
  );
}

export const KIND_LABELS: Record<AssetKind, string> = { image: 'Image', video: 'Video', audio: 'Audio', '3d': '3D model', other: 'File' };
