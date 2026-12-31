import type { Adapter } from './types';
import { openaiImages } from './openai-images';
import { openrouterImages } from './openrouter-images';
import { openaiVideos } from './openai-videos';
import { openrouterVideos } from './openrouter-videos';
import { frameEngine } from './frame-engine';
import { replicate } from './replicate';
import { fal } from './fal';
import { pollinations } from './pollinations';

/**
 * Extensible provider registry. To add a new provider family, implement the
 * `Adapter` interface in this folder and append it to ADAPTERS — it becomes
 * selectable in the AI Models page with no other changes.
 */
export const ADAPTERS: Adapter[] = [openaiImages, openrouterImages, pollinations, openaiVideos, openrouterVideos, frameEngine, replicate, fal];

export const ADAPTER_MAP: Record<string, Adapter> = Object.fromEntries(ADAPTERS.map((a) => [a.meta.id, a]));

export const ADAPTER_META = ADAPTERS.map((a) => a.meta);

export const getAdapter = (id: string | null | undefined): Adapter | undefined => (id ? ADAPTER_MAP[id] : undefined);
