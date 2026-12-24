import 'server-only'
import type { AppType } from '@tcg-collection/api'
import { hc } from 'hono/client'
import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { GAMES, isGameSlug } from './games'
import type { Settings } from './settings'

/** The API's session token. Only this server reads it; the browser never can. */
export const SESSION_COOKIE = 'session'

const API_URL = process.env.API_URL ?? 'http://localhost:8787'

export const publicApi = hc<AppType>(API_URL).v1
const apiAs = (token: string) => hc<AppType>(API_URL, { headers: { Authorization: `Bearer ${token}` } }).v1

/** The API as the signed-in user, or as nobody in particular. */
export async function visitorApi() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  return token ? apiAs(token) : publicApi
}

/** The API as the signed-in user, or a trip to the sign-in page. */
export async function userApi() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  if (!token) redirect('/app/login')
  return apiAs(token)
}

type Body<R extends { json(): Promise<unknown> }> = Exclude<Awaited<ReturnType<R['json']>>, { error: string }>

/** The body of a successful response, for rendering a page. */
export async function read<R extends Pick<Response, 'ok' | 'status'> & { json(): Promise<unknown> }>(
  request: Promise<R>,
): Promise<Body<R>> {
  const res = await request
  if (res.status === 401) redirect('/app/login')
  if (res.status === 404) notFound()
  if (!res.ok) throw new Error(`The API answered ${res.status}`)
  return (await res.json()) as Body<R>
}

/** Resolves the `[game]` part of a URL. */
export async function gameFrom(params: Promise<{ game: string }>) {
  const { game: slug } = await params
  if (!isGameSlug(slug)) notFound()
  return { slug, ...GAMES[slug] }
}

export async function setting<K extends keyof Settings>(name: K) {
  return (await cookies()).get(name)?.value as Settings[K] | undefined
}
