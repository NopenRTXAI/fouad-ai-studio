import { ApiError } from '../http';
import { DEFAULT_OPENROUTER_IMAGE_MODEL, OPENROUTER_BASE_URL } from '../config';
import { downloadBuffer, dataUrl, fetchJson } from './http-utils';
import { CAPABILITY_LABELS, type Adapter, type AdapterRunContext, type RunJobInput, type RunOutput, type TestResult } from './types';

/**
 * Image-output models on OpenRouter are called through chat completions with
 * `modalities: ["image", "text"]` and return data URLs in `message.images`.
 * The adapter reuses the OpenRouter key saved in API Settings.
 */

type ImageMessage = { images?: { type?: string; image_url?: { url?: string }; url?: string }[]; content?: string | null };
type ChatRes = { choices?: { message?: ImageMessage }[]; error?: { message?: string } };

const headers = (key: string) => ({
  Authorization: `Bearer ${key}`,
  'Content-Type': 'application/json',
  'HTTP-Referer': 'https://github.com/fouad-ai-studio',
  'X-Title': 'FOUAD AI STUDIO',
});

export const openrouterImages: Adapter = {
  meta: {
    id: 'openrouter-images',
    label: 'OpenRouter Images (multimodal)',
    description: 'Image-output models on OpenRouter (Gemini image family, GPT image models…) via chat completions. Reuses your OpenRouter API key.',
    kinds: ['image'],
    capabilities: ['generate', 'edit', 'variation', 'upscale', 'remove_background', 'remove_object'],
    fields: [
      {
        key: 'model',
        label: 'Model ID',
        type: 'text',
        placeholder: DEFAULT_OPENROUTER_IMAGE_MODEL,
        required: true,
        help: 'Any OpenRouter model whose output modality includes "image". Pick one from the AI Models page.',
      },
    ],
    defaults: { baseUrl: OPENROUTER_BASE_URL, config: { model: DEFAULT_OPENROUTER_IMAGE_MODEL } },
    docsUrl: 'https://openrouter.ai/docs/features/multimodal/image-generation',
  },
  capabilitiesOf: (config) => ((config.model || '').trim() ? ['generate', 'edit', 'variation', 'upscale', 'remove_background', 'remove_object'] : []),
  modelFor: (config) => (config.model || '').trim() || DEFAULT_OPENROUTER_IMAGE_MODEL,
  async test(ctx) {
    const started = Date.now();
    try {
      const models = await fetchJson<{ data?: { id: string }[] }>(`${ctx.baseUrl}/models`, { timeoutMs: 20_000 });
      const image = (models.data ?? []).filter((m) => /image|banana|imagen|flux/i.test(m.id)).map((m) => m.id);
      return { ok: true, message: `Connected — ${image.length} image models visible, e.g. ${image.slice(0, 4).join(', ')}`, latencyMs: Date.now() - started, models: image };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Connection failed', latencyMs: Date.now() - started };
    }
  },
  async run(ctx, input) {
    const key = ctx.apiKey || ctx.openRouterKey;
    if (!key) throw new ApiError(400, 'OpenRouter API key is not configured. Add it on the API Settings page.', 'NO_OPENROUTER_KEY');
    const model = input.model || this.modelFor(ctx.config, input.capability) || DEFAULT_OPENROUTER_IMAGE_MODEL;
    const n = Math.max(1, Math.min(4, Number(input.params.n) || 1));
    const ops: Partial<Record<string, string>> = {
      remove_background: 'Remove the background completely, keeping the subject intact.',
      remove_object: 'Remove the unwanted object described, reconstructing the background seamlessly.',
      upscale: 'Recreate this image at higher fidelity with sharper details, preserving composition and colors exactly.',
      variation: 'Create a fresh variation of this image keeping the same subject and mood.',
      edit: 'Edit the image according to these instructions:',
    };
    const instruction = ops[input.capability];
    const prompt = instruction ? `${instruction} ${input.prompt}`.trim() : input.prompt;
    const withNegative = input.negativePrompt ? `${prompt}. Avoid: ${input.negativePrompt}` : prompt;
    const files: RunOutput['files'] = [];

    for (let i = 0; i < n; i++) {
      ctx.onProgress(Math.round((i / n) * 80) + 5, n > 1 ? `generating variation ${i + 1} of ${n}` : 'generating');
      const content = input.inputs.length
        ? [
            { type: 'text', text: withNegative },
            ...input.inputs.slice(0, 4).map((f) => ({ type: 'image_url', image_url: { url: dataUrl(f) } })),
          ]
        : withNegative;
      const res = await fetchJson<ChatRes>(`${ctx.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: headers(key),
        body: JSON.stringify({ model, messages: [{ role: 'user', content }], modalities: ['image', 'text'] }),
        signal: ctx.signal,
        timeoutMs: 240_000,
      });
      if (res.error) throw new ApiError(502, `OpenRouter: ${res.error.message || 'image generation failed'}`, 'UPSTREAM_ERROR');
      const msg = res.choices?.[0]?.message;
      const urls = (msg?.images ?? []).map((im) => im.image_url?.url || im.url).filter((u): u is string => Boolean(u));
      if (!urls.length) {
        throw new ApiError(502, `The model returned no image${msg?.content ? `: ${String(msg.content).slice(0, 200)}` : ''}`, 'UPSTREAM_EMPTY');
      }
      for (let j = 0; j < urls.length; j++) {
        const url = urls[j];
        ctx.onProgress(Math.round(((i + 0.8) / n) * 90), 'decoding');
        const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(url);
        if (m) {
          files.push({ buffer: Buffer.from(m[2], 'base64'), mime: m[1], name: `image-${i + 1}-${j + 1}.${m[1] === 'image/jpeg' ? 'jpg' : m[1].split('/')[1]}` });
        } else {
          const d = await downloadBuffer(url, { signal: ctx.signal, maxBytes: 60 * 1024 * 1024 });
          files.push({ buffer: d.buffer, mime: d.mime, name: `image-${i + 1}-${j + 1}.bin` });
        }
      }
    }
    return { files, meta: { model, capability: input.capability, warnings: input.negativePrompt ? ['Negative prompt sent as "avoid" instructions.'] : [] } };
  },
};

export const labelForCapability = (cap: RunJobInput['capability']) => CAPABILITY_LABELS[cap];
export type { AdapterRunContext as ImagesAdapterRunContext };
