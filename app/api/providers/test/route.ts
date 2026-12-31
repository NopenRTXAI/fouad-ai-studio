import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readJson } from '@/lib/http';
import { getAdapter } from '@/lib/providers/registry';
import { testAdapterConfig } from '@/lib/providers/service';
import type { ProviderKind } from '@/lib/types';
import { vOneOf, vRecord, vStr } from '@/lib/util';

const KINDS: ProviderKind[] = ['image', 'video', 'audio', '3d'];

/** POST /api/providers/test — test an unsaved adapter configuration (typed key, or the stored key via providerId). */
export const POST = h(async (req) => {
  const user = await requireUser();
  const body = vRecord(await readJson(req), 'body');
  const adapterId = vStr(body.adapter, { name: 'adapter', max: 60, required: true });
  const adapter = getAdapter(adapterId);
  if (!adapter) throw new ApiError(400, 'Unknown provider adapter', 'VALIDATION');
  const result = await testAdapterConfig(
    {
      adapter: adapterId,
      kind: vOneOf<ProviderKind>(body.kind, adapter.meta.kinds, 'kind', adapter.meta.kinds[0]),
      baseUrl: vStr(body.baseUrl, { name: 'endpoint', max: 300, default: adapter.meta.defaults.baseUrl || '' }),
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : null,
      providerId: typeof body.providerId === 'string' ? body.providerId : null,
      config: vRecord(body.config, 'config'),
    },
    user.id,
  );
  return json({ result });
});
