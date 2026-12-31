import { ApiError } from '../http';
import { sleep } from '../util';

type Init = RequestInit & { timeoutMs?: number };

/** Fetch wrapper that maps network/HTTP failures to structured ApiErrors with safe messages. */
export async function fetchUpstream(url: string, init: Init = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(init.timeoutMs ?? 120_000) });
  } catch (e) {
    const reason = e instanceof Error ? (e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timed out' : e.message) : 'network error';
    throw new ApiError(502, `Could not reach the provider (${reason})`, 'UPSTREAM_UNREACHABLE');
  }
  if (!res.ok) {
    let message = `Provider responded with HTTP ${res.status}`;
    try {
      const text = await res.text();
      try {
        const j = JSON.parse(text);
        const err = j?.error;
        message = (typeof err === 'object' && err && (err.metadata?.raw || err.message)) || (typeof err === 'string' ? err : '') || j?.message || text.slice(0, 300) || message;
      } catch {
        message = text.slice(0, 300) || message;
      }
    } catch {
      /* keep default */
    }
    const code = res.status === 401 || res.status === 403 ? 'UPSTREAM_AUTH' : res.status === 429 ? 'UPSTREAM_RATE_LIMIT' : 'UPSTREAM_ERROR';
    throw new ApiError(502, `Upstream error (${res.status}): ${message}`.slice(0, 400), code, undefined, res.status);
  }
  return res;
}

export async function fetchJson<T>(url: string, init: Init = {}): Promise<T> {
  const res = await fetchUpstream(url, init);
  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiError(502, 'Provider returned a non-JSON response', 'UPSTREAM_INVALID');
  }
}

export async function downloadBuffer(
  url: string,
  opts: { headers?: Record<string, string>; signal?: AbortSignal; maxBytes?: number; timeoutMs?: number } = {},
): Promise<{ buffer: Buffer; mime: string }> {
  const res = await fetchUpstream(url, { headers: opts.headers, signal: opts.signal, timeoutMs: opts.timeoutMs ?? 600_000 });
  const mime = (res.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim();
  const buffer = Buffer.from(await res.arrayBuffer());
  if (opts.maxBytes && buffer.length > opts.maxBytes) {
    throw new ApiError(502, 'Downloaded file exceeds the size limit', 'TOO_LARGE');
  }
  if (buffer.length === 0) throw new ApiError(502, 'Provider returned an empty file', 'UPSTREAM_EMPTY');
  return { buffer, mime };
}

export type PollState = 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface PollSpec<T> {
  fetch: () => Promise<T>;
  state: (data: T) => PollState;
  error?: (data: T) => string | undefined;
  progress?: (data: T) => number | undefined;
  stage?: (data: T) => string | undefined;
  onTick?: (data: T) => void;
  intervalMs: number;
  maxMs: number;
  signal: AbortSignal;
}

/** Polls an async provider job with gentle backoff until it settles. */
export async function pollUntil<T>(spec: PollSpec<T>): Promise<T> {
  const start = Date.now();
  let delay = spec.intervalMs;
  for (;;) {
    spec.signal.throwIfAborted();
    const data = await spec.fetch();
    const state = spec.state(data);
    if (state === 'succeeded') return data;
    if (state === 'failed') throw new ApiError(502, spec.error?.(data) || 'The provider reported a failure', 'UPSTREAM_FAILED');
    if (state === 'cancelled') throw new ApiError(409, 'Cancelled by the provider', 'CANCELLED');
    spec.onTick?.(data);
    if (Date.now() - start > spec.maxMs) throw new ApiError(504, 'The provider did not finish in time', 'UPSTREAM_TIMEOUT');
    await sleep(delay, spec.signal);
    delay = Math.min(delay * 1.15, 15_000);
  }
}

/** Recursively collects http(s) URLs from a provider response (strings, arrays, nested objects). */
export function collectUrls(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    if (/^https?:\/\//i.test(value)) out.push(value);
  } else if (Array.isArray(value)) {
    for (const v of value) collectUrls(v, out);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) collectUrls(v, out);
  }
  return out;
}

/** Buffer → Blob with a detached ArrayBuffer copy (type-safe across Node's Buffer typings). */
export function toBlob(file: { buffer: Buffer; mime: string }, name?: string): Blob {
  return new Blob([new Uint8Array(file.buffer)], { type: file.mime || 'application/octet-stream' });
}

export function dataUrl(file: { buffer: Buffer; mime: string }): string {
  return `data:${file.mime || 'application/octet-stream'};base64,${file.buffer.toString('base64')}`;
}

export function tryParseJsonConfig(raw: string | undefined, fallback: Record<string, unknown> = {}): Record<string, unknown> {
  if (!raw || !raw.trim()) return fallback;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : fallback;
  } catch {
    return fallback;
  }
}

/** Removes keys whose value is null (lets input overrides delete default fields). */
export function compact(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null && v !== '') out[k] = v;
  return out;
}
