export type Lang = 'en' | 'ar';

export type ProviderKind = 'image' | 'video' | 'audio' | '3d';

export type Capability =
  | 'generate'
  | 'edit'
  | 'variation'
  | 'upscale'
  | 'remove_background'
  | 'remove_object'
  | 'text_to_video'
  | 'image_to_video'
  | 'video_to_video'
  | 'speech'
  | 'music'
  | 'text_to_3d'
  | 'image_to_3d';

export interface UserPrefs {
  lang?: Lang;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  prefs: UserPrefs;
  createdAt: number;
}

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface Job {
  id: string;
  userId: string;
  projectId: string | null;
  kind: ProviderKind;
  providerId: string | null;
  status: JobStatus;
  progress: number; // 0..100
  stage: string;
  params: Record<string, unknown>;
  assetId: string | null;
  error: string | null;
  remoteId: string | null;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
}

export type AssetKind = ProviderKind | 'other';

export interface Asset {
  id: string;
  userId: string;
  projectId: string | null;
  kind: AssetKind;
  name: string;
  fileName: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  duration: number | null;
  prompt: string | null;
  meta: Record<string, unknown>;
  source: 'upload' | 'generated' | 'editor' | 'studio3d';
  createdAt: number;
  url: string;
}

export type ProjectKind = 'video' | 'image' | '3d' | 'editor' | 'assistant' | 'general';

export interface Project {
  id: string;
  userId: string;
  name: string;
  kind: ProjectKind;
  data: Record<string, unknown>;
  thumbnail: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface Provider {
  id: string;
  kind: ProviderKind;
  adapter: string;
  name: string;
  baseUrl: string;
  hasKey: boolean;
  keyHint: string;
  config: Record<string, unknown>;
  enabled: boolean;
  lastTestAt: number | null;
  lastTestOk: boolean | null;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ExportRecord {
  id: string;
  userId: string;
  projectId: string | null;
  name: string;
  format: string;
  assetId: string | null;
  size: number | null;
  status: string;
  createdAt: number;
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  projectId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  meta: Record<string, unknown>;
  createdAt: number;
}

export interface FieldOption {
  value: string;
  label: string;
}

export interface FieldDef {
  key: string;
  label: string;
  type: 'text' | 'select' | 'number' | 'toggle';
  placeholder?: string;
  help?: string;
  secret?: boolean;
  required?: boolean;
  options?: FieldOption[];
}

export interface AdapterMeta {
  id: string;
  label: string;
  description: string;
  kinds: ProviderKind[];
  capabilities: Capability[];
  fields: FieldDef[];
  defaults: { baseUrl?: string; config?: Record<string, string> };
  docsUrl?: string;
}

export interface ORModel {
  id: string;
  name: string;
  contextLength: number;
  pricing: { prompt: number; completion: number; image: number };
  outputModalities: string[];
  inputModalities: string[];
}

export interface TestRecord {
  ok: boolean;
  at: number;
  latencyMs?: number;
  error?: string;
  message?: string;
}

export interface OpenRouterStatus {
  configured: boolean;
  source: 'db' | 'env' | null;
  maskedKey: string;
  model: string;
  customModel: string;
  baseUrl: string;
  lastTest: TestRecord | null;
  fallbacks: string[];
}

export interface UsageInfo {
  label: string | null;
  usage: number | null;
  limit: number | null;
  limitRemaining: number | null;
  isFreeTier: boolean | null;
  currency: string;
  creditsIngress: string | null;
}

export interface SystemStatus {
  ffmpeg: boolean;
  ffmpegVersion: string | null;
  worker: boolean;
  dataDir: string;
  nodeVersion: string;
  counts: { users: number; projects: number; assets: number; jobsActive: number; jobsTotal: number };
  openrouter: { configured: boolean; model: string; source: 'db' | 'env' | null };
  ready: Record<ProviderKind, boolean>;
  providers: { id: string; kind: ProviderKind; name: string; adapter: string; enabled: boolean; lastTestOk: boolean | null; error: string | null }[];
}

/** Hand-off payload stored in localStorage (`VIDEO_DRAFT_KEY`) by other pages → Video Generator. */
export interface VideoDraft {
  prompt: string;
  mode?: 'text_to_video' | 'image_to_video' | 'video_to_video' | 'text_to_3d' | 'image_to_3d';
  inputAssetId?: string | null;
  negative?: string;
  style?: string;
  camera?: string;
  lighting?: string;
  composition?: string;
  motion?: string;
  duration?: number;
  aspect?: string;
  resolution?: string;
  projectId?: string | null;
}
