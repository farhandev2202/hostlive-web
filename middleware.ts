import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const isProd = process.env.NODE_ENV === 'production';

/**
 * CSP berbasis nonce (hanya produksi).
 *
 * Next.js otomatis menempelkan nonce ke script internalnya bila header
 * Content-Security-Policy pada request memuat 'nonce-…'. Di dev, CSP tidak
 * dipasang karena HMR membutuhkan eval + websocket.
 */
function buildCsp(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionCookie = request.cookies.get('hostlive_session')?.value;

  const isProtected = pathname.startsWith('/dashboard') || pathname.startsWith('/host');
  if (isProtected && !sessionCookie) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  if (!isProd) return NextResponse.next();

  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  // Semua halaman & aset publik, kecuali API dan aset statis Next.
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|icon.svg|assets).*)'],
};
