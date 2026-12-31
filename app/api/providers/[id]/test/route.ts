import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readParam } from '@/lib/http';
import { testProvider } from '@/lib/providers/service';
import { getProvider, recordTestResult } from '@/lib/repos/providers';

export const POST = h(async (_req, ctx) => {
  const user = await requireUser();
  const provider = getProvider(await readParam(ctx, 'id'), user.id);
  if (!provider) throw new ApiError(404, 'Provider not found', 'NOT_FOUND');
  const result = await testProvider(provider, undefined, user.id);
  recordTestResult(provider.id, result.ok, result.ok ? null : result.message);
  return json({ result, provider: getProvider(provider.id, user.id) });
});
