import type { AppType } from '@tcg-collection/api'
import type { hc, InferResponseType } from 'hono/client'

type Api = ReturnType<typeof hc<AppType>>['v1']

export type OwnedSet = InferResponseType<Api['me']['sets']['$get'], 200>['sets'][number]
export type OwnedPrecon = InferResponseType<Api['me']['precons']['$get'], 200>['precons'][number]
export type ListEntry = InferResponseType<Api['me']['lists']['$get'], 200>['entries'][number]
export type Printing = InferResponseType<Api['catalog']['printings']['$get'], 200>['printings'][number]
export type ListType = ListEntry['listType']

/** A card in any of the places it is shown. */
export type ShownCard = Printing['card'] & {
  quantity: number
  /** Absent where favourites are not shown. */
  favorite?: boolean
  setName?: string
  inDeck?: number
}
