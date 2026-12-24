'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { publicApi, read, SESSION_COOKIE, userApi } from './api'
import type { Game, GameSlug } from './games'
import type { TextLine } from './ocr'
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
  if (res.status === 401) redirect('/app/login')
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
  // Someone who opened a list and had to sign in first gets back to it.
  const next = String(form.get('next') ?? '')
  redirect(/^\/lists\/[\w-]+$/.test(next) ? next : '/app')
}

export async function signOut() {
  const api = await userApi()
  await api.auth.logout.$post().catch(console.error)
  ;(await cookies()).delete(SESSION_COOKIE)
  redirect('/app/login')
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

export type ListSettings = { name: string; type: ListType; public: boolean }

export async function createList(game: Game, settings: ListSettings, people: string[]): Promise<Result> {
  const id = crypto.randomUUID()
  const json = { id, game, ...settings, people }
  const failed = await send((await userApi()).me.lists.$post({ json }))
  if (failed) return failed
  redirect(`/lists/${id}`)
}

export async function updateList(id: string, settings: ListSettings, people: string[]): Promise<Result> {
  const list = (await userApi()).me.lists[':id']
  // First, so that a list never becomes visible to people who were just removed.
  return (
    (await send(list.people.$put({ param: { id }, json: { people } }))) ??
    (await send(list.$patch({ param: { id }, json: settings })))
  )
}

export async function deleteList(id: string, slug: GameSlug): Promise<Result> {
  const failed = await send((await userApi()).me.lists[':id'].$delete({ param: { id } }))
  if (failed) return failed
  redirect(`/app/${slug}/lists`)
}

/** Puts [delta] more of a card on one of the user's lists; [cardId] is null for any version of it. */
export async function changeList(
  id: string,
  card: { foil: boolean; cardId: string | null; cardName: string; delta: number },
) {
  return send((await userApi()).me.lists[':id'].cards.$post({ param: { id }, json: card }))
}

export async function followList(id: string, follow: boolean) {
  const list = (await userApi()).me.following[':id']
  return send(follow ? list.$put({ param: { id } }) : list.$delete({ param: { id } }))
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

/** The id of the card whose printed code is in this text. */
export async function findCardByCode(game: Game, lines: TextLine[]) {
  return (await read(publicApi.catalog.scan.$post({ json: { game, lines } }))).printing?.card.id
}

export async function searchNames(game: Game, q: string) {
  return (await read(publicApi.catalog.search.$get({ query: { game, q } }))).names
}

export async function findPrintings(game: Game, name: string) {
  return (await read((await userApi()).me.printings.$get({ query: { game, name } }))).printings
}

export async function openDeck(id: string) {
  return read((await userApi()).me.precons[':id'].cards.$get({ param: { id } }))
}

/** The user's lists for a game, with how many of a printing are on each. */
export async function findOnLists(game: Game, cardId: string) {
  return (await read((await userApi()).me.cards[':id'].lists.$get({ param: { id: cardId }, query: { game } }))).lists
}

/** Other users whose name contains [q]. */
export async function findPeople(q: string) {
  return (await read((await userApi()).me.people.$get({ query: { q } }))).people
}

export async function sharedWith(id: string) {
  return (await read((await userApi()).me.lists[':id'].people.$get({ param: { id } }))).people
}

/** The cards inside a link from an old version of the Android app. */
export async function readSharedList(game: Game, lines: SharedLine[]) {
  const json = { game, lines: lines.map(({ name, setCode, collectorNumber }) => ({ name, setCode, collectorNumber })) }
  return (await read(publicApi.catalog['shared-list'].$post({ json }))).entries
}
