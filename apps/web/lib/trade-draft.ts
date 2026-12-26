import type { CopyKind } from './copies'

/** A card on one side of a trade that is being written down. */
export type DraftCard = Pick<CopyKind, 'foil' | 'condition' | 'language'> & {
  cardId: string
  name: string
  /** Its set, number and rarity. */
  detail: string
  imageUrl: string | null
  quantity: number
  /** Of a copy that is not foil, as far as it is known. */
  price: number | null
}
export type TradeDraft = { partner?: string; given: DraftCard[]; received: DraftCard[] }

const KEY = 'trade-draft'
/** What the form for a new trade that is opened next starts with. */
export const leaveTrade = (draft: TradeDraft) => sessionStorage.setItem(KEY, JSON.stringify(draft))
export function takeTrade(): TradeDraft | undefined {
  const text = sessionStorage.getItem(KEY)
  sessionStorage.removeItem(KEY)
  return text ? (JSON.parse(text) as TradeDraft) : undefined
}

export const draftCard = (
  card: { id: string; name: string; collectorNumber: string; rarity: string; imageUrl: string | null },
  setCode: string,
  more: Partial<DraftCard> = {},
): DraftCard => ({
  cardId: card.id,
  name: card.name,
  detail: [`${setCode} #${card.collectorNumber}`, card.rarity].filter(Boolean).join(' · '),
  imageUrl: card.imageUrl,
  foil: false,
  condition: 'NM',
  language: 'EN',
  quantity: 1,
  price: null,
  ...more,
})

const worth = (cards: DraftCard[]) => cards.reduce((sum, c) => sum + c.quantity * ((c.foil ? null : c.price) ?? 0), 0)

/** What each side is worth, and how much better or worse the user comes out, money included. */
export function draftBalance(given: DraftCard[], received: DraftCard[], moneyIn: number, moneyOut: number) {
  const [gave, got] = [worth(given), worth(received)]
  return { gave, got, result: got + moneyIn - gave - moneyOut }
}

/** What to call a trade: without cards on one side it is a sale or a purchase. */
export const tradeKind = ({ given, received }: { given: unknown[]; received: unknown[] }) =>
  received.length === 0 ? 'Sale' : given.length === 0 ? 'Purchase' : 'Trade'
