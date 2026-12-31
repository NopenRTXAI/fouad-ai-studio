import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readParam } from '@/lib/http';
import { listProviderModels } from '@/lib/providers/service';
import { getProvider } from '@/lib/repos/providers';

export const GET = h(async (_req, ctx) => {
  const user = await requireUser();
  const provider = getProvider(await readParam(ctx, 'id'), user.id);
  if (!provider) throw new ApiError(404, 'Provider not found', 'NOT_FOUND');
  let models: string[] = [];
  try {
    models = await listProviderModels(provider);
  } catch (e) {
    return json({ models: [], error: e instanceof Error ? e.message : 'Could not list models' });
  }
  return json({ models });
});
