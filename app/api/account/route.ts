import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readJson } from '@/lib/http';
import { getUserByEmail, setPrefs, updateProfile } from '@/lib/repos/users';
import type { Lang } from '@/lib/types';
import { vOneOf, vRecord, vStr } from '@/lib/util';

export const GET = h(async () => {
  const user = await requireUser();
  return json({ user });
});

export const PATCH = h(async (req) => {
  const user = await requireUser();
  const body = vRecord(await readJson(req), 'body');
  const patch: { name?: string; email?: string } = {};
  if (body.name !== undefined) patch.name = vStr(body.name, { name: 'name', max: 80, required: true });
  if (body.email !== undefined) {
    const email = vStr(body.email, { name: 'email', max: 254, required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ }).toLowerCase();
    const taken = getUserByEmail(email);
    if (taken && taken.id !== user.id) throw new ApiError(409, 'That email is already in use', 'EMAIL_TAKEN');
    patch.email = email;
  }
  let updated = updateProfile(user.id, patch);
  if (body.lang !== undefined) {
    const lang = vOneOf<Lang>(body.lang, ['en', 'ar'], 'lang', 'en');
    updated = setPrefs(user.id, { ...user.prefs, lang });
  }
  return json({ user: updated });
});
