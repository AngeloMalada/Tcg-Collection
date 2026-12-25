/** Which side of a trade is worth more, in words. */
export function balanceOf(give: number, get: number, name: string): string {
  const difference = Math.round((give - get) * 100) / 100
  if (difference === 0) return give === 0 ? 'Choose cards to compare both sides.' : 'Both sides are worth the same.'
  const amount = `€${Math.abs(difference).toFixed(2)}`
  return difference > 0 ? `You give ${amount} more than you get.` : `${name} gives ${amount} more than you do.`
}
