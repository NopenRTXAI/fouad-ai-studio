import fs from 'node:fs';
import { ASSETS_DIR } from '../config';
import { getDb } from '../db';
import { detectKind, extFor, mimeForName, saveBuffer } from '../media';
import { activeJobCount, claimQueuedJobs, recoverInterruptedJobs, setJobProgress, updateJob } from '../repos/jobs';
import { insertAsset } from '../repos/content';
import { executeJob } from '../providers/service';
import type { Job } from '../types';

export const MAX_PARALLEL_JOBS = 2;

interface WorkerState {
  timer: NodeJS.Timeout;
  running: Map<string, AbortController>;
  busy: boolean;
  startedAt: number;
}

const globalStore = globalThis as unknown as { __fouadWorker?: WorkerState };

/** Starts the in-process background worker exactly once per server process. */
export function startWorker(): void {
  if (globalStore.__fouadWorker?.timer) return;
  const state: WorkerState = { timer: null as unknown as NodeJS.Timeout, running: new Map(), busy: false, startedAt: Date.now() };
  globalStore.__fouadWorker = state;
  recoverInterruptedJobs();
  state.timer = setInterval(() => void tick(), 1500);
  state.timer.unref?.();
  console.log('[worker] background job worker started');
  void tick();
}

export function isWorkerRunning(): boolean {
  return Boolean(globalStore.__fouadWorker?.timer);
}

export function runningJobCount(): number {
  return globalStore.__fouadWorker?.running.size ?? 0;
}

/** Aborts a running job (if in this process). Queued jobs are simply marked cancelled by the API. */
export function cancelJob(id: string): boolean {
  const controller = globalStore.__fouadWorker?.running.get(id);
  if (controller) {
    controller.abort(new Error('Cancelled by user'));
    return true;
  }
  return false;
}

async function tick(): Promise<void> {
  const state = globalStore.__fouadWorker;
  if (!state || state.busy) return;
  state.busy = true;
  try {
    const capacity = MAX_PARALLEL_JOBS - state.running.size;
    if (capacity <= 0) return;
    const jobs = claimQueuedJobs(capacity);
    for (const job of jobs) {
      const controller = new AbortController();
      state.running.set(job.id, controller);
      void runJob(job, controller.signal).finally(() => state.running.delete(job.id));
    }
  } catch (e) {
    console.error('[worker] tick failed:', e instanceof Error ? e.message : e);
  } finally {
    state.busy = false;
  }
}

function normalizeMime(mime: string | undefined, name: string): string {
  const clean = (mime || '').split(';')[0].trim().toLowerCase();
  if (!clean || clean === 'application/octet-stream') return mimeForName(name);
  return clean;
}

async function runJob(job: Job, signal: AbortSignal): Promise<void> {
  try {
    setJobProgress(job.id, 4, 'connecting to provider');
    const output = await executeJob(job, signal, (p, s) => setJobProgress(job.id, p, s));
    const assets: { id: string }[] = [];
    let index = 0;
    for (const file of output.files) {
      index += 1;
      const mime = normalizeMime(file.mime, file.name);
      const detected = detectKind(mime, file.name);
      const kind = detected === 'other' ? job.kind : detected;
      const asset = insertAsset({
        userId: job.userId,
        projectId: job.projectId,
        kind,
        name: `${job.kind}-${job.id.slice(-6)}-${index}.${extFor(mime, file.name)}`,
        mime,
        size: file.buffer.length,
        prompt: String(job.params.user_prompt ?? job.params.prompt ?? ''),
        meta: { jobId: job.id, providerId: job.providerId, model: job.params.model, capability: job.params.capability, ...(output.meta ?? {}) },
        source: 'generated',
        ext: extFor(mime, file.name),
      });
      saveBuffer(ASSETS_DIR, asset.fileName, file.buffer);
      assets.push({ id: asset.id });
    }
    updateJob(job.id, { status: 'succeeded', progress: 100, stage: 'done', assetId: assets[0]?.id ?? null, finished: true });
    setOutputAssets(job.id, assets.map((a) => a.id));
    if (job.projectId) getDb().prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(Date.now(), job.projectId);
  } catch (e) {
    if (signal.aborted) {
      updateJob(job.id, { status: 'cancelled', stage: 'cancelled', finished: true });
      return;
    }
    const message = e instanceof Error ? e.message : 'Generation failed';
    console.error(`[worker] job ${job.id} failed: ${message}`);
    updateJob(job.id, { status: 'failed', stage: 'failed', error: message.slice(0, 600), finished: true });
  }
}

export function setOutputAssets(jobId: string, ids: string[]): void {
  const row = getDb().prepare('SELECT params FROM jobs WHERE id = ?').get(jobId) as { params: string } | undefined;
  if (!row) return;
  let params: Record<string, unknown> = {};
  try {
    params = JSON.parse(row.params);
  } catch {
    params = {};
  }
  params.output_asset_ids = ids;
  getDb().prepare('UPDATE jobs SET params = ? WHERE id = ?').run(JSON.stringify(params), jobId);
}

export const activeJobs = activeJobCount;
export type { Job };
