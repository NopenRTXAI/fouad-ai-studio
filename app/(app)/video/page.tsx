'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Clapperboard, Film, Image as ImageIcon, Sparkles, Wand2, Trash2, Scissors, AlertTriangle, Layers } from 'lucide-react';
import { Badge, Button, Card, ChipGroup, EmptyState, InlineSelect, Input, Select, Slider, Textarea, Toggle, ProgressRing, Skeleton, useToast } from '@/components/ui';
import { AssetPicker } from '@/components/AssetPicker';
import { JobCard } from '@/components/JobCard';
import { ModelSelect, ProviderGate, useProviders, type ProviderPick } from '@/components/ModelSelect';
import { UploadButton } from '@/components/ui/Upload';
import { PageHeader } from '@/components/Shell';
import { AssetGrid } from '@/components/AssetTile';
import { ApiClientError, api, formatBytes, timeAgo } from '@/lib/api';
import { takeStoredDraft, useAsync, useJobs, useLocalStorage } from '@/lib/hooks';
import { useStrings } from '@/lib/i18n';
import { ASPECT_OPTIONS, FPS_OPTIONS, QUALITY_OPTIONS, RESOLUTION_OPTIONS, VIDEO_DRAFT_KEY, VIDEO_MODES } from '@/lib/options';
import { CAMERA_MOVES, COMPOSITIONS, LIGHTING, MOTION, VIDEO_STYLES } from '@/lib/prompt';
import { parseBrief, runAssistant } from '@/lib/assistant-client';
import type { Asset, Job, Project, VideoDraft } from '@/lib/types';
import { VIDEO } from './strings';

type Mode = (typeof VIDEO_MODES)[number]['id'];
const NEEDS_IMAGE = new Set(['image_to_video', 'image_to_3d']);
const NEEDS_VIDEO = new Set(['video_to_video']);
const KIND_OF: Record<Mode, 'video' | '3d'> = { text_to_video: 'video', image_to_video: 'video', video_to_video: 'video', text_to_3d: '3d', image_to_3d: '3d' };

interface Settings {
  style: string;
  camera: string;
  lighting: string;
  composition: string;
  motion: string;
  aspect: string;
  resolution: string;
  duration: number;
  fps: string;
  quality: string;
  useSeed: boolean;
  seed: number;
  projectId: string;
}

const DEFAULTS: Settings = { style: 'cinematic', camera: 'dolly_in', lighting: 'night', composition: 'wide', motion: 'medium', aspect: '16:9', resolution: '720p', duration: 8, fps: '24', quality: 'standard', useSeed: false, seed: 1234, projectId: '' };

export default function VideoPage() {
  const { lang, s, f } = useStrings(VIDEO);
  const toast = useToast();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('text_to_video');
  const [prompt, setPrompt] = useState('');
  const [negative, setNegative] = useState('');
  const [settings, setSettings] = useLocalStorage<Settings>('fouad.video.settings', DEFAULTS);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [input, setInput] = useState<Asset | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const { jobs, assets, byId } = useJobs(ids);
  const kind = KIND_OF[mode];
  const needsImage = NEEDS_IMAGE.has(mode);
  const needsVideo = NEEDS_VIDEO.has(mode);
  const providers = useProviders(kind, mode);
  const [pick, setPick] = useState<ProviderPick>({ providerId: null, model: '' });
  const [submitting, setSubmitting] = useState(false);
  const [directing, setDirecting] = useState(false);
  const projects = useAsync(() => api.get<{ projects: Project[] }>('/api/projects'), []);
  const history = useAsync(() => api.get<{ assets: Asset[] }>(`/api/assets?kind=${kind}&source=generated&limit=24`), [kind]);

  useEffect(() => {
    if (pick.providerId || !providers.data?.length) return;
    setPick({ providerId: providers.data[0].id, model: '' });
  }, [providers.data, pick.providerId]);
  useEffect(() => {
    const projectParam = new URLSearchParams(window.location.search).get('project');
    if (projectParam) setSettings((prev) => ({ ...prev, projectId: projectParam }));
    const d = takeStoredDraft<VideoDraft>(VIDEO_DRAFT_KEY);
    if (!d) return;
    setPrompt(d.prompt ?? '');
    if (d.mode) setMode(d.mode as Mode);
    if (d.negative) setNegative(d.negative);
    setSettings({ ...DEFAULTS, ...settingsRef.current, ...(d.style ? { style: d.style } : {}), ...(d.camera ? { camera: d.camera } : {}), ...(d.lighting ? { lighting: d.lighting } : {}), ...(d.composition ? { composition: d.composition } : {}), ...(d.motion ? { motion: d.motion } : {}), ...(d.aspect ? { aspect: d.aspect } : {}), ...(d.resolution ? { resolution: d.resolution } : {}), ...(d.duration ? { duration: d.duration } : {}), ...(d.projectId ? { projectId: d.projectId } : {}) });
    if (d.inputAssetId) {
      api.get<{ asset: Asset }>(`/api/assets/${d.inputAssetId}`).then((r) => setInput(r.asset)).catch(() => undefined);
    }
    toast.info(f('draftLoaded', { page: 'AI' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((prev) => ({ ...prev, [k]: v }));
  const needsInput = (needsImage || needsVideo) && !input;
  const canGenerate = prompt.trim().length > 0 && !needsInput && Boolean(providers.data?.length) && !submitting;
  const active = jobs.filter((j) => j.status === 'running' || j.status === 'queued');
  const latest = useMemo(() => {
    const done = jobs.filter((j) => j.status === 'succeeded').sort((a, b) => b.createdAt - a.createdAt);
    return done[0]?.assetId ? assets[done[0].assetId] ?? null : null;
  }, [jobs, assets]);
  const latestJob = useMemo(() => jobs.filter((j) => j.status !== 'cancelled').sort((a, b) => b.createdAt - a.createdAt)[0], [jobs]);

  const generate = async () => {
    if (!canGenerate) {
      if (!prompt.trim()) toast.warning(s.needPrompt);
      else if (needsInput) toast.warning(f('needInput', { kind: needsVideo ? s.inputVideo : s.inputImage }));
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<{ job: Job }>('/api/generate', {
        kind,
        mode,
        prompt,
        negative: negative || undefined,
        providerId: pick.providerId ?? undefined,
        model: pick.model || undefined,
        projectId: settings.projectId || undefined,
        inputAssetIds: input ? [input.id] : [],
        params: { style: settings.style, camera: settings.camera, lighting: settings.lighting, composition: settings.composition, motion: settings.motion, aspect: settings.aspect, resolution: settings.resolution, duration: settings.duration, fps: settings.fps, quality: settings.quality, seed: settings.useSeed ? settings.seed : null },
      });
      setIds((prev) => [res.job.id, ...prev]);
      toast.success(s.generating);
    } catch (e) {
      if (e instanceof ApiClientError && e.code === 'NO_PROVIDER') toast.error(s.noProviderTitle, e.message);
      else toast.error(s.failedTitle, e);
    } finally {
      setSubmitting(false);
    }
  };

  const direct = async () => {
    if (!prompt.trim()) {
      toast.warning(s.needPrompt);
      return;
    }
    setDirecting(true);
    try {
      const r = await runAssistant({ content: prompt, action: 'prompt' });
      const brief = parseBrief(r.content) as { prompt?: string; negative_prompt?: string; camera_movement?: string; lighting?: string; composition?: string; settings?: { style?: string; duration?: number; aspect_ratio?: string } } | null;
      if (brief?.prompt) {
        setPrompt(brief.prompt);
        if (brief.negative_prompt && !negative) setNegative(brief.negative_prompt);
        if (brief.camera_movement && CAMERA_MOVES.some((c) => c.id === brief.camera_movement)) set('camera', brief.camera_movement);
        if (brief.lighting && LIGHTING.some((l) => l.id === brief.lighting)) set('lighting', brief.lighting);
        if (brief.composition && COMPOSITIONS.some((c) => c.id === brief.composition)) set('composition', brief.composition);
        if (brief.settings?.style && VIDEO_STYLES.some((v) => v.id === brief.settings?.style)) set('style', brief.settings.style);
        if (brief.settings?.duration) set('duration', Math.min(60, Math.max(1, brief.settings.duration)));
        toast.success(s.aiApplied);
      } else toast.warning(s.aiFailTitle);
    } catch (e) {
      toast.error(s.aiFailTitle, e);
    } finally {
      setDirecting(false);
    }
  };

  const inputKind = needsVideo ? 'video' : 'image';
  const historyAssets = history.data?.assets ?? [];
  const provider = providers.data?.find((p) => p.id === pick.providerId);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={s.eyebrow} title={s.title} subtitle={s.subtitle} actions={<Link href="/editor"><Button variant="outline" icon={<Scissors />}>{s.openStudio}</Button></Link>} />
      <div className="grid gap-6 xl:grid-cols-[440px_1fr]">
        {/* Controls */}
        <Card className="self-start">
          <div className="space-y-5">
            <div>
              <p className="mb-1.5 text-xs font-medium text-mist-300">{s.mode}</p>
              <ChipGroup wrap value={mode} onChange={(id) => { setMode(id as Mode); setInput(null); }} options={VIDEO_MODES.map((m) => ({ id: m.id as string, label: m.label, icon: m.id.includes('3d') ? <Layers /> : m.id === 'text_to_video' ? <Clapperboard /> : m.id === 'video_to_video' ? <Film /> : <ImageIcon /> }))} />
            </div>
            <Textarea label={s.prompt} rows={5} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder={s.promptPlaceholder} maxLength={4000} hint={`${prompt.length}/4000`} />
            <div className="-mt-2 flex items-center justify-end">
              <Button size="sm" variant="outline" loading={directing} icon={<Wand2 />} onClick={direct} title={s.aiDirectHint}>
                {s.aiDirect}
              </Button>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-mist-300">{s.style}</p>
              <ChipGroup columns={3} value={settings.style} onChange={(id) => set('style', id)} options={VIDEO_STYLES.map((v) => ({ id: v.id, label: v.label }))} />
            </div>
            {(needsImage || needsVideo) && (
              <div className="rounded-2xl border border-white/[0.07] bg-ink-900/50 p-3">
                <p className="mb-2 text-xs font-medium text-mist-300">{needsVideo ? s.inputVideo : s.inputImage}</p>
                {input ? (
                  <div className="flex items-center gap-3">
                    <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-black">
                      {input.kind === 'image' ? <img src={input.url} alt="" className="h-full w-full object-cover" /> : <video src={input.url} muted className="h-full w-full object-cover" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-mist-100" title={input.name}>{input.name}</p>
                      <p className="text-[10px] text-mist-500">{input.mime} · {formatBytes(input.size)}</p>
                    </div>
                    <Button size="iconSm" variant="ghost" onClick={() => setInput(null)} aria-label={s.remove}><Trash2 /></Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <UploadButton label={s.upload} accept={needsVideo ? 'video/*' : 'image/*'} kind={inputKind} onUploaded={(a) => setInput(a)} />
                    <Button variant="outline" icon={<ImageIcon />} onClick={() => setPickerOpen(true)}>{s.choose}</Button>
                  </div>
                )}
                <p className="mt-2 text-[10px] text-mist-500">{s.inputHint}</p>
                <AssetPicker open={pickerOpen} onClose={() => setPickerOpen(false)} onPick={(a) => setInput(a)} kinds={[inputKind]} title={needsVideo ? s.inputVideo : s.inputImage} />
              </div>
            )}
            <details className="group rounded-2xl border border-white/[0.07] bg-ink-900/40 p-3">
              <summary className="cursor-pointer text-xs font-medium text-mist-300 select-none">{s.direction}</summary>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Select label={s.camera} value={settings.camera} onChange={(e) => set('camera', e.target.value)} options={CAMERA_MOVES.map((c) => ({ value: c.id, label: c.label }))} />
                <Select label={s.lighting} value={settings.lighting} onChange={(e) => set('lighting', e.target.value)} options={LIGHTING.map((c) => ({ value: c.id, label: c.label }))} />
                <Select label={s.composition} value={settings.composition} onChange={(e) => set('composition', e.target.value)} options={COMPOSITIONS.map((c) => ({ value: c.id, label: c.label }))} />
                <Select label={s.motion} value={settings.motion} onChange={(e) => set('motion', e.target.value)} options={MOTION.map((c) => ({ value: c.id, label: c.label }))} />
                <Textarea className="col-span-2" rows={2} label={s.negative} value={negative} onChange={(e) => setNegative(e.target.value)} placeholder={s.negativePlaceholder} wrapperClass="col-span-2" />
              </div>
            </details>
            <div className="space-y-3">
              <p className="text-xs font-medium text-mist-300">{s.output}</p>
              <div>
                <p className="mb-1.5 text-xs text-mist-400">{s.aspect}</p>
                <ChipGroup columns={3} value={settings.aspect} onChange={(id) => set('aspect', id)} options={ASPECT_OPTIONS.map((a) => ({ id: a.value, label: a.label }))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Select label={s.resolution} value={settings.resolution} onChange={(e) => set('resolution', e.target.value)} options={RESOLUTION_OPTIONS.map((r) => ({ value: r.value, label: r.value === '4K' ? s.fourK : r.label }))} />
                <Select label={s.quality} value={settings.quality} onChange={(e) => set('quality', e.target.value)} options={QUALITY_OPTIONS} />
              </div>
              <Slider label={s.duration} value={settings.duration} min={1} max={60} onChange={(v) => set('duration', v)} format={(v) => f('seconds', { n: v })} />
              <div className="grid grid-cols-2 items-end gap-3">
                <div>
                  <p className="mb-1.5 text-xs font-medium text-mist-300">{s.fps}</p>
                  <InlineSelect value={settings.fps} onChange={(e) => set('fps', e.target.value)} className="w-full">{FPS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</InlineSelect>
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-medium text-mist-300">{s.project}</p>
                  <InlineSelect value={settings.projectId} onChange={(e) => set('projectId', e.target.value)} className="w-full">
                    <option value="">{s.noProject}</option>
                    {projects.data?.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </InlineSelect>
                </div>
              </div>
              <div className="space-y-1.5">
                <Toggle checked={settings.useSeed} onChange={(v) => set('useSeed', v)} label={s.seed} />
                {settings.useSeed && <Input type="number" value={settings.seed} onChange={(e) => set('seed', Number(e.target.value) || 0)} hint={s.seedHint} />}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-mist-300">{s.providerHint}</p>
              {providers.loading ? <Skeleton className="h-16" /> : providers.data?.length ? <ModelSelect kind={kind} capability={mode} value={pick} onChange={setPick} /> : <ProviderGate kind={kind} capability={mode} compact />}
              {provider && <p className="text-[10px] text-mist-500">{s.capabilities}: {(provider.config as Record<string, string>).model ?? Object.entries(provider.config).filter(([k, v]) => k.startsWith('model_') && v).map(([, v]) => v).join(', ')}</p>}
            </div>
            <Button variant="primary" size="lg" block loading={submitting} disabled={!canGenerate} onClick={generate} icon={<Clapperboard />}>
              {kind === '3d' ? s.generate3d : s.generate}
            </Button>
            {!providers.loading && !providers.data?.length && <p className="flex items-start gap-2 text-xs text-warning-400"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{s.noProviderTitle}</p>}
            {needsInput && prompt.trim() && <p className="text-xs text-mist-500">{f('needInput', { kind: needsVideo ? s.inputVideo : s.inputImage })}</p>}
          </div>
        </Card>

        {/* Results */}
        <div className="space-y-6">
          {jobs.length > 0 && (
            <Card title={s.currentJobs} actions={<span className="text-xs text-mist-500">{active.length} {s.currentJobs.toLowerCase()}</span>}>
              <div className="space-y-3">
                {jobs.map((j) => (
                  <JobCard key={j.id} job={j} assets={j.assetId && assets[j.assetId] ? [assets[j.assetId]] : Object.values(assets).filter((a) => Array.isArray(j.params.output_asset_ids) && (j.params.output_asset_ids as string[]).includes(a.id))} onCancel={() => setIds((prev) => prev.filter((id) => id !== j.id))} onRetry={() => void generate()} />
                ))}
              </div>
            </Card>
          )}
          <Card title={s.preview} bodyClass="p-0" className={kind === '3d' ? 'hidden' : ''}>
            {latest ? (
              <video src={latest.url} controls playsInline poster={typeof latest.meta.poster === 'string' ? latest.meta.poster : undefined} className="max-h-[70vh] w-full rounded-b-2xl bg-black" />
            ) : active.length ? (
              <div className="flex h-80 items-center justify-center">
                <div className="relative flex h-64 w-full max-w-md flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/[0.06] bg-ink-900">
                  <div aria-hidden className="absolute inset-0 animate-conic opacity-40 blur-2xl" style={{ background: 'conic-gradient(from 0deg, rgba(139,92,246,0), rgba(139,92,246,0.9), rgba(34,211,238,0.9), rgba(139,92,246,0))' }} />
                  <div className="relative flex flex-col items-center gap-3 text-center">
                    <ProgressRing value={latestJob?.progress ?? 0} size={96} stroke={7}><span className="text-lg font-semibold tabular-nums text-white">{Math.round(latestJob?.progress ?? 0)}%</span></ProgressRing>
                    <p className="text-xs font-medium tracking-wide text-mist-300 uppercase">{latestJob?.stage}</p>
                    {Array.isArray(latestJob?.params?.output_asset_ids) && (latestJob?.params?.output_asset_ids as string[]).length ? <p className="text-[10px] text-mist-500">{(latestJob?.params?.output_asset_ids as string[]).length} outputs</p> : null}
                  </div>
                </div>
              </div>
            ) : (
              <EmptyState icon={<Film />} title={s.previewEmpty} description={s.previewEmptyDesc} action={<Link href="/assistant"><Button variant="outline" icon={<Sparkles />}>{s.aiDirect}</Button></Link>} />
            )}
            {latest && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-5 py-3">
                <p className="text-xs text-mist-400">{latest.name} · {formatBytes(latest.size)} · {timeAgo(latest.createdAt, lang)}</p>
                <div className="flex gap-2">
                  <a href={`${latest.url}?download=1`} className="text-xs text-accent-300 hover:underline">{s.openStudio}</a>
                  <Button size="sm" variant="outline" icon={<Film />} onClick={() => { setInput(latest); setMode('video_to_video'); }}>{s.useAsInput}</Button>
                </div>
              </div>
            )}
            {Array.isArray(latestJob?.params?.warnings) && (latestJob?.params?.warnings as string[]).length ? (
              <p className="border-t border-white/[0.06] px-5 py-2 text-[10px] text-mist-500"><span className="font-medium text-mist-300">{s.warnings}:</span> {(latestJob?.params?.warnings as string[]).join(' · ')}</p>
            ) : null}
            {latestJob?.status === 'failed' && byId[latestJob.id]?.error && (
              <p className="border-t border-white/[0.06] px-5 py-2 text-xs text-danger-400">{byId[latestJob.id].error}</p>
            )}
          </Card>
          {kind !== '3d' && (
            <Card title={s.history} bodyClass="p-4">
              {history.loading ? <div className="grid grid-cols-2 gap-3 md:grid-cols-3"><Skeleton className="aspect-video" /><Skeleton className="aspect-video" /><Skeleton className="aspect-video" /></div> : historyAssets.length ? (
                <AssetGrid cols={3} assets={historyAssets} aspect="aspect-video" extraActions={(a) => <button type="button" onClick={() => { setInput(a); setMode('video_to_video'); }} className="flex w-full items-center gap-2 px-3 py-2 text-xs text-mist-200 hover:bg-white/5"><Film className="h-3.5 w-3.5" />{s.useAsInput}</button>} />
              ) : (
                <EmptyState compact icon={<Film />} title={s.historyEmpty} description={s.historyEmptyDesc} />
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

