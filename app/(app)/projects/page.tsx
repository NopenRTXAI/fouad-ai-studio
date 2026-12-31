'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Box, Clapperboard, CopyPlus, Download, ExternalLink, Film, FolderOpen, History, Image as ImageIcon, MoreHorizontal, Pencil, Plus, Scissors, Sparkles, Trash2 } from 'lucide-react';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, Select, Skeleton, useToast } from '@/components/ui';
import { AssetGrid } from '@/components/AssetTile';
import { JobCard } from '@/components/JobCard';
import { PageHeader } from '@/components/Shell';
import { api, assetUrl, errorMessage, formatBytes, timeAgo } from '@/lib/api';
import { useAsync, useDebounced } from '@/lib/hooks';
import { useI18n, useStrings } from '@/lib/i18n';
import type { Asset, ExportRecord, Job, Project, ProjectKind } from '@/lib/types';
import { PROJECTS } from './strings';

const KIND_ROUTE: Record<ProjectKind, string> = { video: '/video', image: '/image', '3d': '/studio3d', editor: '/editor', assistant: '/assistant', general: '/projects' };
const KINDS: ProjectKind[] = ['video', 'image', '3d', 'editor', 'assistant', 'general'];
const KIND_ICON: Record<ProjectKind, typeof Film> = { video: Clapperboard, image: ImageIcon, '3d': Box, editor: Scissors, assistant: Sparkles, general: FolderOpen };

interface HistoryData {
  project: Project;
  jobs: Job[];
  assets: Asset[];
  exports: ExportRecord[];
}

export default function ProjectsPage() {
  const { lang } = useI18n();
  const { s, f } = useStrings(PROJECTS);
  const toast = useToast();
  const router = useRouter();
  const list = useAsync(() => api.get<{ projects: Project[] }>('/api/projects'), []);
  const exportsList = useAsync(() => api.get<{ exports: ExportRecord[] }>('/api/exports'), []);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'all' | ProjectKind>('all');
  const [create, setCreate] = useState<{ open: boolean; name: string; kind: ProjectKind }>({ open: false, name: '', kind: 'video' });
  const [rename, setRename] = useState<{ open: boolean; project: Project | null; name: string }>({ open: false, project: null, name: '' });
  const [del, setDel] = useState<Project | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const dq = useDebounced(q, 200).toLowerCase();
  const hist = useAsync<HistoryData | null>(() => (historyId ? api.get<HistoryData>(`/api/projects/${historyId}`) : Promise.resolve(null)), [historyId]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('new') === '1') {
      setCreate({ open: true, name: '', kind: 'video' });
      window.history.replaceState(null, '', '/projects');
    }
  }, []);

  const projects = (list.data?.projects ?? []).filter((p) => (kind === 'all' || p.kind === kind) && (!dq || p.name.toLowerCase().includes(dq)));
  const run = async (fn: () => Promise<void>, okMsg: string) => {
    try {
      await fn();
      if (okMsg) toast.success(okMsg);
      void list.reload(true);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const openProject = (p: Project) => router.push(`${KIND_ROUTE[p.kind]}?project=${encodeURIComponent(p.id)}`);
  const history = hist.data;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={s.eyebrow} title={s.title} subtitle={s.subtitle} actions={<Button variant="primary" icon={<Plus />} onClick={() => setCreate({ open: true, name: '', kind: 'video' })}>{s.newProject}</Button>} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Input left={<span className="text-xs">⌕</span>} value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.search} wrapperClass="sm:w-80" />
        <div className="flex flex-wrap gap-1 rounded-xl border border-white/[0.07] bg-ink-900/70 p-1">
          {(['all', ...KINDS] as const).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition ${kind === k ? 'bg-white/10 text-white' : 'text-mist-400 hover:text-white'}`}>
              {k === 'all' ? s.all : s.kinds[k]}
            </button>
          ))}
        </div>
      </div>

      {list.loading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}
        </div>
      ) : projects.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => {
            const Icon = KIND_ICON[p.kind] ?? FolderOpen;
            return (
              <div key={p.id} className="glass group flex flex-col overflow-hidden rounded-2xl transition hover:border-white/20 hover:shadow-xl hover:shadow-black/40">
                <button type="button" onClick={() => openProject(p)} className="relative block h-32 w-full cursor-pointer overflow-hidden bg-gradient-to-br from-ink-800 to-ink-950 text-start">
                  {p.thumbnail ? <img src={p.thumbnail} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" /> : (
                    <span className="absolute inset-0 flex items-center justify-center text-mist-500 [&>svg]:h-10 [&>svg]:w-10">
                      <Icon />
                    </span>
                  )}
                  <span className="absolute start-2 top-2"><Badge tone="neutral" className="border-black/30 bg-black/50 text-white backdrop-blur-sm">{s.kinds[p.kind]}</Badge></span>
                </button>
                <div className="flex flex-1 flex-col p-3">
                  <p className="truncate text-sm font-medium text-mist-100" title={p.name}>{p.name}</p>
                  <p className="mt-0.5 text-[10px] text-mist-500">{timeAgo(p.updatedAt, lang)}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-1">
                    <Button size="sm" variant="primary" onClick={() => openProject(p)} icon={<ExternalLink />}>{s.open}</Button>
                    <Button size="sm" variant="ghost" icon={<History />} onClick={() => setHistoryId(p.id)}>{s.history}</Button>
                    <div className="relative ms-auto" onMouseLeave={() => setMenuFor(null)}>
                      <Button size="iconSm" variant="ghost" icon={<MoreHorizontal />} onClick={() => setMenuFor((m) => (m === p.id ? null : p.id))} aria-label={s.filter} />
                      {menuFor === p.id && (
                      <div className="absolute end-0 top-full z-20 mt-1 w-40 animate-scale-in overflow-hidden rounded-xl border border-white/[0.08] bg-ink-800 py-1 shadow-2xl">
                        <button type="button" onClick={() => { setRename({ open: true, project: p, name: p.name }); }} className="flex w-full items-center gap-2 px-3 py-2 text-xs text-mist-200 hover:bg-white/5"><Pencil className="h-3.5 w-3.5" />{s.rename}</button>
                        <button type="button" onClick={() => void run(async () => { await api.post(`/api/projects/${p.id}/duplicate`); }, s.duplicated)} className="flex w-full items-center gap-2 px-3 py-2 text-xs text-mist-200 hover:bg-white/5"><CopyPlus className="h-3.5 w-3.5" />{s.duplicate}</button>
                        <button type="button" onClick={() => { setMenuFor(null); setDel(p); }} className="flex w-full items-center gap-2 px-3 py-2 text-xs text-danger-400 hover:bg-danger-500/10"><Trash2 className="h-3.5 w-3.5" />{s.delete}</button>
                      </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState icon={<FolderOpen />} title={s.empty} description={s.emptyDesc} action={<Button variant="primary" icon={<Plus />} onClick={() => setCreate({ open: true, name: '', kind: 'video' })}>{s.newProject}</Button>} />
      )}

      <Card title={s.exportHistory}>
        {exportsList.loading ? <Skeleton className="h-16 w-full" /> : exportsList.data?.exports.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[10px] tracking-wider text-mist-400 uppercase"><tr><th className="py-2 text-start font-medium">{s.name}</th><th className="py-2 font-medium">{s.status}</th><th className="py-2 text-end font-medium">{s.size}</th><th className="py-2 text-start font-medium">{s.created}</th><th className="py-2" /></tr></thead>
              <tbody>
                {exportsList.data.exports.map((e) => (
                  <tr key={e.id} className="border-t border-white/[0.05]">
                    <td className="py-2 text-mist-100">{e.name}</td>
                    <td className="py-2"><Badge tone={e.status === 'completed' ? 'success' : 'warning'}>{e.status}</Badge></td>
                    <td className="py-2 text-end tabular-nums text-mist-300">{formatBytes(e.size)}</td>
                    <td className="py-2 text-mist-400">{timeAgo(e.createdAt, lang)}</td>
                    <td className="py-2 text-end">{e.assetId ? <a href={assetUrl(e.assetId, true)} className="inline-flex items-center gap-1 text-accent-300 hover:underline"><Download className="h-3.5 w-3.5" />{s.download}</a> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-mist-500">{s.exportEmpty}</p>
        )}
      </Card>

      <Modal open={create.open} onClose={() => setCreate((c) => ({ ...c, open: false }))} title={s.newProject} size="sm" footer={<><Button variant="ghost" onClick={() => setCreate((c) => ({ ...c, open: false }))}>{lang === 'en' ? 'Cancel' : 'إلغاء'}</Button><Button variant="primary" onClick={() => void run(async () => { const r = await api.post<{ project: Project }>('/api/projects', { name: create.name.trim() || 'Untitled', kind: create.kind }); setCreate((c) => ({ ...c, open: false })); router.push(`${KIND_ROUTE[create.kind]}?project=${r.project.id}`); }, s.saved)} disabled={!create.name.trim()}>{s.create}</Button></>}>
        <div className="space-y-3">
          <Input label={s.name} value={create.name} onChange={(e) => setCreate((c) => ({ ...c, name: e.target.value }))} autoFocus placeholder={s.name} onKeyDown={(e) => e.key === 'Enter' && create.name.trim() && void run(async () => { const r = await api.post<{ project: Project }>('/api/projects', { name: create.name.trim(), kind: create.kind }); setCreate((c) => ({ ...c, open: false })); router.push(`${KIND_ROUTE[create.kind]}?project=${r.project.id}`); }, s.saved)} />
          <Select label={s.kind} value={create.kind} onChange={(e) => setCreate((c) => ({ ...c, kind: e.target.value as ProjectKind }))} options={KINDS.map((k) => ({ value: k, label: s.kinds[k] }))} />
        </div>
      </Modal>

      <Modal open={rename.open} onClose={() => setRename((r) => ({ ...r, open: false }))} title={s.renameTitle} size="sm" footer={<><Button variant="ghost" onClick={() => setRename((r) => ({ ...r, open: false }))}>{lang === 'en' ? 'Cancel' : 'إلغاء'}</Button><Button variant="primary" disabled={!rename.name.trim()} onClick={() => void run(async () => { if (rename.project) await api.patch(`/api/projects/${rename.project.id}`, { name: rename.name.trim() }); setRename((r) => ({ ...r, open: false })); }, s.saved)}>{s.rename}</Button></>}>
        <Input label={s.name} value={rename.name} onChange={(e) => setRename((r) => ({ ...r, name: e.target.value }))} autoFocus />
      </Modal>

      <Modal open={Boolean(historyId)} onClose={() => setHistoryId(null)} title={history?.project.name ?? s.historyTitle} size="xl" footer={<Link href={history ? `${KIND_ROUTE[history.project.kind]}?project=${history.project.id}` : '#'}><Button variant="primary" icon={<ExternalLink />}>{s.openStudio}</Button></Link>}>
        {hist.loading ? <Skeleton className="h-40 w-full" /> : history ? (
          <div className="space-y-6">
            <div>
              <p className="mb-2 text-xs font-semibold tracking-wider text-mist-300 uppercase">{s.generations} · {f('items', { n: history.jobs.length })}</p>
              {history.jobs.length ? <div className="space-y-2">{history.jobs.map((j) => <JobCard key={j.id} job={j} compact assets={history.assets.filter((a) => a.id === j.assetId || (Array.isArray(j.params.output_asset_ids) && (j.params.output_asset_ids as string[]).includes(a.id)))} />)}</div> : <p className="text-xs text-mist-500">{s.noHistory}</p>}
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold tracking-wider text-mist-300 uppercase">{s.assets} · {f('items', { n: history.assets.length })}</p>
              {history.assets.length ? <AssetGrid assets={history.assets} cols={5} /> : <p className="text-xs text-mist-500">{s.noHistory}</p>}
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold tracking-wider text-mist-300 uppercase">{s.exports} · {f('items', { n: history.exports.length })}</p>
              {history.exports.length ? (
                <ul className="space-y-1 text-xs text-mist-200">
                  {history.exports.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] px-3 py-2">
                      <span className="truncate">{e.name}</span>
                      <span className="flex items-center gap-3 text-mist-400"><Badge tone={e.status === 'completed' ? 'success' : 'warning'}>{e.status}</Badge>{formatBytes(e.size)}{timeAgo(e.createdAt, lang)}{e.assetId && <a href={assetUrl(e.assetId, true)} className="text-accent-300 hover:underline"><Download className="h-3.5 w-3.5" /></a>}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-xs text-mist-500">{s.noHistory}</p>}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog open={Boolean(del)} onClose={() => setDel(null)} title={s.delete} message={s.deleteMsg} confirmLabel={s.delete} cancelLabel={lang === 'en' ? 'Cancel' : 'إلغاء'} onConfirm={() => void run(async () => { if (del) await api.del(`/api/projects/${del.id}`); }, s.deleted)} />
    </div>
  );
}
