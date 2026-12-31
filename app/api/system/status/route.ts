import { requireUser } from '@/lib/auth';
import { isWorkerRunning } from '@/lib/jobs/worker';
import { getFfmpegInfo } from '@/lib/ffmpeg';
import { getOpenRouterConfig } from '@/lib/openrouter';
import { supports } from '@/lib/providers/service';
import type { Capability, ProviderKind, SystemStatus } from '@/lib/types';
import { countProjects, countAssets } from '@/lib/repos/content';
import { activeJobCount, countJobs } from '@/lib/repos/jobs';
import { listProviders } from '@/lib/repos/providers';
import { countUsers } from '@/lib/repos/users';
import { DATA_DIR } from '@/lib/config';
import { h, json } from '@/lib/http';

const CAPABILITY_BY_KIND: Record<ProviderKind, Capability> = { video: 'text_to_video', image: 'generate', audio: 'speech', '3d': 'text_to_3d' };

/** GET /api/system/status — capabilities summary for the dashboard and "can generate?" checks. */
export const GET = h(async () => {
  const user = await requireUser();
  const providers = listProviders(user.id);
  const ready = (kind: ProviderKind, cap: Capability = CAPABILITY_BY_KIND[kind]) => providers.some((p) => supports(p, kind, cap));
  const status: SystemStatus & { openrouter: { configured: boolean; model: string; source: string | null }; ready: Record<ProviderKind, boolean>; providers: { id: string; kind: ProviderKind; name: string; adapter: string; enabled: boolean; lastTestOk: boolean | null; error: string | null }[] } = {
    ffmpeg: getFfmpegInfo().available,
    ffmpegVersion: getFfmpegInfo().version,
    worker: isWorkerRunning(),
    dataDir: DATA_DIR,
    nodeVersion: process.version,
    counts: { users: countUsers(), projects: countProjects(user.id), assets: countAssets(user.id), jobsActive: activeJobCount(), jobsTotal: countJobs(user.id) },
    openrouter: { configured: Boolean(getOpenRouterConfig(user.id).apiKey), model: getOpenRouterConfig(user.id).model, source: getOpenRouterConfig(user.id).source },
    ready: { video: ready('video'), image: ready('image'), audio: ready('audio'), '3d': ready('3d') },
    providers: providers.map((p) => ({ id: p.id, kind: p.kind, name: p.name, adapter: p.adapter, enabled: p.enabled, lastTestOk: p.lastTestOk, error: p.lastError })),
  };
  return json(status, { headers: { 'Cache-Control': 'no-store' } });
});
