import { requireUser } from '@/lib/auth';
import { h, json } from '@/lib/http';
import type { Asset, JobStatus, ProviderKind } from '@/lib/types';
import { getAsset } from '@/lib/repos/content';
import { listJobs } from '@/lib/repos/jobs';

const KINDS: ProviderKind[] = ['image', 'video', 'audio', '3d'];
const STATUSES: JobStatus[] = ['queued', 'running', 'succeeded', 'failed', 'cancelled'];

/** GET /api/jobs?ids=a,b | ?active=1 | ?kind=video&status=succeeded&limit=12 | ?projectId= — returns jobs + their output assets. */
export const GET = h(async (req) => {
  const user = await requireUser();
  const q = req.nextUrl.searchParams;
  const ids = q.get('ids')?.split(',').filter(Boolean);
  const kind = q.get('kind');
  const status = q.get('status');
  const jobs = listJobs(user.id, {
    ids,
    active: q.get('active') === '1' ? true : undefined,
    kind: kind && KINDS.includes(kind as ProviderKind) ? kind : undefined,
    status: status && STATUSES.includes(status as JobStatus) ? status : undefined,
    projectId: q.get('projectId') || undefined,
    limit: Math.min(200, Math.max(1, Number(q.get('limit')) || 40)),
  });
  const assetIds = new Set<string>();
  for (const j of jobs) {
    if (j.assetId) assetIds.add(j.assetId);
    if (Array.isArray(j.params.output_asset_ids)) for (const id of j.params.output_asset_ids as string[]) assetIds.add(id);
  }
  const assets: Asset[] = [];
  for (const id of assetIds) {
    const a = getAsset(id, user.id);
    if (a) assets.push(a);
  }
  return json({ jobs, assets }, { headers: { 'Cache-Control': 'no-store' } });
});
