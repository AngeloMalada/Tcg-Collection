'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { publicApi, read, SESSION_COOKIE, userApi } from './api'
import type { Game } from './games'
import type { SharedLine } from './shared-list'
import type { ListType } from './types'

/*
 * Everything the browser can ask this server to do. The API validates all input and checks the
 * session, so nothing here has to.
 */

const UNREACHABLE = 'Could not reach the server. Please try again.'

type Result = { error: string } | undefined
type ApiResponse = Pick<Response, 'ok' | 'status'> & { json(): Promise<unknown> }

/** Sends a change and returns what went wrong, if anything. */
async function send(request: Promise<ApiResponse>): Promise<Result> {
  let res: ApiResponse
  try {
    res = await request
    if (!res.ok && res.status !== 401) return (await res.json()) as { error: string }
  } catch (err) {
    console.error(err)
    return { error: UNREACHABLE }
  }
  if (res.status === 401) redirect('/login')
  revalidatePath('/', 'layout') // counts appear on several pages
}

export type AuthState = { error?: string; username?: string }

export async function authenticate(mode: 'login' | 'register', _: AuthState, form: FormData): Promise<AuthState> {
  const username = String(form.get('username') ?? '')
  const json = { username, password: String(form.get('password') ?? '') }
  try {
    const res = await (mode === 'register' ? publicApi.auth.register : publicApi.auth.login).$post({ json })
    const body = (await res.json()) as { token: string } | { error: string }
    if ('error' in body) return { error: body.error, username }
    ;(await cookies()).set(SESSION_COOKIE, body.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 400 * 24 * 3600, // the longest browsers allow; the session itself lasts until sign-out
    })
  } catch (err) {
    console.error(err)
    return { error: UNREACHABLE, username }
  }
  // Someone who opened a friend's list and had to sign in first gets back to it.
  const hash = String(form.get('hash') ?? '')
  redirect(/^#[drz]=[\w.~=-]+$/.test(hash) ? `/list${hash}` : '/')
}

export async function signOut() {
  const api = await userApi()
  await api.auth.logout.$post().catch(console.error)
  ;(await cookies()).delete(SESSION_COOKIE)
  redirect('/login')
}

export async function changeQuantity(cardId: string, delta: number) {
  return send((await userApi()).me.collection.$post({ json: { cardId, delta } }))
}

export async function setFavorite(type: 'set' | 'precon' | 'card', id: string, favorite: boolean) {
  return send((await userApi()).me.favorites.$post({ json: { type, id, favorite } }))
}

export async function changeOwnedPrecon(id: string, delta: 1 | -1) {
  return send((await userApi()).me.precons[':id'].owned.$post({ param: { id }, json: { delta } }))
}

export async function changeList(entry: {
  listType: ListType
  foil: boolean
  cardId: string | null
  cardName: string
  game: Game
  delta: number
}) {
  return send((await userApi()).me.lists.$post({ json: entry }))
}

export async function createPrecon(precon: {
  game: Game
  name: string
  category: string
  releaseYear: number
  decklist: string
  addToCollection: boolean
}) {
  return send((await userApi()).me.precons.$post({ json: precon }))
}

// --- Lookups for things that open on top of a page ---

export async function searchNames(game: Game, q: string) {
  return (await read(publicApi.catalog.search.$get({ query: { game, q } }))).names
}

export async function findPrintings(game: Game, name: string) {
  return (await read((await userApi()).me.printings.$get({ query: { game, name } }))).printings
}

export async function openDeck(id: string) {
  return read((await userApi()).me.precons[':id'].cards.$get({ param: { id } }))
}

/** A friend's list next to what the user wants, trades and owns. */
export async function compareList(game: Game, lines: SharedLine[]) {
  const json = { game, lines: lines.map(({ name, setCode, collectorNumber }) => ({ name, setCode, collectorNumber })) }
  return (await read((await userApi()).me['shared-list'].$post({ json }))).entries
}
