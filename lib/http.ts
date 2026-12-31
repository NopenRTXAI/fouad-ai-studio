import { NextResponse, type NextRequest } from 'next/server';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  /** HTTP status returned by an upstream provider (when this error wraps one). */
  upstreamStatus?: number;
  constructor(status: number, message: string, code = 'ERROR', details?: unknown, upstreamStatus?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.upstreamStatus = upstreamStatus;
  }
}

export type RouteCtx = { params: Promise<Record<string, string>> };
type Handler = (req: NextRequest, ctx: RouteCtx) => Promise<Response> | Response;

export const json = (data: unknown, init?: ResponseInit) => NextResponse.json(data, init);

/**
 * Wraps a route handler with origin checks (CSRF), structured error output and
 * logging that never includes request headers or credentials.
 */
export function h(handler: Handler) {
  return async (req: NextRequest, ctx: RouteCtx): Promise<Response> => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') assertSameOrigin(req);
      return await handler(req, ctx);
    } catch (e) {
      if (e instanceof ApiError) {
        return NextResponse.json({ error: { code: e.code, message: e.message, details: e.details } }, { status: e.status });
      }
      console.error('[api] unhandled error:', e instanceof Error ? e.message : e);
      return NextResponse.json({ error: { code: 'INTERNAL', message: 'Internal server error' } }, { status: 500 });
    }
  };
}

export function assertSameOrigin(req: NextRequest): void {
  const origin = req.headers.get('origin');
  if (!origin) return; // non-browser clients; cookie-based CSRF requires a browser Origin header
  try {
    if (new URL(origin).host !== req.headers.get('host')) {
      throw new ApiError(403, 'Cross-origin request blocked', 'CSRF');
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(403, 'Invalid origin', 'CSRF');
  }
}

export async function readJson(req: NextRequest, maxBytes = 2 * 1024 * 1024): Promise<unknown> {
  const text = await req.text();
  if (text.length > maxBytes) throw new ApiError(413, 'Request body too large', 'TOO_LARGE');
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, 'Invalid JSON body', 'BAD_JSON');
  }
}

export async function readParam(ctx: RouteCtx, key: string): Promise<string> {
  const params = await ctx.params;
  const value = params[key];
  if (!value) throw new ApiError(400, `Missing route parameter: ${key}`, 'VALIDATION');
  return value;
}

export function noStore(): Response {
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
