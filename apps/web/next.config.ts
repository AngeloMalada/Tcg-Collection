import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ['@tcg-collection/api'], // for its search, which is TypeScript
}

export default config
