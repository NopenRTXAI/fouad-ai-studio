import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readJson } from '@/lib/http';
import { ADAPTER_META, getAdapter } from '@/lib/providers/registry';
import { CAPABILITY_LABELS, KIND_LABELS } from '@/lib/providers/types';
import { supports } from '@/lib/providers/service';
import { createProvider, listProviders } from '@/lib/repos/providers';
import { ensureFreeImageProvider, ensureFrameVideoProvider, ensureOpenRouterVideoProvider } from '@/lib/providers/service';
import { encryptSecret } from '@/lib/secrets';
import type { Capability, FieldDef, ProviderKind } from '@/lib/types';
import { vOneOf, vRecord, vStr } from '@/lib/util';

const KINDS: ProviderKind[] = ['image', 'video', 'audio', '3d'];

/** GET /api/providers?kind=&capability= — user providers plus the adapter catalog for the add form. */
export const GET = h(async (req) => {
  const user = await requireUser();
  ensureFreeImageProvider(user.id);
  ensureFrameVideoProvider(user.id);
  ensureOpenRouterVideoProvider(user.id);
  const kindParam = req.nextUrl.searchParams.get('kind') as ProviderKind | null;
  const capability = req.nextUrl.searchParams.get('capability') as Capability | null;
  const providers = listProviders(user.id, kindParam && KINDS.includes(kindParam) ? kindParam : undefined).filter((p) => !capability || supports(p, p.kind, capability));
  return json({ providers, adapters: ADAPTER_META, capabilityLabels: CAPABILITY_LABELS, kindLabels: KIND_LABELS });
});

export const POST = h(async (req) => {
  const user = await requireUser();
  const body = vRecord(await readJson(req), 'body');
  const adapterId = vStr(body.adapter, { name: 'adapter', max: 60, required: true });
  const adapter = getAdapter(adapterId);
  if (!adapter) throw new ApiError(400, 'Unknown provider adapter', 'VALIDATION');
  const kind = vOneOf<ProviderKind>(body.kind, adapter.meta.kinds, 'kind', adapter.meta.kinds[0]);
  const name = vStr(body.name, { name: 'name', max: 80, required: true });
  const baseUrl = vStr(body.baseUrl, { name: 'endpoint', max: 300, default: adapter.meta.defaults.baseUrl || '' });
  if (baseUrl && !/^https?:\/\//i.test(baseUrl)) throw new ApiError(400, 'Endpoint must start with http:// or https://', 'VALIDATION');
  const config = sanitizeConfig(adapter.meta.fields, vRecord(body.config, 'config'), adapter.meta.defaults.config || {});
  const apiKey = typeof body.apiKey === 'string' && body.apiKey.trim() ? vStr(body.apiKey, { name: 'API key', min: 8, max: 1000, required: true }) : null;
  const provider = createProvider({ userId: user.id, kind, adapter: adapterId, name, baseUrl, apiKeyEnc: apiKey ? encryptSecret(apiKey) : null, config: JSON.stringify(config), enabled: true });
  return json({ provider }, { status: 201 });
});

/** Keeps only declared fields, applies defaults, and coerces values to strings. */
function sanitizeConfig(fields: FieldDef[], input: Record<string, unknown>, defaults: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = { ...defaults };
  for (const f of fields) {
    if (input[f.key] === undefined) continue;
    const v = input[f.key];
    out[f.key] = typeof v === 'string' ? v.trim() : String(v ?? '');
  }
  return out;
}
