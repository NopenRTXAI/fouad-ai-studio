'use client';
/** Asset library: tabs video / image / audio, uploads, drag-and-drop cards, add-at-playhead and audio extraction. */
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { AudioLines, Film, Image as ImageIcon, Music, Plus, RefreshCw, Upload } from 'lucide-react';
import { Badge, Button, Skeleton, Tabs, useToast } from '@/components/ui';
import { UploadDropzone } from '@/components/ui/Upload';
import { useI18n, useStrings } from '@/lib/i18n';
import { api, formatBytes, formatDuration } from '@/lib/api';
import type { Asset } from '@/lib/types';
import { cn } from '@/lib/cn';
import { S } from './strings';

export type MediaKind = 'video' | 'image' | 'audio';
export const DRAG_MIME = 'text/asset-id';

const ACCEPT: Record<MediaKind, string> = { video: 'video/*', image: 'image/*', audio: 'audio/*' };

interface Props {
  assets: Asset[];
  loading: boolean;
  error: string | null;
  projectId: string | null;
  busy: boolean;
  reload: (kind: MediaKind) => Promise<void>;
  onUploaded: (a: Asset) => void;
  onAdded: (a: Asset) => void;
  onExtracted: (a: Asset) => void;
  onDragChange: (a: Asset | null) => void;
  className?: string;
}

/** Sticky "has been near the viewport" flag so video previews mount lazily. */
function useInView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setInView(true);
      },
      { rootMargin: '240px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return { ref, inView };
}

function AssetCard({ asset, busy, onAdd, onExtract, onDragStart, onDragEnd }: { asset: Asset; busy: boolean; onAdd: () => void; onExtract: (a: Asset) => void; onDragStart: (a: Asset) => void; onDragEnd: () => void }) {
  const { s } = useStrings(S);
  const { ref, inView } = useInView<HTMLDivElement>();
  const [extracting, setExtracting] = useState(false);
  const toast = useToast();
  const kindLabel = asset.kind === 'video' ? s.video : asset.kind === 'image' ? s.image : asset.kind === 'audio' ? s.audio : asset.kind;

  const extract = async () => {
    if (extracting) return;
    setExtracting(true);
    try {
      const res = await api.post<{ asset: Asset }>('/api/editor/extract-audio', { assetId: asset.id });
      toast.success(s.extracted, res.asset.name);
      onExtract(res.asset);
    } catch (e) {
      // 503 NO_FFMPEG and other server errors carry their message on the ApiClientError
      toast.error(s.extractFailed, e instanceof Error ? e : undefined);
    } finally {
      setExtracting(false);
    }
  };

  let thumb: ReactNode;
  if (asset.kind === 'image') thumb = <img src={asset.url} alt="" loading="lazy" className="no-drag h-full w-full object-cover" />;
  else if (asset.kind === 'video')
    thumb = inView ? (
      <video src={asset.url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
    ) : (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-500/25 to-fuchsia-500/10 text-brand-300 [&>svg]:h-6 [&>svg]:w-6">
        <Film />
      </div>
    );
  else
    thumb = (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-accent-500/30 to-brand-500/15 text-accent-300 [&>svg]:h-6 [&>svg]:w-6">
        <AudioLines />
      </div>
    );

  const dragStart = (e: DragEvent<HTMLDivElement>) => {
    e.dataTransfer.setData(DRAG_MIME, asset.id);
    e.dataTransfer.effectAllowed = 'copy';
    onDragStart(asset);
  };

  return (
    <div
      ref={ref}
      draggable={!busy}
      onDragStart={dragStart}
      onDragEnd={onDragEnd}
      onDoubleClick={() => !busy && onAdd()}
      title={`${asset.name} — ${s.dragHint}`}
      className={cn('group relative select-none overflow-hidden rounded-xl border bg-ink-900/70 transition-all duration-200', busy ? 'opacity-60' : 'cursor-grab border-white/[0.06] hover:-translate-y-0.5 hover:border-brand-400/50 hover:shadow-lg hover:shadow-black/40 active:cursor-grabbing')}
    >
      <div className="relative aspect-video overflow-hidden bg-ink-800">
        {thumb}
        <Badge tone="neutral" className="absolute start-1.5 top-1.5 border-black/30 bg-black/55 text-white backdrop-blur-sm">
          {kindLabel}
        </Badge>
        <span className="absolute end-1.5 bottom-1.5 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-white tabular-nums backdrop-blur-sm" dir="ltr">
          {asset.duration ? formatDuration(asset.duration) : asset.width && asset.height ? `${asset.width}×${asset.height}` : formatBytes(asset.size)}
        </span>
        <div className="absolute inset-0 flex items-center justify-center gap-1.5 bg-black/55 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
          <button type="button" onClick={onAdd} disabled={busy} title={s.addAtPlayhead} aria-label={s.addAtPlayhead} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition hover:bg-brand-500 disabled:pointer-events-none [&>svg]:h-4 [&>svg]:w-4">
            <Plus />
          </button>
          {asset.kind === 'video' && (
            <button type="button" onClick={() => void extract()} disabled={busy || extracting} title={extracting ? s.extracting : s.extractAudio} aria-label={s.extractAudio} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition hover:bg-accent-500 disabled:pointer-events-none [&>svg]:h-4 [&>svg]:w-4">
              {extracting ? <RefreshCw className="animate-spin" /> : <Music />}
            </button>
          )}
        </div>
      </div>
      <div className="px-2 py-1.5">
        <p className="truncate text-[11px] font-medium text-mist-100">{asset.name}</p>
        <p className="truncate text-[10px] text-mist-500">{formatBytes(asset.size)}</p>
      </div>
    </div>
  );
}

export function LibraryPanel({ assets, loading, error, projectId, busy, reload, onUploaded, onAdded, onExtracted, onDragChange, className }: Props) {
  const { s, f } = useStrings(S);
  const { t } = useI18n();
  const [kind, setKind] = useState<MediaKind>('video');
  const [refreshing, setRefreshing] = useState(false);
  const list = useMemo(() => assets.filter((a) => a.kind === kind), [assets, kind]);

  const changeTab = (id: MediaKind) => {
    setKind(id);
    void reload(id);
  };
  const refresh = async () => {
    setRefreshing(true);
    try {
      await reload(kind);
    } finally {
      setRefreshing(false);
    }
  };
  const uploaded = (a: Asset) => {
    onUploaded(a);
    if (a.kind === 'video' || a.kind === 'image' || a.kind === 'audio') {
      setKind(a.kind);
      void reload(a.kind);
    }
  };
  const extracted = (a: Asset) => {
    onExtracted(a);
    setKind('audio');
    void reload('audio');
  };

  const emptyKind = kind === 'video' ? s.videos : kind === 'image' ? s.images : s.audioTab;

  return (
    <aside className={cn('glass flex min-h-0 flex-col overflow-hidden rounded-2xl', className)}>
      <header className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Upload className="h-4 w-4 shrink-0 text-accent-300" />
          <h2 className="font-display truncate text-xs font-semibold tracking-wide text-mist-100 uppercase">{s.libraryTitle}</h2>
        </div>
        <Button size="iconSm" variant="ghost" icon={<RefreshCw />} loading={refreshing} title={t('refresh')} onClick={() => void refresh()} />
      </header>
      <div className="px-3 pt-3">
        <Tabs
          size="sm"
          className="w-full [&>button]:flex-1"
          value={kind}
          onChange={changeTab}
          items={[
            { id: 'video', label: s.videos, icon: <Film /> },
            { id: 'image', label: s.images, icon: <ImageIcon /> },
            { id: 'audio', label: s.audioTab, icon: <AudioLines /> },
          ]}
        />
      </div>
      <div className="px-3 pt-3">
        <UploadDropzone compact multiple accept={ACCEPT[kind]} projectId={projectId} onUploaded={uploaded} title={s.uploadTitle} hint={s.uploadHint} className="rounded-xl border-white/[0.08] py-3 text-xs [&>svg]:h-5 [&>svg]:w-5 [&>div>p]:text-xs [&>div>p]:text-mist-200" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 pt-3 scrollbar-none">
        {error && list.length === 0 ? (
          <div className="rounded-xl border border-danger-500/30 bg-danger-500/10 p-3 text-center">
            <p className="text-xs text-danger-200">{error}</p>
            <Button size="xs" variant="outline" className="mt-2" onClick={() => void refresh()}>
              {t('retry')}
            </Button>
          </div>
        ) : list.length === 0 && loading ? (
          <div className="grid grid-cols-2 gap-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="aspect-[4/3] rounded-xl" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.08] bg-white/[0.015] px-3 py-8 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-gradient-to-br from-brand-500/20 to-accent-500/10 text-brand-300 [&>svg]:h-5 [&>svg]:w-5">
              {kind === 'video' ? <Film /> : kind === 'image' ? <ImageIcon /> : <AudioLines />}
            </div>
            <p className="text-xs font-medium text-mist-200">{f('noAssets', { kind: emptyKind })}</p>
            <p className="text-[11px] leading-relaxed text-mist-500">{s.noAssetsHint}</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {list.map((a) => (
              <AssetCard key={a.id} asset={a} busy={busy} onAdd={() => onAdded(a)} onExtract={extracted} onDragStart={onDragChange} onDragEnd={() => onDragChange(null)} />
            ))}
          </div>
        )}
      </div>
      <footer className="border-t border-white/[0.06] px-3 py-1.5 text-[10px] text-mist-500">{s.dragHint}</footer>
    </aside>
  );
}
