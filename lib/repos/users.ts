import { getDb } from '../db';
import { newId, randomToken, sha256Hex } from '../ids';
import { parseJson } from '../util';
import type { User, UserPrefs } from '../types';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: string;
  prefs: string;
  created_at: number;
  updated_at: number;
}

export function toUser(row: UserRow | undefined): User | null {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === 'member' ? 'member' : 'admin',
    prefs: parseJson<UserPrefs>(row.prefs, {}),
    createdAt: row.created_at,
  };
}

export const countUsers = (): number => (getDb().prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
export const getUser = (id: string) => toUser(getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined);
export const getUserByEmail = (email: string) => toUser(getDb().prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined);

/** Returns the password hash too — for login verification only. */
export function findCredentialsByEmail(email: string): { user: User; hash: string } | null {
  const row = getDb().prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
  const user = toUser(row);
  return user && row ? { user, hash: row.password_hash } : null;
}

export const getUserBySessionToken = (token: string) =>
  toUser(
    getDb()
      .prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
      .get(sha256Hex(token), Date.now()) as UserRow | undefined,
  );

export function createUser(email: string, name: string, passwordHash: string): User {
  const now = Date.now();
  const id = newId('usr');
  const role = countUsers() === 0 ? 'admin' : 'member';
  getDb()
    .prepare('INSERT INTO users (id, email, name, password_hash, role, prefs, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, email.toLowerCase(), name, passwordHash, role, '{}', now, now);
  return getUser(id)!;
}

export function createSession(userId: string): { token: string; expiresAt: number } {
  const token = randomToken(48);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  getDb().prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)').run(newId('ses'), userId, sha256Hex(token), expiresAt, Date.now());
  return { token, expiresAt };
}

export const deleteSessionByToken = (token: string) => {
  getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256Hex(token));
};

export function purgeExpiredSessions(): void {
  getDb().prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
}

export function updateProfile(id: string, patch: { name?: string; email?: string }): User | null {
  const user = getUser(id);
  if (!user) return null;
  const name = patch.name ?? user.name;
  const email = (patch.email ?? user.email).toLowerCase();
  getDb().prepare('UPDATE users SET name = ?, email = ?, updated_at = ? WHERE id = ?').run(name, email, Date.now(), id);
  return getUser(id);
}

export function updatePassword(id: string, passwordHash: string): void {
  getDb().prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, Date.now(), id);
}

export function setPrefs(id: string, prefs: UserPrefs): User | null {
  getDb().prepare('UPDATE users SET prefs = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(prefs), Date.now(), id);
  return getUser(id);
}

// ─── per-user key/value settings (secrets are encrypted by the caller) ────────

export function getSetting(userId: string, key: string): string | null {
  const row = getDb().prepare('SELECT value FROM settings WHERE user_id = ? AND key = ?').get(userId, key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setSetting(userId: string, key: string, value: string): void {
  getDb()
    .prepare('INSERT INTO settings (user_id, key, value, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .run(userId, key, value, Date.now());
}

export const deleteSetting = (userId: string, key: string) => {
  getDb().prepare('DELETE FROM settings WHERE user_id = ? AND key = ?').run(userId, key);
};
