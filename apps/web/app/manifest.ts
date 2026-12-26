import type { MetadataRoute } from 'next'

/** Lets phones and computers install the web app. */
export default function manifest(): MetadataRoute.Manifest {
  const icon = (size: number, purpose?: 'maskable') =>
    ({ src: `/icons/${purpose ?? 'icon'}-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose }) as const
  return {
    id: '/app',
    name: 'Banishd',
    short_name: 'Banishd',
    description: 'Track your Magic and Yu-Gi-Oh! cards.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#0d0818',
    theme_color: '#0d0818',
    icons: [icon(192), icon(512), icon(512, 'maskable')],
  }
}
