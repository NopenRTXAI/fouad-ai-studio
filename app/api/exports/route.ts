import { requireUser } from '@/lib/auth';
import { h, json } from '@/lib/http';
import { listExports } from '@/lib/repos/content';

export const GET = h(async (req) => {
  const user = await requireUser();
  const limit = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get('limit')) || 40));
  return json({ exports: listExports(user.id, limit) });
});
