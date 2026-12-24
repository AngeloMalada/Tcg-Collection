import type { CardPrice } from '@/lib/types'

const euros = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' })

/** What a card costs on Cardmarket; "from" when that is its cheapest version. Nothing when unknown. */
export function Price({ price, className = '' }: { price: CardPrice | null; className?: string }) {
  return (
    price && (
      <span className={`shrink-0 font-mono text-xs font-medium text-ink ${className}`} title="Cardmarket trend price">
        {price.from && 'from '}
        {euros.format(price.amount)}
      </span>
    )
  )
}
