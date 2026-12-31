'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, Dices, ImagePlus, Info, KeyRound, SlidersHorizontal, Sparkles, Zap } from 'lucide-react';
import { PageHeader } from '@/components/Shell';
import { AssetGrid } from '@/components/AssetTile';
import { JobCard } from '@/components/JobCard';
import { ModelSelect, ProviderGate, useProviders } from '@/components/ModelSelect';
import { Badge, Button, Card, ChipGroup, EmptyState, Input, ProgressRing, Select, Slider, Tabs, Toggle, useToast, type TabItem } from '@/components/ui';
import { ASPECT_OPTIONS, ASPECTS, IMAGE_MODES, RESOLUTION_OPTIONS, VIDEO_DRAFT_KEY } from '@/lib/options';
import { IMAGE_STYLES } from '@/lib/prompt';
import { ApiClientError, api, errorMessage } from '@/lib/api';
import { parseBrief, runAssistant, stripJsonBlocks } from '@/lib/assistant-client';
import { isActive, storeDraft, useAsync, useJobs, useLocalStorage } from '@/lib/hooks';
import { useI18n, useStrings } from '@/lib/i18n';
import type { Asset, Job, Project } from '@/lib/types';
import { cn } from '@/lib/cn';
import { S } from './strings';
import {
  DEFAULT_SETTINGS,
  FALLBACK_PROMPT,
  INPUT_REQUIRED,
  IMAGE_MODE_IDS,
  MAX_NEGATIVE,
  MAX_PROMPT,
  MAX_SEED,
  MODE_ACTION,
  MODE_HINT,
  MODE_ICON,
  MODE_LABEL,
  MODE_PLACEHOLDER,
  MULTI_OUTPUT,
  PROMPT_FIELD_ID,
  PROMPT_REQUIRED,
  SETTINGS_KEY,
  STYLE_DESC,
  STYLE_LABEL,
  randomSeed,
  sanitizeSettings,
  validSeed,
  type ImageMode,
  type StudioSettings,
} from './modes';
import { PromptField } from './PromptField';
import { InputImage } from './InputImage';
import { Lightbox } from './Lightbox';
import { HistoryPanel } from './HistoryPanel';

/** Shape of the 'images' brief returned by the AI brain (action: 'images'). */
interface ImageBrief {
  prompts?: unknown;
  prompt?: unknown;
  aspect_ratio?: unknown;
  negative_prompt?: unknown;
}

export default function ImageStudioPage() {
  const toast = useToast();
  const router = useRouter();
  const { s, f } = useStrings(S);
  const { t } = useI18n();

  // ── persisted settings (last used) ────────────────────────────────────────
  const [rawSettings, setRawSettings] = useLocalStorage<unknown>(SETTINGS_KEY, DEFAULT_SETTINGS);
  const settings = useMemo(() => sanitizeSettings(rawSettings), [rawSettings]);
  const update = useCallback((patch: Partial<StudioSettings>) => setRawSettings((prev: unknown) => ({ ...sanitizeSettings(prev), ...patch })), [setRawSettings]);

  // ── session state ─────────────────────────────────────────────────────────
  const [mode, setMode] = useState<ImageMode>('generate');
  const [prompt, setPrompt] = useState('');
  const [input, setInput] = useState<Asset | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const [deleted, setDeleted] = useState<Set<string>>(() => new Set());
  const [submitting, setSubmitting] = useState(false);
  const [lightbox, setLightbox] = useState<{ asset: Asset; list: Asset[] } | null>(null);
  const [historySignal, setHistorySignal] = useState(0);
  const [enhancing, setEnhancing] = useState(false);
  const [keyError, setKeyError] = useState(false);

  const conversationId = useRef<string | null>(null);
  const gateRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const wasActive = useRef(false);

  // ── data ──────────────────────────────────────────────────────────────────
  const { jobs, byId, assets, active } = useJobs(ids);
  const providers = useProviders('image', mode);
  const projects = useAsync(() => api.get<{ projects: Project[] }>('/api/projects'), []);
  const brain = useAsync(() => api.get<{ openrouter: { configured: boolean } }>('/api/system/status'), []);

  // ── derived ────────────────────────────────────────────────────────────────
  const needsInput = INPUT_REQUIRED[mode];
  const modeLabel = s[MODE_LABEL[mode]];
  const seedOk = validSeed(settings.seed);
  const brainMissing = brain.data?.openrouter.configured === false;

  const sortedJobs = useMemo(() => [...jobs].sort((a, b) => b.createdAt - a.createdAt), [jobs]);
  const activeJobs = useMemo(() => sortedJobs.filter((j) => isActive(j.status)), [sortedJobs]);
  const hasFinished = sortedJobs.some((j) => !isActive(j.status));
  const allAssets = useMemo(() => Object.values(assets), [assets]);
  const sessionAssets = useMemo(
    () => allAssets.filter((a) => a.kind === 'image' && !deleted.has(a.id)).sort((a, b) => b.createdAt - a.createdAt),
    [allAssets, deleted],
  );

  // Why the Generate button is disabled (null = ready).
  const blocked: string | null = PROMPT_REQUIRED[mode] && !prompt.trim()
    ? mode === 'remove_object' ? s.explainObject : s.explainPrompt
    : needsInput && !input
      ? s.explainInput
      : settings.seedOn && !seedOk
        ? s.explainSeed
        : providers.data && providers.data.length === 0
          ? s.explainNoProvider
          : null;

  // Drop a project that no longer exists.
  useEffect(() => {
    if (projects.data && settings.projectId && !projects.data.projects.some((p) => p.id === settings.projectId)) update({ projectId: '' });
  }, [projects.data, settings.projectId, update]);

  // Refresh the history once the running jobs settle.
  useEffect(() => {
    if (wasActive.current && !active) setHistorySignal((n) => n + 1);
    wasActive.current = active;
  }, [active]);

  const modeTabs = useMemo<TabItem<ImageMode>[]>(
    () => IMAGE_MODES.map((m) => {
      const Icon = MODE_ICON[m.id];
      return { id: m.id, label: s[MODE_LABEL[m.id]], icon: <Icon /> };
    }),
    [s],
  );
  const styleOptions = useMemo(() => [{ id: 'none', label: s.styleNone }, ...IMAGE_STYLES.map((d) => ({ id: d.id, label: s[STYLE_LABEL[d.id]] }))], [s]);
  const resolutionOptions = useMemo(() => RESOLUTION_OPTIONS.map((o) => ({ value: o.value, label: o.value === '4K' ? s.res4K : o.label })), [s]);
  const projectOptions = useMemo(() => {
    if (projects.loading) return [{ value: settings.projectId, label: t('loading'), disabled: true }];
    return [{ value: '', label: t('noProject') }, ...(projects.data?.projects ?? []).map((p) => ({ value: p.id, label: p.name }))];
  }, [projects.loading, projects.data, settings.projectId, t]);

  // ── helpers ───────────────────────────────────────────────────────────────
  const focusPrompt = () => {
    window.requestAnimationFrame(() => {
      const el = document.getElementById(PROMPT_FIELD_ID);
      el?.focus();
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  // ── AI prompt enhancement ──────────────────────────────────────────────────
  const enhance = async () => {
    const text = prompt.trim();
    if (!text || enhancing) return;
    setEnhancing(true);
    setKeyError(false);
    try {
      const res = await runAssistant({ content: text, action: 'images', conversationId: conversationId.current, projectId: settings.projectId || null });
      if (res.conversationId) conversationId.current = res.conversationId;
      const brief = parseBrief(res.content) as ImageBrief | null;
      const list = Array.isArray(brief?.prompts) ? brief.prompts : [];
      const first = list.find((p): p is string => typeof p === 'string' && p.trim().length > 0);
      const fromBrief = typeof brief?.prompt === 'string' ? brief.prompt.trim() : '';
      const next = (first || fromBrief || stripJsonBlocks(res.content) || res.content).trim().slice(0, MAX_PROMPT);
      if (!next) throw new Error(s.enhanceFail);
      setPrompt(next);
      const extras: Partial<StudioSettings> = {};
      if (typeof brief?.aspect_ratio === 'string' && (ASPECTS as readonly string[]).includes(brief.aspect_ratio)) extras.aspect = brief.aspect_ratio;
      if (typeof brief?.negative_prompt === 'string' && brief.negative_prompt.trim() && !settings.negative.trim()) extras.negative = brief.negative_prompt.trim().slice(0, MAX_NEGATIVE);
      if (Object.keys(extras).length) update(extras);
      toast.success(s.enhanceDone);
    } catch (e) {
      const message = errorMessage(e);
      if (brainMissing || /openrouter/i.test(message)) setKeyError(true);
      else toast.error(s.enhanceFail, message);
    } finally {
      setEnhancing(false);
    }
  };

  // ── generate ───────────────────────────────────────────────────────────────
  const submit = async () => {
    if (submitting || blocked) return;
    setSubmitting(true);
    try {
      const list = providers.data ?? [];
      const providerId = list.some((p) => p.id === settings.providerId) ? settings.providerId : (list[0]?.id ?? null);
      const res = await api.post<{ job: Job }>('/api/generate', {
        kind: 'image',
        mode,
        prompt: prompt.trim() || FALLBACK_PROMPT[mode] || `Perform ${mode.replace(/_/g, ' ')}`,
        negative: settings.negative.trim(),
        providerId,
        model: settings.model.trim(),
        inputAssetIds: needsInput && input ? [input.id] : [],
        projectId: settings.projectId || undefined,
        params: {
          aspect: settings.aspect,
          resolution: settings.resolution,
          n: MULTI_OUTPUT[mode] ? settings.n : 1,
          seed: settings.seedOn ? settings.seed : null,
          image_style: mode === 'generate' ? settings.style : '',
        },
      });
      setIds((prev) => (prev.includes(res.job.id) ? prev : [...prev, res.job.id]));
      toast.success(s.queued, s.queuedDesc);
    } catch (e) {
      if (e instanceof ApiClientError) {
        toast.error(e.code === 'NO_PROVIDER' ? s.noProviderTitle : s.failTitle, e.message);
        if (e.code === 'NO_PROVIDER') gateRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        toast.error(s.failTitle, errorMessage(e));
      }
    } finally {
      setSubmitting(false);
    }
  };

  /** Re-posts a job with its original settings (stale provider / project references are dropped on 404). */
  const retry = async (job: Job) => {
    const p = job.params as Record<string, unknown>;
    const prevMode = typeof p.capability === 'string' && (IMAGE_MODE_IDS as string[]).includes(p.capability) ? (p.capability as ImageMode) : null;
    if (!prevMode) {
      toast.error(s.failTitle);
      return;
    }
    const body = {
      kind: 'image',
      mode: prevMode,
      prompt: typeof p.user_prompt === 'string' && p.user_prompt.trim() ? p.user_prompt : (FALLBACK_PROMPT[prevMode] ?? `Perform ${prevMode.replace(/_/g, ' ')}`),
      negative: typeof p.negative_prompt === 'string' ? p.negative_prompt : '',
      providerId: job.providerId,
      model: typeof p.model === 'string' ? p.model : '',
      inputAssetIds: Array.isArray(p.input_asset_ids) ? p.input_asset_ids.filter((i): i is string => typeof i === 'string') : [],
      projectId: job.projectId ?? undefined,
      params: { aspect: p.aspect, resolution: p.resolution, n: p.n, seed: p.seed ?? null, image_style: p.image_style ?? '' },
    };
    try {
      const res = await api.post<{ job: Job }>('/api/generate', body);
      setIds((prev) => [...prev, res.job.id]);
      toast.success(s.retryQueued);
    } catch (e) {
      if (e instanceof ApiClientError && e.code === 'NOT_FOUND') {
        try {
          const res = await api.post<{ job: Job }>('/api/generate', { ...body, providerId: null, model: '', projectId: undefined });
          setIds((prev) => [...prev, res.job.id]);
          toast.success(s.retryQueued);
          return;
        } catch (e2) {
          toast.error(s.failTitle, errorMessage(e2));
          return;
        }
      }
      toast.error(e instanceof ApiClientError && e.code === 'NO_PROVIDER' ? s.noProviderTitle : s.failTitle, errorMessage(e));
    }
  };

  const clearFinished = () => setIds((prev) => prev.filter((id) => {
    const j = byId[id];
    return j ? isActive(j.status) : true;
  }));

  // ── lightbox actions ──────────────────────────────────────────────────────
  const openLightbox = (asset: Asset, list: Asset[]) => setLightbox({ asset, list });

  const reusePrompt = (a: Asset) => {
    if (!a.prompt) {
      toast.warning(s.noPrompt);
      return;
    }
    setPrompt(a.prompt.slice(0, MAX_PROMPT));
    setMode('generate');
    setLightbox(null);
    focusPrompt();
    toast.info(s.reused);
  };

  const useInVideo = (a: Asset) => {
    storeDraft(VIDEO_DRAFT_KEY, { prompt: a.prompt ?? '', mode: 'image_to_video', inputAssetId: a.id, projectId: (a.projectId ?? settings.projectId) || null });
    router.push('/video');
  };

  const createVariation = (a: Asset) => {
    setLightbox(null);
    setMode('variation');
    setInput(a);
    setPrompt((a.prompt ?? '').slice(0, MAX_PROMPT));
    // Controls sit below the results on mobile — bring them into view once the mode has switched.
    window.requestAnimationFrame(() => controlsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    toast.info(s.variationPrepared);
  };

  const deleteAsset = async (a: Asset) => {
    try {
      await api.del(`/api/assets/${encodeURIComponent(a.id)}`);
      setDeleted((prev) => new Set(prev).add(a.id));
      setInput((cur) => (cur?.id === a.id ? null : cur));
      setLightbox(null);
      toast.success(s.deleted);
    } catch (e) {
      toast.error(s.deleteFail, errorMessage(e));
    }
  };

  const keyNotice = keyError || brainMissing ? (
    <div role="alert" className="mt-2 flex items-start gap-2 rounded-xl border border-warning-400/25 bg-warning-400/[0.06] px-3 py-2.5 text-xs text-mist-200 animate-fade-in">
      <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-400" />
      <p className="min-w-0 flex-1 leading-relaxed">{s.noOrKey}</p>
      <Link href="/settings/api" className="shrink-0 font-medium text-accent-300 hover:underline">
        {s.goSettings}
      </Link>
    </div>
  ) : null;

  return (
    <div>
      <PageHeader
        eyebrow={s.eyebrow}
        title={s.title}
        subtitle={s.subtitle}
        actions={
          <>
            {providers.data &&
              (providers.data.length ? (
                <Badge tone="success" dot className="h-9 px-3">
                  {f('providersReady', { n: providers.data.length })}
                </Badge>
              ) : (
                <Badge tone="warning" dot className="h-9 px-3">
                  {t('notConnected')}
                </Badge>
              ))}
            <div className="w-full sm:w-60">
              <Select
                aria-label={t('project')}
                value={settings.projectId}
                onChange={(e) => update({ projectId: e.target.value })}
                options={projectOptions}
                className="h-9 text-xs"
                error={projects.error ? s.projectsError : undefined}
              />
            </div>
          </>
        }
      />

      <div className="animate-fade-up" style={{ animationDelay: '60ms' }}>
        <Tabs items={modeTabs} value={mode} onChange={setMode} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[400px_1fr]">
        {/* ── controls ─────────────────────────────────────────────────────── */}
        <aside ref={controlsRef} className="min-w-0 scroll-mt-4 animate-fade-up" style={{ animationDelay: '120ms' }}>
          <Card title={s.controlsTitle} description={`${s.modeLabel}: ${modeLabel}`} bodyClass="space-y-5">
            <PromptField
              id={PROMPT_FIELD_ID}
              value={prompt}
              onChange={setPrompt}
              label={t('prompt')}
              placeholder={s[MODE_PLACEHOLDER[mode]]}
              hint={s[MODE_HINT[mode]]}
              max={MAX_PROMPT}
              rows={4}
              notice={keyNotice}
              header={
                // A disabled button ignores hover, so the explanation tooltip lives on a wrapper span.
                <span className="inline-flex" title={brainMissing ? s.noOrKey : prompt.trim() ? undefined : s.enhanceNeedText}>
                  <Button
                    size="xs"
                    variant="outline"
                    loading={enhancing}
                    disabled={enhancing || !prompt.trim() || brainMissing}
                    onClick={() => void enhance()}
                    icon={<Sparkles />}
                    aria-label={s.enhance}
                  >
                    {enhancing ? s.enhancing : s.enhance}
                  </Button>
                </span>
              }
            />

            {mode === 'generate' && (
              <div>
                <span className="mb-2 block text-xs font-medium tracking-wide text-mist-300">{s.styleLabel}</span>
                <ChipGroup options={styleOptions} value={settings.style || 'none'} onChange={(id) => update({ style: id === 'none' ? '' : id })} />
                <p className="mt-2 text-[11px] leading-relaxed text-mist-500">{s[STYLE_DESC[settings.style || 'none']]}</p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Select label={s.aspectLabel} value={settings.aspect} onChange={(e) => update({ aspect: e.target.value })} options={ASPECT_OPTIONS} />
              <Select label={s.resolutionLabel} value={settings.resolution} onChange={(e) => update({ resolution: e.target.value })} options={resolutionOptions} />
            </div>

            {MULTI_OUTPUT[mode] && <Slider label={s.variationsLabel} value={settings.n} min={1} max={4} step={1} onChange={(n) => update({ n })} hint={s.variationsHint} />}

            {needsInput && <InputImage asset={input} onPick={setInput} onClear={() => setInput(null)} projectId={settings.projectId || null} pickerOpen={pickerOpen} setPickerOpen={setPickerOpen} />}

            <div className="overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.015]">
              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                aria-expanded={advancedOpen}
                className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-start transition hover:bg-white/[0.03]"
              >
                <span className="flex items-center gap-2 text-xs font-medium text-mist-200">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-brand-300" />
                  {s.advanced}
                </span>
                <ChevronDown className={cn('h-4 w-4 text-mist-500 transition-transform duration-200', advancedOpen && 'rotate-180')} />
              </button>
              {advancedOpen && (
                <div className="space-y-4 border-t border-white/[0.06] px-4 py-4 animate-fade-in">
                  <PromptField
                    value={settings.negative}
                    onChange={(v) => update({ negative: v })}
                    label={s.negativeLabel}
                    placeholder={s.negativePlaceholder}
                    hint={s.negativeHint}
                    max={MAX_NEGATIVE}
                    rows={3}
                  />
                  <Toggle
                    checked={settings.seedOn}
                    onChange={(v) => update(v && !seedOk ? { seedOn: v, seed: randomSeed() } : { seedOn: v })}
                    label={s.seedLabel}
                    description={s.seedDesc}
                  />
                  {settings.seedOn && (
                    <div className="flex items-start gap-2">
                      <Input
                        type="number"
                        min={0}
                        max={MAX_SEED}
                        step={1}
                        inputMode="numeric"
                        dir="ltr"
                        aria-label={s.seedLabel}
                        value={settings.seed}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          update({ seed: Number.isFinite(n) ? n : 0 });
                        }}
                        error={seedOk ? undefined : s.seedInvalid}
                        wrapperClass="min-w-0 flex-1"
                      />
                      <Button size="icon" variant="outline" title={s.seedRandom} aria-label={s.seedRandom} onClick={() => update({ seed: randomSeed() })} icon={<Dices />} />
                    </div>
                  )}
                </div>
              )}
            </div>

            <ModelSelect kind="image" capability={mode} value={{ providerId: settings.providerId, model: settings.model }} onChange={(p) => update({ providerId: p.providerId, model: p.model })} />

            <div>
              <Button variant="primary" size="lg" block loading={submitting} disabled={Boolean(blocked)} onClick={() => void submit()} icon={<Sparkles />}>
                {s[MODE_ACTION[mode]]}
              </Button>
              <p role="status" className={cn('mt-2 flex items-start gap-1.5 text-xs leading-relaxed', blocked ? 'text-mist-400' : 'text-mist-500')}>
                {blocked ? (
                  <>
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-400" />
                    <span>{blocked}</span>
                  </>
                ) : (
                  s.goHint
                )}
              </p>
            </div>
          </Card>

          <div ref={gateRef} className="mt-4 scroll-mt-24">
            <ProviderGate kind="image" capability={mode} title={f('gateTitle', { mode: modeLabel })} description={s.gateDesc} />
          </div>
        </aside>

        {/* ── jobs · results · history (results first on mobile) ──────────── */}
        <section className="min-w-0 space-y-6 animate-fade-up order-first xl:order-none" style={{ animationDelay: '180ms' }}>
          <Card
            title={s.jobsTitle}
            actions={
              <>
                {activeJobs.length > 0 && (
                  <Badge tone="brand" dot>
                    {f('jobsActive', { n: activeJobs.length })}
                  </Badge>
                )}
                {hasFinished && (
                  <Button size="xs" variant="ghost" onClick={clearFinished}>
                    {s.clearDone}
                  </Button>
                )}
              </>
            }
          >
            {sortedJobs.length ? (
              <div className="grid gap-3 xl:grid-cols-2">
                {sortedJobs.map((job) => (
                  <JobCard key={job.id} job={job} assets={allAssets} onCancel={() => undefined} onRetry={(j) => void retry(j)} compact />
                ))}
              </div>
            ) : (
              <EmptyState compact icon={<Zap />} title={s.jobsEmpty} description={s.jobsEmptyDesc} />
            )}
          </Card>

          <Card
            title={s.results}
            description={s.resultsDesc}
            actions={sessionAssets.length > 0 && activeJobs.length > 0 ? <Badge tone="brand" dot>{f('jobsActive', { n: activeJobs.length })}</Badge> : null}
          >
            {sessionAssets.length ? (
              <AssetGrid assets={sessionAssets} onSelect={(a) => openLightbox(a, sessionAssets)} cols={3} />
            ) : activeJobs.length ? (
              <div className="flex flex-col items-center gap-5 rounded-2xl border border-dashed border-white/[0.08] bg-white/[0.015] px-6 py-10 text-center animate-fade-in">
                <div className="flex items-end gap-4">
                  {activeJobs.slice(0, 4).map((j, i) => (
                    <ProgressRing key={j.id} value={j.progress} size={i === 0 ? 76 : 48} stroke={i === 0 ? 6 : 4}>
                      <span className={cn('font-semibold tabular-nums text-white', i === 0 ? 'text-sm' : 'text-[11px]')}>{Math.round(j.progress)}%</span>
                    </ProgressRing>
                  ))}
                </div>
                <div>
                  <p className="font-display text-sm font-semibold text-mist-100">{s.processing}</p>
                  <p className="mt-1 text-xs text-mist-400">{activeJobs[0].stage || modeLabel}</p>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<ImagePlus />}
                title={s.resultsEmpty}
                description={s.resultsEmptyDesc}
                action={
                  <Button variant="outline" size="sm" onClick={focusPrompt}>
                    {s.ctaPrompt}
                  </Button>
                }
              />
            )}
          </Card>

          <HistoryPanel signal={historySignal} deleted={deleted} onOpen={openLightbox} />
        </section>
      </div>

      <Lightbox
        asset={lightbox?.asset ?? null}
        siblings={lightbox?.list ?? []}
        onClose={() => setLightbox(null)}
        onNavigate={(a) => setLightbox((cur) => (cur ? { asset: a, list: cur.list } : cur))}
        onReuse={reusePrompt}
        onVideo={useInVideo}
        onVariation={createVariation}
        onDelete={deleteAsset}
      />
    </div>
  );
}
