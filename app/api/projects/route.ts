import { requireUser } from '@/lib/auth';
import { h, json, readJson } from '@/lib/http';
import { createProject, listProjects } from '@/lib/repos/content';
import { vOneOf, vRecord, vStr } from '@/lib/util';
import type { ProjectKind } from '@/lib/types';

const KINDS: ProjectKind[] = ['video', 'image', '3d', 'editor', 'assistant', 'general'];

export const GET = h(async (req) => {
  const user = await requireUser();
  const q = req.nextUrl.searchParams;
  const kind = q.get('kind');
  return json({ projects: listProjects(user.id, { q: q.get('q') || undefined, kind: kind && KINDS.includes(kind as ProjectKind) ? kind : undefined }) });
});

export const POST = h(async (req) => {
  const user = await requireUser();
  const body = vRecord(await readJson(req), 'body');
  const project = createProject(user.id, {
    name: vStr(body.name, { name: 'name', max: 120, default: 'Untitled project' }),
    kind: vOneOf<ProjectKind>(body.kind, KINDS, 'kind', 'general'),
    data: vRecord(body.data, 'data'),
    thumbnail: typeof body.thumbnail === 'string' ? body.thumbnail.slice(0, 500_000) : null,
  });
  return json({ project }, { status: 201 });
});
