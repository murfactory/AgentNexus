import createIntlMiddleware from 'next-intl/middleware';
import { auth } from '@/auth';
import { routing } from '@/i18n/routing';

const intlMiddleware = createIntlMiddleware(routing);

export default auth((req) => {
  // Auth check — unauthenticated users get redirected to sign-in
  if (!req.auth && !req.nextUrl.pathname.includes('/api/auth')) {
    const signInUrl = new URL('/api/auth/signin', req.url);
    // Preserve the original URL so the user returns to the correct locale + page after login
    signInUrl.searchParams.set('callbackUrl', req.nextUrl.href);
    return Response.redirect(signInUrl);
  }

  // Authenticated users get locale routing
  return intlMiddleware(req);
});

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
