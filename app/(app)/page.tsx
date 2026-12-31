'use client';

import Link from 'next/link';
import { ArrowUpRight, Box, Check, CheckCircle2, Clapperboard, Cpu, Film, FolderOpen, Image as ImageIcon, Layers, Library, Scissors, Sparkles, Terminal, XCircle } from 'lucide-react';
import { Button, Card, EmptyState, ProgressRing } from '@/components/ui';
import { AssetGrid } from '@/components/AssetTile';
import { PageHeader } from '@/components/Shell';
import { api, formatBytes, timeAgo } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useActiveJobs, useAsync } from '@/lib/hooks';
import { useI18n, useStrings } from '@/lib/i18n';
import type { Asset, Project, SystemStatus } from '@/lib/types';
import { cn } from '@/lib/cn';
import { DASHBOARD } from './strings';

const KIND_ROUTE: Record<string, string> = { video: '/video', image: '/image', '3d': '/studio3d', editor: '/editor', assistant: '/assistant', general: '/projects' };
const KIND_LABEL: Record<string, string> = { video: 'Video', image: 'Image', '3d': '3D', editor: 'Editor', assistant: 'Assistant', general: 'General' };

export default function DashboardPage() {
  const { user } = useAuth();
  const { lang, s, f } = useStrings(DASHBOARD);
  const { t } = useI18n();
  const status = useAsync(() => api.get<SystemStatus>('/api/system/status'), []);
  const projects = useAsync(() => api.get<{ projects: Project[] }>('/api/projects'), []);
  const assets = useAsync(() => api.get<{ assets: Asset[] }>('/api/assets?limit=8'), []);
  const jobs = useActiveJobs(3000);
  const st = status.data;
  const counts = st?.counts;
  const videoCount = assets.data?.assets.filter((a) => a.kind === 'video').length ?? 0;
  const imageCount = assets.data?.assets.filter((a) => a.kind === 'image').length ?? 0;
  const greetingName = user?.name?.split(' ')[0] ?? '';

  const steps = [
    { done: Boolean(st?.openrouter.configured), title: s.step1, desc: s.step1Desc, href: '/settings/api' },
    { done: Boolean(st?.ready.video || st?.ready.image), title: s.step2, desc: s.step2Desc, href: '/models' },
    { done: (counts?.jobsTotal ?? 0) > 0, title: s.step3, desc: s.step3Desc, href: st?.ready.video ? '/video' : '/image' },
  ];
  const allDone = steps.every((x) => x.done);

  const statusCards = [
    { title: s.aiBrain, value: st?.openrouter.configured ? st.openrouter.model : s.notReady, ok: Boolean(st?.openrouter.configured), href: '/settings/api', icon: Sparkles, accent: 'from-violet-500 to-fuchsia-500' },
    { title: s.videoProviders, value: st?.ready.video ? s.ready : s.notReady, ok: Boolean(st?.ready.video), href: '/models?kind=video', icon: Clapperboard, accent: 'from-pink-500 to-rose-500' },
    { title: s.imageProviders, value: st?.ready.image ? s.ready : s.notReady, ok: Boolean(st?.ready.image), href: '/models?kind=image', icon: ImageIcon, accent: 'from-cyan-500 to-sky-500' },
    { title: s.ffmpeg, value: st?.ffmpeg ? st.ffmpegVersion ?? 'available' : s.notReady, ok: Boolean(st?.ffmpeg), href: '/editor', icon: Terminal, accent: 'from-emerald-500 to-teal-500' },
  ];

  const quickActions = [
    { href: '/video', title: s.textToVideo, desc: s.textToVideoDesc, icon: Clapperboard, accent: 'from-violet-600 to-fuchsia-600' },
    { href: '/image', title: s.imageStudio, desc: s.imageStudioDesc, icon: ImageIcon, accent: 'from-pink-600 to-rose-600' },
    { href: '/studio3d', title: s.studio3d, desc: s.studio3dDesc, icon: Box, accent: 'from-cyan-600 to-sky-600' },
    { href: '/editor', title: s.editor, desc: s.editorDesc, icon: Scissors, accent: 'from-emerald-600 to-teal-600' },
    { href: '/assistant', title: s.assistant, desc: s.assistantDesc, icon: Sparkles, accent: 'from-amber-500 to-orange-600' },
    { href: '/projects', title: s.projects, desc: s.projectsDesc, icon: FolderOpen, accent: 'from-indigo-600 to-violet-600' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={s.eyebrow}
        title={
          <span className="text-gradient">{f('greeting', { name: greetingName })}</span>
        }
        subtitle={s.tagline}
        actions={
          <>
            <Link href="/assistant">
              <Button variant="outline" icon={<Sparkles />}>
                {s.assistant}
              </Button>
            </Link>
            <Link href="/projects?new=1">
              <Button variant="primary" icon={<FolderOpen />}>
                {s.projects}
              </Button>
            </Link>
          </>
        }
      />

      {status.error && (
        <div className="rounded-xl border border-danger-500/30 bg-danger-500/10 px-4 py-2 text-xs text-danger-400">
          {status.error}
        </div>
      )}

      {/* System status */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {statusCards.map((c) => (
          <Link key={c.title} href={c.href} className="glass group flex items-center gap-4 rounded-2xl p-4 transition hover:border-white/20 hover:bg-white/[0.05]">
            <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg [&>svg]:h-5 [&>svg]:w-5', c.accent, !c.ok && 'opacity-60 saturate-50')}>
              <c.icon />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium tracking-wide text-mist-400 uppercase">{c.title}</p>
              <p className="truncate text-sm font-semibold text-white" dir="ltr">
                {c.value}
              </p>
            </div>
            {c.ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-success-400" /> : <XCircle className="h-5 w-5 shrink-0 text-mist-500" />}
          </Link>
        ))}
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-mist-500">
        <span className="inline-flex items-center gap-1.5">
          <span className={cn('h-1.5 w-1.5 rounded-full', st?.worker ? 'bg-success-400' : 'bg-danger-400')} /> {st?.worker ? t('workerOnline') : t('workerOffline')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Cpu className="h-3 w-3" /> Node {st?.nodeVersion}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Layers className="h-3 w-3" /> {st?.counts.jobsActive ?? 0} {s.activeJobs.toLowerCase()}
        </span>
        <Link href="/models" className="text-accent-300 hover:underline">
          {s.manage} →
        </Link>
      </p>

      {/* Quick actions */}
      <section>
        <h2 className="mb-3 font-display text-sm font-semibold text-mist-200">{s.quickActions}</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {quickActions.map((q) => (
            <Link key={q.href} href={q.href} className="glass group relative overflow-hidden rounded-2xl p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-white/20 hover:shadow-xl hover:shadow-black/40">
              <span className={cn('absolute -end-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br opacity-20 blur-2xl transition-opacity group-hover:opacity-40', q.accent)} />
              <span className={cn('flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg [&>svg]:h-5 [&>svg]:w-5', q.accent)}>
                <q.icon />
              </span>
              <p className="mt-4 text-sm font-semibold text-white">{q.title}</p>
              <p className="mt-0.5 text-xs text-mist-400">{q.desc}</p>
              <ArrowUpRight className="absolute end-4 top-4 h-4 w-4 text-mist-500 transition group-hover:text-white" />
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title={s.recentProjects} actions={<Link href="/projects" className="text-xs text-accent-300 hover:underline">{s.open}</Link>}>
            {projects.loading ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="shimmer animate-shimmer h-20 rounded-xl bg-ink-800" />
                ))}
              </div>
            ) : projects.data?.projects.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {projects.data.projects.slice(0, 6).map((p) => (
                  <Link key={p.id} href={KIND_ROUTE[p.kind] ?? '/projects'} className="glass group flex items-center gap-3 rounded-xl p-3 transition hover:border-white/20 hover:bg-white/[0.04]">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/[0.06] bg-ink-900">
                      {p.thumbnail ? <img src={p.thumbnail} alt="" className="h-full w-full object-cover" /> : <span className="text-mist-500">{p.kind === 'video' ? <Film /> : p.kind === 'image' ? <ImageIcon /> : p.kind === '3d' ? <Box /> : p.kind === 'editor' ? <Scissors /> : <FolderOpen />}</span>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-mist-100">{p.name}</p>
                      <p className="text-[11px] text-mist-500">
                        {KIND_LABEL[p.kind]} · {timeAgo(p.updatedAt, lang)}
                      </p>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-mist-500 group-hover:text-white" />
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState compact icon={<FolderOpen />} title={s.noProjects} description={s.noProjectsDesc} action={<Link href="/video"><Button size="sm" variant="primary">{s.open}</Button></Link>} />
            )}
          </Card>
          <Card title={s.recentGenerations} actions={<Link href="/assets" className="text-xs text-accent-300 hover:underline"><Library className="me-1 inline h-3.5 w-3.5" />{s.open}</Link>}>
            {assets.loading ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="shimmer animate-shimmer aspect-[4/3] rounded-xl bg-ink-800" />
                ))}
              </div>
            ) : assets.data?.assets.length ? (
              <AssetGrid assets={assets.data.assets} cols={4} onSelect={(a) => window.open(a.url, '_blank')} />
            ) : (
              <EmptyState compact icon={<Sparkles />} title={s.noGenerations} description={s.noGenerationsDesc} action={<Link href="/models"><Button size="sm" variant="primary">{s.manage}</Button></Link>} />
            )}
          </Card>
        </div>

        <div className="space-y-6">
          {jobs.length > 0 && (
            <Card title={s.running} actions={<span className="text-xs text-mist-500">{jobs.length}</span>}>
              <div className="space-y-3">
                {jobs.slice(0, 3).map((j) => (
                  <div key={j.id} className="flex items-center gap-3">
                    <ProgressRing value={j.progress} size={40} stroke={4}>
                      <span className="text-[10px] font-semibold text-white">{Math.round(j.progress)}</span>
                    </ProgressRing>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-mist-100">{String((j.params as { user_prompt?: string }).user_prompt ?? '')}</p>
                      <p className="truncate text-[10px] text-mist-500">{j.stage}</p>
                    </div>
                    <Link href={`/${j.kind === 'video' ? 'video' : j.kind === 'image' ? 'image' : j.kind === '3d' ? 'studio3d' : 'assets'}`} className="text-[10px] text-accent-300 hover:underline">
                      {s.open}
                    </Link>
                  </div>
                ))}
              </div>
            </Card>
          )}
          <Card title={s.checklist}>
            <ul className="space-y-3">
              {steps.map((st, i) => (
                <li key={st.title}>
                  <Link href={st.href} className="flex items-start gap-3 rounded-xl p-2 transition hover:bg-white/[0.04]">
                    <span className={cn('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold', st.done ? 'border-success-500/40 bg-success-500/20 text-success-400' : 'border-white/10 bg-white/[0.04] text-mist-300')}>
                      {st.done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-mist-100">{st.title}</span>
                      <span className="block text-xs leading-relaxed text-mist-400">{st.desc}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {allDone && (
              <p className="mt-3 flex items-center gap-2 rounded-xl border border-success-500/20 bg-success-500/10 px-3 py-2 text-xs text-success-400">
                <CheckCircle2 className="h-4 w-4" /> {s.allSet}
              </p>
            )}
          </Card>
          <Card title={s.stats}>
            <div className="grid grid-cols-2 gap-3">
              {[
                [s.projectsCount, counts?.projects ?? 0],
                [s.videos, videoCount],
                [s.images, imageCount],
                [s.assets, counts?.assets ?? 0],
                [s.jobsTotal, counts?.jobsTotal ?? 0],
                [s.activeJobs, counts?.jobsActive ?? 0],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-xl border border-white/[0.06] bg-ink-900/60 p-3">
                  <p className="font-display text-xl font-semibold tabular-nums text-white">{value}</p>
                  <p className="text-[11px] text-mist-500">{label}</p>
                </div>
              ))}
            </div>
            {assets.data?.assets.length ? <p className="mt-3 text-[11px] text-mist-500">{formatBytes(assets.data.assets.reduce((n, a) => n + a.size, 0))} recent</p> : null}
          </Card>
        </div>
      </div>
    </div>
  );
}

