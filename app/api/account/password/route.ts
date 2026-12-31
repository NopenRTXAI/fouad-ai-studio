import { hashPassword, requireUser, verifyPassword } from '@/lib/auth';
import { ApiError, h, json, readJson } from '@/lib/http';
import { findCredentialsByEmail, updatePassword } from '@/lib/repos/users';
import { vRecord, vStr } from '@/lib/util';

export const POST = h(async (req) => {
  const user = await requireUser();
  const body = vRecord(await readJson(req), 'body');
  const current = vStr(body.current, { name: 'current password', max: 200, required: true });
  const next = vStr(body.next, { name: 'new password', min: 10, max: 200, required: true });
  const creds = findCredentialsByEmail(user.email);
  if (!creds || !(await verifyPassword(current, creds.hash))) {
    throw new ApiError(400, 'Current password is incorrect', 'BAD_PASSWORD');
  }
  updatePassword(user.id, await hashPassword(next));
  return json({ ok: true });
});
