import { h, json } from '@/lib/http';
import { listOpenRouterModels } from '@/lib/openrouter';

/** GET /api/settings/openrouter/models?refresh=1 — catalog of OpenRouter models (cached 10 min). */
export const GET = h(async (req) => {
  const refresh = req.nextUrl.searchParams.get('refresh') === '1';
  const models = await listOpenRouterModels(refresh);
  return json({ models }, { headers: { 'Cache-Control': 'no-store' } });
});
