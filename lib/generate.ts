import { ApiError } from './http';
import { ASPECTS, FPS, QUALITY, RESOLUTIONS } from './options';
import { CAMERA_MOVES, COMPOSITIONS, IMAGE_STYLES, LIGHTING, MOTION, VIDEO_STYLES, composeImagePrompt, composeVideoPrompt } from './prompt';
import { listProviders } from './repos/providers';
import { vNum, vOneOf, vRecord, vStr } from './util';
import type { Capability, Provider, ProviderKind } from './types';
import { providerModelFor, supports } from './providers/service';

export interface NormalizedJob {
  kind: ProviderKind;
  capability: Capability;
  prompt: string; // composed, sent to the model
  negative: string;
  userPrompt: string;
  params: Record<string, unknown>;
  inputAssetIds: string[];
  model: string;
  providerId: string | null;
  projectId: string | null;
}


const CAPS_BY_KIND: Record<ProviderKind, Capability[]> = {
  video: ['text_to_video', 'image_to_video', 'video_to_video'],
  image: ['generate', 'edit', 'variation', 'upscale', 'remove_background', 'remove_object'],
  audio: ['speech', 'music'],
  '3d': ['text_to_3d', 'image_to_3d'],
};

const DEFAULT_CAP: Record<ProviderKind, Capability> = { video: 'text_to_video', image: 'generate', audio: 'speech', '3d': 'text_to_3d' };

/** Validates a generation request and composes the final prompt. Throws ApiError(400) with NO_PROVIDER when nothing can serve it. */
export function normalizeJob(userId: string, body: Record<string, unknown>): NormalizedJob {
  const kind = vOneOf(body.kind, ['video', 'image', 'audio', '3d'] as const, 'kind', 'video');
  const userPrompt = vStr(body.prompt, { name: 'prompt', max: 4000, required: true });
  const negative = vStr(body.negative, { name: 'negative', max: 1000 });
  const p = vRecord(body.params, 'params');
  const inputAssetIds = Array.isArray(body.inputAssetIds) ? body.inputAssetIds.filter((i): i is string => typeof i === 'string').slice(0, 4) : [];

  const allowed = CAPS_BY_KIND[kind];
  const defaultCap = inputAssetIds.length ? (kind === 'video' ? 'image_to_video' : kind === 'image' ? 'edit' : kind === '3d' ? 'image_to_3d' : DEFAULT_CAP[kind]) : DEFAULT_CAP[kind];
  const capability = vOneOf<Capability>(body.mode, allowed, 'mode', defaultCap as Capability);

  const params: Record<string, unknown> = {
    aspect: vOneOf(p.aspect, ASPECTS, 'aspect', kind === 'video' ? '16:9' : kind === 'image' ? '1:1' : '16:9'),
    resolution: vOneOf(p.resolution, RESOLUTIONS, 'resolution', '720p'),
    duration: vNum(p.duration, { name: 'duration', min: 1, max: 120, default: 8 }),
    fps: Number(vOneOf(p.fps === undefined ? undefined : String(p.fps), FPS.map(String), 'fps', '24')),
    quality: vOneOf(p.quality, QUALITY, 'quality', 'standard'),
    n: vNum(p.n, { name: 'n', min: 1, max: 4, integer: true, default: 1 }),
    strength: vNum(p.strength, { name: 'strength', min: 0, max: 1, default: 0.65 }),
    seed: p.seed === '' || p.seed === undefined || p.seed === null ? null : vNum(p.seed, { name: 'seed', min: 0, max: 4294967295, integer: true }),
    style: vOneOf(p.style, VIDEO_STYLES.map((d) => d.id), 'style', ''),
    camera: vOneOf(p.camera, CAMERA_MOVES.map((d) => d.id), 'camera', ''),
    lighting: vOneOf(p.lighting, LIGHTING.map((d) => d.id), 'lighting', ''),
    composition: vOneOf(p.composition, COMPOSITIONS.map((d) => d.id), 'composition', ''),
    motion: vOneOf(p.motion, MOTION.map((d) => d.id), 'motion', ''),
    image_style: vOneOf(p.image_style, IMAGE_STYLES.map((d) => d.id), 'image_style', ''),
  };

  // Text-only operations (background removal, upscaling, speech) do not require a prompt — default to an instruction.
  const promptText = userPrompt || (kind === 'image' && capability !== 'generate' && capability !== 'edit' ? `Perform ${capability.replace(/_/g, ' ')}` : '');
  if (!promptText) throw new ApiError(400, 'prompt is required', 'VALIDATION');

  let prompt = promptText;
  let negativePrompt = negative;
  if (kind === 'video') {
    ({ prompt, negative: negativePrompt } = composeVideoPrompt({ prompt: promptText, style: String(params.style), camera: String(params.camera), lighting: String(params.lighting), composition: String(params.composition), motion: String(params.motion), negative, fps: Number(params.fps) }));
  } else if (kind === 'image' && capability === 'generate') {
    ({ prompt, negative: negativePrompt } = composeImagePrompt({ prompt: promptText, style: String(params.image_style), lighting: String(params.lighting), negative }));
  }

  // Provider selection: the requested one if it qualifies, otherwise the first that supports kind+capability.
  const providers = listProviders(userId, kind);
  const requested = typeof body.providerId === 'string' ? providers.find((x) => x.id === body.providerId) : undefined;
  if (body.providerId && !requested) throw new ApiError(404, 'Provider not found', 'NOT_FOUND');
  const provider: Provider | undefined = requested && supports(requested, kind, capability) ? requested : providers.find((x) => supports(x, kind, capability));
  if (!provider) {
    throw new ApiError(400, `No connected provider can do "${capability.replace(/_/g, ' ')}" for ${kind} output. Connect a compatible provider in AI Models, then try again.`, 'NO_PROVIDER', { kind, capability });
  }
  const model = vStr(body.model, { name: 'model', max: 200 }) || providerModelFor(provider, capability) || '';

  return {
    kind,
    capability,
    prompt,
    negative: negativePrompt,
    userPrompt,
    params: { ...params, capability, user_prompt: userPrompt, prompt, negative_prompt: negativePrompt },
    inputAssetIds,
    model,
    providerId: provider.id,
    projectId: typeof body.projectId === 'string' && body.projectId ? body.projectId : null,
  };
}
