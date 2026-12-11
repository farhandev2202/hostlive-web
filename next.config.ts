import type { NextConfig } from 'next';

const isProd = process.env.NODE_ENV === 'production';

/** Header keamanan yang aman untuk dev maupun produksi. */
const baseSecurityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
];

/**
 * CSP dipasang di `middleware.ts` (berbasis nonce, hanya produksi) agar script
 * Next.js otomatis mendapat nonce. Di sini cukup header statis.
 */
const securityHeaders = isProd
  ? [
      ...baseSecurityHeaders,
      { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
    ]
  : baseSecurityHeaders;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // ExcelJS runs on Node. Its ZIP reader has optional adapters loaded only on demand.
  serverExternalPackages: ['exceljs'],
  // Asset lokal template (jQuery/Bootstrap/ApexCharts) dimuat via next/script.
  poweredByHeader: false,
  // Dapat diarahkan agar build produksi tidak menimpa .next milik dev server.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
      {
        // Data operasional tidak boleh tersimpan di cache browser/proxy.
        source: '/api/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store, max-age=0' }],
      },
    ];
  },
};

export default nextConfig;
