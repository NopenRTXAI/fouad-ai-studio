import { ApiError } from '../http';
import { extFor } from '../media';
import type { FieldDef } from '../types';
import { downloadBuffer, fetchUpstream } from './http-utils';
import type { Adapter, RunJobInput, RunOutput, TestContext } from './types';

/**
 * Pollinations.ai — open image models (Flux family) behind a simple GET endpoint.
 * No API key is required; the shared free queue occasionally answers 503/429, so
 * requests are retried with backoff and generated one at a time.
 */

const FIELDS: FieldDef[] = [
  { key: 'model', label: 'Model', type: 'text', placeholder: 'flux', help: 'e.g. flux, turbo — any model id pollinations.ai supports.' },
  { key: 'enhance', label: 'Prompt enhancement', type: 'toggle', help: 'Let the service expand the prompt before generating.' },
];

const SIZES: Record<string, [number, number]> = { '16:9': [1280, 736], '9:16': [736, 1312], '1:1': [1024, 1024] };

export const pollinations: Adapter = {
  meta: {
    id: 'pollinations',
    label: 'Pollinations.ai (free, no key)',
    description: 'Open image models served by pollinations.ai. No API key needed. Shared free queue — slower, rate-limited and lightly watermarked, but real generation with zero setup.',
    kinds: ['image'],
    capabilities: ['generate', 'variation'],
    fields: FIELDS,
    defaults: { baseUrl: 'https://image.pollinations.ai', config: { model: 'flux', enhance: 'false' } },
    docsUrl: 'https://pollinations.ai',
  },
  capabilitiesOf: () => ['generate', 'variation'],
  modelFor: () => null,
  async test(ctx: TestContext) {
    const started = Date.now();
    try {
      const res = await fetchUpstream(`${ctx.baseUrl}/models`, { timeoutMs: 20_000 });
      const models = (await res.json()) as unknown[];
      const names = Array.isArray(models) ? models.map((m) => (typeof m === 'string' ? m : String((m as { name?: string; id?: string })?.name ?? (m as { id?: string })?.id ?? m))) : [];
      return { ok: true, message: `Connected — ${names.length} image models available (e.g. ${names.slice(0, 4).join(', ')})`, latencyMs: Date.now() - started, models: names };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Connection failed', latencyMs: Date.now() - started };
    }
  },
  listModels: async (ctx) => {
    const res = await fetchUpstream(`${ctx.baseUrl}/models`, { timeoutMs: 20_000 });
    const models = (await res.json()) as unknown[];
    return (Array.isArray(models) ? models : []).map((m) => (typeof m === 'string' ? m : String((m as { name?: string })?.name ?? m)));
  },
  async run(ctx, input: RunJobInput): Promise<RunOutput> {
    const [w, h] = SIZES[String(input.params.aspect)] ?? SIZES['1:1'];
    const scale = input.params.resolution === '4K' ? 1.5 : input.params.resolution === '480p' ? 0.75 : 1;
    const width = Math.round((w * scale) / 8) * 8;
    const height = Math.round((h * scale) / 8) * 8;
    const n = Math.max(1, Math.min(4, Number(input.params.n) || 1));
    const seedBase = typeof input.params.seed === 'number' ? input.params.seed : Math.floor(Math.random() * 1_000_000);
    const model = (ctx.config.model || 'flux').trim();
    const enhance = ctx.config.enhance === 'true';
    const warnings: string[] = [];
    if (input.inputs.length) warnings.push('This provider cannot take a reference image; a fresh image was generated from the prompt instead.');
    if (input.negativePrompt) warnings.push('Negative prompts are not supported by this provider; omitted.');
    warnings.push('Free anonymous tier: a small provider watermark may appear in the corner.');
    const files: RunOutput['files'] = [];
    for (let i = 0; i < n; i++) {
      ctx.onProgress(Math.round((i / n) * 90) + 5, n > 1 ? `generating ${i + 1} of ${n}` : 'generating');
      const params = new URLSearchParams({ width: String(width), height: String(height), model, seed: String(seedBase + i), nologo: 'true', ...(enhance ? { enhance: 'true' } : {}) });
      const url = `${ctx.baseUrl}/prompt/${encodeURIComponent(input.prompt.slice(0, 1500))}?${params.toString()}`;
      const file = await withRetry(async () => {
        const d = await downloadBuffer(url, { signal: ctx.signal, maxBytes: 80 * 1024 * 1024, timeoutMs: 240_000 });
        const mime = d.mime.startsWith('image/') ? d.mime : 'image/jpeg';
        return { buffer: d.buffer, mime, name: `image-${i + 1}.${extFor(mime)}` };
      }, ctx.signal);
      ctx.onProgress(Math.round(((i + 0.9) / n) * 95), 'downloading');
      files.push(file);
    }
    return { files, meta: { model, width, height, seed: seedBase, provider: 'pollinations.ai', warnings } };
  },
};

/** Shared retry for the pollinations.ai free queue (503/429/502/500 + the 402 free-tier pace limit). */
export async function withRetry<T>(fn: () => Promise<T>, signal: AbortSignal, attempts = 4): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (e) {
      attempt += 1;
      const status = e instanceof ApiError ? e.upstreamStatus : undefined;
      const retryable = status === 503 || status === 429 || status === 502 || status === 500 || status === 402;
      if (attempt >= attempts || !retryable) throw e;
      // "Free limit reached: … Retry after 35s" → honour the provider's own countdown.
      const hinted = /retry after (\d+)\s*s/i.exec(e instanceof Error ? e.message : '');
      const waitMs = hinted ? (Number(hinted[1]) + 3) * 1000 : status === 402 || status === 429 ? 46_000 : 2500 * attempt;
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, waitMs);
        signal.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true });
      });
    }
  }
}

