import { ApiError } from '../http';
import { MAX_JOB_RUNTIME_MS } from '../config';
import { extFor } from '../media';
import type { Capability, FieldDef } from '../types';
import { collectUrls, compact, dataUrl, downloadBuffer, fetchJson, pollUntil, tryParseJsonConfig } from './http-utils';
import { INPUT_OVERRIDE_FIELD, type Adapter, type AdapterRunContext, type RunJobInput, type RunOutput, type TestContext } from './types';

type Prediction = { id?: string; status?: string; output?: unknown; error?: string | null; logs?: string; progress?: number };

const modelField = (key: string, label: string, placeholder: string, help?: string): FieldDef => ({ key, label, type: 'text', placeholder, help });
const FIELDS: FieldDef[] = [
  modelField('model_generate', 'Model · text → image', 'black-forest-labs/flux-schnell'),
  modelField('model_edit', 'Model · image editing', '780169f0-60d4-4f12-9082-3d2e1f6d5f1c', 'Version hash or owner/model.'),
  modelField('model_upscale', 'Model · upscaling', 'nightmareai/real-esrgan:1212201'),
  modelField('model_remove_background', 'Model · background removal', '851-labs/remove-bg'),
  modelField('model_remove_object', 'Model · object removal (inpainting)', 'andreasingsa/flux-fill'),
  modelField('model_text_to_video', 'Model · text → video', 'minimax/video-01'),
  modelField('model_image_to_video', 'Model · image → video', 'minimax/video-01'),
  modelField('model_video_to_video', 'Model · video → video', ''),
  modelField('model_speech', 'Model · speech (text to speech)', 'minimax/speech-02'),
  modelField('model_music', 'Model · music', ''),
  modelField('model_text_to_3d', 'Model · text → 3D', ''),
  modelField('model_image_to_3d', 'Model · image → 3D', 'watershedgen/trellis'),
  INPUT_OVERRIDE_FIELD,
];
const CAPS: Capability[] = ['generate', 'edit', 'variation', 'upscale', 'remove_background', 'remove_object', 'text_to_video', 'image_to_video', 'video_to_video', 'speech', 'music', 'text_to_3d', 'image_to_3d'];
const auth = (key: string) => ({ Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' });

export const replicate: Adapter = {
  meta: {
    id: 'replicate',
    label: 'Replicate',
    description: 'Async predictions API with thousands of open models for image, video, audio and 3D. Configure a model per capability you want to enable.',
    kinds: ['image', 'video', 'audio', '3d'],
    capabilities: CAPS,
    fields: FIELDS,
    defaults: { baseUrl: 'https://api.replicate.com/v1', config: {} },
    docsUrl: 'https://replicate.com/docs/reference/http',
  },
  capabilitiesOf: (config) => CAPS.filter((c) => (config[`model_${c}`] || '').trim()),
  modelFor: (config, cap) => (config[`model_${cap}`] || '').trim() || null,
  async test(ctx: TestContext) {
    const started = Date.now();
    try {
      const account = await fetchJson<{ username?: string }>(`${ctx.baseUrl}/account`, { headers: auth(ctx.apiKey), timeoutMs: 20_000 });
      return { ok: true, message: `Connected${account.username ? ` as "${account.username}"` : ''} — ${this.capabilitiesOf(ctx.config).length} capabilities configured`, latencyMs: Date.now() - started };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Connection failed', latencyMs: Date.now() - started };
    }
  },
  async run(ctx: AdapterRunContext, input: RunJobInput): Promise<RunOutput> {
    const modelRef = input.model || this.modelFor(ctx.config, input.capability);
    if (!modelRef) throw new ApiError(400, `No Replicate model configured for "${input.capability}". Edit the provider and set the model field.`, 'NO_MODEL');
    const overrides = tryParseJsonConfig(ctx.config.input_overrides);
    const ref = input.inputs[0];
    const aspect = input.params.aspect ? String(input.params.aspect) : undefined;

    let body: Record<string, unknown> = {};
    if (input.kind === 'audio') {
      body = input.capability === 'speech' ? { text: input.prompt } : { prompt: input.prompt };
    } else if (input.kind === 'video') {
      body = compact({ prompt: input.prompt, ...(ref ? { first_frame_image: dataUrl(ref) } : {}), ...(aspect ? { aspect_ratio: aspect } : {}) });
    } else {
      body = compact({ prompt: input.prompt, ...(ref ? { image: dataUrl(ref) } : {}), ...(aspect ? { aspect_ratio: aspect } : {}), negative_prompt: input.negativePrompt || undefined });
    }
    const inputBody = compact({ ...body, ...overrides });
    const request: Record<string, unknown> = { input: inputBody };
    if (/^[0-9a-f]{64}$/i.test(modelRef)) request.version = modelRef;
    else if (modelRef.includes(':')) {
      const [owner, version] = modelRef.split(':');
      request.model = owner;
      request.version = version;
    } else request.model = modelRef;

    let remoteId: string;
    if (ctx.job.remoteId) remoteId = ctx.job.remoteId;
    else {
      ctx.onProgress(3, 'submitting to Replicate');
      const created = await fetchJson<Prediction>(`${ctx.baseUrl}/predictions`, { method: 'POST', headers: auth(ctx.apiKey), body: JSON.stringify(request), signal: ctx.signal, timeoutMs: 120_000 });
      if (!created.id) throw new ApiError(502, 'Replicate did not return a prediction id', 'UPSTREAM_INVALID');
      remoteId = created.id;
    }
    ctx.onProgress(8, 'queued on Replicate');
    const started = Date.now();
    const final = await pollUntil<Prediction>({
      fetch: async () => fetchJson<Prediction>(`${ctx.baseUrl}/predictions/${remoteId}`, { headers: auth(ctx.apiKey), signal: ctx.signal }),
      state: (d) => (d.status === 'succeeded' ? 'succeeded' : d.status === 'failed' ? 'failed' : d.status === 'canceled' ? 'cancelled' : 'running'),
      error: (d) => d.error || undefined,
      onTick: (d) => {
        const estimated = 10 + Math.min(80, ((Date.now() - started) / 1000) * 1.2);
        ctx.onProgress(typeof d.progress === 'number' ? Math.max(10, Math.min(95, d.progress * 100)) : estimated, d.status === 'starting' ? 'starting on provider' : 'generating on provider');
      },
      intervalMs: 4000,
      maxMs: MAX_JOB_RUNTIME_MS,
      signal: ctx.signal,
    });
    const urls = collectUrls(final.output).filter((u) => !/thumbnail/i.test(u)).slice(0, 8);
    if (!urls.length) throw new ApiError(502, 'Replicate finished without output files', 'UPSTREAM_EMPTY');
    const files: RunOutput['files'] = [];
    for (let i = 0; i < urls.length; i++) {
      ctx.onProgress(95, `downloading ${i + 1}/${urls.length}`);
      const d = await downloadBuffer(urls[i], { signal: ctx.signal, maxBytes: 1024 * 1024 * 1024 });
      files.push({ buffer: d.buffer, mime: d.mime, name: `output-${i + 1}.${extFor(d.mime)}` });
    }
    return { files, meta: { model: modelRef, remoteId, warnings: input.negativePrompt ? ['Negative prompt only applies to models that accept it.'] : [] } };
  },
};

export const REPLICATE_CAPS = CAPS;
export type { TestContext };
