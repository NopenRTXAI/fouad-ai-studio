import { getDb } from '../db';
import { newId } from '../ids';
import { parseJson } from '../util';
import type { Job, JobStatus, ProviderKind } from '../types';

export interface JobRow {
  id: string;
  user_id: string;
  project_id: string | null;
  kind: string;
  provider_id: string | null;
  status: string;
  progress: number;
  stage: string | null;
  params: string;
  asset_id: string | null;
  error: string | null;
  remote_id: string | null;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
}

export const toJob = (r: JobRow): Job => ({
  id: r.id,
  userId: r.user_id,
  projectId: r.project_id,
  kind: r.kind as ProviderKind,
  providerId: r.provider_id,
  status: r.status as JobStatus,
  progress: r.progress,
  stage: r.stage || '',
  params: parseJson<Record<string, unknown>>(r.params, {}),
  assetId: r.asset_id,
  error: r.error,
  remoteId: r.remote_id,
  createdAt: r.created_at,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
});

export function insertJob(userId: string, input: { kind: ProviderKind; providerId: string | null; projectId?: string | null; params: Record<string, unknown> }): Job {
  const id = newId('job');
  getDb()
    .prepare("INSERT INTO jobs (id, user_id, project_id, kind, provider_id, status, progress, stage, params, created_at) VALUES (?, ?, ?, ?, ?, 'queued', 0, 'queued', ?, ?)")
    .run(id, userId, input.projectId ?? null, input.kind, input.providerId, JSON.stringify(input.params), Date.now());
  return toJob(getJobRow(id)!);
}

export const getJobRow = (id: string) => getDb().prepare('SELECT * FROM jobs WHERE id = ?').get(id) as JobRow | undefined;
export const getJob = (id: string): Job | null => {
  const row = getJobRow(id);
  return row ? toJob(row) : null;
};

export interface ListJobOpts {
  ids?: string[];
  status?: string;
  active?: boolean;
  kind?: string;
  projectId?: string;
  limit?: number;
}

export function listJobs(userId: string, opts: ListJobOpts = {}): Job[] {
  const where = ['user_id = ?'];
  const args: unknown[] = [userId];
  if (opts.ids && opts.ids.length) {
    where.push(`id IN (${opts.ids.map(() => '?').join(',')})`);
    args.push(...opts.ids);
  }
  if (opts.status) {
    where.push('status = ?');
    args.push(opts.status);
  }
  if (opts.active) where.push("status IN ('queued','running')");
  if (opts.kind) {
    where.push('kind = ?');
    args.push(opts.kind);
  }
  if (opts.projectId) {
    where.push('project_id = ?');
    args.push(opts.projectId);
  }
  const limit = Math.min(Math.max(opts.limit ?? 40, 1), 200);
  const rows = getDb().prepare(`SELECT * FROM jobs WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`).all(...args, limit) as JobRow[];
  return rows.map(toJob);
}

export interface JobPatch {
  status?: JobStatus;
  progress?: number;
  stage?: string;
  assetId?: string | null;
  error?: string | null;
  remoteId?: string | null;
  finished?: boolean;
}

export function updateJob(id: string, patch: JobPatch): void {
  const sets: string[] = [];
  const args: unknown[] = [];
  if (patch.status !== undefined) { sets.push('status = ?'); args.push(patch.status); }
  if (patch.progress !== undefined) { sets.push('progress = ?'); args.push(patch.progress); }
  if (patch.stage !== undefined) { sets.push('stage = ?'); args.push(patch.stage); }
  if (patch.assetId !== undefined) { sets.push('asset_id = ?'); args.push(patch.assetId); }
  if (patch.error !== undefined) { sets.push('error = ?'); args.push(patch.error); }
  if (patch.remoteId !== undefined) { sets.push('remote_id = ?'); args.push(patch.remoteId); }
  if (patch.finished) { sets.push('finished_at = ?'); args.push(Date.now()); }
  if (!sets.length) return;
  args.push(id);
  getDb().prepare(`UPDATE jobs SET ${sets.join(', ')} WHERE id = ?`).run(...args);
}

export const setJobProgress = (id: string, progress: number, stage?: string) => updateJob(id, { progress: Math.max(0, Math.min(100, progress)), stage });

/** Atomically claims queued jobs so multiple workers never process the same job. */
export function claimQueuedJobs(limit: number): Job[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT ?").all(limit) as JobRow[];
  const claimed: Job[] = [];
  const claim = db.prepare("UPDATE jobs SET status = 'running', started_at = ?, stage = 'starting' WHERE id = ? AND status = 'queued'");
  for (const row of rows) {
    const res = claim.run(Date.now(), row.id);
    if (Number(res.changes) === 1) claimed.push(toJob(getJobRow(row.id)!));
  }
  return claimed;
}

/** Called when the worker boots: jobs interrupted by a restart are re-queued (polling resumes via remote_id). */
export function recoverInterruptedJobs(): number {
  const res = getDb().prepare("UPDATE jobs SET status = 'queued', stage = 'resuming' WHERE status = 'running'").run();
  return Number(res.changes);
}

export const activeJobCount = (userId?: string) => {
  const row = userId
    ? getDb().prepare("SELECT COUNT(*) AS n FROM jobs WHERE user_id = ? AND status IN ('queued','running')").get(userId)
    : getDb().prepare("SELECT COUNT(*) AS n FROM jobs WHERE status IN ('queued','running')").get();
  return (row as { n: number }).n;
};

export const countJobs = (userId: string) => (getDb().prepare('SELECT COUNT(*) AS n FROM jobs WHERE user_id = ?').get(userId) as { n: number }).n;
