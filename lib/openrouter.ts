import { ApiError } from './http';
import { DEFAULT_TEXT_MODEL, OPENROUTER_BASE_URL } from './config';
import { decryptSecret, maskSecret } from './secrets';
import { getSetting } from './repos/users';
import { fetchUpstream } from './providers/http-utils';
import { parseJson, sleep } from './util';
import type { ORModel, OpenRouterStatus, TestRecord, UsageInfo } from './types';

export const OR_KEYS = {
  apiKey: 'openrouter.api_key',
  model: 'openrouter.model',
  customModel: 'openrouter.custom_model',
  lastTest: 'openrouter.last_test',
  fallbacks: 'openrouter.fallbacks',
} as const;

/** Free alternates tried (in order) when the primary model is rate-limited upstream. */
export const DEFAULT_FALLBACKS = ['~z-ai/glm-latest:free', 'nvidia/nemotron-3.5-super-vl:free'];
/** OpenRouter's model routing accepts at most 3 model ids per request (primary + 2 fallbacks). */
export const MAX_ROUTING_MODELS = 3;

export interface ChatMessageIn {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OpenRouterConfig {
  apiKey: string | null;
  model: string;
  baseUrl: string;
  source: 'db' | 'env' | null;
  fallbacks: string[];
}

export interface ChatOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  messages: ChatMessageIn[];
  fallbacks?: string[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  retries?: number;
  /** OpenRouter reasoning-effort hint, e.g. 'low' for fast planning calls (models that support it). */
  reasoningEffort?: 'low' | 'high' | 'max';
}

function headers(apiKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': 'https://github.com/fouad-ai-studio',
    'X-Title': 'FOUAD AI STUDIO',
  };
}

export function getFallbacks(userId: string): string[] {
  const raw = getSetting(userId, OR_KEYS.fallbacks);
  const list = raw ? parseJson<unknown>(raw, DEFAULT_FALLBACKS) : DEFAULT_FALLBACKS;
  return (Array.isArray(list) ? list : DEFAULT_FALLBACKS).filter((m): m is string => typeof m === 'string' && m.trim().length > 0).slice(0, 8);
}

export function getOpenRouterConfig(userId: string): OpenRouterConfig {
  const stored = getSetting(userId, OR_KEYS.apiKey);
  const fromDb = stored ? decryptSecret(stored) : null;
  const fromEnv = process.env.OPENROUTER_API_KEY || null;
  const apiKey = fromDb || fromEnv;
  const selected = getSetting(userId, OR_KEYS.model) || DEFAULT_TEXT_MODEL;
  const custom = getSetting(userId, OR_KEYS.customModel) || '';
  return {
    apiKey,
    model: selected === 'custom' ? custom || DEFAULT_TEXT_MODEL : selected,
    baseUrl: OPENROUTER_BASE_URL,
    source: fromDb ? 'db' : fromEnv ? 'env' : null,
    fallbacks: getFallbacks(userId).filter((m) => m !== (selected === 'custom' ? custom : selected)),
  };
}

/** Server-only: the decrypted key (DB value first, env fallback). Never return or log this. */
export function getOpenRouterApiKey(userId: string): string {
  return getOpenRouterConfig(userId).apiKey || '';
}

export function getOpenRouterStatus(userId: string): OpenRouterStatus {
  const cfg = getOpenRouterConfig(userId);
  const lastTest = parseJson<TestRecord | null>(getSetting(userId, OR_KEYS.lastTest), null);
  return {
    configured: Boolean(cfg.apiKey),
    source: cfg.source,
    maskedKey: maskSecret(cfg.apiKey),
    model: getSetting(userId, OR_KEYS.model) || DEFAULT_TEXT_MODEL,
    customModel: getSetting(userId, OR_KEYS.customModel) || '',
    baseUrl: cfg.baseUrl,
    lastTest,
    fallbacks: cfg.fallbacks,
  };
}

/** Uses OpenRouter model routing (`models` + `route: fallback`) when alternates are configured. */
function routingBody(o: ChatOptions): Record<string, unknown> {
  const models = Array.from(new Set([o.model, ...(o.fallbacks ?? []).filter((m) => m && m !== o.model)])).slice(0, MAX_ROUTING_MODELS);
  return models.length > 1 ? { models, route: 'fallback' } : { model: o.model };
}

async function withRetry<T>(fn: () => Promise<T>, retries = 1, delayMs = 1500): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (e) {
      attempt += 1;
      if (attempt > retries || !(e instanceof ApiError) || e.code !== 'UPSTREAM_RATE_LIMIT') throw e;
      await sleep(delayMs * attempt);
    }
  }
}

interface ChatResponse {
  choices?: { message?: { content?: string | null; reasoning?: string | null } }[];
  usage?: Record<string, unknown>;
  model?: string;
  id?: string;
}

export interface ChatResult {
  content: string;
  model: string | null;
  requestedModel: string;
  usage?: Record<string, unknown>;
  id?: string;
}

export async function chatCompletion(o: ChatOptions): Promise<ChatResult> {
  const result = await withRetry(() =>
    (async () => {
      const res = await fetchUpstream(`${o.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: headers(o.apiKey),
        body: JSON.stringify({ ...routingBody(o), messages: o.messages, temperature: o.temperature ?? 0.7, max_tokens: o.maxTokens ?? 4096, ...(o.reasoningEffort ? { reasoning: { effort: o.reasoningEffort } } : {}) }),
        signal: o.signal,
        timeoutMs: 240_000,
      });
      const data = (await res.json()) as ChatResponse;
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        const reasoned = Boolean(data.choices?.[0]?.message?.reasoning);
        throw new ApiError(502, reasoned ? 'The model spent its token budget on reasoning and returned no text — try again or pick a non-reasoning model' : 'The model returned an empty response', 'UPSTREAM_EMPTY');
      }
      return { content, model: data.model ?? null, requestedModel: o.model, usage: data.usage, id: data.id } satisfies ChatResult;
    })(), o.retries ?? 1);
  return result;
}

export interface StreamResult {
  model: string | null;
}

// ─── tool-calling completions (agents that operate the studio) ────────────────

export interface ToolDef {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export type AgentMessage =
  | { role: 'system' | 'user' | 'assistant'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; name?: string; content: string };

export interface ToolChatResult {
  message: AgentMessage;
  model: string | null;
  requestedModel: string;
  usage?: unknown;
}

/**
 * Chat completion with OpenRouter function/tool calling. The caller executes the
 * returned tool calls and sends the results back as follow-up rounds.
 */
export async function chatWithTools(o: {
  apiKey: string;
  baseUrl: string;
  model: string;
  fallbacks?: string[];
  messages: AgentMessage[];
  tools?: ToolDef[];
  toolChoice?: 'auto' | 'none' | 'required';
  maxTokens?: number;
  signal?: AbortSignal;
  retries?: number;
  reasoningEffort?: 'low' | 'high' | 'max';
}): Promise<ToolChatResult> {
  const body: Record<string, unknown> = {
    ...routingBody({ apiKey: o.apiKey, baseUrl: o.baseUrl, model: o.model, messages: [], fallbacks: o.fallbacks } as ChatOptions),
    messages: o.messages,
    max_tokens: o.maxTokens ?? 3000,
    ...(o.reasoningEffort ? { reasoning: { effort: o.reasoningEffort } } : {}),
  };
  if (o.tools?.length) {
    body.tools = o.tools;
    body.tool_choice = o.toolChoice ?? 'auto';
  }
  return withRetry(async () => {
    const res = await fetchUpstream(`${o.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: headers(o.apiKey),
      body: JSON.stringify(body),
      signal: o.signal,
      timeoutMs: 240_000,
    });
    const data = (await res.json()) as { model?: string; usage?: unknown; choices?: { message?: { role?: string; content?: string | null; tool_calls?: ToolCall[] } }[]; error?: { message?: string } };
    if (data.error) throw new ApiError(502, `OpenRouter: ${data.error.message || 'request failed'}`, 'UPSTREAM_ERROR');
    const m = data.choices?.[0]?.message;
    if (!m) throw new ApiError(502, 'The model returned no message', 'UPSTREAM_EMPTY');
    const calls = m.tool_calls ?? [];
    const content = typeof m.content === 'string' ? m.content : '';
    if (!calls.length && !content.trim()) throw new ApiError(502, 'The model returned an empty response', 'UPSTREAM_EMPTY');
    const message: AgentMessage = calls.length ? { role: 'assistant', content: content || null, tool_calls: calls } : { role: 'assistant', content };
    return { message, model: data.model ?? null, requestedModel: o.model, usage: data.usage } satisfies ToolChatResult;
  }, o.retries ?? 2);
}

/** Streams chat deltas through OpenRouter's SSE format; the caller receives text chunks only. */
export async function streamChat(o: ChatOptions & { onDelta: (delta: string) => void }): Promise<StreamResult> {
  let model: string | null = null;
  await withRetry(async () => {
    const res = await fetchUpstream(`${o.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: headers(o.apiKey),
      body: JSON.stringify({ ...routingBody(o), messages: o.messages, stream: true, temperature: o.temperature ?? 0.7, max_tokens: o.maxTokens ?? 4096 }),
      signal: o.signal,
      timeoutMs: 360_000,
    });
    if (!res.body) throw new ApiError(502, 'The provider did not return a stream', 'UPSTREAM_EMPTY');
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const text = line.trim();
        if (!text.startsWith('data:')) continue;
        const payload = text.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let json: { error?: { message?: string; code?: string; metadata?: { raw?: string } }; model?: string; choices?: { delta?: { content?: string | null } }[] };
        try {
          json = JSON.parse(payload);
        } catch {
          continue;
        }
        if (json.error) throw new ApiError(502, `OpenRouter: ${json.error.metadata?.raw || json.error.message || json.error.code || 'stream error'}`.slice(0, 400), 'UPSTREAM_ERROR');
        if (json.model) model = json.model;
        const delta = json.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta) o.onDelta(delta);
      }
    }
  });
  return { model };
}

interface ORModelRaw {
  id: string;
  name?: string;
  context_length?: number;
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
  pricing?: { prompt?: number; completion?: number; image?: number; request?: number };
}

let modelCache: { at: number; models: ORModel[] } | null = null;

/** OpenRouter returns prices as numbers, numeric strings, or '' / -1 when unknown. */
function toNum(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : -1;
}

export async function listOpenRouterModels(force = false): Promise<ORModel[]> {
  if (!force && modelCache && Date.now() - modelCache.at < 10 * 60_000) return modelCache.models;
  const res = await fetchUpstream(`${OPENROUTER_BASE_URL}/models`, { timeoutMs: 30_000 });
  const data = (await res.json()) as { data?: ORModelRaw[] };
  const models = (data.data ?? []).map((m) => ({
    id: m.id,
    name: m.name || m.id,
    contextLength: m.context_length ?? 0,
    pricing: { prompt: toNum(m.pricing?.prompt), completion: toNum(m.pricing?.completion), image: toNum(m.pricing?.image) },
    outputModalities: m.architecture?.output_modalities ?? ['text'],
    inputModalities: m.architecture?.input_modalities ?? ['text'],
  }));
  models.sort((a, b) => a.id.localeCompare(b.id));
  modelCache = { at: Date.now(), models };
  return models;
}

export async function getOpenRouterUsage(apiKey: string, baseUrl = OPENROUTER_BASE_URL): Promise<UsageInfo | null> {
  try {
    const res = await fetchUpstream(`${baseUrl}/key`, { headers: headers(apiKey), timeoutMs: 20_000 });
    const data = (await res.json()) as { data?: { label?: string | null; usage?: number; usage_daily?: number; limit?: number | null; limit_remaining?: number | null; is_free_tier?: boolean; credits_ingress?: string } };
    const d = data.data;
    if (!d) return null;
    return {
      label: d.label ?? null,
      usage: typeof d.usage === 'number' ? d.usage : null,
      limit: typeof d.limit === 'number' ? d.limit : null,
      limitRemaining: typeof d.limit_remaining === 'number' ? d.limit_remaining : null,
      isFreeTier: typeof d.is_free_tier === 'boolean' ? d.is_free_tier : null,
      currency: 'USD',
      creditsIngress: d.credits_ingress ?? null,
    };
  } catch {
    return null;
  }
}

export interface OpenRouterTestInput {
  apiKey: string;
  baseUrl?: string;
  model: string;
  fallbacks?: string[];
}

export async function testOpenRouter({ apiKey, baseUrl = OPENROUTER_BASE_URL, model, fallbacks = [] }: OpenRouterTestInput): Promise<TestRecord & { message: string }> {
  const started = Date.now();
  try {
    const keyRes = await fetchUpstream(`${baseUrl}/key`, { headers: headers(apiKey), timeoutMs: 20_000 });
    const keyData = (await keyRes.json()) as { data?: { label?: string | null; is_free_tier?: boolean } };
    const label = keyData.data?.label ? ` (key "${keyData.data.label}")` : '';
    const test = await chatCompletion({ apiKey, baseUrl, model, fallbacks, maxTokens: 512, retries: 2, messages: [{ role: 'user', content: 'Reply with exactly: OK' }] });
    const answered = test.model && test.model !== model ? ` — ${model} was unavailable, fallback ${test.model} answered` : ` — ${model} responded`;
    return {
      ok: true,
      at: started,
      latencyMs: Date.now() - started,
      message: `Connected${label}${answered}. Latency ${Date.now() - started} ms.`,
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Connection failed';
    return { ok: false, at: started, latencyMs: Date.now() - started, message, error: message };
  }
}
