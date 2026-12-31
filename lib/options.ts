/**
 * Client-safe generation option catalogs shared by the UI and the server validator.
 * (lib/generate.ts imports from here — never import lib/repos or lib/http in client code.)
 */
export const ASPECTS = ['16:9', '9:16', '1:1'] as const;
export const RESOLUTIONS = ['480p', '720p', '1080p', '4K'] as const;
export const FPS = [12, 24, 30, 48, 60] as const;
export const QUALITY = ['draft', 'standard', 'high'] as const;

export type Aspect = (typeof ASPECTS)[number];
export type Resolution = (typeof RESOLUTIONS)[number];
export type Quality = (typeof QUALITY)[number];

export const ASPECT_OPTIONS = ASPECTS.map((a) => ({ value: a, label: a }));
export const RESOLUTION_OPTIONS = RESOLUTIONS.map((r) => ({ value: r, label: r === '4K' ? '4K (when supported)' : r }));
export const FPS_OPTIONS = FPS.map((f) => ({ value: String(f), label: `${f} fps` }));
export const QUALITY_OPTIONS: { value: Quality; label: string }[] = [
  { value: 'draft', label: 'Draft · fast' },
  { value: 'standard', label: 'Standard' },
  { value: 'high', label: 'High · slow' },
];

export const VIDEO_MODES = [
  { id: 'text_to_video', label: 'Text to Video' },
  { id: 'image_to_video', label: 'Image to Video' },
  { id: 'video_to_video', label: 'Video to Video' },
  { id: 'text_to_3d', label: 'Text to 3D Scene' },
  { id: 'image_to_3d', label: 'Image to 3D Scene' },
] as const;

export const IMAGE_MODES = [
  { id: 'generate', label: 'Text to Image' },
  { id: 'edit', label: 'Image to Image' },
  { id: 'variation', label: 'Variations' },
  { id: 'upscale', label: 'Upscale' },
  { id: 'remove_background', label: 'Background removal' },
  { id: 'remove_object', label: 'Object removal' },
] as const;

/** Modes of a generation request; determines which providers qualify. */
export type GenerateMode = (typeof VIDEO_MODES)[number]['id'] | (typeof IMAGE_MODES)[number]['id'] | 'speech' | 'music' | 'image_to_3d';

/** localStorage key for cross-page hand-off into the Video Generator (see VideoDraft in lib/types). */
export const VIDEO_DRAFT_KEY = 'fouad.video.draft';
