import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: '4mb' } }, // files with cards to import
  transpilePackages: ['@tcg-collection/api'], // for its search, which is TypeScript
  // The app was at the root before the landing page. Lists (/lists/… and /list) still are: their links are out there.
  redirects: async () => [
    { source: '/:game(yugioh|mtg)/:path+', destination: '/app/:game/:path+', permanent: true },
    { source: '/:page(login|cardmarket)', destination: '/app/:page', permanent: true },
  ],
  headers: async () => [
    {
      // 30 MB that hardly ever change.
      source: '/ocr/:file',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=31536000' }],
    },
  ],
}

export default config
