import { NextRequest, NextResponse } from 'next/server';

const PUBLIC_PATHS = ['/login', '/setup', '/api/health', '/api/auth/login', '/api/auth/setup', '/api/auth/me', '/_next', '/favicon', '/icon'];

/**
 * Redirects unauthenticated page requests to /login (full session validation
 * happens server-side in each API route and in the app shell).
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p))) return NextResponse.next();
  if (req.cookies.get('fouad_session')?.value) return NextResponse.next();
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.searchParams.set('next', pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|.*\\.(?:png|svg|jpg|jpeg|gif|webp|ico)$).*)'],
};
