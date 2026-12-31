import { ApiError } from '../http';
import { extFor } from '../media';
import type { Capability, FieldDef } from '../types';
import { downloadBuffer, fetchJson, fetchUpstream, tryParseJsonConfig, compact, toBlob } from './http-utils';
import { CAPABILITY_LABELS, INPUT_OVERRIDE_FIELD, type Adapter, type AdapterRunContext, type RunJobInput, type RunOutput, type TestResult } from './types';

const FIELDS: FieldDef[] = [
  {
    key: 'model_generate',
    label: 'Model · text → image',
    type: 'text',
    placeholder: 'gpt-image-1',
    required: true,
    help: 'e.g. gpt-image-1, dall-e-3, or any image model exposed by your OpenAI-compatible gateway.',
  },
  {
    key: 'model_edit',
    label: 'Model · image editing',
    type: 'text',
    placeholder: 'gpt-image-1',
    help: 'Used for image-to-image, variations, background removal, object removal and enhancement.',
  },
  {
    key: 'quality',
    label: 'Quality',
    type: 'select',
    options: [
      { value: 'auto', label: 'Auto' },
      { value: 'low', label: 'Low' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' },
      { value: 'standard', label: 'Standard (DALL·E)' },
      { value: 'hd', label: 'HD (DALL·E)' },
    ],
  },
  INPUT_OVERRIDE_FIELD,
];

const EDIT_CAPS: Capability[] = ['edit', 'variation', 'upscale', 'remove_background', 'remove_object'];
const auth = (key: string) => ({ Authorization: `Bearer ${key}` });
const MAX_BYTES = 60 * 1024 * 1024;

const modelFor = (config: Record<string, string>, cap: Capability) =>
  ((cap === 'generate' ? config.model_generate : config.model_edit) || '').trim() || null;

function sizeFor(model: string, aspect: string): string {
  const isGpt = /^gpt-image/.test(model);
  const map: Record<string, string> = isGpt ? { '16:9': '1536x1024', '9:16': '1024x1536' } : { '16:9': '1792x1024', '9:16': '1024x1792' };
  return map[aspect] || '1024x1024';
}

/** Editing-style operations are expressed as instructions to the edit model. */
const OP_INSTRUCTIONS: Partial<Record<Capability, string>> = {
  remove_background: 'Remove the background completely, keeping the subject intact.',
  remove_object: 'Remove the unwanted object described, reconstructing the background seamlessly.',
  upscale: 'Recreate this image at higher fidelity with sharper details, preserving composition and colors exactly.',
  variation: 'Create a fresh variation of this image keeping the same subject and mood.',
};

export const openaiImages: Adapter = {
  meta: {
    id: 'openai-images',
    label: 'OpenAI Images API (compatible)',
    description: 'Any OpenAI-compatible image endpoint: OpenAI, LocalAI, LiteLLM, OpenRouter proxies, local gateways.',
    kinds: ['image'],
    capabilities: ['generate', ...EDIT_CAPS],
    fields: FIELDS,
    defaults: { baseUrl: 'https://api.openai.com/v1', config: { model_generate: 'gpt-image-1', model_edit: 'gpt-image-1', quality: 'auto' } },
    docsUrl: 'https://platform.openai.com/docs/api-reference/images',
  },
  capabilitiesOf: (config) => {
    const caps: Capability[] = [];
    if ((config.model_generate || '').trim()) caps.push('generate');
    if ((config.model_edit || '').trim()) caps.push(...EDIT_CAPS);
    return caps;
  },
  modelFor,
  async test(ctx) {
    const started = Date.now();
    try {
      const data = await fetchJson<{ data?: { id: string }[] }>(`${ctx.baseUrl}/models`, { headers: auth(ctx.apiKey), timeoutMs: 20_000 });
      const ids = (data.data ?? []).map((m) => m.id);
      const imageModels = ids.filter((id) => /image|dall-e|flux|sd|stable|kolors|imagen|imagen/i.test(id));
      return {
        ok: true,
        message: `Connected — ${ids.length} models available${imageModels.length ? `, image-capable: ${imageModels.slice(0, 5).join(', ')}` : ''}`,
        latencyMs: Date.now() - started,
        models: ids,
      };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Connection failed', latencyMs: Date.now() - started };
    }
  },
  listModels: async (ctx) => {
    const data = await fetchJson<{ data?: { id: string }[] }>(`${ctx.baseUrl}/models`, { headers: auth(ctx.apiKey), timeoutMs: 20_000 });
    return (data.data ?? []).map((m) => m.id).sort();
  },
  async run(ctx, input) {
    const model = input.model || modelFor(ctx.config, input.capability);
    if (!model) throw new ApiError(400, `No model configured for ${CAPABILITY_LABELS[input.capability]}`, 'NO_MODEL');
    const isGpt = /^gpt-image/.test(model);
    const overrides = tryParseJsonConfig(ctx.config.input_overrides);
    const aspect = String(input.params.aspect || '1:1');
    const size = sizeFor(model, aspect);
    const requestedN = Math.max(1, Math.min(4, Number(input.params.n) || 1));
    const n = isGpt ? requestedN : 1;
    const warnings: string[] = [];

    let prompt = OP_INSTRUCTIONS[input.capability] ? `${OP_INSTRUCTIONS[input.capability]} ${input.prompt}`.trim() : input.prompt;
    if (input.negativePrompt) {
      if (isGpt) {
        prompt = `${prompt}. Avoid: ${input.negativePrompt}`;
      } else {
        warnings.push('This model has no negative-prompt parameter; "avoid" instructions were added to the prompt instead.');
        prompt = `${prompt}. Avoid: ${input.negativePrompt}`;
      }
    }
    if (n !== requestedN) warnings.push('This model returns one image per request.');
    if (input.params.seed !== undefined && input.params.seed !== '' && input.params.seed !== null) warnings.push('Seed is not supported by this model.');

    ctx.onProgress(8, 'preparing request');
    const isEdit = input.capability !== 'generate' || input.inputs.length > 0;
    let data: { b64_json?: string; url?: string }[] = [];

    if (!isEdit) {
      const body = compact({
        model,
        prompt,
        n,
        size,
        quality: isGpt ? ctx.config.quality || 'auto' : ctx.config.quality === 'hd' ? 'hd' : undefined,
        ...(isGpt ? {} : { response_format: 'b64_json', style: ctx.config.style }),
        ...overrides,
      });
      ctx.onProgress(25, 'generating');
      const res = await fetchJson<{ data?: { b64_json?: string; url?: string }[] }>(`${ctx.baseUrl}/images/generations`, {
        method: 'POST',
        headers: { ...auth(ctx.apiKey), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctx.signal,
        timeoutMs: 300_000,
      });
      data = res.data ?? [];
    } else {
      if (!input.inputs.length) throw new ApiError(400, 'An input image is required for this operation', 'NO_INPUT');
      const form = new FormData();
      form.append('model', model);
      form.append('prompt', prompt);
      form.append('n', String(n));
      form.append('size', size);
      if (!isGpt) form.append('response_format', 'b64_json');
      if (ctx.config.quality && ctx.config.quality !== 'auto') form.append('quality', ctx.config.quality);
      if (input.capability === 'remove_background' && isGpt) form.append('background', 'transparent');
      for (const [k, v] of Object.entries(overrides)) if (v !== null) form.append(k, String(v));
      input.inputs.slice(0, 4).forEach((f, i) => {
        form.append(isGpt && input.inputs.length > 1 ? 'image[]' : 'image', toBlob(f), f.name || `image-${i}.png`);
      });
      ctx.onProgress(25, input.capability === 'generate' ? 'transforming image' : 'editing');
      const res = await fetchUpstream(`${ctx.baseUrl}/images/edits`, { method: 'POST', headers: auth(ctx.apiKey), body: form, signal: ctx.signal, timeoutMs: 300_000 });
      const json = (await res.json()) as { data?: { b64_json?: string; url?: string }[] };
      data = json.data ?? [];
    }

    if (!data.length) throw new ApiError(502, 'The provider returned no images', 'UPSTREAM_EMPTY');
    const files: RunOutput['files'] = [];
    for (let i = 0; i < data.length; i++) {
      ctx.onProgress(60 + Math.round(35 * ((i + 1) / data.length)), 'downloading');
      const item = data[i];
      if (item.b64_json) {
        files.push({ buffer: Buffer.from(item.b64_json, 'base64'), mime: 'image/png', name: `image-${i + 1}.png` });
      } else if (item.url) {
        const d = await downloadBuffer(item.url, { signal: ctx.signal, maxBytes: MAX_BYTES });
        const mime = d.mime.startsWith('image/') ? d.mime : 'image/png';
        files.push({ buffer: d.buffer, mime, name: `image-${i + 1}.${extFor(mime)}` });
      }
    }
    if (!files.length) throw new ApiError(502, 'The provider response contained no image data', 'UPSTREAM_EMPTY');
    return { files, meta: { model, size, aspect, warnings } };
  },
};

export type { AdapterRunContext };
