/**
 * Deterministic prompt engineering vocabulary. These descriptors are appended
 * to the user's prompt so generation providers receive explicit direction —
 * this is prompt composition, not generation.
 */

export interface Descriptor {
  id: string;
  label: string;
  prompt: string;
}

export const VIDEO_STYLES: Descriptor[] = [
  { id: 'cinematic', label: 'Cinematic', prompt: 'cinematic film look, anamorphic lens, shallow depth of field, natural film grain, professional color grading' },
  { id: 'realistic3d', label: 'Realistic 3D animation', prompt: 'high-end 3D animation, physically based rendering, subsurface scattering, cinematic lighting, feature-film-grade detail' },
  { id: 'product', label: 'Product advertisement', prompt: 'premium product commercial, studio lighting, glossy reflections, slow motion, clean composition, advertising photography style' },
  { id: 'car', label: 'Car cinematics', prompt: 'automotive commercial cinematography, low tracking angles, wet asphalt reflections, dramatic headlights, crisp shutter clarity' },
  { id: 'character', label: 'Character animation', prompt: 'expressive character animation, natural body mechanics, detailed facial performance, cinematic framing' },
  { id: 'environment', label: 'Environment generation', prompt: 'sweeping environment shot, atmospheric depth, volumetric light, rich environmental detail' },
  { id: 'anime', label: 'Anime', prompt: 'high-quality anime style, expressive linework, vibrant color palette, dynamic camera' },
  { id: 'documentary', label: 'Documentary', prompt: 'documentary style, handheld realism, natural lighting, observational framing' },
  { id: 'commercial', label: 'Commercial / Ad', prompt: 'polished advertising spot, bright clean lighting, upbeat pacing, crisp product focus' },
  { id: 'cinemascope', label: 'Cinemascope epic', prompt: 'epic widescreen cinematography, sweeping scale, dramatic skies, orchestral grandeur mood' },
];

export const IMAGE_STYLES: Descriptor[] = [
  { id: 'photoreal', label: 'Photorealistic', prompt: 'photorealistic, shot on 35mm film, natural light, ultra detailed' },
  { id: 'render3d', label: 'Realistic 3D render', prompt: 'realistic 3D render, octane render, ray tracing, studio lighting, high detail' },
  { id: 'product', label: 'Product design', prompt: 'product design visualization, studio lighting, clean background, premium materials' },
  { id: 'architecture', label: 'Architecture visualization', prompt: 'architectural visualization, wide-angle, golden light, photoreal materials, clean lines' },
  { id: 'vehicle', label: 'Vehicle design', prompt: 'vehicle design render, dramatic automotive photography, reflective paint, showroom lighting' },
  { id: 'concept', label: 'Concept art', prompt: 'concept art, painterly, cinematic, intricate detail, atmospheric' },
  { id: 'character', label: 'Character design', prompt: 'character design sheet, expressive pose, consistent design, high detail' },
  { id: 'anime', label: 'Anime', prompt: 'anime illustration, vibrant, clean linework, dramatic lighting' },
  { id: 'portrait', label: 'Portrait', prompt: 'editorial portrait photography, 85mm lens, soft key light, shallow depth of field' },
  { id: 'abstract', label: 'Abstract', prompt: 'abstract art, flowing shapes, bold colors, modern composition' },
];

export const CAMERA_MOVES: Descriptor[] = [
  { id: 'static', label: 'Static (locked-off)', prompt: 'static camera on a tripod' },
  { id: 'dolly_in', label: 'Dolly in', prompt: 'slow dolly-in toward the subject' },
  { id: 'dolly_out', label: 'Dolly out', prompt: 'slow dolly-out revealing the scene' },
  { id: 'pan', label: 'Pan', prompt: 'smooth horizontal pan' },
  { id: 'tilt', label: 'Tilt', prompt: 'slow vertical tilt' },
  { id: 'orbit', label: 'Orbit', prompt: 'orbiting camera around the subject' },
  { id: 'tracking', label: 'Tracking shot', prompt: 'side tracking shot following the subject' },
  { id: 'crane', label: 'Crane', prompt: 'crane shot rising over the scene' },
  { id: 'aerial', label: 'Aerial / drone', prompt: 'aerial drone shot' },
  { id: 'zoom', label: 'Push zoom', prompt: 'slow push-in zoom' },
  { id: 'handheld', label: 'Handheld', prompt: 'subtle handheld camera movement' },
  { id: 'fpv', label: 'FPV fly-through', prompt: 'fast FPV drone fly-through' },
];

export const LIGHTING: Descriptor[] = [
  { id: 'natural', label: 'Natural', prompt: 'natural daylight' },
  { id: 'golden_hour', label: 'Golden hour', prompt: 'golden hour sunlight' },
  { id: 'blue_hour', label: 'Blue hour', prompt: 'blue hour dusk light' },
  { id: 'studio', label: 'Studio soft', prompt: 'soft studio lighting' },
  { id: 'neon', label: 'Neon', prompt: 'neon colored accent lighting' },
  { id: 'low_key', label: 'Low key', prompt: 'low-key dramatic lighting' },
  { id: 'volumetric', label: 'Volumetric', prompt: 'volumetric light rays' },
  { id: 'night', label: 'Night', prompt: 'moody night lighting' },
  { id: 'overcast', label: 'Overcast', prompt: 'soft overcast light' },
  { id: 'dramatic', label: 'Dramatic contrast', prompt: 'high-contrast dramatic lighting' },
];

export const COMPOSITIONS: Descriptor[] = [
  { id: 'wide', label: 'Wide establishing', prompt: 'wide establishing shot' },
  { id: 'medium', label: 'Medium', prompt: 'medium shot' },
  { id: 'close_up', label: 'Close-up', prompt: 'close-up' },
  { id: 'extreme_close_up', label: 'Extreme close-up', prompt: 'extreme close-up' },
  { id: 'pov', label: 'POV', prompt: 'point-of-view shot' },
  { id: 'overhead', label: 'Overhead', prompt: 'top-down overhead shot' },
  { id: 'low_angle', label: 'Low angle hero', prompt: 'low angle hero shot' },
  { id: 'portrait', label: 'Portrait framing', prompt: 'centered portrait framing' },
  { id: 'thirds', label: 'Rule of thirds', prompt: 'rule-of-thirds composition' },
];

export const MOTION: Descriptor[] = [
  { id: 'slow', label: 'Slow / deliberate', prompt: 'slow, deliberate motion' },
  { id: 'medium', label: 'Natural', prompt: 'natural paced motion' },
  { id: 'fast', label: 'Fast', prompt: 'fast dynamic motion' },
  { id: 'intense', label: 'Intense', prompt: 'intense high-energy motion' },
];

export const QUALITY_LEVELS: Descriptor[] = [
  { id: 'draft', label: 'Draft (fast)', prompt: 'draft quality' },
  { id: 'standard', label: 'Standard', prompt: '' },
  { id: 'high', label: 'High', prompt: 'highest quality output' },
];

export const DEFAULT_NEGATIVE = 'blurry, low quality, distorted, deformed, watermark, text, extra limbs, bad anatomy, oversaturated, jpeg artifacts, flickering';

function pick(list: Descriptor[], id: unknown): Descriptor | undefined {
  return list.find((d) => d.id === id);
}

export function composeVideoPrompt(p: {
  prompt: string;
  style?: string;
  camera?: string;
  lighting?: string;
  composition?: string;
  motion?: string;
  negative?: string;
  fps?: number;
}): { prompt: string; negative: string } {
  const parts: string[] = [p.prompt.trim().replace(/\s+/g, ' ')];
  const style = pick(VIDEO_STYLES, p.style);
  if (style) parts.push(`Style: ${style.prompt}`);
  if (p.composition && p.composition !== 'wide') {
    const c = pick(COMPOSITIONS, p.composition);
    if (c) parts.push(`Framing: ${c.prompt}`);
  }
  const cam = pick(CAMERA_MOVES, p.camera);
  if (cam && cam.id !== 'static') parts.push(`Camera: ${cam.prompt}`);
  const light = pick(LIGHTING, p.lighting);
  if (light && light.id !== 'natural') parts.push(`Lighting: ${light.prompt}`);
  const motion = pick(MOTION, p.motion);
  if (motion && motion.id !== 'medium') parts.push(`Motion: ${motion.prompt}`);
  if (p.fps && p.fps !== 24) parts.push(`${p.fps} fps`);
  const negative = p.negative?.trim() || DEFAULT_NEGATIVE;
  return { prompt: parts.filter(Boolean).join('. '), negative };
}

export function composeImagePrompt(p: { prompt: string; style?: string; lighting?: string; negative?: string }): { prompt: string; negative: string } {
  const parts: string[] = [p.prompt.trim().replace(/\s+/g, ' ')];
  const style = pick(IMAGE_STYLES, p.style);
  if (style) parts.push(style.prompt);
  const light = pick(LIGHTING, p.lighting);
  if (light && light.id !== 'natural') parts.push(light.prompt);
  return { prompt: parts.filter(Boolean).join(', '), negative: p.negative?.trim() || DEFAULT_NEGATIVE };
}

export const descriptorLabel = (list: Descriptor[], id: string | undefined) => list.find((d) => d.id === id)?.label ?? id ?? '';
