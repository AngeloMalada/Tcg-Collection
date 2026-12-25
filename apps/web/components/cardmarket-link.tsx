import { Icon } from './icons'

/** Only the [exact] rarity, or any that the card has in its set. */
export const cardmarketPath = (cardId: string, exact: boolean) =>
  `/app/cardmarket?card=${encodeURIComponent(cardId)}${exact ? '&exact=1' : ''}`

/** Opens the card on Cardmarket in a tab of its own, so nothing here is lost. */
export function CardmarketLink({ cardId, className = '' }: { cardId: string; className?: string }) {
  return (
    <a
      href={cardmarketPath(cardId, true)}
      target="_blank"
      rel="noopener"
      className={`inline-flex items-center gap-1 font-medium text-dim hover:text-ink ${className}`}
    >
      Cardmarket
      <Icon name="open" className="size-3.5" />
    </a>
  )
}
