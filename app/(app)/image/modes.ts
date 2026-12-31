/**
 * Image Studio mode metadata + persisted settings (client-safe, no server modules).
 */
import { Eraser, Expand, ImagePlus, Layers, Scan, WandSparkles } from 'lucide-react';
import { ASPECTS, IMAGE_MODES, RESOLUTIONS } from '@/lib/options';
import { IMAGE_STYLES } from '@/lib/prompt';
import type { StringsKey } from './strings';

export type ImageMode = (typeof IMAGE_MODES)[number]['id'];

export const IMAGE_MODE_IDS: ImageMode[] = IMAGE_MODES.map((m) => m.id);

type ModeIcon = typeof ImagePlus;
/** Tab icon per mode. */
export const MODE_ICON: Record<ImageMode, ModeIcon> = {
  generate: ImagePlus,
  edit: WandSparkles,
  variation: Layers,
  upscale: Expand,
  remove_background: Scan,
  remove_object: Eraser,
};

/** Modes that need a source image as input. */
export const INPUT_REQUIRED: Record<ImageMode, boolean> = {
  generate: false,
  edit: true,
  variation: true,
  upscale: true,
  remove_background: true,
  remove_object: true,
};

/** Modes where the prompt must be filled by the user. */
export const PROMPT_REQUIRED: Record<ImageMode, boolean> = {
  generate: true,
  edit: true,
  variation: false,
  upscale: false,
  remove_background: false,
  remove_object: true,
};

/** Modes that accept more than one output (`n` 1–4). */
export const MULTI_OUTPUT: Record<ImageMode, boolean> = {
  generate: true,
  variation: true,
  edit: false,
  upscale: false,
  remove_background: false,
  remove_object: false,
};

/** Instruction sent when a prompt is optional and the user left it empty (the API requires a prompt). */
export const FALLBACK_PROMPT: Partial<Record<ImageMode, string>> = {
  variation: 'Create variations of this image',
  upscale: 'Upscale this image to high resolution while preserving fine detail',
  remove_background: 'Remove the background and keep the subject with clean edges',
};

export const MODE_LABEL: Record<ImageMode, StringsKey> = {
  generate: 'mode_generate',
  edit: 'mode_edit',
  variation: 'mode_variation',
  upscale: 'mode_upscale',
  remove_background: 'mode_remove_background',
  remove_object: 'mode_remove_object',
};

export const MODE_HINT: Record<ImageMode, StringsKey> = {
  generate: 'hint_generate',
  edit: 'hint_edit',
  variation: 'hint_variation',
  upscale: 'hint_upscale',
  remove_background: 'hint_remove_background',
  remove_object: 'hint_remove_object',
};

export const MODE_PLACEHOLDER: Record<ImageMode, StringsKey> = {
  generate: 'placeholder_generate',
  edit: 'placeholder_edit',
  variation: 'placeholder_variation',
  upscale: 'placeholder_upscale',
  remove_background: 'placeholder_remove_background',
  remove_object: 'placeholder_remove_object',
};

export const MODE_ACTION: Record<ImageMode, StringsKey> = {
  generate: 'go_generate',
  edit: 'go_edit',
  variation: 'go_variation',
  upscale: 'go_upscale',
  remove_background: 'go_remove_background',
  remove_object: 'go_remove_object',
};

/** Style id → label/description keys ('none' = no style chip). Explicit literals keep the keys type-checked. */
export const STYLE_LABEL: Record<string, StringsKey> = {
  none: 'styleNone',
  photoreal: 'style_photoreal',
  render3d: 'style_render3d',
  product: 'style_product',
  architecture: 'style_architecture',
  vehicle: 'style_vehicle',
  concept: 'style_concept',
  character: 'style_character',
  anime: 'style_anime',
  portrait: 'style_portrait',
  abstract: 'style_abstract',
};
export const STYLE_DESC: Record<string, StringsKey> = {
  none: 'desc_none',
  photoreal: 'desc_photoreal',
  render3d: 'desc_render3d',
  product: 'desc_product',
  architecture: 'desc_architecture',
  vehicle: 'desc_vehicle',
  concept: 'desc_concept',
  character: 'desc_character',
  anime: 'desc_anime',
  portrait: 'desc_portrait',
  abstract: 'desc_abstract',
};

// ─── limits (mirror lib/generate.ts validation) ─────────────────────────────
export const MAX_PROMPT = 4000;
export const MAX_NEGATIVE = 1000;
export const MAX_SEED = 4294967295;

// ─── persisted settings ─────────────────────────────────────────────────────
export const SETTINGS_KEY = 'fouad.image.settings';
export const PROMPT_FIELD_ID = 'image-prompt';

export interface StudioSettings {
  style: string;
  aspect: string;
  resolution: string;
  n: number;
  seedOn: boolean;
  seed: number;
  negative: string;
  projectId: string;
  providerId: string | null;
  model: string;
}

export const DEFAULT_SETTINGS: StudioSettings = {
  style: '',
  aspect: '1:1',
  resolution: '720p',
  n: 1,
  seedOn: false,
  seed: 0,
  negative: '',
  projectId: '',
  providerId: null,
  model: '',
};

export function randomSeed(): number {
  return Math.floor(Math.random() * MAX_SEED);
}

export function validSeed(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_SEED;
}

/** Coerces anything found in localStorage into a valid settings object. */
export function sanitizeSettings(raw: unknown): StudioSettings {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const num = (v: unknown): number => (validSeed(v) ? v : DEFAULT_SETTINGS.seed);
  return {
    style: typeof r.style === 'string' && IMAGE_STYLES.some((d) => d.id === r.style) ? r.style : DEFAULT_SETTINGS.style,
    aspect: typeof r.aspect === 'string' && (ASPECTS as readonly string[]).includes(r.aspect) ? r.aspect : DEFAULT_SETTINGS.aspect,
    resolution: typeof r.resolution === 'string' && (RESOLUTIONS as readonly string[]).includes(r.resolution) ? r.resolution : DEFAULT_SETTINGS.resolution,
    n: typeof r.n === 'number' && Number.isInteger(r.n) && r.n >= 1 && r.n <= 4 ? r.n : DEFAULT_SETTINGS.n,
    seedOn: r.seedOn === true,
    seed: num(r.seed),
    negative: typeof r.negative === 'string' ? r.negative.slice(0, MAX_NEGATIVE) : DEFAULT_SETTINGS.negative,
    projectId: typeof r.projectId === 'string' ? r.projectId : DEFAULT_SETTINGS.projectId,
    providerId: typeof r.providerId === 'string' ? r.providerId : DEFAULT_SETTINGS.providerId,
    model: typeof r.model === 'string' ? r.model : DEFAULT_SETTINGS.model,
  };
}
