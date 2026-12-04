import type { MetadataRoute } from 'next';

/**
 * Aplikasi internal (dashboard operasional) — tidak untuk diindeks mesin pencari.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        disallow: '/',
      },
    ],
  };
}
