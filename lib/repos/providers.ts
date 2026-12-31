import { getDb } from '../db';
import { newId } from '../ids';
import { parseJson } from '../util';
import { decryptSecret, maskSecret } from '../secrets';
import type { Provider, ProviderKind } from '../types';

export interface ProviderRow {
  id: string;
  user_id: string;
  kind: ProviderKind;
  adapter: string;
  name: string;
  base_url: string | null;
  api_key_enc: string | null;
  config: string;
  enabled: number;
  last_test_at: number | null;
  last_test_ok: number | null;
  last_error: string | null;
  created_at: number;
  updated_at: number;
}

export function toProvider(row: ProviderRow): Provider {
  return {
    id: row.id,
    kind: row.kind,
    adapter: row.adapter,
    name: row.name,
    baseUrl: row.base_url || '',
    hasKey: Boolean(row.api_key_enc),
    keyHint: row.api_key_enc ? maskSecret(decryptSecret(row.api_key_enc)) : '',
    config: parseJson<Record<string, unknown>>(row.config, {}),
    enabled: Boolean(row.enabled),
    lastTestAt: row.last_test_at,
    lastTestOk: row.last_test_ok === null ? null : Boolean(row.last_test_ok),
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Server-side only: returns the decrypted provider key. Never log or return this. */
export function getProviderKey(row: ProviderRow): string | null {
  return decryptSecret(row.api_key_enc);
}

export function listProviders(userId: string, kind?: ProviderKind): Provider[] {
  const rows = kind
    ? (getDb().prepare('SELECT * FROM providers WHERE user_id = ? AND kind = ? ORDER BY created_at ASC').all(userId, kind) as ProviderRow[])
    : (getDb().prepare('SELECT * FROM providers WHERE user_id = ? ORDER BY created_at ASC').all(userId) as ProviderRow[]);
  return rows.map(toProvider);
}

export const getProviderRow = (id: string): ProviderRow | undefined => getDb().prepare('SELECT * FROM providers WHERE id = ?').get(id) as ProviderRow | undefined;
export const getProvider = (id: string, userId: string): Provider | null => {
  const row = getDb().prepare('SELECT * FROM providers WHERE id = ? AND user_id = ?').get(id, userId) as ProviderRow | undefined;
  return row ? toProvider(row) : null;
};

export interface NewProviderInput {
  userId: string;
  kind: ProviderKind;
  adapter: string;
  name: string;
  baseUrl: string;
  apiKeyEnc: string | null;
  config: string;
  enabled: boolean;
}

export function createProvider(input: NewProviderInput): Provider {
  const now = Date.now();
  const id = newId('prv');
  getDb()
    .prepare('INSERT INTO providers (id, user_id, kind, adapter, name, base_url, api_key_enc, config, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, input.userId, input.kind, input.adapter, input.name, input.baseUrl, input.apiKeyEnc, input.config, input.enabled ? 1 : 0, now, now);
  const row = getProviderRow(id)!;
  return toProvider(row);
}

export interface ProviderPatch {
  name?: string;
  baseUrl?: string;
  apiKeyEnc?: string | null;
  config?: string;
  enabled?: boolean;
}

export function updateProvider(id: string, userId: string, patch: ProviderPatch): Provider | null {
  const row = getDb().prepare('SELECT * FROM providers WHERE id = ? AND user_id = ?').get(id, userId) as ProviderRow | undefined;
  if (!row) return null;
  const next = {
    name: patch.name ?? row.name,
    base_url: patch.baseUrl !== undefined ? patch.baseUrl : row.base_url,
    api_key_enc: patch.apiKeyEnc !== undefined ? patch.apiKeyEnc : row.api_key_enc,
    config: patch.config ?? row.config,
    enabled: patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : row.enabled,
  };
  getDb()
    .prepare('UPDATE providers SET name = ?, base_url = ?, api_key_enc = ?, config = ?, enabled = ?, updated_at = ? WHERE id = ?')
    .run(next.name, next.base_url, next.api_key_enc, next.config, next.enabled, Date.now(), id);
  return toProvider(getProviderRow(id)!);
}

export function deleteProvider(id: string, userId: string): boolean {
  const res = getDb().prepare('DELETE FROM providers WHERE id = ? AND user_id = ?').run(id, userId);
  return Number(res.changes) > 0;
}

export function recordTestResult(id: string, ok: boolean, message: string | null): void {
  getDb().prepare('UPDATE providers SET last_test_at = ?, last_test_ok = ?, last_error = ? WHERE id = ?').run(Date.now(), ok ? 1 : 0, ok ? null : message, id);
}

export const providerActiveJobs = (id: string): number =>
  (getDb().prepare("SELECT COUNT(*) AS n FROM jobs WHERE provider_id = ? AND status IN ('queued','running')").get(id) as { n: number }).n;
