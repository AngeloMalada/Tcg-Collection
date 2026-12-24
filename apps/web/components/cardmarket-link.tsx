import { Icon } from './icons'

/** Opens the card on Cardmarket in a tab of its own, so nothing here is lost. */
export function CardmarketLink({ cardId, className = '' }: { cardId: string; className?: string }) {
  return (
    <a
      href={`/cardmarket?card=${encodeURIComponent(cardId)}`}
      target="_blank"
      rel="noopener"
      className={`inline-flex items-center gap-1 font-medium text-dim hover:text-ink ${className}`}
    >
      Cardmarket
      <Icon name="open" className="size-3.5" />
    </a>
  )
}
