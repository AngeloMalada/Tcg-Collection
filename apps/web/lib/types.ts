import type { AppType } from '@banishd/api'
import type { hc, InferResponseType } from 'hono/client'

type V1 = ReturnType<typeof hc<AppType>>['v1']
type Me = V1['me']

export type OwnedSet = InferResponseType<Me['sets']['$get'], 200>['sets'][number]
/** A card with what the user has of it: copies, and whether it is a favourite. Without a description, it is yet to be loaded. */
export type OwnedCard = Omit<InferResponseType<Me['sets'][':id']['$get'], 200>['cards'][number], 'description'> & { description?: string }
export type Collection = InferResponseType<Me['collection']['$get'], 200>
/** A card in the collection, with its price on Cardmarket. */
export type CollectedCard = Collection['cards'][number]
export type CardPrice = NonNullable<CollectedCard['price']>
/** What the collection is worth, now and before. */
export type Portfolio = InferResponseType<Me['portfolio']['$get'], 200>
/** What a card costs, and cost before. */
export type CardPrices = InferResponseType<Me['cards'][':id']['prices']['$get'], 200>
/** What someone paid for a card, and gained or lost with it. */
export type CardPurchases = InferResponseType<Me['cards'][':id']['purchases']['$get'], 200>
export type AlertSettings = InferResponseType<Me['alerts']['$get'], 200>
export type PriceAlert = AlertSettings['alerts'][number]
/** Without the description, which only the open deck shows. */
export type Precon = Omit<InferResponseType<Me['precons']['$get'], 200>['precons'][number], 'description' | 'deckFileName'>
export type DeckCard = InferResponseType<Me['precons'][':id']['cards']['$get'], 200>['cards'][number]
type Lists = InferResponseType<Me['lists']['$get'], 200>
export type ListSummary = Lists['own'][number]
export type ListType = ListSummary['type']
export type OthersLists = Pick<Lists, 'following' | 'shared'>
export type OpenedList = InferResponseType<V1['lists'][':id']['$get'], 200>
export type ListEntry = OpenedList['entries'][number]
/** Usernames of friends, and of people with an unanswered request. */
export type Friends = InferResponseType<Me['friends']['$get'], 200>
export type Messages = InferResponseType<Me['friends'][':name']['messages']['$get'], 200>
export type Message = Messages['messages'][number]
export type Friend = InferResponseType<Me['friends'][':name']['$get'], 200>
/** What the user could give a friend, and get from them. */
export type Trade = InferResponseType<Me['friends'][':name']['trade']['$get'], 200>
export type TradeCard = Trade['give'][number]
/** The Yu-Gi-Oh! archetypes that do best in tournaments. */
export type Ranking = InferResponseType<V1['catalog']['meta']['$get'], 200>
export type MagicFormat = InferResponseType<V1['catalog']['meta']['formats']['$get'], 200>['formats'][number]
/** The tournament decks that fit some filters, and how often each archetype is among them. */
export type DeckResults = InferResponseType<V1['catalog']['meta']['results']['$get'], 200>
export type MetaDeckSummary = DeckResults['decks'][number]
/** The days a list of forbidden and limited cards applied; [until] is null for the current one. */
export type Banlist = InferResponseType<V1['catalog']['meta']['banlists']['$get'], 200>['banlists'][number]
/** A tournament deck with the user's copies of its cards. */
export type MetaDeck = InferResponseType<Me['decks'][':id']['$get'], 200>
export type FoundCard = InferResponseType<Me['cards']['$get'], 200>['cards'][number]
export type Printing = InferResponseType<Me['printings']['$get'], 200>['printings'][number] & { price: CardPrice | null }
export type SharedEntry = InferResponseType<V1['catalog']['shared-list']['$post'], 200>['entries'][number]
/** Copies of a card that are alike. */
export type CopyGroup = InferResponseType<Me['cards'][':id']['copies']['$get'], 200>['copies'][number]
export type Binder = InferResponseType<Me['binders']['$get'], 200>['binders'][number]
export type BulkAction = Parameters<Me['collection']['bulk']['$post']>[0]['json']['action']
/** The decks of the user and the public ones of others. */
export type Decks = InferResponseType<Me['built-decks']['$get'], 200>
export type DeckSummary = Decks['own'][number]
export type DeckFormat = Decks['formats'][number]
export type BuiltDeck = Omit<InferResponseType<V1['people']['decks'][':id']['$get'], 200>, 'signedIn'>
export type DeckSection = BuiltDeck['cards'][number]['section']
export type Trades = InferResponseType<Me['trades']['$get'], 200>
export type RecordedTrade = Trades['trades'][number]
export type NewTrade = Parameters<Me['trades']['$post']>[0]['json']
export type Notifications = InferResponseType<Me['notifications']['$get'], 200>
export type PriceTarget = InferResponseType<Me['targets']['$get'], 200>['targets'][number]
export type Profile = InferResponseType<V1['people'][':name']['$get'], 200>
export type ProfileSettings = InferResponseType<Me['profile']['$get'], 200>
