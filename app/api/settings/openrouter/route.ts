import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readJson } from '@/lib/http';
import { OR_KEYS, getOpenRouterApiKey, getOpenRouterStatus, getOpenRouterUsage } from '@/lib/openrouter';
import { deleteSetting, setSetting } from '@/lib/repos/users';
import { encryptSecret } from '@/lib/secrets';
import { vRecord, vStr } from '@/lib/util';

/**
 * GET /api/settings/openrouter — status (masked key, model, last test) plus live usage when configured.
 * PUT — save key / model / custom model / fallbacks. DELETE — remove the stored key.
 * The key is encrypted (AES-256-GCM) before it touches the database and is never returned to clients.
 */
export const GET = h(async () => {
  const user = await requireUser();
  const status = getOpenRouterStatus(user.id);
  const usage = status.configured ? await getOpenRouterUsage(getOpenRouterApiKey(user.id)) : null;
  return json({ status, usage }, { headers: { 'Cache-Control': 'no-store' } });
});

export const PUT = h(async (req) => {
  const user = await requireUser();
  const body = vRecord(await readJson(req), 'body');

  if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
    const apiKey = vStr(body.apiKey, { name: 'API key', min: 16, max: 500, required: true, pattern: /^\S+$/ });
    setSetting(user.id, OR_KEYS.apiKey, encryptSecret(apiKey));
    deleteSetting(user.id, OR_KEYS.lastTest);
  }
  if (body.model !== undefined) {
    setSetting(user.id, OR_KEYS.model, vStr(body.model, { name: 'model', max: 200, required: true, pattern: /^[\w.\-:\/]+$/ }));
  }
  if (body.customModel !== undefined) {
    setSetting(user.id, OR_KEYS.customModel, vStr(body.customModel, { name: 'custom model', max: 200 }));
  }
  if (body.fallbacks !== undefined) {
    if (!Array.isArray(body.fallbacks)) throw new ApiError(400, 'fallbacks must be an array of model ids', 'VALIDATION');
    const fallbacks = body.fallbacks.slice(0, 8).map((m) => vStr(m, { name: 'fallback model', max: 200, pattern: /^[\w.\-:~\/]+$/ }));
    setSetting(user.id, OR_KEYS.fallbacks, JSON.stringify(fallbacks));
  }
  const status = getOpenRouterStatus(user.id);
  const usage = status.configured ? await getOpenRouterUsage(getOpenRouterApiKey(user.id)) : null;
  return json({ status, usage });
});

export const DELETE = h(async () => {
  const user = await requireUser();
  deleteSetting(user.id, OR_KEYS.apiKey);
  deleteSetting(user.id, OR_KEYS.lastTest);
  return json({ status: getOpenRouterStatus(user.id), usage: null });
});
