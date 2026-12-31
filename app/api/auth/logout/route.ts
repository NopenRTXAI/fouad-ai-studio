import { clearSessionCookie } from '@/lib/auth';
import { h } from '@/lib/http';

export const POST = h(async () => {
  await clearSessionCookie();
  return new Response(null, { status: 204 });
});
