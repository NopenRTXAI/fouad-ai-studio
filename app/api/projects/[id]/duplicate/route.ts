import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readParam } from '@/lib/http';
import { duplicateProject, getProject } from '@/lib/repos/content';

export const POST = h(async (_req, ctx) => {
  const user = await requireUser();
  const project = duplicateProject(await readParam(ctx, 'id'), user.id);
  if (!project) throw new ApiError(404, 'Project not found', 'NOT_FOUND');
  return json({ project }, { status: 201 });
});
