import type { AppType } from '@tcg-collection/api'
import type { hc, InferResponseType } from 'hono/client'

type Me = ReturnType<typeof hc<AppType>>['v1']['me']

export type OwnedSet = InferResponseType<Me['sets']['$get'], 200>['sets'][number]
/** A card with what the user has of it: copies, favourite, and how many are on each list. */
export type OwnedCard = InferResponseType<Me['sets'][':id']['$get'], 200>['cards'][number]
export type Collection = InferResponseType<Me['collection']['$get'], 200>
/** Without the description, which only the open deck shows. */
export type Precon = Omit<InferResponseType<Me['precons']['$get'], 200>['precons'][number], 'description' | 'deckFileName'>
export type DeckCard = InferResponseType<Me['precons'][':id']['cards']['$get'], 200>['cards'][number]
export type ListEntry = InferResponseType<Me['lists']['$get'], 200>['entries'][number]
export type ListType = ListEntry['listType']
export type Printing = InferResponseType<Me['printings']['$get'], 200>['printings'][number]
export type ComparedLine = InferResponseType<Me['shared-list']['$post'], 200>['entries'][number]
