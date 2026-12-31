import { ApiError } from '../http';
import { MAX_JOB_RUNTIME_MS } from '../config';
import { extFor } from '../media';
import type { Capability, FieldDef } from '../types';
import { collectUrls, compact, downloadBuffer, fetchJson, pollUntil, tryParseJsonConfig } from './http-utils';
import { INPUT_OVERRIDE_FIELD, type Adapter, type AdapterRunContext, type RunJobInput, type RunOutput, type TestContext } from './types';

type QueueStatus = { status?: 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED'; queue_position?: number; error?: string; detail?: string };

const modelField = (key: string, label: string, placeholder: string): FieldDef => ({ key, label, type: 'text', placeholder });
const FIELDS: FieldDef[] = [
  modelField('model_generate', 'Model · text → image', 'fal-ai/flux/schnell'),
  modelField('model_edit', 'Model · image editing', 'fal-ai/flux-general/edit'),
  modelField('model_upscale', 'Model · upscaling', 'fal-ai/clarity-upscaler'),
  modelField('model_remove_background', 'Model · background removal', 'fal-ai/birefnet'),
  modelField('model_remove_object', 'Model · object removal', ''),
  modelField('model_text_to_video', 'Model · text → video', 'fal-ai/wan/v2.2-t2v-lite'),
  modelField('model_image_to_video', 'Model · image → video', 'fal-ai/wan/v2.2-i2v-lite'),
  modelField('model_video_to_video', 'Model · video → video', ''),
  modelField('model_speech', 'Model · speech', 'fal-ai/minimax/speech-02'),
  modelField('model_music', 'Model · music', 'fal-ai/stable-audio'),
  modelField('model_text_to_3d', 'Model · text → 3D', ''),
  modelField('model_image_to_3d', 'Model · image → 3D', 'fal-ai/trellis'),
  INPUT_OVERRIDE_FIELD,
];
const CAPS: Capability[] = ['generate', 'edit', 'variation', 'upscale', 'remove_background', 'remove_object', 'text_to_video', 'image_to_video', 'video_to_video', 'speech', 'music', 'text_to_3d', 'image_to_3d'];
const auth = (key: string) => ({ Authorization: `Key ${key}`, 'Content-Type': 'application/json' });

/** Converts a local upload into a data URL so it can be inlined in the JSON body. */
const inlineImage = (f: { buffer: Buffer; mime: string } | undefined) => (f ? `data:${f.mime || 'image/png'};base64,${f.buffer.toString('base64')}` : undefined);

export const fal: Adapter = {
  meta: {
    id: 'fal',
    label: 'fal.ai',
    description: 'Fast queue-based inference for image, video, audio and 3D models. Enter the fal model id per capability (queue.fal.run/{model}).',
    kinds: ['image', 'video', 'audio', '3d'],
    capabilities: CAPS,
    fields: FIELDS,
    defaults: { baseUrl: 'https://queue.fal.run', config: {} },
    docsUrl: 'https://docs.fal.ai/server/request',
  },
  capabilitiesOf: (config) => CAPS.filter((c) => (config[`model_${c}`] || '').trim()),
  modelFor: (config, cap) => (config[`model_${cap}`] || '').trim() || null,
  async test(ctx: TestContext) {
    const started = Date.now();
    try {
      await fetchUpstreamModels(ctx.baseUrl);
      return { ok: true, message: 'Connected — fal queue is reachable; the key is verified on first generation', latencyMs: Date.now() - started };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Connection failed', latencyMs: Date.now() - started };
    }
  },
  async run(ctx: AdapterRunContext, input: RunJobInput): Promise<RunOutput> {
    const modelId = input.model || this.modelFor(ctx.config, input.capability);
    if (!modelId) throw new ApiError(400, `No fal model configured for "${input.capability}". Edit the provider and set the model field.`, 'NO_MODEL');
    const overrides = tryParseJsonConfig(ctx.config.input_overrides);
    const ref = input.inputs[0];
    const aspect = input.params.aspect ? String(input.params.aspect) : undefined;
    const refUrl = inlineImage(ref);
    let body: Record<string, unknown> = {};
    if (input.kind === 'audio') body = { prompt: input.prompt };
    else if (input.kind === 'video') body = compact({ prompt: input.prompt, image_url: refUrl, aspect_ratio: aspect });
    else body = compact({ prompt: input.prompt, image_url: refUrl, aspect_ratio: aspect, negative_prompt: input.negativePrompt || undefined });
    body = compact({ ...body, ...overrides });
    const base = ctx.baseUrl.replace(/\/$/, '');

    const statusUrl = (id: string) => `${base}/${modelId}/requests/${id}/status`;
    const responseUrl = (id: string) => `${base}/${modelId}/requests/${id}`;
    let remoteId: string;
    if (ctx.job.remoteId) remoteId = ctx.job.remoteId;
    else {
      ctx.onProgress(3, 'submitting to fal');
      const created = await fetchJson<{ request_id?: string; status_url?: string; response_url?: string; detail?: string }>(`${base}/${modelId}`, {
        method: 'POST',
        headers: auth(ctx.apiKey),
        body: JSON.stringify(body),
        signal: ctx.signal,
        timeoutMs: 120_000,
      });
      if (!created.request_id) throw new ApiError(502, created.detail || 'fal did not return a request id', 'UPSTREAM_INVALID');
      remoteId = created.request_id;
    }
    ctx.onProgress(8, 'queued on fal');
    const started = Date.now();
    await pollUntil<QueueStatus>({
      fetch: async () => fetchJson<QueueStatus>(statusUrl(remoteId), { headers: auth(ctx.apiKey), signal: ctx.signal }),
      state: (d) => (d.status === 'COMPLETED' ? 'succeeded' : d.status === 'FAILED' ? 'failed' : 'running'),
      error: (d) => d.error || d.detail,
      onTick: (d) => {
        const estimated = 10 + Math.min(80, ((Date.now() - started) / 1000) * 1.2);
        ctx.onProgress(estimated, d.status === 'IN_QUEUE' ? `queued on fal${typeof d.queue_position === 'number' ? ` (position ${d.queue_position})` : ''}` : 'generating on fal');
      },
      intervalMs: 4000,
      maxMs: MAX_JOB_RUNTIME_MS,
      signal: ctx.signal,
    });
    ctx.onProgress(95, 'downloading result');
    const result = await fetchJson<Record<string, unknown>>(responseUrl(remoteId), { headers: auth(ctx.apiKey), signal: ctx.signal });
    const urls = collectUrls(result).filter((u) => !/thumbnail/i.test(u)).slice(0, 8);
    if (!urls.length) throw new ApiError(502, 'fal finished without output files', 'UPSTREAM_EMPTY');
    const files: RunOutput['files'] = [];
    for (let i = 0; i < urls.length; i++) {
      const d = await downloadBuffer(urls[i], { signal: ctx.signal, maxBytes: 1024 * 1024 * 1024 });
      files.push({ buffer: d.buffer, mime: d.mime, name: `output-${i + 1}.${extFor(d.mime)}` });
    }
    return { files, meta: { model: modelId, remoteId } };
  },
};

async function fetchUpstreamModels(baseUrl: string) {
  const base = baseUrl.replace(/\/$/, '');
  await fetchJson(`${base.replace('queue.fal.run', 'fal.ai')}/api/models?pageSize=1`, { timeoutMs: 20_000 });
}

export const FAL_CAPS = CAPS;
export type { TestContext };
