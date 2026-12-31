import type { AdapterMeta, Capability, FieldDef, ProviderKind } from '../types';

export interface InputFile {
  buffer: Buffer;
  mime: string;
  name: string;
}

export interface RunJobInput {
  kind: ProviderKind;
  capability: Capability;
  prompt: string; // final, composed prompt
  negativePrompt: string;
  model: string;
  params: Record<string, unknown>;
  inputs: InputFile[];
}

export interface AdapterRunContext {
  baseUrl: string;
  apiKey: string;
  config: Record<string, string>;
  signal: AbortSignal;
  onProgress: (progress: number, stage?: string) => void;
  job: { id: string; remoteId: string | null; kind: ProviderKind };
  /** OpenRouter key of the user, available to adapters that reuse it (openrouter-images). */
  openRouterKey: string | null;
}

export type TestContext = Omit<AdapterRunContext, 'onProgress' | 'job'>;

export interface RunOutputFile {
  buffer: Buffer;
  mime: string;
  name: string;
}

export interface RunOutput {
  files: RunOutputFile[];
  meta?: Record<string, unknown>;
}

export interface TestResult {
  ok: boolean;
  message: string;
  latencyMs?: number;
  models?: string[];
}

export interface ProviderError extends Error {
  status?: number;
  code?: string;
}

/**
 * An adapter speaks one provider API family. Adapters never see or log raw keys;
 * they receive a prepared context and return downloaded files.
 */
export interface Adapter {
  meta: AdapterMeta;
  capabilitiesOf: (config: Record<string, string>) => Capability[];
  modelFor: (config: Record<string, string>, capability: Capability) => string | null;
  test: (ctx: TestContext) => Promise<TestResult>;
  listModels?: (ctx: TestContext) => Promise<string[]>;
  run: (ctx: AdapterRunContext, input: RunJobInput) => Promise<RunOutput>;
}

export const CAPABILITY_LABELS: Record<Capability, string> = {
  generate: 'Text to image',
  edit: 'Image editing (image to image)',
  variation: 'Variations',
  upscale: 'Upscaling',
  remove_background: 'Background removal',
  remove_object: 'Object removal',
  text_to_video: 'Text to video',
  image_to_video: 'Image to video',
  video_to_video: 'Video to video',
  speech: 'Speech / voice (text to speech)',
  music: 'Music / sound effects',
  text_to_3d: 'Text to 3D',
  image_to_3d: 'Image to 3D',
};

/** Helpers shared by field definitions. */
export const helpField = (key: string, label: string, placeholder: string, help?: string): FieldDef => ({
  key,
  label,
  type: 'text',
  placeholder,
  help,
});

export const INPUT_OVERRIDE_FIELD: FieldDef = {
  key: 'input_overrides',
  label: 'Input overrides (advanced)',
  type: 'text',
  placeholder: '{"aspect_ratio": "16:9", "duration": null}',
  help: 'JSON merged into the provider request body. Set a key to null to remove a default field.',
};

export const KIND_LABELS: Record<ProviderKind, string> = { image: 'Image', video: 'Video', audio: 'Audio', '3d': '3D' };
