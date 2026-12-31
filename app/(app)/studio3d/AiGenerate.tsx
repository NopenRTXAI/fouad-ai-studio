/**
 * AI 3D generation panel: text → 3D / image → 3D through `POST /api/generate`
 * (kind '3d'), polled with `useJobs`. Nothing is simulated — without a connected
 * provider the shared `ProviderGate` is shown. Succeeded outputs can be added to the scene.
 */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Image as ImageIcon, Plus, Sparkles, X, Zap } from 'lucide-react';
import { AssetPicker } from '@/components/AssetPicker';
import { UploadButton } from '@/components/ui/Upload';
import { Badge, Button, ChipGroup, Skeleton, Textarea } from '@/components/ui';
import { JobCard } from '@/components/JobCard';
import { ModelSelect, ProviderGate, useProviders, type ProviderPick } from '@/components/ModelSelect';
import { useJobs } from '@/lib/hooks';
import { useI18n, useStrings } from '@/lib/i18n';
import { ApiClientError, api, errorMessage } from '@/lib/api';
import type { Asset, Job } from '@/lib/types';
import { cn } from '@/lib/cn';
import { useStudio } from './store';
import { addGeneratedOutput } from './actions';
import { S } from './strings';

type Mode3D = 'text_to_3d' | 'image_to_3d';
const MAX_JOBS_SHOWN = 6;

export function AiGenerate() {
  const { s } = useStrings(S);
  const { t } = useI18n();
  const projectId = useStudio((st) => st.project.id);

  const [mode, setMode] = useState<Mode3D>('text_to_3d');
  const [prompt, setPrompt] = useState('');
  const [input, setInput] = useState<Asset | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pick, setPick] = useState<ProviderPick>({ providerId: null, model: '' });
  const [jobIds, setJobIds] = useState<string[]>([]);
  const { jobs, assets } = useJobs(jobIds);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const [adding, setAdding] = useState<string | null>(null);

  const providers = useProviders('3d', mode);
  const hasProviders = Boolean(providers.data?.length);

  const submit = async (payload?: { mode: Mode3D; prompt: string; inputAssetIds: string[] }) => {
    if (busy) return;
    const modeNow = payload?.mode ?? mode;
    const text = (payload?.prompt ?? prompt).trim();
    const inputIds = payload?.inputAssetIds ?? (modeNow === 'image_to_3d' && input ? [input.id] : []);
    if (!text) {
      setError(s.promptRequired);
      return;
    }
    if (modeNow === 'image_to_3d' && !inputIds.length) {
      setError(s.imageRequired);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const d = await api.post<{ job: Job }>('/api/generate', {
        kind: '3d',
        mode: modeNow,
        prompt: text,
        inputAssetIds: inputIds,
        params: { aspect: '1:1' },
        ...(pick.providerId ? { providerId: pick.providerId, ...(pick.model ? { model: pick.model } : {}) } : {}),
        ...(projectId ? { projectId } : {}),
      });
      setJobIds((ids) => [d.job.id, ...ids].slice(0, MAX_JOBS_SHOWN));
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const retry = (job: Job) => {
    const capability = String(job.params.capability ?? job.params.mode);
    if (capability !== 'text_to_3d' && capability !== 'image_to_3d') return;
    const inputIds = Array.isArray(job.params.input_asset_ids) ? (job.params.input_asset_ids as unknown[]).filter((i): i is string => typeof i === 'string') : [];
    void submit({ mode: capability, prompt: String(job.params.user_prompt ?? job.params.prompt ?? ''), inputAssetIds: inputIds });
  };

  const addToScene = async (job: Job) => {
    setAdding(job.id);
    try {
      const obj = await addGeneratedOutput(job, assets);
      if (obj) setAdded((a) => ({ ...a, [job.id]: true }));
    } finally {
      setAdding(null);
    }
  };

  const outputs = Object.values(assets);
  const noProviderForMode = /provider/i.test(error ?? '');

  return (
    <section className="glass flex flex-col rounded-2xl">
      <header className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-semibold text-white">{s.aiTitle}</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-mist-500">{s.aiDesc}</p>
        </div>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500/30 to-accent-500/20 text-brand-300">
          <Sparkles className="h-4 w-4" />
        </span>
      </header>

      <div className="space-y-3 p-4">
        {providers.loading && (
          <div className="space-y-2" aria-busy="true">
            <p className="text-xs text-mist-500">{s.providersLoading}</p>
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        )}

        {!providers.loading && providers.error && (
          <div className="rounded-xl border border-danger-500/20 bg-danger-500/[0.06] p-3 text-xs text-danger-400">
            <p className="break-words">{providers.error}</p>
            <Button size="xs" variant="outline" className="mt-2" onClick={() => void providers.reload()}>
              {t('retry')}
            </Button>
          </div>
        )}

        {!providers.loading && !providers.error && <ProviderGate kind="3d" capability={mode} />}

        {!providers.loading && !providers.error && providers.data && (
          <div className={cn('space-y-3', !hasProviders && 'opacity-50')}>
            <ChipGroup
              columns={2}
              value={mode}
              onChange={(id) => {
                setMode(id);
                setError(null);
              }}
              options={[
                { id: 'text_to_3d', label: s.textTo3d, icon: <Sparkles /> },
                { id: 'image_to_3d', label: s.imageTo3d, icon: <ImageIcon /> },
              ]}
            />

            <Textarea label={s.promptLabel} value={prompt} onChange={(e) => { setPrompt(e.target.value); setError(null); }} placeholder={s.promptPlaceholder} rows={3} className="min-h-20" disabled={!hasProviders} />

            {mode === 'image_to_3d' && (
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.015] p-2.5">
                <p className="mb-2 text-xs font-medium text-mist-200">{s.referenceImage}</p>
                {input ? (
                  <div className="flex items-center gap-3">
                    <img src={input.url} alt={input.name} className="h-14 w-14 rounded-lg border border-white/10 object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-mist-100" title={input.name}>
                        {input.name}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <UploadButton accept="image/*" kind="image" projectId={projectId} label={s.changeReference} variant="outline" size="xs" onUploaded={setInput} />
                        <Button size="xs" variant="ghost" onClick={() => setPickerOpen(true)}>
                          {t('search')}
                        </Button>
                        <Button size="xs" variant="ghost" icon={<X />} onClick={() => setInput(null)}>
                          {t('delete')}
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <UploadButton accept="image/*" kind="image" projectId={projectId} label={s.chooseReference} variant="outline" size="xs" onUploaded={setInput} />
                    <Button size="xs" variant="ghost" icon={<ImageIcon />} onClick={() => setPickerOpen(true)}>
                      {t('search')}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {hasProviders && <ModelSelect kind="3d" capability={mode} value={pick} onChange={setPick} />}

            {error && (
              <div className={cn('rounded-xl border p-3 text-xs leading-relaxed', noProviderForMode ? 'border-warning-400/20 bg-warning-400/[0.06] text-warning-400' : 'border-danger-500/20 bg-danger-500/[0.06] text-danger-400')}>
                <p className="break-words">{error}</p>
                {noProviderForMode && (
                  <Link href="/models" className="mt-1.5 inline-flex items-center gap-1 text-accent-300 hover:underline">
                    <Zap className="h-3 w-3" /> {t('connectProvider')}
                  </Link>
                )}
              </div>
            )}

            <Button variant="primary" block icon={<Sparkles />} loading={busy} disabled={!hasProviders} onClick={() => void submit()}>
              {busy ? s.queuing : s.generate}
            </Button>
          </div>
        )}
      </div>

      {jobIds.length > 0 && (
        <div className="border-t border-white/[0.06] p-4">
          <p className="mb-2 text-[10px] font-semibold tracking-[0.18em] text-mist-500 uppercase">{s.recentGenerations}</p>
          <div className="space-y-3">
            {jobs.map((job) => (
              <div key={job.id} className="space-y-2">
                <JobCard job={job} assets={outputs} compact onCancel={() => setJobIds((ids) => ids.filter((id) => id !== job.id))} onRetry={(j) => retry(j)} />
                {job.status === 'succeeded' && (
                  <div className="flex items-center justify-between gap-2">
                    <Button size="xs" variant="primary" icon={<Plus />} loading={adding === job.id} onClick={() => void addToScene(job)}>
                      {added[job.id] ? s.addAgain : s.addToScene}
                    </Button>
                    {added[job.id] && <Badge tone="success" dot>{s.added}</Badge>}
                  </div>
                )}
              </div>
            ))}
            {jobs.length === 0 && <p className="text-xs text-mist-500">{s.noGenerations}</p>}
          </div>
        </div>
      )}

      <AssetPicker open={pickerOpen} onClose={() => setPickerOpen(false)} onPick={(a) => setInput(a)} kinds={['image']} title={s.referenceImage} selectLabel={s.chooseReference} />
    </section>
  );
}
