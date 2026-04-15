import createIntlMiddleware from 'next-intl/middleware';
import { auth } from '@/auth';
import { routing } from '@/i18n/routing';
import { NextRequest } from 'next/server';

const intlMiddleware = createIntlMiddleware(routing);

// Dev-only: skip auth for localhost testing
const skipAuth = process.env.SKIP_AUTH === 'true';

function handleRequest(req: NextRequest, hasAuth: boolean) {
  if (!hasAuth && !skipAuth && !req.nextUrl.pathname.includes('/api/auth')) {
    const signInUrl = new URL('/api/auth/signin', req.url);
    signInUrl.searchParams.set('callbackUrl', req.nextUrl.href);
    return Response.redirect(signInUrl);
  }
  return intlMiddleware(req);
}

export default skipAuth
  ? function middleware(req: NextRequest) {
      return handleRequest(req, true);
    }
  : auth((req) => {
      return handleRequest(req, !!req.auth);
    });

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
