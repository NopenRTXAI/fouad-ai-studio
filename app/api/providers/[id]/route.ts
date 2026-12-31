import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readJson, readParam } from '@/lib/http';
import { getAdapter } from '@/lib/providers/registry';
import { deleteProvider, getProvider, getProviderRow, providerActiveJobs, updateProvider } from '@/lib/repos/providers';
import { encryptSecret } from '@/lib/secrets';
import { vBool, vRecord, vStr } from '@/lib/util';

export const GET = h(async (_req, ctx) => {
  const user = await requireUser();
  const provider = getProvider(await readParam(ctx, 'id'), user.id);
  if (!provider) throw new ApiError(404, 'Provider not found', 'NOT_FOUND');
  return json({ provider });
});

export const PATCH = h(async (req, ctx) => {
  const user = await requireUser();
  const id = await readParam(ctx, 'id');
  const existing = getProvider(id, user.id);
  if (!existing) throw new ApiError(404, 'Provider not found', 'NOT_FOUND');
  const body = vRecord(await readJson(req), 'body');
  const row = getProviderRow(id)!;
  const adapter = getAdapter(existing.adapter);

  const patch: Parameters<typeof updateProvider>[2] = {};
  if (body.name !== undefined) patch.name = vStr(body.name, { name: 'name', max: 80, required: true });
  if (body.baseUrl !== undefined) {
    patch.baseUrl = vStr(body.baseUrl, { name: 'endpoint', max: 300, default: adapter?.meta.defaults.baseUrl || '' });
    if (patch.baseUrl && !/^https?:\/\//i.test(patch.baseUrl)) throw new ApiError(400, 'Endpoint must start with http:// or https://', 'VALIDATION');
  }
  if (body.apiKey === null) patch.apiKeyEnc = null;
  else if (typeof body.apiKey === 'string' && body.apiKey.trim()) patch.apiKeyEnc = encryptSecret(vStr(body.apiKey, { name: 'API key', min: 8, max: 1000, required: true }));
  if (body.config !== undefined) {
    const current = JSON.parse(row.config) as Record<string, string>;
    patch.config = JSON.stringify({ ...current, ...vRecord(body.config, 'config') });
  }
  if (body.enabled !== undefined) patch.enabled = vBool(body.enabled, 'enabled');
  const provider = updateProvider(id, user.id, patch);
  return json({ provider });
});

export const DELETE = h(async (_req, ctx) => {
  const user = await requireUser();
  const id = await readParam(ctx, 'id');
  if (!getProvider(id, user.id)) throw new ApiError(404, 'Provider not found', 'NOT_FOUND');
  if (providerActiveJobs(id) > 0) throw new ApiError(409, 'A generation is still running on this provider. Cancel it first.', 'IN_USE');
  deleteProvider(id, user.id);
  return new Response(null, { status: 204 });
});
