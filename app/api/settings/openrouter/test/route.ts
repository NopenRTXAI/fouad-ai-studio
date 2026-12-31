import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readJson } from '@/lib/http';
import { OR_KEYS, getFallbacks, getOpenRouterApiKey, getOpenRouterStatus, getOpenRouterUsage, testOpenRouter } from '@/lib/openrouter';
import { getSetting, setSetting } from '@/lib/repos/users';
import { vRecord, vStr } from '@/lib/util';

/**
 * POST /api/settings/openrouter/test
 * body: { apiKey?: string, model?: string } — a typed key is tested without being saved;
 * otherwise the stored key is tested and the result is remembered for the status badge.
 */
export const POST = h(async (req) => {
  const user = await requireUser();
  const body = vRecord(await readJson(req), 'body');
  const savedKey = getOpenRouterApiKey(user.id);
  const apiKey = typeof body.apiKey === 'string' && body.apiKey.trim() ? vStr(body.apiKey, { name: 'API key', min: 16, max: 500, required: true }) : savedKey;
  if (!apiKey) throw new ApiError(400, 'No OpenRouter API key saved. Enter a key first.', 'NO_KEY');
  const requested = vStr(body.model, { name: 'model', max: 200 }) || getOpenRouterStatus(user.id).model;
  const model = requested === 'custom' ? getSetting(user.id, OR_KEYS.customModel) || requested : requested;
  const result = await testOpenRouter({ apiKey, model, fallbacks: getFallbacks(user.id).filter((m) => m !== model) });
  const testingSaved = apiKey === savedKey;
  if (testingSaved) setSetting(user.id, OR_KEYS.lastTest, JSON.stringify(result));
  const usage = testingSaved ? await getOpenRouterUsage(apiKey) : null;
  return json({ result: { ...result, saved: testingSaved }, usage });
});
