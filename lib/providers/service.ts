import fs from 'node:fs';
import { ApiError } from '../http';
import { getFfmpegInfo } from '../ffmpeg';
import { DEFAULT_OPENROUTER_VIDEO_MODEL } from '../config';
import { getOpenRouterConfig } from '../openrouter';
import { parseJson } from '../util';
import type { Capability, Provider, ProviderKind } from '../types';
import { createProvider, listProviders } from '../repos/providers';
import { assetFilePath, getAssetRow } from '../repos/content';
import { getProviderKey, getProviderRow, type ProviderRow } from '../repos/providers';
import { getAdapter } from './registry';
import type { AdapterRunContext, InputFile, RunJobInput, RunOutput, TestContext, TestResult } from './types';

export function providerCapabilities(provider: Provider): Capability[] {
  const adapter = getAdapter(provider.adapter);
  return adapter ? adapter.capabilitiesOf(toStrings(provider.config)) : [];
}

export function providerModelFor(provider: Provider, capability: Capability): string | null {
  return getAdapter(provider.adapter)?.modelFor(toStrings(provider.config), capability) ?? null;
}

export function supports(provider: Provider, kind: ProviderKind, capability: Capability): boolean {
  return provider.enabled && provider.kind === kind && providerCapabilities(provider).includes(capability);
}

function toStrings(config: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(config)) out[k] = v === null || v === undefined ? '' : String(v);
  return out;
}

async function loadInputs(ids: unknown, userId: string): Promise<InputFile[]> {
  const list = Array.isArray(ids) ? ids.filter((i): i is string => typeof i === 'string') : [];
  const files: InputFile[] = [];
  for (const id of list.slice(0, 4)) {
    const row = getAssetRow(id);
    if (!row || row.user_id !== userId) throw new ApiError(400, `Input asset not found: ${id}`, 'NO_INPUT');
    const filePath = assetFilePath(row.file_name);
    if (!fs.existsSync(filePath)) throw new ApiError(400, `Input file missing for asset: ${id}`, 'NO_INPUT');
    files.push({ buffer: fs.readFileSync(filePath), mime: row.mime, name: row.file_name });
  }
  return files;
}

/** Decrypts the provider key and prepares the context adapters use. Key never leaves this module. */
function buildContext(
  row: ProviderRow,
  signal: AbortSignal,
  onProgress: (p: number, s?: string) => void,
  job: AdapterRunContext['job'],
): AdapterRunContext {
  const adapter = getAdapter(row.adapter);
  return {
    baseUrl: row.base_url || adapter?.meta.defaults.baseUrl || '',
    apiKey: getProviderKey(row) ?? '',
    config: toStrings(parseJson<Record<string, unknown>>(row.config, {})),
    signal,
    onProgress,
    job,
    openRouterKey: null,
  };
}

/** Executes a job on its provider. Secrets are decrypted here and never leave this module. */
export async function executeJob(
  job: { id: string; userId: string; kind: ProviderKind; providerId: string | null; remoteId: string | null; params: Record<string, unknown> },
  signal: AbortSignal,
  onProgress: (p: number, s?: string) => void = () => {},
): Promise<RunOutput> {
  if (!job.providerId) throw new ApiError(400, 'This job has no provider attached', 'NO_PROVIDER');
  const row = getProviderRow(job.providerId);
  if (!row) throw new ApiError(400, 'The provider for this job no longer exists. Reconnect a provider in AI Models.', 'NO_PROVIDER');
  const adapter = getAdapter(row.adapter);
  if (!adapter) throw new ApiError(400, 'Unknown provider adapter', 'NO_ADAPTER');
  const ctx = buildContext(row, signal, onProgress, { id: job.id, remoteId: job.remoteId, kind: job.kind });
  ctx.openRouterKey = getOpenRouterConfig(job.userId).apiKey;
  const inputs = await loadInputs(job.params.input_asset_ids, job.userId);
  const input: RunJobInput = {
    kind: job.kind,
    capability: (job.params.capability as Capability) || 'generate',
    prompt: String(job.params.prompt ?? ''),
    negativePrompt: String(job.params.negative_prompt ?? ''),
    model: String(job.params.model ?? ''),
    params: job.params,
    inputs,
  };
  return adapter.run(ctx, input);
}

export async function testProvider(provider: Provider, signal?: AbortSignal, userId?: string): Promise<TestResult> {
  const adapter = getAdapter(provider.adapter);
  if (!adapter) return { ok: false, message: 'Unknown adapter' };
  const row = getProviderRow(provider.id);
  if (!row) return { ok: false, message: 'Provider not found' };
  const ctx: TestContext = buildContext(row, signal ?? new AbortController().signal, () => {}, { id: 'test', remoteId: null, kind: provider.kind });
  ctx.openRouterKey = userId ? getOpenRouterConfig(userId).apiKey : null;
  return adapter.test(ctx);
}

export async function listProviderModels(provider: Provider): Promise<string[]> {
  const adapter = getAdapter(provider.adapter);
  if (!adapter?.listModels) return [];
  const row = getProviderRow(provider.id);
  if (!row) return [];
  const ctx: TestContext = buildContext(row, new AbortController().signal, () => {}, { id: 'models', remoteId: null, kind: provider.kind });
  return adapter.listModels(ctx);
}

/**
 * Zero-setup convenience: every user gets a clearly labelled Pollinations image
 * provider (free, no key). It is a real provider — nothing is simulated — and
 * can be deleted from AI Models at any time.
 */
export const FREE_IMAGE_PROVIDER = { adapter: 'pollinations', name: 'Pollinations.ai (free, no key)' } as const;

export function ensureFreeImageProvider(userId: string): void {
  if (listProviders(userId, 'image').some((p) => p.adapter === FREE_IMAGE_PROVIDER.adapter)) return;
  createProvider({ userId, kind: 'image', adapter: FREE_IMAGE_PROVIDER.adapter, name: FREE_IMAGE_PROVIDER.name, baseUrl: 'https://image.pollinations.ai', apiKeyEnc: null, config: '{}', enabled: true });
}

/**
 * Zero-setup video: the free AI Frame Engine (GLM storyboard + pollinations
 * frames + FFmpeg assembly). Only provisioned when FFmpeg can actually run —
 * the engine is honest about what it can do on this server.
 */
export const FRAME_VIDEO_PROVIDER = { adapter: 'frame-engine', name: 'AI Frame Engine (GLM + Pollinations + FFmpeg)' } as const;

export function ensureFrameVideoProvider(userId: string): void {
  if (!getFfmpegInfo().available) return;
  if (listProviders(userId, 'video').some((p) => p.adapter === FRAME_VIDEO_PROVIDER.adapter)) return;
  createProvider({ userId, kind: 'video', adapter: FRAME_VIDEO_PROVIDER.adapter, name: FRAME_VIDEO_PROVIDER.name, baseUrl: 'https://image.pollinations.ai', apiKeyEnc: null, config: '{}', enabled: true });
}

/**
 * When an OpenRouter key is saved, the user also gets the OpenRouter Video
 * provider (real video-output models, billed by OpenRouter — the job reports
 * the cost). It can be disabled or deleted in AI Models at any time.
 */
export const OR_VIDEO_PROVIDER = { adapter: 'openrouter-videos', name: 'OpenRouter Video (multimodal)' } as const;

export function ensureOpenRouterVideoProvider(userId: string): void {
  if (!getOpenRouterConfig(userId).apiKey) return;
  if (listProviders(userId, 'video').some((p) => p.adapter === OR_VIDEO_PROVIDER.adapter)) return;
  createProvider({ userId, kind: 'video', adapter: OR_VIDEO_PROVIDER.adapter, name: OR_VIDEO_PROVIDER.name, baseUrl: '', apiKeyEnc: null, config: JSON.stringify({ model: DEFAULT_OPENROUTER_VIDEO_MODEL }), enabled: true });
}

export interface AdapterTestInput {
  adapter: string;
  kind: ProviderKind;
  baseUrl: string;
  apiKey?: string | null;
  providerId?: string | null;
  config: Record<string, unknown>;
}

/** Tests an adapter configuration before it is saved (typed key, or the stored key of `providerId`). */
export async function testAdapterConfig(input: AdapterTestInput, userId?: string): Promise<TestResult> {
  const adapter = getAdapter(input.adapter);
  if (!adapter) return { ok: false, message: 'Unknown adapter' };
  let apiKey = (input.apiKey ?? '').trim();
  if (!apiKey && input.providerId) {
    const row = getProviderRow(input.providerId);
    if (row) apiKey = getProviderKey(row) || '';
  }
  const ctx: TestContext = {
    baseUrl: input.baseUrl || adapter.meta.defaults.baseUrl || '',
    apiKey,
    config: toStrings(input.config),
    signal: new AbortController().signal,
    job: { id: 'test', remoteId: null, kind: input.kind },
    openRouterKey: userId ? getOpenRouterConfig(userId).apiKey : null,
  } as TestContext;
  return adapter.test(ctx);
}
