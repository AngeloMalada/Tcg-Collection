import type { CardPrice } from '@/lib/types'

export const euros = (amount: number, decimals = 2) =>
  amount.toLocaleString('en-IE', { style: 'currency', currency: 'EUR', minimumFractionDigits: decimals, maximumFractionDigits: decimals })
export const signedEuros = (amount: number) =>
  amount.toLocaleString('en-IE', { style: 'currency', currency: 'EUR', signDisplay: 'exceptZero' })

/** What a card costs on Cardmarket; "from" when that is its cheapest version. Nothing when unknown. */
export function Price({ price, className = '' }: { price: CardPrice | null; className?: string }) {
  return (
    price && (
      <span className={`shrink-0 font-mono text-xs font-medium text-ink ${className}`} title="Cardmarket trend price">
        {price.from && 'from '}
        {euros(price.amount)}
      </span>
    )
  )
}
