'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Card, EmptyState, InlineSelect, Input, Skeleton, useToast } from '@/components/ui';
import { providerCaps } from '@/components/ModelSelect';
import { ProviderCard, ProviderFormModal } from '@/components/ProviderManager';
import { PageHeader } from '@/components/Shell';
import { api, errorMessage } from '@/lib/api';
import { useAsync, useDebounced } from '@/lib/hooks';
import { useStrings } from '@/lib/i18n';
import type { AdapterMeta, Capability, ORModel, OpenRouterStatus, Provider, ProviderKind } from '@/lib/types';
import { MODELS } from './strings';
import { cn } from '@/lib/cn';

const KINDS: ProviderKind[] = ['video', 'image', 'audio', '3d'];
const KINDS_FOR_ADAPTER: Record<string, ProviderKind> = { 'openai-videos': 'video', 'openai-images': 'image', 'openrouter-images': 'image', pollinations: 'image' };

interface ProvidersResponse {
  providers: Provider[];
  adapters: AdapterMeta[];
  capabilityLabels: Record<Capability, string>;
  kindLabels: Record<ProviderKind, string>;
}

type Sort = 'id' | 'price' | 'ctx';

export default function ModelsPage() {
  const { lang, s, f } = useStrings(MODELS);
  const toast = useToast();
  const [kindParam, setKindParam] = useState<string | null>(null);
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get('kind');
    setKindParam(k);
    if (k) document.getElementById(k === '3d' ? '3d' : k)?.scrollIntoView({ block: 'start' });
  }, []);
  const data = useAsync(() => api.get<ProvidersResponse>('/api/providers'), []);
  const or = useAsync(() => api.get<{ status: OpenRouterStatus }>('/api/settings/openrouter'), []);
  const catalog = useAsync(() => api.get<{ models: ORModel[] }>('/api/settings/openrouter/models'), []);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('id');
  const [showAll, setShowAll] = useState(false);
  const [form, setForm] = useState<{ open: boolean; initial: Provider | null; kind?: ProviderKind }>({ open: false, initial: null });
  const dq = useDebounced(q, 250).toLowerCase();

  const providers = data.data?.providers ?? [];
  const adapters = data.data?.adapters ?? [];
  const capabilityLabels = data.data?.capabilityLabels ?? ({} as Record<Capability, string>);
  const kindLabels = data.data?.kindLabels ?? ({} as Record<ProviderKind, string>);
  const status = or.data?.status;

  const reload = (silent = true) => {
    void data.reload(silent);
    void or.reload(silent);
  };

  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || -1);
  const free = (m: ORModel) => num(m.pricing.prompt) === 0 && num(m.pricing.completion) === 0;
  /** OpenRouter prices are USD per token → shown per million tokens. */
  const price = (v: unknown) => { const n = num(v); if (n < 0) return '—'; if (n === 0) return '$0'; const perM = n * 1e6; return `$${perM < 0.01 ? perM.toFixed(4) : perM.toFixed(2)}`; };
  const ctx = (c: number) => (c >= 1e6 ? `${(c / 1e6).toFixed(c % 1e6 ? 1 : 0)}M` : c >= 1000 ? `${Math.round(c / 1000)}k` : String(c));
  const rows = useMemo(() => {
    const list = (catalog.data?.models ?? []).filter((m) => !dq || m.id.toLowerCase().includes(dq) || m.name.toLowerCase().includes(dq));
    const price = (m: ORModel) => (num(m.pricing.prompt) < 0 ? 999 : num(m.pricing.prompt) + num(m.pricing.completion));
    return [...list].sort((a, b) => (sort === 'id' ? a.id.localeCompare(b.id) : sort === 'price' ? price(a) - price(b) : b.contextLength - a.contextLength));
  }, [catalog.data, dq, sort]);

  const setBrain = async (id: string) => {
    try {
      await api.put('/api/settings/openrouter', { model: id });
      toast.success(s.brainSet, id);
      void or.reload(true);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const setImageModel = async (id: string) => {
    try {
      const existing = providers.find((p) => p.adapter === 'openrouter-images');
      if (existing) await api.patch(`/api/providers/${existing.id}`, { config: { model: id }, enabled: true });
      else await api.post('/api/providers', { adapter: 'openrouter-images', kind: 'image', name: 'OpenRouter Images', config: { model: id } });
      toast.success(s.imageModelSet, id);
      reload();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const coverage = useMemo(() => {
    const caps = new Map<Capability, string[]>();
    for (const p of providers) {
      if (!p.enabled) continue;
      for (const c of providerCaps(p)) caps.set(c as Capability, [...(caps.get(c as Capability) ?? []), p.name]);
    }
    return (Object.keys(capabilityLabels) as Capability[]).map((c) => ({ cap: c, label: capabilityLabels[c] ?? c, via: caps.get(c) ?? [] }));
  }, [providers, capabilityLabels]);



  return (
    <div className="space-y-6">
      <PageHeader eyebrow={s.eyebrow} title={s.title} subtitle={s.subtitle} actions={<Button variant="outline" onClick={() => { void catalog.reload(); void data.reload(); }}>{s.refresh}</Button>} />

      {/* Text AI */}
      <Card title={s.textAi} actions={<Link href="/settings/api"><Button size="sm" variant="outline">{s.openSettings}</Button></Link>}>
        {or.loading && !status ? <Skeleton className="h-16 w-full" /> : status ? (
          <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={status.configured ? 'success' : 'warning'} dot>{status.configured ? s.configured : s.notConfigured}</Badge>
                {status.source && <Badge tone="neutral">{status.source === 'db' ? s.sourceSaved : s.sourceEnv}</Badge>}
              </div>
              <p className="text-xs text-mist-400">{s.brainModel}</p>
              <p className="truncate rounded-xl border border-white/[0.07] bg-ink-900/60 px-3 py-2 text-sm text-mist-100" dir="ltr">{status.model === 'custom' ? status.customModel : status.model}</p>
              <p className="text-xs text-mist-400">{s.fallbacks}</p>
              <div className="flex flex-wrap gap-1.5">
                {status.fallbacks.length ? status.fallbacks.map((m) => <Badge key={m} tone="info" className="font-mono">{m}</Badge>) : <span className="text-xs text-mist-500">—</span>}
              </div>
              {!status.configured && <p className="text-xs text-warning-400">{s.noKey}</p>}
            </div>
            <div>
              <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.searchModels} wrapperClass="sm:w-80" left={<span className="text-xs">⌕</span>} />
                <InlineSelect value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="sm:w-56">
                  <option value="id">{s.byId}</option>
                  <option value="price">{s.byPrice}</option>
                  <option value="ctx">{s.byCtx}</option>
                </InlineSelect>
                <p className="text-[11px] text-mist-500">{rows.length}</p>
              </div>
              {catalog.loading ? <Skeleton className="h-64 w-full" /> : rows.length === 0 ? <EmptyState compact icon={<span />} title={s.catalogEmpty} /> : (
                <div className="overflow-x-auto rounded-xl border border-white/[0.06]">
                  <table className="w-full text-xs">
                    <thead className="bg-ink-900/80 text-[10px] tracking-wider text-mist-400 uppercase">
                      <tr>
                        <th className="px-3 py-2 text-start font-medium">Model</th>
                        <th className="px-3 py-2 text-end font-medium">{s.ctx}</th>
                        <th className="px-3 py-2 text-end font-medium">{s.perM} ({s.in}/{s.out})</th>
                        <th className="px-3 py-2 font-medium" />
                      </tr>
                    </thead>
                    <tbody>
                      {(showAll ? rows : rows.slice(0, 60)).map((m) => (
                        <tr key={m.id} className="border-t border-white/[0.04] transition hover:bg-white/[0.03]">
                          <td className="px-3 py-2">
                            <p className="font-mono text-mist-100" dir="ltr">{m.id}</p>
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              {free(m) && <Badge tone="success">{s.free}</Badge>}
                              {m.outputModalities.includes('image') && <Badge tone="brand">{s.imageOut}</Badge>}
                              {status.model === m.id && <Badge tone="accent">★ {s.brainModel}</Badge>}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-end tabular-nums text-mist-300">{ctx(m.contextLength)}</td>
                          <td className="px-3 py-2 text-end tabular-nums text-mist-300" dir="ltr">{price(m.pricing.prompt)} / {price(m.pricing.completion)}</td>
                          <td className="px-3 py-2">
                            <div className="flex justify-end gap-1.5">
                              <Button size="xs" variant="ghost" onClick={() => void setBrain(m.id)} disabled={status.model === m.id}>{s.setBrain}</Button>
                              {m.outputModalities.includes('image') && <Button size="xs" variant="outline" onClick={() => void setImageModel(m.id)}>{s.setImageModel}</Button>}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {rows.length > 60 && !showAll && <Button size="sm" variant="ghost" className="mt-2" onClick={() => setShowAll(true)}>{f('showAll', { n: rows.length })}</Button>}
            </div>
          </div>
        ) : or.error ? <p className="text-xs text-danger-400">{or.error}</p> : null}
      </Card>

      {/* Media providers */}
      <section id="media">
        <h2 className="mb-3 font-display text-sm font-semibold text-mist-200">{s.media} <span className="ms-1 text-xs font-normal text-mist-500">{f('total', { n: providers.length })}</span></h2>
        {data.loading ? <Skeleton className="h-40 w-full" /> : (
          <div className="space-y-5">
            {KINDS.map((k) => {
              const list = providers.filter((p) => p.kind === k);
              const ready = list.filter((p) => p.enabled).length;
              const anchor = k === '3d' ? '3d' : k;
              return (
                <div key={k} id={anchor} className={cn('scroll-mt-20 rounded-2xl border p-4', kindParam === anchor ? 'border-brand-400/40 bg-brand-500/[0.04]' : 'border-white/[0.06] bg-white/[0.015]')}>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge tone={ready ? 'success' : 'neutral'} dot>{s.kinds[k]}</Badge>
                      <span className="text-xs text-mist-500">{ready ? `${ready} ✓` : s.none}</span>
                    </div>
                    <Button size="sm" variant="outline" icon={<span>+</span>} onClick={() => setForm({ open: true, initial: null, kind: k })}>{f('addKind', { kind: kindLabels[k]?.toLowerCase() ?? k })}</Button>
                  </div>
                  {list.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((p) => <ProviderCard key={p.id} provider={p} capabilityLabels={capabilityLabels} onEdit={() => setForm({ open: true, initial: p })} onChanged={() => reload()} />)}</div> : <p className="text-xs text-mist-500">{s.none}</p>}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Coverage */}
      <Card title={s.coverage} description={s.coverageDesc}>
        {data.loading ? <Skeleton className="h-24 w-full" /> : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {coverage.map((c) => (
              <div key={c.cap} className={cn('flex items-center justify-between gap-2 rounded-xl border px-3 py-2', c.via.length ? 'border-success-500/20 bg-success-500/[0.05]' : 'border-white/[0.06] bg-white/[0.02]')}>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-mist-100">{c.label}</p>
                  <p className="truncate text-[10px] text-mist-500">{c.via.length ? f('by', { names: c.via.join(', ') }) : s.missing}</p>
                </div>
                {c.via.length ? <Badge tone="success">{s.covered}</Badge> : <Link href="#media" className="text-[10px] text-accent-300 hover:underline">{s.addFor}</Link>}
              </div>
            ))}
          </div>
        )}
      </Card>

      <ProviderFormModal open={form.open} onClose={() => setForm((v) => ({ ...v, open: false }))} adapters={adapters} capabilityLabels={capabilityLabels} initial={form.initial} defaultKind={form.kind ?? KINDS_FOR_ADAPTER[adapters[0]?.id ?? ''] ?? 'image'} onSaved={() => reload()} />
    </div>
  );
}
