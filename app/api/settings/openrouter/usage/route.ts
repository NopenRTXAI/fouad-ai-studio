import { requireUser } from '@/lib/auth';
import { h, json } from '@/lib/http';
import { getOpenRouterApiKey, getOpenRouterUsage } from '@/lib/openrouter';

export const GET = h(async () => {
  const user = await requireUser();
  const key = getOpenRouterApiKey(user.id);
  if (!key) return json({ usage: null });
  return json({ usage: await getOpenRouterUsage(key) }, { headers: { 'Cache-Control': 'no-store' } });
});
