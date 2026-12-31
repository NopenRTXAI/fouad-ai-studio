import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readJson, readParam } from '@/lib/http';
import { deleteProject, getProject, listAssets, listExports, updateProject } from '@/lib/repos/content';
import { listJobs } from '@/lib/repos/jobs';
import { vRecord, vStr } from '@/lib/util';

/** GET /api/projects/[id] — project plus its history (jobs, generated assets, exports). */
export const GET = h(async (_req, ctx) => {
  const user = await requireUser();
  const id = await readParam(ctx, 'id');
  const project = getProject(id, user.id);
  if (!project) throw new ApiError(404, 'Project not found', 'NOT_FOUND');
  return json({
    project,
    jobs: listJobs(user.id, { projectId: id, limit: 100 }),
    assets: listAssets(user.id, { projectId: id, limit: 200 }),
    exports: listExports(user.id, 200).filter((e) => e.projectId === id),
  });
});

export const PATCH = h(async (req, ctx) => {
  const user = await requireUser();
  const id = await readParam(ctx, 'id');
  const body = vRecord(await readJson(req), 'body');
  const patch: { name?: string; data?: Record<string, unknown>; thumbnail?: string | null } = {};
  if (body.name !== undefined) patch.name = vStr(body.name, { name: 'name', max: 120, required: true });
  if (body.data !== undefined) patch.data = vRecord(body.data, 'data');
  if (body.thumbnail !== undefined) patch.thumbnail = body.thumbnail === null ? null : vStr(body.thumbnail, { name: 'thumbnail', max: 500_000 });
  const project = updateProject(id, user.id, patch);
  if (!project) throw new ApiError(404, 'Project not found', 'NOT_FOUND');
  return json({ project });
});

/** Assets stay in the library (project_id becomes NULL via foreign key); only the project row is removed. */
export const DELETE = h(async (_req, ctx) => {
  const user = await requireUser();
  const id = await readParam(ctx, 'id');
  if (!getProject(id, user.id)) throw new ApiError(404, 'Project not found', 'NOT_FOUND');
  deleteProject(id, user.id);
  return json({ ok: true });
});
