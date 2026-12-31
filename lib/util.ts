import { ApiError } from './http';

export function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Resolves after ms; rejects immediately if the signal is already aborted or aborts while waiting. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abortError = () => (signal?.reason instanceof Error ? signal.reason : new Error('Aborted'));
    if (signal?.aborted) return reject(abortError());
    const onAbort = () => {
      clearTimeout(t);
      reject(abortError());
    };
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

// ─── request validation ───────────────────────────────────────────────────────

interface StrOpts {
  name: string;
  min?: number;
  max: number;
  required?: boolean;
  default?: string;
  pattern?: RegExp;
}

export function vStr(value: unknown, opts: StrOpts): string {
  if (value === undefined || value === null || value === '') {
    if (opts.default !== undefined) return opts.default;
    if (opts.required) throw new ApiError(400, `${opts.name} is required`, 'VALIDATION');
    return '';
  }
  if (typeof value !== 'string') throw new ApiError(400, `${opts.name} must be a string`, 'VALIDATION');
  const trimmed = value.trim();
  if (opts.required && trimmed.length < (opts.min ?? 1)) {
    throw new ApiError(400, `${opts.name} is too short`, 'VALIDATION');
  }
  if (trimmed.length > opts.max) throw new ApiError(400, `${opts.name} exceeds ${opts.max} characters`, 'VALIDATION');
  if (opts.pattern && trimmed && !opts.pattern.test(trimmed)) {
    throw new ApiError(400, `${opts.name} has an invalid format`, 'VALIDATION');
  }
  return trimmed;
}

interface NumOpts {
  name: string;
  min?: number;
  max?: number;
  default?: number;
  integer?: boolean;
}

export function vNum(value: unknown, opts: NumOpts): number {
  if (value === undefined || value === null || value === '') {
    if (opts.default !== undefined) return opts.default;
    throw new ApiError(400, `${opts.name} is required`, 'VALIDATION');
  }
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) throw new ApiError(400, `${opts.name} must be a number`, 'VALIDATION');
  const v = opts.integer ? Math.round(n) : n;
  if (opts.min !== undefined && v < opts.min) throw new ApiError(400, `${opts.name} must be >= ${opts.min}`, 'VALIDATION');
  if (opts.max !== undefined && v > opts.max) throw new ApiError(400, `${opts.name} must be <= ${opts.max}`, 'VALIDATION');
  return v;
}

export function vBool(value: unknown, name: string, def = false): boolean {
  if (value === undefined || value === null) return def;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  throw new ApiError(400, `${name} must be a boolean`, 'VALIDATION');
}

export function vOneOf<T extends string>(value: unknown, allowed: readonly T[], name: string, def: T): T {
  if (value === undefined || value === null || value === '') return def;
  if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) return value as T;
  throw new ApiError(400, `${name} must be one of: ${allowed.join(', ')}`, 'VALIDATION');
}

export function vRecord(value: unknown, name: string): Record<string, unknown> {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw new ApiError(400, `${name} must be an object`, 'VALIDATION');
  return value as Record<string, unknown>;
}

/** Extract the first JSON object/array from text that may contain prose or code fences. */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidates = [fenced?.[1]?.trim(), text.trim()].filter(Boolean) as string[];
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch {
      /* try substring */
    }
    const start = c.search(/[\[{]/);
    const end = Math.max(c.lastIndexOf('}'), c.lastIndexOf(']'));
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(c.slice(start, end + 1));
      } catch {
        /* continue */
      }
    }
  }
  return null;
}
