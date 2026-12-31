import { hashPassword, setSessionCookie } from '@/lib/auth';
import { ApiError, h, json, readJson } from '@/lib/http';
import { SESSION_TTL_MS, countUsers, createSession, createUser, getUserByEmail } from '@/lib/repos/users';
import { vRecord, vStr } from '@/lib/util';

/** Creates the first (admin) account. Only allowed while no users exist. */
export const POST = h(async (req) => {
  if (countUsers() > 0) throw new ApiError(403, 'Setup is already complete — sign in with an existing account.', 'SETUP_DONE');
  const body = vRecord(await readJson(req), 'body');
  const name = vStr(body.name, { name: 'name', max: 80, required: true });
  const email = vStr(body.email, { name: 'email', max: 254, required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ });
  const password = vStr(body.password, { name: 'password', min: 10, max: 200, required: true });
  if (getUserByEmail(email)) throw new ApiError(409, 'An account with this email already exists', 'EMAIL_TAKEN');
  const user = createUser(email, name, await hashPassword(password));
  const session = createSession(user.id);
  await setSessionCookie(session.token, SESSION_TTL_MS / 1000);
  return json({ user }, { status: 201 });
});
