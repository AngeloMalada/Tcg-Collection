import type { MetadataRoute } from 'next'

/** Lets phones and computers install the web app. */
export default function manifest(): MetadataRoute.Manifest {
  const icon = (size: number, purpose?: 'maskable') =>
    ({ src: `/icons/${purpose ?? 'icon'}-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose }) as const
  return {
    id: '/app',
    name: 'TCG Collection',
    short_name: 'TCG Collection',
    description: 'Track your Magic and Yu-Gi-Oh! cards.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#09090b',
    theme_color: '#09090b',
    icons: [icon(192), icon(512), icon(512, 'maskable')],
  }
}
