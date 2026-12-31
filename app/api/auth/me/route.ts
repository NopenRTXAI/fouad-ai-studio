import { getSessionUser } from '@/lib/auth';
import { h, json } from '@/lib/http';
import { countUsers } from '@/lib/repos/users';

export const GET = h(async () => {
  const user = await getSessionUser();
  return json({ user, setupRequired: countUsers() === 0 }, { headers: { 'Cache-Control': 'no-store' } });
});
