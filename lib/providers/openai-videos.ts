import { ApiError } from '../http';
import { MAX_JOB_RUNTIME_MS } from '../config';
import type { FieldDef } from '../types';
import { downloadBuffer, fetchJson, fetchUpstream, pollUntil, toBlob, tryParseJsonConfig } from './http-utils';
import { INPUT_OVERRIDE_FIELD, type Adapter, type RunJobInput, type RunOutput, type TestResult, type TestContext } from './types';

type VideoStatus = { id?: string; status?: 'queued' | 'in_progress' | 'completed' | 'failed'; progress?: number; error?: string; message?: string };

const FIELDS: FieldDef[] = [
  { key: 'model', label: 'Model', type: 'text', placeholder: 'sora-2', required: true, help: 'Model id that the /videos endpoint accepts (e.g. sora-2, sora-2-pro).' },
  INPUT_OVERRIDE_FIELD,
];
const auth = (key: string) => ({ Authorization: `Bearer ${key}` });
const SIZES: Record<string, string> = { '16:9': '1280x720', '9:16': '720x1280', '1:1': '720x720' };

export const openaiVideos: Adapter = {
  meta: {
    id: 'openai-videos',
    label: 'OpenAI Videos API (Sora-compatible)',
    description: 'OpenAI-compatible /videos endpoint: submit, poll progress, download MP4. Text, image and video references supported.',
    kinds: ['video'],
    capabilities: ['text_to_video', 'image_to_video', 'video_to_video'],
    fields: FIELDS,
    defaults: { baseUrl: 'https://api.openai.com/v1', config: { model: 'sora-2' } },
    docsUrl: 'https://platform.openai.com/docs/api-reference/videos',
  },
  capabilitiesOf: (config) => ((config.model || '').trim() ? ['text_to_video', 'image_to_video', 'video_to_video'] : []),
  modelFor: (config) => (config.model || '').trim() || 'sora-2',
  async test(ctx: TestContext) {
    const started = Date.now();
    try {
      const data = await fetchJson<{ data?: { id: string }[] }>(`${ctx.baseUrl}/models`, { headers: auth(ctx.apiKey), timeoutMs: 20_000 });
      const ids = (data.data ?? []).map((m) => m.id);
      const video = ids.filter((id) => /sora|video|veo|kling|movie/i.test(id));
      return { ok: true, message: `Connected — video models found: ${video.slice(0, 5).join(', ') || '(none matched by name; set the model id manually)'}`, latencyMs: Date.now() - started, models: ids };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Connection failed', latencyMs: Date.now() - started };
    }
  },
  listModels: async (ctx) => {
    const data = await fetchJson<{ data?: { id: string }[] }>(`${ctx.baseUrl}/models`, { headers: auth(ctx.apiKey), timeoutMs: 20_000 });
    return (data.data ?? []).map((m) => m.id).sort();
  },
  async run(ctx, input: RunJobInput): Promise<RunOutput> {
    const model = input.model || this.modelFor(ctx.config, input.capability) || 'sora-2';
    const overrides = tryParseJsonConfig(ctx.config.input_overrides);
    const aspect = String(input.params.aspect || '16:9');
    const warnings: string[] = [];
    const requested = Number(input.params.duration) || 8;
    const isSora = /^sora/.test(model);
    const seconds = isSora ? ([4, 8, 12] as number[]).reduce((best, s) => (Math.abs(s - requested) < Math.abs(best - requested) ? s : best), 8) : Math.max(1, Math.min(60, requested));
    if (seconds !== requested) warnings.push(`Duration rounded to ${seconds}s (allowed by this model: 4, 8, 12).`);
    const size = SIZES[aspect] || '1280x720';
    if (aspect === '1:1') warnings.push('Square output is not offered by this model; a landscape frame is used instead.');
    if (input.params.fps) warnings.push('Frame rate is decided by the model and cannot be requested.');
    if (input.params.seed !== undefined && input.params.seed !== '' && input.params.seed !== null) warnings.push('Seed is not supported by this model.');
    if (input.negativePrompt) warnings.push('Negative prompts are not supported; omitted.');

    const form = new FormData();
    form.append('model', model);
    form.append('prompt', input.prompt);
    form.append('seconds', String(seconds));
    form.append('size', size);
    for (const [k, v] of Object.entries(overrides)) if (v !== null) form.append(k, String(v));
    const ref = input.inputs[0];
    if (ref) form.append('input_reference', toBlob(ref), ref.name || 'reference');

    let remoteId: string;
    if (ctx.job.remoteId) remoteId = ctx.job.remoteId;
    else {
      ctx.onProgress(3, 'submitting to provider');
      const created = await fetchJson<VideoStatus>(`${ctx.baseUrl}/videos`, { method: 'POST', headers: auth(ctx.apiKey), body: form, signal: ctx.signal, timeoutMs: 180_000 });
      if (!created.id) throw new ApiError(502, created.error || 'The provider did not return a video id', 'UPSTREAM_INVALID');
      remoteId = created.id;
    }
    ctx.onProgress(8, 'queued on provider');
    const started = Date.now();
    const final = await pollUntil<VideoStatus>({
      fetch: async () => fetchJson<VideoStatus>(`${ctx.baseUrl}/videos/${remoteId}`, { headers: auth(ctx.apiKey), signal: ctx.signal }),
      state: (d) => (d.status === 'completed' ? 'succeeded' : d.status === 'failed' ? 'failed' : 'running'),
      error: (d) => d.error || d.message,
      onTick: (d) => {
        const estimated = 10 + Math.min(80, ((Date.now() - started) / 1000) * 1.2);
        ctx.onProgress(typeof d.progress === 'number' ? Math.max(10, Math.min(95, d.progress * 100)) : estimated, d.status === 'queued' ? 'queued on provider' : 'rendering on provider');
      },
      intervalMs: 5000,
      maxMs: MAX_JOB_RUNTIME_MS,
      signal: ctx.signal,
    });
    ctx.onProgress(95, 'downloading video');
    const res = await fetchUpstream(`${ctx.baseUrl}/videos/${final.id || remoteId}/content`, { headers: auth(ctx.apiKey), signal: ctx.signal, timeoutMs: 600_000 });
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!buffer.length) throw new ApiError(502, 'The provider returned an empty video', 'UPSTREAM_EMPTY');
    return { files: [{ buffer, mime: 'video/mp4', name: 'video.mp4' }], meta: { model, seconds, size, remoteId, warnings } };
  },
};

export const openAiVideoStatusLabels = ['queued', 'in_progress', 'completed', 'failed'];
export type { TestResult };
