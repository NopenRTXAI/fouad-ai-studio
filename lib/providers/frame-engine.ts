import fs from 'node:fs';
import path from 'node:path';
import { ApiError } from '../http';
import { TMP_DIR, DEFAULT_TEXT_MODEL, OPENROUTER_BASE_URL } from '../config';
import { extractJson } from '../util';
import { chatCompletion, DEFAULT_FALLBACKS } from '../openrouter';
import { renderFrameVideo, getFfmpegInfo, type FrameMotion } from '../ffmpeg';
import { randomToken } from '../ids';
import { downloadBuffer } from './http-utils';
import { withRetry } from './pollinations';
import type { Adapter, RunJobInput, RunOutput, TestContext } from './types';

/**
 * AI Frame Engine — the free zero-key video pipeline:
 *   1. the OpenRouter text model (GLM-5.3) plans a keyframe storyboard (JSON),
 *   2. pollinations.ai renders each keyframe image (free, no key),
 *   3. FFmpeg assembles the frames into an MP4 with Ken Burns motion + cross-fades.
 * Real generation at every step — nothing simulated. Continuity between frames is
 * approximate by nature (each frame is an independent image); this is stated in
 * the job metadata, never hidden.
 */

const POLLINATIONS = 'https://image.pollinations.ai';
const SIZES: Record<string, [number, number]> = { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [960, 960] };
const MOTIONS: FrameMotion[] = ['in', 'out', 'static', 'pan-left', 'pan-right'];

interface PlannedFrame {
  visual: string;
  motion?: string;
  transition?: string;
}
interface Plan {
  style_block: string;
  frames: PlannedFrame[];
}

const SYSTEM = `You are the storyboard planner of a video engine. Given a creative brief, plan a short keyframe sequence.
Reply with ONLY a JSON object, no prose, no markdown:
{"style_block": "<one paragraph: shared look — subject, wardrobe, setting, palette, lens, lighting — repeated across frames for continuity>",
 "frames": [{"visual": "<full image prompt for this keyframe, 35-60 words, concrete and cinematic, consistent with style_block>", "motion": "in|out|static|pan-left|pan-right", "transition": "fade|cut"}]}
Rules: every frame must keep the same characters/setting described in style_block; motion describes the camera for that shot; the sequence must tell one continuous scene.`;

function localFallbackPlan(prompt: string, n: number): Plan {
  const beats = [
    'wide establishing shot of the scene, golden hour light',
    'medium shot, subject centered, gentle rim light',
    'close-up detail shot with shallow depth of field',
    'dramatic low-angle shot, strong contrast',
    'over-the-shoulder shot, atmospheric haze',
    'side profile shot, cool blue tones',
    'final wide shot, the subject small in the vast scene',
  ];
  return {
    style_block: `${prompt}. Cinematic still photography, consistent characters, setting, wardrobe and color palette across every frame.`,
    frames: Array.from({ length: n }, (_, i) => ({
      visual: `${prompt}. ${beats[i % beats.length]}`,
      motion: MOTIONS[i % 3],
      transition: i === 0 ? 'cut' : 'fade',
    })),
  };
}

export const frameEngine: Adapter = {
  meta: {
    id: 'frame-engine',
    label: 'AI Frame Engine (GLM + Pollinations + FFmpeg)',
    description: 'Free zero-key video pipeline: your OpenRouter text model (GLM-5.3) plans a keyframe storyboard, pollinations.ai renders each keyframe image, and FFmpeg assembles an MP4 with camera motion and cross-fades. Frames are independent images, so continuity is approximate.',
    kinds: ['video'],
    capabilities: ['text_to_video', 'image_to_video'],
    fields: [
      { key: 'model', label: 'Planner model (OpenRouter)', type: 'text', placeholder: DEFAULT_TEXT_MODEL, help: 'The text model that writes the keyframe storyboard. Defaults to your API Settings model.' },
      { key: 'image_model', label: 'Frame renderer (pollinations.ai)', type: 'text', placeholder: 'flux', help: 'Image model used for the keyframes, e.g. flux, turbo.' },
      { key: 'keyframes', label: 'Keyframes (blank = auto)', type: 'text', placeholder: 'auto', help: 'Number of keyframes (3–10). Blank: auto from the duration.' },
    ],
    defaults: { baseUrl: POLLINATIONS, config: { model: '', image_model: 'flux' } },
    docsUrl: 'https://pollinations.ai',
  },
  capabilitiesOf: () => ['text_to_video', 'image_to_video'],
  modelFor: (config) => (config.model || '').trim() || DEFAULT_TEXT_MODEL,
  async test(ctx: TestContext) {
    const started = Date.now();
    const ffmpeg = getFfmpegInfo();
    if (!ffmpeg.available) return { ok: false, message: 'FFmpeg is not installed on the server — this engine cannot assemble videos here.', latencyMs: Date.now() - started };
    try {
      const res = await fetch(`${ctx.baseUrl}/models`, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`pollinations.ai answered HTTP ${res.status}`);
      return { ok: true, message: `Connected — FFmpeg ${ffmpeg.version} ready, pollinations.ai reachable. Keyframes are planned with your OpenRouter model when a job runs.`, latencyMs: Date.now() - started };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Connection failed', latencyMs: Date.now() - started };
    }
  },
  listModels: async (ctx) => {
    const res = await fetch(`${ctx.baseUrl}/models`, { signal: AbortSignal.timeout(20_000) });
    const models = (await res.json()) as unknown[];
    return (Array.isArray(models) ? models : []).map((m) => (typeof m === 'string' ? m : String((m as { name?: string }).name ?? m)));
  },
  async run(ctx, input: RunJobInput): Promise<RunOutput> {
    const ffmpeg = getFfmpegInfo();
    if (!ffmpeg.available) throw new ApiError(502, 'FFmpeg is not installed on the server — the AI Frame Engine cannot assemble videos here.', 'NO_FFMPEG');
    const warnings: string[] = ['Free pipeline: keyframes are independent AI images (light pollinations.ai watermark may show); motion between them is camera-only, so continuity is approximate.'];

    const aspect = String(input.params.aspect || '16:9');
    const scale = input.params.resolution === '4K' ? 1.25 : input.params.resolution === '1080p' ? 1 : input.params.resolution === '480p' ? 0.6 : 0.75; // default 720p
    const [bw, bh] = SIZES[aspect] ?? SIZES['16:9'];
    const width = Math.round((bw * scale) / 8) * 8;
    const height = Math.round((bh * scale) / 8) * 8;
    const fps = Math.max(12, Math.min(60, Number(input.params.fps) || 24));
    const requested = Math.max(2, Math.min(20, Number(input.params.duration) || 8));
    if (Number(input.params.duration) > 20) warnings.push(`Duration capped to 20s (free frame engine; use OpenRouter Video for longer clips).`);
    const n = Math.max(3, Math.min(10, Number(ctx.config.keyframes) || Math.round(requested / 2.5) || 4));
    const seedBase = typeof input.params.seed === 'number' ? input.params.seed : Math.floor(Math.random() * 1_000_000);

    /* ── 1. plan the storyboard with the OpenRouter text model ── */
    ctx.onProgress(4, 'planning keyframes');
    let plan = localFallbackPlan(input.prompt || String(input.params.user_prompt || ''), n);
    let planner = 'local-fallback';
    const orKey = ctx.openRouterKey;
    if (orKey) {
      const plannerModel = (input.model || ctx.config.model || DEFAULT_TEXT_MODEL).trim();
      try {
        const res = await chatCompletion({
          apiKey: orKey,
          baseUrl: OPENROUTER_BASE_URL,
          model: plannerModel,
          messages: [
            { role: 'system', content: SYSTEM },
            { role: 'user', content: `Brief: ${input.prompt}\nAspect ratio: ${aspect}. Plan exactly ${n} keyframes.` },
          ],
          fallbacks: DEFAULT_FALLBACKS,
          temperature: 0.6,
          maxTokens: 1600,
          signal: ctx.signal,
          retries: 2,
          reasoningEffort: 'low',
        });
        const parsed = extractJson(res.content) as Partial<Plan> | null;
        if (parsed && Array.isArray(parsed.frames) && parsed.frames.length >= 2 && typeof parsed.style_block === 'string') {
          plan = {
            style_block: parsed.style_block.slice(0, 900),
            frames: parsed.frames.slice(0, n).map((f) => ({ visual: String(f?.visual ?? '').slice(0, 700), motion: String(f?.motion ?? 'in'), transition: String(f?.transition ?? 'fade') })),
          };
          while (plan.frames.length < n) plan.frames.push(plan.frames[plan.frames.length - 1]);
          planner = res.model || plannerModel;
        }
      } catch {
        warnings.push('The planner model failed or was rate-limited; a local storyboard template was used instead.');
      }
    } else {
      warnings.push('No OpenRouter key found — a local storyboard template was used. Add the key in API Settings for AI-planned keyframes.');
    }

    /* ── 2. render every keyframe with pollinations.ai (free) ── */
    fs.mkdirSync(TMP_DIR, { recursive: true });
    const token = randomToken(8);
    const work = path.join(TMP_DIR, `frame-${token}`);
    fs.mkdirSync(work, { recursive: true });
    const frameFiles: { file: string; motion: FrameMotion; transition: 'fade' | 'cut' }[] = [];
    const imageModel = (ctx.config.image_model || 'flux').trim();
    const inputRef = input.inputs[0];
    try {
      for (let i = 0; i < n; i++) {
        ctx.signal.throwIfAborted();
        const share = Math.round((i / n) * 60) + 12;
        ctx.onProgress(share, `rendering keyframe ${i + 1} of ${n}`);
        const f = plan.frames[i];
        let file: string;
        if (i === 0 && inputRef && /^image\//.test(inputRef.mime)) {
          // image_to_video: the uploaded image IS the first keyframe.
          file = path.join(work, `frame-000.${inputRef.mime.split('/')[1].replace('jpeg', 'jpg')}`);
          fs.writeFileSync(file, inputRef.buffer);
          warnings.push('Your uploaded image is used as the first keyframe; later frames keep its scene only approximately.');
        } else {
          const imagePrompt = `${plan.style_block}. ${f?.visual ?? input.prompt}`.replace(/\s+/g, ' ').slice(0, 1500);
          const params = new URLSearchParams({ width: String(width), height: String(height), model: imageModel, seed: String(seedBase + i), nologo: 'true' });
          const url = `${POLLINATIONS}/prompt/${encodeURIComponent(imagePrompt)}?${params.toString()}`;
          const d = await withRetry(async () => downloadBuffer(url, { signal: ctx.signal, maxBytes: 80 * 1024 * 1024, timeoutMs: 240_000 }), ctx.signal);
          const mime = d.mime.startsWith('image/') ? d.mime : 'image/jpeg';
          const ext = mime.split('/')[1].replace('jpeg', 'jpg');
          file = path.join(work, `frame-${String(i).padStart(3, '0')}.${ext}`);
          fs.writeFileSync(file, d.buffer);
        }
        const motion = MOTIONS.includes(String(f?.motion) as FrameMotion) ? (String(f.motion) as FrameMotion) : i % 3 === 0 ? 'in' : i % 3 === 1 ? 'out' : 'static';
        frameFiles.push({ file, motion, transition: f?.transition === 'cut' ? 'cut' : 'fade' });
      }

      /* ── 3. assemble with FFmpeg ── */
      ctx.onProgress(80, 'assembling video');
      const outPath = path.join(work, 'video.mp4');
      const res = await renderFrameVideo(frameFiles, outPath, { width, height, fps, duration: requested });
      if (!res.ok) throw new ApiError(502, res.error || 'FFmpeg assembly failed', 'FFMPEG_FAILED');
      ctx.onProgress(95, 'finalising');
      const buffer = fs.readFileSync(outPath);
      if (!buffer.length) throw new ApiError(502, 'The assembled video is empty', 'UPSTREAM_EMPTY');
      return {
        files: [{ buffer, mime: 'video/mp4', name: 'video.mp4' }],
        meta: {
          engine: 'frame-engine',
          planner,
          renderer: `pollinations.ai/${imageModel}`,
          keyframes: n,
          width,
          height,
          fps,
          seconds: requested,
          aspect,
          seed: seedBase,
          storyboard: plan.frames.map((f) => ({ motion: f.motion, transition: f.transition, visual: f.visual.slice(0, 160) })),
          warnings,
        },
      };
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  },
};
