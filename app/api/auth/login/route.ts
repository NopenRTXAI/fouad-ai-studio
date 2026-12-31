import { hashPassword, setSessionCookie, verifyPassword } from '@/lib/auth';
import { ApiError, h, json, readJson } from '@/lib/http';
import { rateLimit } from '@/lib/ratelimit';
import { SESSION_TTL_MS, createSession, findCredentialsByEmail, purgeExpiredSessions } from '@/lib/repos/users';
import { vRecord, vStr } from '@/lib/util';

let dummyHash: string | null = null;

export const POST = h(async (req) => {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
  if (!rateLimit(`login:${ip}`, 12, 15 * 60_000)) {
    throw new ApiError(429, 'Too many sign-in attempts. Try again in a few minutes.', 'RATE_LIMITED');
  }
  const body = vRecord(await readJson(req), 'body');
  const email = vStr(body.email, { name: 'email', max: 254, required: true });
  const password = vStr(body.password, { name: 'password', max: 200, required: true });

  const creds = findCredentialsByEmail(email);
  let ok = false;
  if (creds) {
    ok = await verifyPassword(password, creds.hash);
  } else {
    // Equalize timing whether or not the account exists.
    dummyHash ||= await hashPassword(`timing-${Math.random()}`);
    await verifyPassword(password, dummyHash);
  }
  if (!creds || !ok) throw new ApiError(401, 'Incorrect email or password', 'INVALID_CREDENTIALS');

  purgeExpiredSessions();
  const session = createSession(creds.user.id);
  await setSessionCookie(session.token, SESSION_TTL_MS / 1000);
  return json({ user: creds.user });
});
