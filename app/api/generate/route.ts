import { requireUser } from '@/lib/auth';
import { h, json, readJson } from '@/lib/http';
import { normalizeJob } from '@/lib/generate';
import { insertJob } from '@/lib/repos/jobs';
import { getProject } from '@/lib/repos/content';
import { ApiError } from '@/lib/http';
import { vRecord } from '@/lib/util';

/**
 * POST /api/generate — queues a real generation job on a connected provider.
 * Returns 202 with the job (polled via /api/jobs) or 400 NO_PROVIDER when nothing can serve it.
 */
export const POST = h(async (req) => {
  const user = await requireUser();
  const body = vRecord(await readJson(req), 'body');
  const spec = normalizeJob(user.id, body);
  if (spec.projectId && !getProject(spec.projectId, user.id)) throw new ApiError(404, 'Project not found', 'NOT_FOUND');
  const job = insertJob(user.id, {
    kind: spec.kind,
    providerId: spec.providerId,
    projectId: spec.projectId,
    params: { ...spec.params, capability: spec.capability, model: spec.model, input_asset_ids: spec.inputAssetIds },
  });
  return json({ job }, { status: 202 });
});
