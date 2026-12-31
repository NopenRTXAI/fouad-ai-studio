'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AudioLines, Box, Film, Image as ImageIcon, Library, Scissors, Sparkles, Upload } from 'lucide-react';
import { Badge, Button, ConfirmDialog, EmptyState, Input, Skeleton, useToast } from '@/components/ui';
import { UploadDropzone } from '@/components/ui/Upload';
import { AssetGrid } from '@/components/AssetTile';
import { PageHeader } from '@/components/Shell';
import { api, errorMessage, formatBytes } from '@/lib/api';
import { useAsync, useDebounced, storeDraft } from '@/lib/hooks';
import { useI18n, useStrings } from '@/lib/i18n';
import { VIDEO_DRAFT_KEY } from '@/lib/options';
import type { Asset, AssetKind, VideoDraft } from '@/lib/types';
import { ASSETS } from './strings';

const KINDS: AssetKind[] = ['image', 'video', 'audio', '3d', 'other'];
const KIND_ICON: Record<AssetKind, typeof Film> = { image: ImageIcon, video: Film, audio: AudioLines, '3d': Box, other: Library };

export default function AssetsPage() {
  const { lang, t } = useI18n();
  const { s, f } = useStrings(ASSETS);
  const toast = useToast();
  const router = useRouter();
  const [kind, setKind] = useState<'all' | AssetKind>('all');
  const [q, setQ] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [del, setDel] = useState<Asset | null>(null);
  const dq = useDebounced(q, 250);
  const list = useAsync(() => api.get<{ assets: Asset[] }>(`/api/assets?kind=${kind}&limit=200&q=${encodeURIComponent(dq)}`), [kind, dq]);
  const counts = useAsync(async () => {
    const r = await api.get<{ assets: Asset[] }>('/api/assets?limit=400');
    const c: Record<string, number> = {};
    let size = 0;
    for (const a of r.assets) {
      c[a.kind] = (c[a.kind] ?? 0) + 1;
      size += a.size;
    }
    return { counts: c, total: r.assets.length, size };
  }, [list.data]);
  const assets = list.data?.assets ?? [];
  const toStudio = (a: Asset, mode: 'image_to_video' | 'video_to_video') => {
    storeDraft(VIDEO_DRAFT_KEY, { prompt: a.prompt ?? '', mode, inputAssetId: a.id } satisfies VideoDraft);
    router.push('/video');
  };
  const run = async (fn: () => Promise<void>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      void list.reload(true);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={s.eyebrow} title={s.title} subtitle={s.subtitle} actions={<><Link href="/assistant"><Button variant="outline" icon={<Sparkles />}>{s.aiGenerate}</Button></Link><Button variant="primary" icon={<Upload />} onClick={() => setShowUpload((v) => !v)}>{showUpload ? s.hideUpload : s.upload}</Button></>} />
      {showUpload && (
        <UploadDropzone
          multiple
          title={s.upload}
          hint={s.uploadHint}
          onUploaded={(a) => {
            toast.success(f('uploaded', { n: 1 }), a.name);
            void list.reload(true);
          }}
        />
      )}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1 rounded-xl border border-white/[0.07] bg-ink-900/70 p-1">
          {(['all', ...KINDS] as const).map((k) => {
            const Icon = k === 'all' ? null : KIND_ICON[k];
            return (
            <button key={k} type="button" onClick={() => setKind(k)} className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${kind === k ? 'bg-white/10 text-white' : 'text-mist-400 hover:text-white'}`}>
              {Icon && <Icon className="h-3.5 w-3.5" />}
              {k === 'all' ? s.all : s.kinds[k]}
              <span className="text-[10px] text-mist-500">{k === 'all' ? counts.data?.total ?? 0 : counts.data?.counts[k] ?? 0}</span>
            </button>
            );
          })}
        </div>
        <Input left={<span className="text-xs">⌕</span>} value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.search} wrapperClass="lg:w-80" />
      </div>
      <p className="text-[11px] text-mist-500">{f('total', { n: assets.length, size: formatBytes(counts.data?.size ?? 0) })}</p>
      {list.loading ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="aspect-[4/3]" />)}
        </div>
      ) : assets.length ? (
        <AssetGrid
          assets={assets}
          onDelete={(a) => setDel(a)}
          onRename={async (a, name) => {
            await api.patch(`/api/assets/${a.id}`, { name });
            toast.success(s.renamed, name);
          }}
          extraActions={(a) => (
            <>
              <button type="button" onClick={() => toStudio(a, a.kind === 'video' ? 'video_to_video' : 'image_to_video')} className="flex w-full items-center gap-2 px-3 py-2 text-xs text-mist-200 hover:bg-white/5"><Film className="h-3.5 w-3.5" />{s.useVideo}</button>
              <Link href="/editor" className="flex w-full items-center gap-2 px-3 py-2 text-xs text-mist-200 hover:bg-white/5"><Scissors className="h-3.5 w-3.5" />{s.useEditor}</Link>
            </>
          )}
        />
      ) : (
        <EmptyState icon={<Library />} title={s.empty} description={s.emptyDesc} action={<Button variant="primary" icon={<Upload />} onClick={() => setShowUpload(true)}>{s.upload}</Button>} />
      )}
      <div className="flex flex-wrap gap-2 text-[11px] text-mist-500">
        {Object.entries(s.sources).map(([k, label]) => (
          <Badge key={k} tone="neutral" className="gap-1.5">{label}<span className="text-mist-100">{(assets as Asset[]).filter((a) => a.source === k).length}</span></Badge>
        ))}
      </div>
      <ConfirmDialog open={Boolean(del)} onClose={() => setDel(null)} title={t('delete')} message={s.deleteMsg} confirmLabel={t('delete')} cancelLabel={t('cancel')} onConfirm={() => void run(async () => { if (del) await api.del(`/api/assets/${del.id}`); }, s.deleted)} />
    </div>
  );
}
