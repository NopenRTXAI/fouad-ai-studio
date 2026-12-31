'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Eye, EyeOff, KeyRound, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { Badge, Button, Card, ConfirmDialog, Input, Select, Skeleton, Textarea, useToast } from '@/components/ui';
import { ProviderFormModal } from '@/components/ProviderManager';
import { PageHeader } from '@/components/Shell';
import { api, errorMessage, timeAgo } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { useI18n, useStrings } from '@/lib/i18n';
import type { AdapterMeta, ORModel, OpenRouterStatus, Provider, ProviderKind, SystemStatus, UsageInfo } from '@/lib/types';
import { API } from './strings';

const DEFAULT_MODEL = 'z-ai/glm-5.3:free';
const KIND_LABEL: Record<ProviderKind, string> = { image: 'Image', video: 'Video', audio: 'Audio', '3d': '3D' };

export default function ApiSettingsPage() {
  const { lang, s } = useStrings(API);
  const { t } = useI18n();
  const toast = useToast();
  const state = useAsync(() => api.get<{ status: OpenRouterStatus; usage: UsageInfo | null }>('/api/settings/openrouter'), []);
  const catalog = useAsync(() => api.get<{ models: ORModel[] }>('/api/settings/openrouter/models'), []);
  const providers = useAsync(() => api.get<{ providers: Provider[]; adapters: AdapterMeta[]; capabilityLabels: Record<string, string> }>('/api/providers'), []);
  const system = useAsync(() => api.get<SystemStatus>('/api/system/status'), []);
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; latencyMs?: number } | null>(null);
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [custom, setCustom] = useState('');
  const [fallbacks, setFallbacks] = useState('');
  const [savingModel, setSavingModel] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const status = state.data?.status;
  const usage = state.data?.usage;

  useEffect(() => {
    if (!status) return;
    setModel(status.model || DEFAULT_MODEL);
    setCustom(status.customModel || '');
    setFallbacks(status.fallbacks.join('\n'));
  }, [status?.model, status?.customModel, status?.fallbacks]);

  const resolvedModel = model === 'custom' ? custom.trim() : model;
  const brainModels = (catalog.data?.models ?? []).filter((m) => m.outputModalities.includes('text') && !m.outputModalities.includes('image'));
  const options = brainModels.map((m) => ({ value: m.id, label: `${m.id}${m.pricing.prompt === 0 && m.pricing.completion === 0 ? ` · ${s.free}` : ''}` }));
  if (resolvedModel && !options.some((o) => o.value === resolvedModel) && model !== 'custom') options.unshift({ value: resolvedModel, label: resolvedModel });

  const saveKey = async () => {
    if (!key.trim()) return;
    setSaving(true);
    try {
      await api.put('/api/settings/openrouter', { apiKey: key.trim() });
      toast.success(s.keySaved);
      setKey('');
      setShow(false);
      setTestResult(null);
      void state.reload(true);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const r = await api.post<{ result: { ok: boolean; message: string; latencyMs?: number } }>('/api/settings/openrouter/test', { ...(key.trim() ? { apiKey: key.trim() } : {}), model: resolvedModel });
      setTestResult(r.result);
      void state.reload(true);
    } catch (e) {
      setTestResult({ ok: false, message: errorMessage(e) });
    } finally {
      setTesting(false);
    }
  };

  const saveModel = async () => {
    if (model === 'custom' && !custom.trim()) {
      toast.error(s.requiredModel);
      return;
    }
    setSavingModel(true);
    try {
      await api.put('/api/settings/openrouter', { model, customModel: custom.trim(), fallbacks: fallbacks.split('\n').map((l) => l.trim()).filter(Boolean) });
      toast.success(s.modelSaved);
      void state.reload(true);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingModel(false);
    }
  };

  const last = status?.lastTest;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={s.eyebrow} title={s.title} subtitle={s.subtitle} />

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card title={s.openrouter} actions={<Link href="/models"><Button size="sm" variant="outline">{s.manage}</Button></Link>}>
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="me-1 text-xs font-medium text-mist-300">{s.status}</p>
                <Badge tone={status?.configured ? 'success' : 'warning'} dot>{status?.configured ? s.configured : s.notConfigured}</Badge>
                {status?.source && <Badge tone="neutral">{status.source === 'db' ? s.sourceSaved : s.sourceEnv}</Badge>}
                {status?.configured && <Badge tone="neutral" icon={<KeyRound />}><span dir="ltr">{status.maskedKey}</span></Badge>}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label={s.endpoint} value={status?.baseUrl ?? 'https://openrouter.ai/api/v1'} readOnly dir="ltr" className="opacity-70" wrapperClass="sm:col-span-2" />
                <Input
                  label={s.apiKey}
                  type={show ? 'text' : 'password'}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder={status?.configured ? s.placeholderReplace : s.placeholderNew}
                  dir="ltr"
                  autoComplete="off"
                  hint={s.apiKeyHint}
                  wrapperClass="sm:col-span-2"
                  right={
                    <button type="button" onClick={() => setShow((v) => !v)} aria-label={s.show} className="cursor-pointer text-mist-500 hover:text-white">
                      {show ? <EyeOff /> : <Eye />}
                    </button>
                  }
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" loading={saving} disabled={!key.trim()} onClick={saveKey}>{status?.configured ? s.replace : s.save}</Button>
                <Button variant="outline" loading={testing} onClick={test} disabled={!key.trim() && !status?.configured}>{s.test}</Button>
                {status?.source === 'db' && <Button variant="danger" onClick={() => setConfirmDelete(true)}>{s.delete}</Button>}
                {!key.trim() && status?.configured && <span className="self-center text-[11px] text-mist-500">{s.placeholderReplace.toLowerCase()}</span>}
                {key.trim() && <span className="self-center text-[11px] text-mist-500">{s.typedNote}</span>}
              </div>
              {(testResult || last) && (
                <div className={`rounded-xl border p-3 text-xs ${testResult ? (testResult.ok ? 'border-success-500/30 bg-success-500/10 text-success-400' : 'border-danger-500/30 bg-danger-500/10 text-danger-400') : last?.ok ? 'border-success-500/30 bg-success-500/10 text-success-400' : 'border-danger-500/30 bg-danger-500/10 text-danger-400'}`}>
                  <p className="flex items-center gap-2 font-medium">
                    {testResult ? testResult.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" /> : last?.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                    {testResult ? (testResult.ok ? s.testOk : s.testFail) : `${s.lastTest}: ${last?.ok ? s.testOk : s.testFail}`}
                    {testResult?.latencyMs ? ` · ${testResult.latencyMs} ms` : last?.latencyMs && !testResult ? ` · ${last.latencyMs} ms` : ''}
                  </p>
                  <p className="mt-1 break-words opacity-90" dir="auto">{testResult?.message ?? last?.message ?? last?.error}</p>
                  {!testResult && last?.at && <p className="mt-1 opacity-70">{timeAgo(last.at, lang)}</p>}
                </div>
              )}
            </div>
          </Card>

          <Card title={s.model}>
            <div className="space-y-4">
              <Select label={s.model} value={model} onChange={(e) => setModel(e.target.value)} options={[...options, { value: 'custom', label: s.custom }]} hint={s.modelHint} />
              {model === 'custom' && <Input label={s.customModel} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={DEFAULT_MODEL} dir="ltr" />}
              <Textarea label={s.fallbacks} value={fallbacks} onChange={(e) => setFallbacks(e.target.value)} rows={3} hint={s.fallbacksHint} dir="ltr" className="font-mono text-xs" />
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" loading={savingModel} onClick={saveModel}>{s.saveModel}</Button>
                {resolvedModel && <Badge tone="accent">→ {resolvedModel}</Badge>}
              </div>
            </div>
          </Card>

          <Card title={s.security}>
            <ul className="space-y-2">
              {s.securityPoints.map((p) => (
                <li key={p} className="flex items-start gap-2 text-xs leading-relaxed text-mist-200"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success-400" />{p}</li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title={s.usage} description={s.usageHint} actions={<Button size="iconSm" variant="ghost" onClick={() => void state.reload()} aria-label={s.refresh}><RefreshCw /></Button>}>
            {state.loading ? <Skeleton className="h-28 w-full" /> : usage ? (
              <div className="grid grid-cols-2 gap-3">
                <Cell label={s.label} value={usage.label ?? '—'} mono />
                <Cell label={s.creditsUsed} value={usage.usage !== null ? usage.usage.toFixed(2) : '—'} />
                <Cell label={s.limit} value={usage.limit !== null ? usage.limit.toFixed(2) : s.unlimited} />
                <Cell label={s.remaining} value={usage.limitRemaining !== null ? usage.limitRemaining.toFixed(2) : '—'} />
                <Badge tone={usage.isFreeTier ? 'accent' : 'success'} className="col-span-2 justify-center py-1">{usage.isFreeTier === null ? '—' : usage.isFreeTier ? s.freeTier : s.paidTier}</Badge>
              </div>
            ) : (
              <p className="text-xs text-mist-500">{s.unavailable}</p>
            )}
          </Card>

          <Card title={s.providers} description={s.providersHint} actions={<Link href="/models"><Button size="sm" variant="outline">{s.manage}</Button></Link>}>
            {providers.loading ? <Skeleton className="h-20 w-full" /> : providers.data?.providers.length ? (
              <ul className="space-y-1.5">
                {providers.data.providers.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] px-3 py-2 text-xs">
                    <span className="truncate text-mist-100">{p.name}</span>
                    <Badge tone={p.enabled ? 'success' : 'neutral'}>{KIND_LABEL[p.kind]}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-mist-500">{s.none}</p>
            )}
            <Button size="sm" variant="outline" className="mt-3" onClick={() => setFormOpen(true)}>+ {s.add}</Button>
          </Card>

          <Card title={s.system}>
            <dl className="space-y-2 text-xs">
              <Row k={s.ffmpeg} v={system.data?.ffmpeg ? `${system.data.ffmpegVersion ?? s.available}` : s.missing} ok={system.data?.ffmpeg} />
              <Row k={s.worker} v={system.data?.worker ? s.online : s.offline} ok={system.data?.worker} />
              <Row k={s.node} v={system.data?.nodeVersion ?? '…'} />
              <Row k={s.dataDir} v={system.data?.dataDir ?? '…'} mono />
            </dl>
          </Card>
        </div>
      </div>

      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title={s.delete} message={s.deleteMsg} confirmLabel={s.delete} cancelLabel={t('cancel')} onConfirm={async () => { await api.del('/api/settings/openrouter'); toast.success(s.keyDeleted); setTestResult(null); void state.reload(true); }} />
      <ProviderFormModal open={formOpen} onClose={() => setFormOpen(false)} adapters={providers.data?.adapters ?? []} capabilityLabels={providers.data?.capabilityLabels ?? {}} initial={null} defaultKind="image" onSaved={() => void providers.reload(true)} />
    </div>
  );
}

function Cell({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-ink-900/60 p-3">
      <p className="text-[10px] tracking-wider text-mist-500 uppercase">{label}</p>
      <p className={`mt-1 truncate font-medium text-mist-100 ${mono ? 'font-mono text-xs' : 'font-display text-base'}`} dir="ltr" title={value}>{value}</p>
    </div>
  );
}

function Row({ k, v, ok, mono }: { k: string; v: string; ok?: boolean; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-mist-400">{k}</dt>
      <dd className={`truncate text-mist-100 ${mono ? 'font-mono text-[10px]' : ''}`} dir="ltr" title={v}>
        {ok !== undefined && <span className={`me-1.5 inline-block h-1.5 w-1.5 rounded-full ${ok ? 'bg-success-400' : 'bg-danger-400'}`} />}
        {v}
      </dd>
    </div>
  );
}
