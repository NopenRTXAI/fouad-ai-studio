'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Cable, Plug, Sparkles, AlertTriangle, Loader2 } from 'lucide-react';
import { Badge, Button, Input, Select } from './ui';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Capability, Provider, ProviderKind } from '@/lib/types';

export interface ProviderPick {
  providerId: string | null;
  model: string;
}

/** Model id a provider will use for a capability (mirrors lib/providers logic). */
export function modelFor(provider: Provider, capability: Capability): string {
  const c = provider.config as Record<string, string>;
  if (provider.adapter === 'openai-images') return capability === 'generate' ? (c.model_generate ?? '') : (c.model_edit ?? '');
  return (c.model ?? c[`model_${capability}`] ?? '') as string;
}

/** Providers the user has connected that can serve kind + capability. */
export function useProviders(kind: ProviderKind, capability?: Capability) {
  return useAsync(
    async () => {
      const d = await api.get<{ providers: Provider[] }>(`/api/providers?kind=${kind}${capability ? `&capability=${capability}` : ''}`);
      return d.providers;
    },
    [kind, capability],
  );
}

interface ModelSelectProps {
  kind: ProviderKind;
  capability: Capability;
  value: ProviderPick;
  onChange: (v: ProviderPick) => void;
  className?: string;
}

/** Provider + model dropdowns for a capability, with an optional custom model id. */
export function ModelSelect({ kind, capability, value, onChange, className }: ModelSelectProps) {
  const { t } = useI18n();
  const { data: providers, loading } = useProviders(kind, capability);
  const [custom, setCustom] = useState('');
  const provider = providers?.find((p) => p.id === value.providerId) ?? providers?.[0];
  const options = useMemo(() => (providers ?? []).map((p) => ({ value: p.id, label: `${p.name}${p.lastTestOk === false ? ' ⚠' : ''}` })), [providers]);
  const derived = provider ? modelFor(provider, capability) : '';

  if (loading) return <div className="flex items-center gap-2 py-2 text-xs text-mist-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {t('loading')}</div>;
  if (!providers?.length) return null;
  return (
    <div className={className}>
      <Select label={t('provider')} value={provider?.id ?? ''} onChange={(e) => onChange({ providerId: e.target.value, model: '' })} options={options} />
      <div className="mt-3 flex gap-2">
        <Input label={t('model')} value={custom || value.model || derived} placeholder={derived || 'model id'} onChange={(e) => setCustom(e.target.value)} onBlur={() => onChange({ providerId: provider?.id ?? null, model: custom.trim() })} hint={value.model ? undefined : derived ? `Default for this provider: ${derived}` : undefined} />
      </div>
    </div>
  );
}

interface GateProps {
  kind: ProviderKind;
  capability?: Capability;
  compact?: boolean;
  title?: string;
  description?: string;
  action?: React.ReactNode;
}

/**
 * Shown when no connected provider can serve a capability. Explains that real
 * generation requires a provider — nothing is faked. Returns null when one exists.
 */
export function ProviderGate({ kind, capability, compact, title, description, action }: GateProps) {
  const { t } = useI18n();
  const { data: providers, loading } = useProviders(kind, capability);
  if (loading || providers?.length) return null;
  return (
    <div className={`glass rounded-2xl border-warning-400/20 bg-warning-400/[0.04] p-5 ${compact ? '' : 'p-6'}`}>
      <div className="flex gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warning-400/15 text-warning-400 [&>svg]:h-5 [&>svg]:w-5">
          <AlertTriangle />
        </div>
        <div className="min-w-0">
          <h3 className="font-display text-sm font-semibold text-white">{title ?? t('connectProvider')}</h3>
          <p className="mt-1 text-xs leading-relaxed text-mist-300">{description ?? t('connectProviderDesc')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/models" className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 text-xs font-medium text-white shadow-lg shadow-violet-900/40 hover:from-violet-500 hover:to-fuchsia-500">
              <Plug className="h-3.5 w-3.5" /> {t('connectProvider')}
            </Link>
            <Link href="/assistant" className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-ink-700 px-4 text-xs font-medium text-mist-100 hover:bg-ink-600">
              <Sparkles className="h-3.5 w-3.5" /> {t('writePromptFirst')}
            </Link>
            {action}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Small status pill: "No provider" / provider name. */
export function ProviderPill({ kind, capability }: { kind: ProviderKind; capability?: Capability }) {
  const { t } = useI18n();
  const { data: providers } = useProviders(kind, capability);
  if (!providers) return null;
  if (!providers.length) return <Badge tone="warning" dot><Cable className="h-3 w-3" />{t('notConnected')}</Badge>;
  return <Badge tone="success" dot>{providers.length === 1 ? providers[0].name : `${providers.length} ${t('provider')}`}</Badge>;
}

/** Client-side mirror of the server's capability derivation (which capabilities a provider's config enables). */
export function providerCaps(p: Provider): string[] {
  const c = p.config as Record<string, string>;
  const has = (k: string) => Boolean((c[k] ?? '').trim());
  if (p.adapter === 'openai-images') return [...(has('model_generate') ? ['generate'] : []), ...(has('model_edit') ? ['edit', 'variation', 'upscale', 'remove_background', 'remove_object'] : [])];
  if (p.adapter === 'openrouter-images') return has('model') ? ['generate', 'edit', 'variation', 'upscale', 'remove_background', 'remove_object'] : [];
  if (p.adapter === 'pollinations') return ['generate', 'variation'];
  if (p.adapter === 'openai-videos') return has('model') ? ['text_to_video', 'image_to_video', 'video_to_video'] : [];
  return Object.keys(c).filter((k) => k.startsWith('model_') && has(k)).map((k) => k.slice(6));
}
