import { ApiError } from '../http';
import { DEFAULT_OPENROUTER_VIDEO_MODEL, MAX_JOB_RUNTIME_MS, OPENROUTER_BASE_URL } from '../config';
import { downloadBuffer, fetchJson, pollUntil, tryParseJsonConfig } from './http-utils';
import { INPUT_OVERRIDE_FIELD, type Adapter, type RunJobInput, type RunOutput, type TestContext } from './types';

/**
 * OpenRouter video generation — the dedicated POST /videos API (submit → poll →
 * authenticated download). Reuses the OpenRouter key saved in API Settings, so
 * no second key is needed. Video models are cheap but not free (the job reports
 * the exact cost the provider returns in `usage`).
 */

interface VideoJob {
  id?: string;
  polling_url?: string;
  status?: 'pending' | 'queued' | 'in_progress' | 'completed' | 'failed' | 'cancelled' | 'expired';
  progress?: number;
  error?: { message?: string } | string;
  message?: string;
  unsigned_urls?: string[];
  usage?: { cost?: number; is_byok?: boolean };
}

const auth = (key: string) => ({ Authorization: `Bearer ${key}` });

const FIELDS = [
  {
    key: 'model',
    label: 'Model ID',
    type: 'text',
    placeholder: DEFAULT_OPENROUTER_VIDEO_MODEL,
    required: true,
    help: 'Any OpenRouter model whose output modality includes "video" (e.g. google/gemini-omni-1.2-flash). Pick one from the AI Models page.',
  },
  INPUT_OVERRIDE_FIELD,
] as const;

export const openrouterVideos: Adapter = {
  meta: {
    id: 'openrouter-videos',
    label: 'OpenRouter Video (multimodal)',
    description: 'Video-output models on OpenRouter via the /videos API (submit → poll → download MP4). Reuses your OpenRouter API key. Not free — each job reports the cost returned by OpenRouter.',
    kinds: ['video'],
    capabilities: ['text_to_video', 'image_to_video', 'video_to_video'],
    fields: [...FIELDS],
    defaults: { baseUrl: OPENROUTER_BASE_URL, config: { model: DEFAULT_OPENROUTER_VIDEO_MODEL } },
    docsUrl: 'https://openrouter.ai/docs/features/multimodal/video-generation',
  },
  capabilitiesOf: (config) => ((config.model || '').trim() ? ['text_to_video', 'image_to_video', 'video_to_video'] : []),
  modelFor: (config) => (config.model || '').trim() || DEFAULT_OPENROUTER_VIDEO_MODEL,
  async test(ctx: TestContext) {
    const started = Date.now();
    const key = ctx.apiKey || ctx.openRouterKey;
    if (!key) return { ok: false, message: 'No OpenRouter key available. Save it in API Settings first (this provider reuses it).', latencyMs: Date.now() - started };
    try {
      const models = await fetchJson<{ data?: { id: string; architecture?: { output_modalities?: string[] } }[] }>(`${ctx.baseUrl}/models`, { headers: auth(key), timeoutMs: 20_000 });
      const video = (models.data ?? []).filter((m) => (m.architecture?.output_modalities ?? []).includes('video')).map((m) => m.id).sort();
      return { ok: true, message: `Connected — key accepted, ${video.length} video-output models visible (e.g. ${video.slice(0, 4).join(', ') || 'none right now; set the model id manually'})`, latencyMs: Date.now() - started, models: video };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Connection failed', latencyMs: Date.now() - started };
    }
  },
  listModels: async (ctx) => {
    const key = ctx.apiKey || ctx.openRouterKey;
    const data = await fetchJson<{ data?: { id: string; architecture?: { output_modalities?: string[] } }[] }>(`${ctx.baseUrl}/models`, { headers: auth(key || ''), timeoutMs: 20_000 });
    return (data.data ?? []).filter((m) => (m.architecture?.output_modalities ?? []).includes('video')).map((m) => m.id).sort();
  },
  async run(ctx, input: RunJobInput): Promise<RunOutput> {
    const key = ctx.apiKey || ctx.openRouterKey;
    if (!key) throw new ApiError(400, 'OpenRouter API key is not configured. Add it on the API Settings page.', 'NO_OPENROUTER_KEY');
    const model = input.model || this.modelFor(ctx.config, input.capability) || DEFAULT_OPENROUTER_VIDEO_MODEL;
    const overrides = tryParseJsonConfig(ctx.config.input_overrides);
    const warnings: string[] = [];
    const aspect = String(input.params.aspect || '16:9');
    const resolution = String(input.params.resolution || '720p');
    const duration = Math.max(1, Math.min(60, Number(input.params.duration) || 8));
    if (input.params.fps) warnings.push('Frame rate is decided by the model; the FPS setting is not forwarded.');
    if (input.negativePrompt) warnings.push('Negative prompt appended as "avoid" instructions (this API has no negative-prompt field).');

    const body: Record<string, unknown> = {
      model,
      prompt: input.negativePrompt ? `${input.prompt}. Avoid: ${input.negativePrompt}` : input.prompt,
      duration: Math.round(duration),
      resolution,
      aspect_ratio: aspect,
      generate_audio: false,
    };
    for (const [k, v] of Object.entries(overrides)) if (v !== null) body[k] = v;
    const seed = Number(input.params.seed);
    if (input.params.seed !== null && input.params.seed !== undefined && input.params.seed !== '' && Number.isFinite(seed)) body.seed = seed;
    const ref = input.inputs[0];
    if (ref) {
      const url = `data:${ref.mime || 'application/octet-stream'};base64,${ref.buffer.toString('base64')}`;
      body[input.capability === 'video_to_video' ? 'input_references' : 'frame_images'] = [url];
      if (input.capability === 'video_to_video') warnings.push('Video reference sent as an inline data URL (input_references).');
    }

    let job: VideoJob;
    if (ctx.job.remoteId) {
      job = { id: ctx.job.remoteId, status: 'pending' };
    } else {
      ctx.onProgress(3, 'submitting to OpenRouter');
      const created = await fetchJson<VideoJob>(`${ctx.baseUrl}/videos`, {
        method: 'POST',
        headers: { ...auth(key), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctx.signal,
        timeoutMs: 180_000,
      });
      if (!created.id && !created.polling_url) throw new ApiError(502, created.error ? String((created.error as { message?: string }).message ?? created.error) : 'OpenRouter did not return a video job id', 'UPSTREAM_INVALID');
      job = created;
    }
    const id = job.id || String(job.polling_url || '').split('/').pop();
    if (!id) throw new ApiError(502, 'OpenRouter did not return a video job id', 'UPSTREAM_INVALID');
    const pollUrl = job.polling_url || `${ctx.baseUrl}/videos/${id}`;
    ctx.onProgress(8, 'queued on OpenRouter');
    const startedAt = Date.now();
    const final = await pollUntil<VideoJob>({
      fetch: async () => fetchJson<VideoJob>(pollUrl, { headers: auth(key), signal: ctx.signal }),
      state: (d) =>
        d.status === 'completed' ? 'succeeded' : d.status === 'failed' || d.status === 'expired' ? 'failed' : d.status === 'cancelled' ? 'cancelled' : 'running',
      error: (d) => (typeof d.error === 'string' ? d.error : d.error?.message) || d.message,
      onTick: (d) => {
        const estimated = 10 + Math.min(80, ((Date.now() - startedAt) / 1000) * 0.8);
        ctx.onProgress(typeof d.progress === 'number' ? Math.max(10, Math.min(95, d.progress * 100)) : estimated, d.status === 'pending' || d.status === 'queued' ? 'queued on OpenRouter' : 'rendering on OpenRouter');
      },
      intervalMs: 5000,
      maxMs: MAX_JOB_RUNTIME_MS,
      signal: ctx.signal,
    });
    const urls = final.unsigned_urls ?? [];
    if (!urls.length) throw new ApiError(502, 'The video job completed but OpenRouter returned no download URLs', 'UPSTREAM_EMPTY');
    ctx.onProgress(95, 'downloading video');
    const files: RunOutput['files'] = [];
    for (let i = 0; i < urls.length; i++) {
      const d = await downloadBuffer(urls[i], { headers: auth(key), signal: ctx.signal, maxBytes: 200 * 1024 * 1024, timeoutMs: 600_000 });
      files.push({ buffer: d.buffer, mime: d.mime.startsWith('video/') ? d.mime : 'video/mp4', name: `video-${i + 1}.mp4` });
    }
    return {
      files,
      meta: {
        model,
        remoteId: final.id ?? id,
        aspect,
        resolution,
        seconds: Math.round(duration),
        cost: typeof final.usage?.cost === 'number' ? final.usage.cost : null,
        warnings,
      },
    };
  },
};
