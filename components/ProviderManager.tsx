'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, ListChecks, Pencil, RefreshCw, Trash2, XCircle } from 'lucide-react';
import { Badge, Button, ConfirmDialog, Input, Modal, Select, Textarea, Toggle, useToast, type BadgeTone } from '@/components/ui';
import { api, errorMessage, timeAgo } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { AdapterMeta, Capability, Provider, ProviderKind } from '@/lib/types';
import { cn } from '@/lib/cn';

const P = {
  en: {
    add: 'Add provider', edit: 'Edit provider', adapter: 'Adapter', kind: 'Output kind', name: 'Display name', endpoint: 'API endpoint', apiKey: 'API key', apiKeyHint: 'Stored encrypted (AES-256-GCM) on the server. Leave empty to keep the current key.', noKeyNeeded: 'This provider needs no key — it works right away.', show: 'Show key', test: 'Test connection', save: 'Save provider', saved: 'Provider saved', testOk: 'Connection OK', testFail: 'Connection failed', delete: 'Delete provider', deleteMsg: 'The provider and its stored key are removed. Existing assets and jobs are kept.', enabled: 'Enabled', disabled: 'Disabled', lastTest: 'Last test', never: 'Never tested', keySet: 'Key saved', keyMissing: 'No key', models: 'Models', manage: 'Manage', fields: 'Model settings', chooseAdapter: 'Choose a provider type…', capabilityOff: '{cap} — empty disables this capability',
  },
  ar: {
    add: 'إضافة مزوّد', edit: 'تعديل المزوّد', adapter: 'المحوّل', kind: 'نوع الإخراج', name: 'الاسم الظاهر', endpoint: 'نقطة API', apiKey: 'مفتاح API', apiKeyHint: 'يُخزَّن مشفّراً (AES-256-GCM) على الخادم. اتركه فارغاً للإبقاء على المفتاح الحالي.', noKeyNeeded: 'هذا المزوّد لا يحتاج مفتاحاً — يعمل مباشرة.', show: 'إظهار المفتاح', test: 'اختبار الاتصال', save: 'حفظ المزوّد', saved: 'تم حفظ المزوّد', testOk: 'الاتصال ناجح', testFail: 'فشل الاتصال', delete: 'حذف المزوّد', deleteMsg: 'يُحذف المزوّد ومفتاحه المخزّن. تبقى الأصول والمهام الحالية.', enabled: 'مفعّل', disabled: 'معطّل', lastTest: 'آخر اختبار', never: 'لم يُختبر', keySet: 'المفتاح محفوظ', keyMissing: 'لا مفتاح', models: 'النماذج', manage: 'إدارة', fields: 'إعدادات النموذج', chooseAdapter: 'اختر نوع المزوّد…', capabilityOff: '{cap} — فارغ يعطّل هذه القدرة',
  },
} as const;

const KIND_LABEL: Record<ProviderKind, string> = { image: 'Image', video: 'Video', audio: 'Audio', '3d': '3D' };

/** Card summarising a connected provider with test / edit / models / enable / delete actions. */
export function ProviderCard({ provider, capabilityLabels, onEdit, onChanged }: { provider: Provider; capabilityLabels: Partial<Record<Capability, string>>; onEdit: () => void; onChanged: () => void }) {
  const { lang, t } = useI18n();
  const toast = useToast();
  const s = P[lang];
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [models, setModels] = useState<string[] | null>(null);
  const caps = Object.keys(provider.config).filter((k) => k.startsWith('model') && String(provider.config[k]).trim());
  const needsKey = provider.adapter !== 'pollinations';

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast.error(s.testFail, e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="glass flex flex-col gap-3 rounded-2xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-sm font-semibold text-white">{provider.name}</p>
            <Badge tone="accent">{KIND_LABEL[provider.kind]}</Badge>
            <Badge tone={provider.enabled ? 'success' : 'neutral'}>{provider.enabled ? s.enabled : s.disabled}</Badge>
          </div>
          <p className="mt-0.5 text-[11px] text-mist-500" dir="ltr">{provider.adapter}</p>
          {caps.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {caps.map((k) => {
                const cap: Capability = k === 'model' ? (provider.kind === 'video' ? 'text_to_video' : 'generate') : (k.slice(6) as Capability);
                return (
                  <Badge key={k} tone="neutral" className="max-w-full">
                    <span className="truncate" dir="ltr">{capabilityLabels[cap] ?? cap}</span>
                  </Badge>
                );
              })}
            </div>
          )}
        </div>
        {needsKey && (
          <Badge tone={provider.hasKey ? 'success' : 'warning'} icon={<KeyRound />}>
            {provider.hasKey ? s.keySet : s.keyMissing}
          </Badge>
        )}
      </div>
      <p className="text-[11px] text-mist-500" dir="ltr">
        {s.lastTest}: {provider.lastTestAt ? timeAgo(provider.lastTestAt, lang) : s.never}
        {provider.baseUrl && <> · {provider.baseUrl}</>}
      </p>
      {provider.lastError && <p className="rounded-lg border border-danger-500/20 bg-danger-500/[0.06] px-2 py-1 text-[11px] break-words text-danger-400" dir="auto">{provider.lastError}</p>}
      {models && (
        <div className="max-h-48 overflow-y-auto rounded-xl border border-white/[0.06] bg-ink-900/60 p-2 text-[11px] text-mist-300">
          {models.length ? models.slice(0, 200).map((m) => <div key={m} className="truncate" dir="ltr">{m}</div>) : '—'}
        </div>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="outline" loading={busy === 'test'} icon={<RefreshCw />} onClick={() => void run('test', async () => { const r = await api.post<{ result: { ok: boolean; message: string } }>(`/api/providers/${provider.id}/test`); if (r.result.ok) toast.success(s.testOk, r.result.message); else toast.error(s.testFail, r.result.message); onChanged(); })}>
          {s.test}
        </Button>
        <Button size="sm" variant="ghost" icon={<Pencil />} onClick={onEdit}>{s.edit}</Button>
        <Button size="sm" variant="ghost" icon={<ListChecks />} onClick={() => void run('models', async () => { const r = await api.get<{ models: string[]; error?: string }>(`/api/providers/${provider.id}/models`); setModels(r.models ?? []); if (r.error) toast.warning(r.error); })}>
          {s.models}
        </Button>
        <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => setConfirm(true)}>{t('delete')}</Button>
        <span className="ms-auto">
          <Toggle checked={provider.enabled} onChange={(v) => void run('toggle', async () => { await api.patch(`/api/providers/${provider.id}`, { enabled: v }); onChanged(); })} />
        </span>
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title={s.delete} message={s.deleteMsg} confirmLabel={t('delete')} cancelLabel={t('cancel')} onConfirm={async () => { await api.del(`/api/providers/${provider.id}`); onChanged(); }} />
    </div>
  );
}

/** Modal form to add or edit a provider; the configuration can be tested before saving. */
export function ProviderFormModal({ open, onClose, adapters, capabilityLabels, initial, defaultKind, onSaved }: { open: boolean; onClose: () => void; adapters: AdapterMeta[]; capabilityLabels: Partial<Record<Capability, string>>; initial?: Provider | null; defaultKind?: ProviderKind; onSaved: (p: Provider) => void }) {
  const { lang, t } = useI18n();
  const toast = useToast();
  const s = P[lang];
  const [adapterId, setAdapterId] = useState('');
  const [kind, setKind] = useState<ProviderKind>('image');
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [config, setConfig] = useState<Record<string, string>>({});
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const adapter = adapters.find((a) => a.id === adapterId);
  const keyless = adapter?.id === 'pollinations';

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setApiKey('');
    setShowKey(false);
    if (initial) {
      setAdapterId(initial.adapter);
      setKind(initial.kind);
      setName(initial.name);
      setBaseUrl(initial.baseUrl);
      setConfig(initial.config as Record<string, string>);
      return;
    }
    const wanted = defaultKind ?? 'image';
    const first = adapters.find((a) => a.kinds.includes(wanted)) ?? adapters[0];
    if (first) {
      setAdapterId(first.id);
      setKind(first.kinds.includes(wanted) ? wanted : first.kinds[0]);
      setName(first.label);
      setBaseUrl(first.defaults.baseUrl ?? '');
      setConfig(first.defaults.config ?? {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial, defaultKind]);

  const onAdapter = (id: string) => {
    const a = adapters.find((x) => x.id === id);
    setAdapterId(id);
    setResult(null);
    if (!a) return;
    setKind(a.kinds[0]);
    setName(a.label);
    setBaseUrl(a.defaults.baseUrl ?? '');
    setConfig(a.defaults.config ?? {});
  };

  const payload = () => ({ adapter: adapterId, kind, baseUrl: baseUrl.trim(), config, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}), ...(initial ? { providerId: initial.id } : {}) });

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const r = await api.post<{ result: { ok: boolean; message: string } }>('/api/providers/test', payload());
      setResult(r.result);
    } catch (e) {
      setResult({ ok: false, message: errorMessage(e) });
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    if (!adapterId || !name.trim()) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = { name: name.trim(), baseUrl: baseUrl.trim(), config, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}), ...(initial ? { enabled: initial.enabled } : {}) };
      const r = initial ? await api.patch<{ provider: Provider }>(`/api/providers/${initial.id}`, body) : await api.post<{ provider: Provider }>('/api/providers', { ...payload(), name: name.trim() });
      toast.success(s.saved, r.provider.name);
      onSaved(r.provider);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={initial ? s.edit : s.add} size="lg" footer={<><Button variant="ghost" onClick={onClose}>{t('cancel')}</Button><Button variant="outline" loading={testing} onClick={test} disabled={!adapterId}>{s.test}</Button><Button variant="primary" loading={saving} onClick={save} disabled={!adapterId || !name.trim() || saving}>{s.save}</Button></>}>
      <div className="space-y-4">
        <Select label={s.adapter} value={adapterId} onChange={(e) => onAdapter(e.target.value)} options={[{ value: '', label: s.chooseAdapter }, ...adapters.map((a) => ({ value: a.id, label: a.label }))]} disabled={Boolean(initial)} />
        {adapter && <p className="-mt-2 text-xs leading-relaxed text-mist-500">{adapter.description}</p>}
        {adapter && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label={s.kind} value={kind} onChange={(e) => setKind(e.target.value as ProviderKind)} options={adapter.kinds.map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
            <Input label={s.name} value={name} onChange={(e) => setName(e.target.value)} required />
            <Input label={s.endpoint} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://" dir="ltr" wrapperClass="sm:col-span-2" />
            {!keyless && (
              <Input
                label={s.apiKey}
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={initial?.hasKey ? initial.keyHint : 'sk-…'}
                dir="ltr"
                hint={s.apiKeyHint}
                wrapperClass="sm:col-span-2"
                right={
                  <button type="button" onClick={() => setShowKey((v) => !v)} aria-label={s.show} className="cursor-pointer text-mist-500 hover:text-white">
                    {showKey ? <EyeOff /> : <Eye />}
                  </button>
                }
              />
            )}
            {keyless && <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs text-mist-300 sm:col-span-2">{s.noKeyNeeded}</p>}
            {adapter.fields.length > 0 && (
              <div className="space-y-3 sm:col-span-2">
                <p className="text-xs font-medium text-mist-300">{s.fields}</p>
                {adapter.fields.map((f) => {
                  const v = config[f.key] ?? '';
                  if (f.type === 'select') return <Select key={f.key} label={f.label} value={v} onChange={(e) => setConfig((c) => ({ ...c, [f.key]: e.target.value }))} options={f.options} hint={f.help} />;
                  if (f.type === 'toggle') return <Toggle key={f.key} checked={v === 'true'} onChange={(on) => setConfig((c) => ({ ...c, [f.key]: String(on) }))} label={f.label} description={f.help} />;
                  const capLabel = f.key.startsWith('model_') && !v ? capabilityLabels[f.key.slice(6) as Capability] : undefined;
                  if (f.key === 'input_overrides') return <Textarea key={f.key} label={f.label} rows={2} value={v} onChange={(e) => setConfig((c) => ({ ...c, [f.key]: e.target.value }))} placeholder={f.placeholder} hint={f.help} dir="ltr" className="font-mono text-xs" />;
                  return <Input key={f.key} label={f.label} value={v} onChange={(e) => setConfig((c) => ({ ...c, [f.key]: e.target.value }))} placeholder={f.placeholder} hint={f.help ?? (capLabel ? lang === 'en' ? `${capLabel} — leave empty to disable this capability` : `${capLabel} — اتركه فارغاً لتعطيل هذه القدرة` : undefined)} required={f.required} dir="ltr" />;
                })}
              </div>
            )}
          </div>
        )}
        {result && (
          <div className={cn('flex items-start gap-2 rounded-xl border px-3 py-2 text-xs', result.ok ? 'border-success-500/30 bg-success-500/10 text-success-400' : 'border-danger-500/30 bg-danger-500/10 text-danger-400')}>
            {result.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}
            <span className="break-words" dir="auto">
              <span className="font-semibold">{result.ok ? s.testOk : s.testFail}: </span>
              {result.message}
            </span>
          </div>
        )}
      </div>
    </Modal>
  );
}
