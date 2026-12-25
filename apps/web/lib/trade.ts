/** Which side of a trade is worth more, in words. */
export function balanceOf(give: number, get: number, name: string): string {
  const difference = Math.round((give - get) * 100) / 100
  if (difference === 0) return give === 0 ? 'Choose cards to compare both sides.' : 'Both sides are worth the same.'
  const amount = `€${Math.abs(difference).toFixed(2)}`
  return difference > 0 ? `You give ${amount} more than you get.` : `${name} gives ${amount} more than you do.`
}

type Side = { quantity: number; cardName: string; foil: boolean; card: { setCode: string } | null }[]

/** The chosen cards of both sides as a message, from who gives [give]. */
export function offerAsText(give: Side, get: Side, worth: { give: number; get: number }): string {
  const lines = (cards: Side) =>
    cards.filter((c) => c.quantity > 0).map((c) => `${c.quantity}x ${c.cardName}${c.card ? ` (${c.card.setCode})` : ''}${c.foil ? ' foil' : ''}`)
  const side = (title: string, cards: Side, amount: number) => {
    const listed = lines(cards)
    return listed.length === 0 ? `${title}: nothing` : `${title}, worth €${amount.toFixed(2)}:\n${listed.join('\n')}`
  }
  return `Shall we trade?\n\n${side('You get', give, worth.give)}\n\n${side('I get', get, worth.get)}`
}
