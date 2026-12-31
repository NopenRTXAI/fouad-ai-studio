import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/** Unauthenticated liveness probe for uptime monitoring. */
export const GET = () => NextResponse.json({ ok: true, service: 'fouad-ai-studio', time: Date.now() });
