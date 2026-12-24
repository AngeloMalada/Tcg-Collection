import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ['@tcg-collection/api'], // for its search, which is TypeScript
  headers: async () => [
    {
      // 30 MB that hardly ever change.
      source: '/ocr/:file',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=31536000' }],
    },
  ],
}

export default config
