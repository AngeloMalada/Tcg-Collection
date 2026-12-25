import { gameFrom, userApi } from '@/lib/api'

/** The collection as a file to download. */
export async function GET(_: Request, { params }: RouteContext<'/app/[game]/export'>) {
  const { slug, game } = await gameFrom(params)
  const res = await (await userApi()).me.export.$get({ query: { game } })
  if (!res.ok) return new Response('Your cards could not be exported. Please try again.', { status: 502 })
  const day = new Date().toISOString().slice(0, 10)
  return new Response(await res.text(), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${slug}-collection-${day}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
