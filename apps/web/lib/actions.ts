'use server'

import { auth } from '@clerk/nextjs/server'
import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { publicApi, read, userApi, visitorApi } from './api'
import type { Game, GameSlug } from './games'
import type { TextLine } from './ocr'
import type { Settings } from './settings'
import type { SharedLine } from './shared-list'
import { newsOf } from './chat'
import type { ListType, Message, Ranking } from './types'

/*
 * Everything the browser can ask this server to do. The API validates all input and checks the
 * session, so nothing here has to. What anyone may ask is asked in the user's name where the answer is
 * not cached, so that the API can tell visitors apart when somebody asks too much.
 */

const UNREACHABLE = 'Could not reach the server. Please try again.'

type Result = { error: string } | undefined
type ApiResponse = Pick<Response, 'ok' | 'status'> & { json(): Promise<unknown> }

/**
 * Sends a change and returns what went wrong, if anything. The screen is loaded again, unless it [stays]
 * as it is because it shows the change by itself.
 */
async function send(request: Promise<ApiResponse>, stays = false): Promise<Result> {
  try {
    const res = await request
    if (!res.ok) return (await res.json()) as { error: string }
  } catch (err) {
    console.error(err)
    return { error: UNREACHABLE }
  }
  if (!stays) revalidatePath('/', 'layout') // counts appear on several pages
}

/** The tour starts by itself only once. Set here, because Safari forgets cookies set in the browser after a week. */
export async function rememberTour() {
  ;(await cookies()).set('tour' satisfies keyof Settings, 'seen', { maxAge: 31536000, sameSite: 'lax' })
}

export async function changeQuantity(cardId: string, delta: number, stays = false, foil = false) {
  return send((await userApi()).me.collection.$post({ json: { cardId, delta, foil } }), stays)
}

/** Puts one more copy of a card in the collection, and tells how many there are now. */
export async function addCopy(game: Game, name: string, cardId: string) {
  const failed = await changeQuantity(cardId, 1, true)
  if (failed) return failed
  const printing = await findPrintings(game, name).then((all) => all.find((p) => p.card.id === cardId), () => undefined)
  return { quantity: printing?.owned ?? 1, foilQuantity: printing?.foilQuantity ?? 0, favorite: printing?.favorite ?? false }
}

/** What is written on a card; null if that could not be found out. */
export async function readCardText(cardId: string) {
  const res = await publicApi.catalog.cards[':id'].text.$get({ param: { id: cardId } })
  return res.ok ? (await res.json()).text : null
}

/** What a card costs and cost before; null if that could not be found out. */
export async function readCardPrices(cardId: string) {
  const res = await (await userApi()).me.cards[':id'].prices.$get({ param: { id: cardId } })
  return res.ok ? await res.json() : null
}

/** Every card of a game by what its copies are worth; the page itself has only the first. */
export async function readAllByWorth(game: Game) {
  return (await read((await userApi()).me.portfolio.$get({ query: { game } }))).top
}

/** What the user paid for a card; null if that could not be found out. */
export async function readPurchases(cardId: string) {
  const res = await (await userApi()).me.cards[':id'].purchases.$get({ param: { id: cardId } })
  return res.ok ? await res.json() : null
}
/** [price] is that of one copy. */
export async function addPurchase(cardId: string, purchase: { copies: number; price: number }, stays: boolean) {
  return send((await userApi()).me.cards[':id'].purchases.$post({ param: { id: cardId }, json: purchase }), stays)
}
export async function removePurchase(id: number, stays: boolean) {
  return send((await userApi()).me.purchases[':id'].$delete({ param: { id: String(id) } }), stays)
}

/** From how many percent on to tell about price changes, or null for never. */
export async function saveAlerts(percentages: { collection: number | null; wants: number | null }) {
  return send((await userApi()).me.alerts.$put({ json: percentages }))
}

/** Lets a browser get the user's notifications, or no longer. See lib/push.ts. */
export async function addPushTarget(target: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  return send((await userApi()).me.push.$post({ json: target }))
}
export async function readPushKey() {
  return (await read((await userApi()).me.push.$get())).key
}
export async function removePushTarget(endpoint: string) {
  return send((await userApi()).me.push.remove.$post({ json: { endpoint } }))
}

/** The cards in the text of a file (see the API's transfer.ts). */
export async function readCardFile(game: Game, text: string) {
  const res = await (await visitorApi()).catalog.import.$post({ json: { game, text } })
  if (!res.ok) return { error: ((await res.json()) as { error: string }).error }
  const { cards, unknown } = await res.json()
  return { cards: cards.map(({ card, quantity, foilQuantity }) => ({ id: card.id, quantity, foilQuantity })), unknown }
}

export async function importCards(cards: { id: string; quantity: number; foilQuantity: number }[], replace: boolean) {
  return send((await userApi()).me.import.$post({ json: { cards, replace } }))
}

/** The import that can be undone, if there is one. */
export async function readLastImport() {
  return (await read((await userApi()).me.import.$get())).last
}
export async function undoImport() {
  return send((await userApi()).me.import.undo.$post())
}

export async function setFavorite(type: 'set' | 'precon' | 'card', id: string, favorite: boolean) {
  return send((await userApi()).me.favorites.$post({ json: { type, id, favorite } }))
}

export async function changeOwnedPrecon(id: string, delta: 1 | -1) {
  return send((await userApi()).me.precons[':id'].owned.$post({ param: { id }, json: { delta } }))
}

export type ListSettings = { name: string; type: ListType; public: boolean }

/** With a [deck], its cards go on the list: all of them, or only those the user lacks, now and later. */
export async function createList(
  game: Game,
  settings: ListSettings,
  people: string[],
  deck?: { id: string; missingOnly: boolean },
): Promise<Result> {
  const id = crypto.randomUUID()
  const json = { id, game, ...settings, people, deck }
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

type CustomPrecon = { game: Game; name: string; category: string; releaseYear: number; decklist: string }

export async function createPrecon(precon: CustomPrecon & { addToCollection: boolean }) {
  return send((await userApi()).me.precons.$post({ json: precon }))
}
export async function changePrecon(id: string, precon: CustomPrecon) {
  return send((await userApi()).me.precons[':id'].$put({ param: { id }, json: precon }))
}
export async function deletePrecon(id: string) {
  return send((await userApi()).me.precons[':id'].$delete({ param: { id } }))
}

// --- Lookups for things that open on top of a page ---

/** The card whose printed code is in this text. */
export async function findCardByCode(game: Game, lines: TextLine[]) {
  const { printing, rarities } = await read((await visitorApi()).catalog.scan.$post({ json: { game, lines } }))
  return printing && { ...printing, rarities }
}

/** The English version of a Yu-Gi-Oh! card in any language, by the numbers printed on it. */
export async function findEnglishCard(lines: TextLine[]) {
  return (await read((await visitorApi()).catalog.scan.english.$post({ json: { lines } }))).card
}

export async function searchNames(game: Game, q: string) {
  return (await read(publicApi.catalog.search.$get({ query: { game, q } }))).names
}

/** Cards of any version whose names match [q], with how many copies the user has. */
export async function searchCards(game: Game, q: string) {
  return (await read((await userApi()).me.cards.$get({ query: { game, q } }))).cards
}

/** The decks that do best in tournaments of a format of Magic. */
export async function readRanking(format: string): Promise<Ranking | { error: string }> {
  try {
    const res = await publicApi.catalog.meta.$get({ query: { format } })
    return res.ok ? await res.json() : ((await res.json()) as { error: string })
  } catch (err) {
    console.error(err)
    return { error: UNREACHABLE }
  }
}

export async function findPrintings(game: Game, name: string) {
  return withPrices(game, (await read((await userApi()).me.printings.$get({ query: { game, name } }))).printings)
}

async function withPrices<P extends { card: { id: string; name: string } }>(game: Game, printings: P[]) {
  const cards = printings.slice(0, 500).map(({ card }) => ({ cardId: card.id, name: card.name, foil: false }))
  const prices = await read((await visitorApi()).catalog.prices.$post({ json: { game, cards } })).then((r) => r.prices, () => [])
  return printings.map((p, i) => ({ ...p, price: prices[i] ?? null }))
}

/** The printings of a card, also for visitors who are not signed in. */
export async function openPrintings(game: Game, name: string, signedIn: boolean) {
  if (signedIn) return findPrintings(game, name)
  const { printings } = await read(publicApi.catalog.printings.$get({ query: { game, name } }))
  return withPrices(game, printings.map((p) => ({ ...p, owned: 0, foilQuantity: 0, favorite: false })))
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

/** Asks someone to be a friend, or accepts their request. */
export async function addFriend(name: string) {
  return send((await userApi()).me.friends[':name'].$put({ param: { name } }))
}

/** From then on neither can write to, ask or find the other. */
export async function blockPerson(name: string) {
  return send((await userApi()).me.blocked[':name'].$put({ param: { name } }))
}
export async function unblockPerson(name: string) {
  return send((await userApi()).me.blocked[':name'].$delete({ param: { name } }))
}
export async function reportPerson(name: string, reason: string) {
  return send((await userApi()).me.reports.$post({ json: { name, reason } }))
}

/** Ends a friendship, declines a request or takes one back. From the friend's own page, [leaveTo] is the game to go on with. */
export async function removeFriend(name: string, leaveTo?: GameSlug) {
  const result = await send((await userApi()).me.friends[':name'].$delete({ param: { name } }))
  if (!result && leaveTo) redirect(`/app/${leaveTo}/friends`)
  return result
}

/** The latest messages with a friend, or those before the one with id [before]. */
export async function readMessages(name: string, before?: number) {
  return read((await userApi()).me.friends[':name'].messages.$get({ param: { name }, query: { before: before?.toString() } }))
}

/** How many requests and messages the user has not seen to. None for somebody without an account. */
export async function readNews() {
  const { userId } = await auth()
  return userId ? newsOf(await read((await userApi()).me.friends.$get())) : 0
}

/** The message as it was sent, or what went wrong. */
export async function sendMessage(name: string, text: string) {
  const res = await (await userApi()).me.friends[':name'].messages.$post({ param: { name }, json: { text } })
  return (await res.json()) as Message | { error: string }
}

export async function deleteMessage(id: number) {
  return send((await userApi()).me.messages[':id'].$delete({ param: { id: String(id) } }))
}

export async function markRead(name: string, last: number) {
  return send((await userApi()).me.friends[':name'].read.$put({ param: { name }, json: { last } }))
}

export async function sharedWith(id: string) {
  return (await read((await userApi()).me.lists[':id'].people.$get({ param: { id } }))).people
}

/** The cards inside a link from an old version of the Android app. */
export async function readSharedList(game: Game, lines: SharedLine[]) {
  const json = { game, lines: lines.map(({ name, setCode, collectorNumber }) => ({ name, setCode, collectorNumber })) }
  return (await read((await visitorApi()).catalog['shared-list'].$post({ json }))).entries
}
