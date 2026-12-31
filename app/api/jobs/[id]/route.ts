import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readParam } from '@/lib/http';
import { cancelJob } from '@/lib/jobs/worker';
import { getAsset } from '@/lib/repos/content';
import { getJob, updateJob } from '@/lib/repos/jobs';

export const GET = h(async (_req, ctx) => {
  const user = await requireUser();
  const job = getJob(await readParam(ctx, 'id'));
  if (!job || job.userId !== user.id) throw new ApiError(404, 'Job not found', 'NOT_FOUND');
  const outputIds = Array.isArray(job.params.output_asset_ids) ? (job.params.output_asset_ids as string[]) : [];
  const assets = outputIds.map((id) => getAsset(id, user.id)).filter(Boolean);
  return json({ job, assets }, { headers: { 'Cache-Control': 'no-store' } });
});

/** DELETE = cancel (queued jobs are marked; running jobs are aborted). */
export const DELETE = h(async (_req, ctx) => {
  const user = await requireUser();
  const id = await readParam(ctx, 'id');
  const job = getJob(id);
  if (!job || job.userId !== user.id) throw new ApiError(404, 'Job not found', 'NOT_FOUND');
  if (job.status === 'queued' || job.status === 'running') {
    const aborted = cancelJob(id);
    if (!aborted) updateJob(id, { status: 'cancelled', stage: 'cancelled', finished: true });
  }
  return json({ job: getJob(id) });
});
